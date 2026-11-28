Development notes
=================

Notes on working on `paste.html` (KanjiVG Paste) and `demo.html`, and on publishing them to GitHub Pages.

Files
-----

* `kanjivg-animate.js` - the reusable part: turns any `.kanjivg-animate` element containing a kanji into its KanjiVG SVG and animates it on click. It mounts everything matching on `DOMContentLoaded`; call `window.kanjivgAnimate({ root })` to mount elements added later (it returns handles with a `play()` method).
* `paste.js` - the KanjiVG Paste app glue: paste shortcut, paste button, input box, history (`paste.html?沈`) and the blank "not a kanji" marker. Each kanji is mounted in a fresh detached element and only swapped onto the page when ready, with a generation counter so that a slow, stale render (e.g. when flicking back through history) can't overwrite a newer one.
* `paste.html` - markup and CSS for the app.
* `favicon.svg` - the app icon (also used as the logo in the header): 永 with its last stroke in red, using KanjiVG's stroke paths with a thicker stroke width.
* `apple-touch-icon.png` - a 180x180 PNG version of the icon for iOS home screens (see below for how to regenerate it).
* `manifest.webmanifest` - lets browsers install the page as an app. It uses `minimal-ui` rather than `standalone` so that installed versions keep back/forward buttons, which matter given the history support.
* `kanjivg/` - the renamed KanjiVG SVGs (`_kanjivg-沈.svg`), produced by `kanjivg-rename.py` from `kanji/` (see `README.md`). Both directories are gitignored on `master`.

Running locally
---------------

```
$ python3 -m http.server 8000
```

Then open <http://localhost:8000/paste.html>. The page has to be served over HTTP (not opened as a `file:` URL) as the SVGs are loaded with `fetch`. `localhost` counts as a secure context, so the clipboard API used by the paste button works there just as it does on GitHub Pages.

Testing in a browser
--------------------

To see what a real IME or on-screen keyboard does (which simulated input can't fully reproduce), add `#debug` to the URL, e.g. `paste.html?沈#debug` - the input box's events, and what `paste.js` made of them, are then logged on the page, newest first.

[Playwright](https://playwright.dev/) works well for checking behavior without clicking around by hand. Install it in a scratch directory rather than here, and use the installed Google Chrome rather than downloading Playwright's own browsers:

```
$ mkdir /tmp/kvp-test && cd /tmp/kvp-test
$ npm init -y && npm i playwright
```

```js
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
await page.goto('http://localhost:8000/paste.html');
```

Things that are useful to know:

* The paste shortcut can be simulated by dispatching a `ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })` built around a `DataTransfer` holding the text.
* With the clipboard permissions granted, as above, `navigator.clipboard.writeText(...)` followed by `page.click('.paste')` tests the paste button.
* Real IME input (with genuine composition events) can be driven through the Chrome DevTools Protocol - each `Input.imeSetComposition` call updates the text being composed and `Input.insertText` commits it:

  ```js
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: 'みずうみ', selectionStart: 4, selectionEnd: 4 });
  await cdp.send('Input.insertText', { text: '湖' });
  ```

  Browsers differ in whether the last `input` event comes before or after `compositionend`, which is why `paste.js` listens for both.
* `paste.js` keeps the input box holding just the current kanji (anything else typed is rejected) by diffing each committed edit against the box's previous value, so test inserting with the caret at the start and end as well as with the contents selected.
* A context created with an iPhone `userAgent` and `hasTouch: true` shows the touch variant (button labelled "Paste", "Tap" in the hint, no autofocus).
* `page.screenshot(...)` is handy for checking layout.

Publishing to GitHub Pages
--------------------------

The site at <https://george-hawkins.github.io/japanese/> is served from the root of the `pages` branch. This is an orphan branch (it shares no history with `master`) and contains just:

```
.nojekyll
kanjivg-animate/
    .gitignore           ignores kanji/ only - unlike on master, kanjivg/ is committed here
    demo.html
    paste.html
    ...                  the other HTML, JS, icon and manifest files
    kanjivg/             all ~6,700 renamed KanjiVG SVGs
```

So `anki/cards/kanjivg-animate/paste.html` on `master` ends up at <https://george-hawkins.github.io/japanese/kanjivg-animate/paste.html>. There's no page at the site root (it 404s).

`.nojekyll` matters: without it GitHub runs the branch through Jekyll, which silently drops files whose names start with `_` - i.e. every `_kanjivg-*.svg`.

The `pages` branch isn't generated by anything - updating it means copying files over from `master` and committing. First bump `VERSION` at the top of `paste.js` (and commit that on `master`) - it's shown in the page's footer, so you can tell whether a browser has picked up the new release or is still using a cached copy. Bump it even if only the HTML or CSS changed.

A worktree avoids having to switch the main checkout (and disturb any uncommitted work in it). From the repository root:

```
$ git fetch origin
$ git worktree add /tmp/japanese-pages pages
$ cd /tmp/japanese-pages
$ git merge --ff-only origin/pages
$ src=~/git/japanese/anki/cards/kanjivg-animate
$ cp $src/*.html $src/*.js $src/*.svg $src/*.png $src/*.webmanifest kanjivg-animate/
$ git status
$ git add kanjivg-animate
$ git commit -m 'Updated paste.html.'
$ git push origin pages
$ cd ~/git/japanese
$ git worktree remove /tmp/japanese-pages
```

Only copy `kanjivg/` across if it's been regenerated from a new KanjiVG release (`rsync -a --delete $src/kanjivg/ kanjivg-animate/kanjivg/`). `README.md`, this file and `kanjivg-rename.py` aren't published.

GitHub usually redeploys within a minute or so. As the browser may cache the old JS, check with a hard reload (⌘⇧R) or e.g.:

```
$ curl -s https://george-hawkins.github.io/japanese/kanjivg-animate/paste.js | head
```

Regenerating the touch icon
---------------------------

ImageMagick's built-in SVG renderer draws `favicon.svg` as a blank square, so use headless Chrome instead. iOS applies its own rounded mask and turns transparency black, so the PNG version is full-bleed white without the rounded border:

```
$ mkdir /tmp/kvp-icon && cd /tmp/kvp-icon
$ sed 's/rx="16" fill="#fff" stroke="#ddd" stroke-width="2"/fill="#fff"/; s/x="2" y="2" width="105" height="105"/x="0" y="0" width="109" height="109"/' $src/favicon.svg > touch.svg
$ echo '<body style="margin:0"><img src="touch.svg" width="180" height="180" style="display:block">' > touch.html
$ "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --hide-scrollbars \
    --window-size=180,180 --screenshot=$src/apple-touch-icon.png file:///tmp/kvp-icon/touch.html
```
