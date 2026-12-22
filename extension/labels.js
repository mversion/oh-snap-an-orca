// Runs beside the page on Printables and MakerWorld: while the redirect is on, makes
// the sites' slicer buttons say that they open Snapmaker Orca.
(() => {
  const APP = 'Snapmaker Orca';
  // A data URL, because the sites' security policies block images from add-ons.
  const ICON = `data:image/svg+xml,${encodeURIComponent(
    '<svg width="24" height="24" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
    '<rect width="128" height="128" rx="28" fill="#1b6fb5"/>' +
    '<g transform="translate(-2 -14)">' +
    '<path d="M29 95C24 67 36 37 66 24c16-7 33-4 41 7 4 6 3 12-3 15-9 5-16 11-19 22-3 11-2 18 0 27z" fill="#12233f"/>' +
    '<path d="M47 50C38 44 27 45 16 54c10 1 18 6 24 13z" fill="#12233f"/>' +
    '<path d="M104 46c-9 5-16 11-19 22-3 11-2 18 0 27H64c-3-20 4-37 40-49z" fill="#fff"/>' +
    '<ellipse cx="75" cy="37" rx="10" ry="5.500" transform="rotate(-24 75 37)" fill="#fff"/>' +
    '</g>' +
    '<path d="M48 80h14v5a11 11 0 1 1-14 0z" fill="#12233f"/>' +
    '<path d="M16 91h22a17.500 17.500 0 1 0 34 0h40v13a11 11 0 0 1-11 11H27a11 11 0 0 1-11-11z" fill="#ffd23f"/>' +
    '<path d="M17 80L8 72M95 80l9-8" stroke="#ffd23f" stroke-width="6" stroke-linecap="round"/>' +
    '</svg>',
  )}`;
  const NAMES = 'PrusaSlicer|Bambu Studio|Orca ?Slicer|Ultimaker Cura|Creality Print';
  const ANY_NAME = new RegExp(NAMES, 'g');
  const OPEN_IN = new RegExp(`^\\s*Open in\\s+(?:${NAMES}|${APP})\\s*$`);
  const rename = (text) => text.replace(ANY_NAME, APP);

  // ---- Changes that can be undone ----------------------------------------
  // Every update goes over the whole page again and marks the changes that still
  // apply. Changes that were not marked are put back, which is also how turning the
  // setting off works.
  const TEXT = '#text';
  const changes = new Map(); // node -> Map(attribute name or TEXT -> { was, now, round })
  let round = 0;

  const read = (node, key) => (key === TEXT ? node.data : node.getAttribute(key));

  function write(node, key, value) {
    if (key === TEXT) node.data = value;
    else if (value === null) node.removeAttribute(key);
    else node.setAttribute(key, value);
  }

  // What the site itself last put there.
  function original(node, key) {
    const change = changes.get(node)?.get(key);
    const value = read(node, key);
    return change && change.now === value ? change.was : value;
  }

  // Shows what `edit` makes of the site's own value (null for a missing attribute).
  function change(node, key, edit) {
    const was = original(node, key);
    const now = edit(was);
    if (now === was) return;
    if (read(node, key) !== now) write(node, key, now);
    if (!changes.has(node)) changes.set(node, new Map());
    changes.get(node).set(key, { was, now, round });
  }

  function undoUnmarked() {
    for (const [node, keys] of changes) {
      for (const [key, { was, now, round: marked }] of keys) {
        if (marked === round) continue;
        if (read(node, key) === now) write(node, key, was); // otherwise the site has changed it since
        keys.delete(key);
      }
      if (!keys.size) changes.delete(node);
    }
  }

  // ---- The sites ---------------------------------------------------------
  function textsIn(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) if (walker.currentNode.data.trim()) texts.push(walker.currentNode);
    return texts;
  }

  function useIcon(button, alt) {
    for (const source of button.querySelectorAll('picture source')) change(source, 'srcset', () => ICON);
    for (const image of button.querySelectorAll('img')) {
      change(image, 'src', () => ICON);
      change(image, 'srcset', () => null);
      change(image, 'alt', alt);
    }
  }

  function printables() {
    for (const button of document.querySelectorAll('button.slicer-download')) {
      useIcon(button, (alt) => alt && rename(alt));
      change(button, 'title', (title) => title || `Open in ${APP}`);
    }
    // One option per slicer, but all of them would open the same app now.
    for (const menu of document.querySelectorAll('.dropdown-menu')) {
      const [first, ...rest] = menu.querySelectorAll('button.slicer-option-button');
      if (!first) continue;
      useIcon(first, () => APP);
      const texts = textsIn(first);
      const label = texts.find((text) => rename(original(text, TEXT)) !== original(text, TEXT)) ?? texts[0];
      // For a slicer that is not on the list, replace the whole text.
      if (label) change(label, TEXT, (text) => (rename(text) === text ? text.replace(/\S(?:[^]*\S)?/, APP) : rename(text)));
      for (const option of rest) change(option, 'data-ohsnap-hidden', () => '');
    }
  }

  function makerWorld() {
    for (const button of document.querySelectorAll('.primaryButton')) {
      for (const text of textsIn(button)) change(text, TEXT, rename);
    }
    // Other pop-ups mention slicers in passing, so only touch a complete "Open in ...".
    // The sites' code can split that over two text nodes in one element.
    for (const popup of document.querySelectorAll('.MuiPopper-root')) {
      for (const text of textsIn(popup)) {
        if (OPEN_IN.test(text.data) || OPEN_IN.test(text.parentNode.textContent)) change(text, TEXT, rename);
      }
    }
  }

  const relabel = /(^|\.)printables\.com$/.test(location.hostname) ? printables : makerWorld;

  // ---- Keeping up with the page ------------------------------------------
  let on = false;
  let waiting = false;

  function update() {
    waiting = false;
    round++;
    if (on) relabel();
    undoUnmarked();
    observer.takeRecords(); // our own changes are not news
  }

  // Once per frame at most, just before the browser draws it.
  const observer = new MutationObserver(() => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(update);
  });

  function turn(value) {
    if (value === on) return;
    on = value;
    if (on) {
      // The document itself, because <html> and <body> may not exist yet.
      observer.observe(document, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['class', 'src', 'srcset', 'alt', 'title', 'data-ohsnap-hidden'],
      });
    } else {
      observer.disconnect();
    }
    update();
  }

  browser.storage.onChanged.addListener((changed, area) => {
    if (area === 'sync' && changed.redirect) turn(changed.redirect.newValue ?? true);
  });
  browser.storage.sync.get({ redirect: true }).then(({ redirect }) => turn(redirect), () => turn(true));
})();
