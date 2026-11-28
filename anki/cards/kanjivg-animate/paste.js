/*
 * Written using Claude.
 *
 * Glue for paste.html (KanjiVG Paste): take a kanji that's been pasted (via the
 * platform's paste shortcut or the paste button) or typed into the input box,
 * render it with kanjivg-animate.js and play the stroke order animation.
 *
 * Each kanji shown gets its own history entry, with the kanji as the query
 * string (paste.html?沈), so the back and forward buttons step through what's
 * been shown and any kanji can be linked to or bookmarked.
 *
 * Anything that isn't a single kanji (and any kanji that KanjiVG has no stroke
 * data for) gets the blank marker below instead, with no animation.
 */
(() => {
  // Shown in the footer, to make it easy to tell whether the browser has
  // picked up a new release or is still using a cached copy. Bump it every
  // time a change is published to the pages branch (see DEVELOPMENT.md).
  const VERSION = 3;

  const CMD = '⌘'; // The macOS command key glyph.

  // Shown, but not animated, when the URL doesn't name a kanji.
  const DEFAULT = '語';

  // A stand-in for "nothing to draw here", modelled on 〼 (U+303C, the masu
  // mark) because it looks like a stop sign. Drawn rather than set as text so
  // it doesn't depend on a Japanese font being installed, and so it sits in the
  // same 109x109 viewBox as the KanjiVG glyphs it replaces.
  const BLANK = `
    <svg viewBox="0 0 109 109" xmlns="http://www.w3.org/2000/svg" aria-label="not a kanji" role="img">
      <g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round">
        <rect x="16" y="16" width="77" height="77"/>
        <line x1="16" y1="93" x2="93" y2="16"/>
      </g>
    </svg>
  `;

  // A single Han character - i.e. a kanji, rather than kana, punctuation etc.
  const KANJI = /^\p{Script=Han}$/u;

  const TITLE = document.title;

  const stage = document.querySelector('.stage');
  const form = document.querySelector('.controls');
  const input = form.querySelector('input');
  const pasteButton = form.querySelector('.paste');
  const hint = document.querySelector('.hint');
  const status = document.querySelector('.status');

  const say = message => { status.textContent = message; };

  document.querySelector('.version').textContent = `v${VERSION}`;

  // Add #debug to the URL to get a log of the input box's events on the page -
  // for seeing what real IMEs and on-screen keyboards actually do. Read once
  // here, as history.pushState drops the fragment.
  // startsWith, as it's easy to pick up trailing punctuation when copying a URL.
  const debugLog = location.hash.startsWith('#debug') && document.createElement('pre');
  if (debugLog) {
    debugLog.className = 'debug';
    document.querySelector('main').append(debugLog);
  }
  function debug(...parts) {
    if (!debugLog) return;
    const time = new Date().toISOString().slice(17, 23);
    debugLog.textContent = `${time} ${parts.join(' ')}\n${debugLog.textContent}`.slice(0, 5000);
  }

  // The kanji currently on display, if any.
  let shown = null;

  // Bumped on every change of what's on stage. A render that finishes after a
  // newer one has started (e.g. when flicking quickly back through history)
  // sees that it's stale and drops its result rather than overwriting.
  let generation = 0;

  function showBlank(message) {
    generation++;
    shown = null;
    const box = document.createElement('span');
    box.className = 'kanjivg-animate blank';
    box.innerHTML = BLANK;
    stage.replaceChildren(box);
    say(message);
  }

  // Each kanji is mounted in a fresh, detached element that's only swapped onto
  // the stage once its SVG is ready - so stale renders never touch the stage.
  async function render(char, play) {
    const current = ++generation;
    shown = char;

    const wrapper = document.createElement('div');
    const box = document.createElement('span');
    box.className = 'kanjivg-animate';
    box.textContent = char;
    wrapper.append(box);

    const [handle] = await window.kanjivgAnimate({ root: wrapper });
    if (current !== generation) return;
    if (!handle) {
      showBlank(`KanjiVG has no stroke data for ${char}.`);
      return;
    }
    stage.replaceChildren(box);
    say('');
    if (play) handle.play();
  }

  // Show and animate the given text, if it's a single kanji, adding a history
  // entry for it unless it's already the current one.
  function enter(text, { push = true } = {}) {
    const chars = [...text.replace(/\s+/g, '')];
    if (chars.length !== 1 || !KANJI.test(chars[0])) {
      const quoted = text.trim().slice(0, 16);
      showBlank(quoted ? `“${quoted}” isn't a single kanji.` : 'Nothing was pasted.');
      return;
    }
    const char = chars[0];

    if (push && char !== fromUrl()) history.pushState(null, '', `?${encodeURIComponent(char)}`);
    document.title = `${char} – ${TITLE}`;
    setInput(char);
    render(char, true);
  }

  function fromUrl() {
    const query = location.search.slice(1);
    try {
      return decodeURIComponent(query);
    } catch {
      return query;
    }
  }

  // Show whatever the URL says, without adding to the history.
  function showUrl() {
    const text = fromUrl();
    if (text) {
      enter(text, { push: false });
    } else {
      document.title = TITLE;
      setInput('');
      render(DEFAULT, false);
    }
  }

  // --- Pasting -------------------------------------------------------------

  // Catches the paste shortcut anywhere on the page, including in the input.
  document.addEventListener('paste', event => {
    event.preventDefault();
    enter(event.clipboardData ? event.clipboardData.getData('text') : '');
  });

  function platform() {
    const ua = navigator.userAgent;
    // Chromium's client hints, where available, otherwise sniff the UA string.
    const hinted = (navigator.userAgentData && navigator.userAgentData.platform || '').toLowerCase();
    // Android UA strings also contain "Linux", so check for it first.
    if (hinted === 'android' || /Android/.test(ua)) return 'android';
    if (/iPhone|iPod|iPad/.test(ua)) return 'ios';
    const mac = hinted === 'macos' || /Mac/.test(ua);
    // iPadOS 13+ claims to be a Mac - the touchscreen gives it away.
    if (mac) return navigator.maxTouchPoints > 1 ? 'ios' : 'macos';
    if (hinted === 'windows' || /Windows/.test(ua)) return 'windows';
    if (hinted === 'linux' || /Linux|X11|CrOS/.test(ua)) return 'linux';
    return 'unknown';
  }

  // The paste button is labelled with the platform's paste shortcut, where it
  // has one, to show that the button and the shortcut do the same thing.
  const SHORTCUT = {
    macos: `${CMD}V`,
    windows: 'Ctrl-V',
    linux: 'Ctrl-V',
  };

  const os = platform();
  const touch = os === 'ios' || os === 'android';

  // Without the async clipboard API (e.g. Firefox before 125) the button can't
  // work, so it stays hidden and the shortcut (or the input box) is the way in.
  if (navigator.clipboard && navigator.clipboard.readText) {
    const shortcut = SHORTCUT[os];
    pasteButton.textContent = shortcut || 'Paste';
    pasteButton.title = shortcut ? `Paste (${shortcut})` : 'Paste';
    pasteButton.hidden = false;
    pasteButton.addEventListener('click', async () => {
      let text;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        say("Couldn't read the clipboard - permission denied?");
        return;
      }
      enter(text);
    });
  }

  if (touch) hint.textContent = hint.textContent.replace('Click', 'Tap');

  // --- Typing --------------------------------------------------------------

  // The box only ever holds the current kanji (or nothing): a newly typed kanji
  // replaces it, wherever the caret was, and anything else that's typed is
  // rejected. To do that without getting in the way of IMEs, edits are only
  // looked at once they're committed (the box can hold anything while an IME
  // is mid-composition) and are compared with the box's last committed value
  // to see what's new.
  let lastValue = '';

  // Select everything, so it's clear that the next kanji typed replaces what's
  // there. Not on touch devices though, where a selection in a text field pops
  // up the system's cut/copy/etc. menu (and nothing stops that) - the next
  // kanji replaces the current one anyway, as described above.
  function selectAll() {
    if (!touch) input.setSelectionRange(0, input.value.length);
  }

  function setInput(value) {
    input.value = value;
    lastValue = value;
    if (document.activeElement === input) selectAll();
  }

  // The text inserted to turn before into after (empty for a pure deletion).
  function insertion(before, after) {
    const a = [...before];
    const b = [...after];
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let end = 0;
    while (end < a.length - start && end < b.length - start
      && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
    return b.slice(start, b.length - end).join('');
  }

  // Called once an edit is committed - depending on the browser, an IME's
  // final input event may come before or after compositionend, so this is
  // called for both and must cope with seeing the same edit twice.
  function committed(why) {
    const added = insertion(lastValue, input.value).trim();
    debug('  committed', why, 'last', JSON.stringify(lastValue), 'added', JSON.stringify(added));
    if (KANJI.test(added)) {
      enter(added);
      return;
    }
    if (added) {
      const quoted = added.slice(0, 16);
      // e.g. an IME converting to a whole word like 漢字, or typing without
      // a Japanese IME switched on.
      say(/\p{Script=Han}/u.test(added)
        ? `“${quoted}” isn't a single kanji - enter just one.`
        : `“${quoted}” isn't a kanji.`);
    }
    // Deleting the kanji, to leave the box empty, is fine - anything else is
    // undone.
    const value = input.value.trim() ? lastValue : '';
    if (input.value !== value || lastValue !== value) setInput(value);
  }

  // Whether an IME composition is in progress - tracked here rather than
  // relying on event.isComposing, which browsers set inconsistently on the
  // input events around compositionend.
  let composing = false;

  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => {
    composing = false;
    committed('compositionend');
    // Some browsers only update the box's value after compositionend, so look
    // again once they've finished.
    setTimeout(() => { if (!composing) committed('after compositionend'); });
  });
  input.addEventListener('input', () => {
    if (!composing) committed('input');
  });

  if (debugLog) {
    for (const type of ['keydown', 'compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input', 'focus', 'blur']) {
      input.addEventListener(type, event => debug(type,
        event.inputType ? `type=${event.inputType}` : '',
        event.data != null ? `data=${JSON.stringify(event.data)}` : '',
        event.key ? `key=${event.key}` : '',
        event.isComposing ? 'isComposing' : '',
        `value=${JSON.stringify(input.value)}`,
        `sel=${input.selectionStart}-${input.selectionEnd}`), true);
    }
  }

  // Clicking into the box would put the caret where clicked, undoing the
  // select-on-focus, so reselect after a click that gave the box focus.
  let clickFocus = false;
  input.addEventListener('focus', selectAll);
  input.addEventListener('pointerdown', () => { clickFocus = document.activeElement !== input; });
  input.addEventListener('click', () => {
    if (clickFocus) selectAll();
    clickFocus = false;
  });

  // Enter shows whatever's there - replaying the current kanji, or explaining
  // why something else can't be shown.
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (input.value.trim()) enter(input.value);
  });

  // --- History -------------------------------------------------------------

  window.addEventListener('popstate', showUrl);

  // Wait until kanjivg-animate.js has done its own initial pass over the page.
  function start() {
    showUrl();
    // Ready to type straight away - but not on touch devices, where focusing
    // the input would pop up the on-screen keyboard.
    if (!touch) input.focus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
