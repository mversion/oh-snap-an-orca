// Runs beside the page on all three sites: passes the settings to intercept.js,
// shows messages, fetches clean models from MakerWorld and adds buttons to Thingiverse.
(() => {
  const ORCA = 'snapmaker-orca://open?file=';
  const onSite = (domain) => location.hostname === domain || location.hostname.endsWith(`.${domain}`);

  // ---- Settings ----------------------------------------------------------
  const settings = { redirect: true, modelOnly: true };

  function shareSettings() {
    if (document.documentElement) document.documentElement.dataset.ohsnapRedirect = settings.redirect ? 'on' : 'off';
  }

  browser.storage.sync.get({ ...settings }).then((saved) => {
    Object.assign(settings, saved);
    shareSettings();
  }).catch(() => { /* keep the defaults */ });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const key of Object.keys(settings)) {
      if (key in changes) settings[key] = changes[key].newValue ?? true;
    }
    shareSettings();
  });

  // The <html> element may not exist yet, and a site can replace it.
  shareSettings();
  new MutationObserver(shareSettings).observe(document, { childList: true });

  // ---- Shared helpers ----------------------------------------------------
  let toastBox;
  let toastTimer;

  function toast(text) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'ohsnap-toast';
      toastBox.setAttribute('role', 'status');
    }
    if (!toastBox.isConnected) (document.body ?? document.documentElement).append(toastBox);
    toastBox.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.remove(), 12000);
  }

  // Asks background.js. Always resolves to an object.
  async function ask(message) {
    try {
      return (await browser.runtime.sendMessage(message)) ?? { ok: false, error: 'the add-on did not answer' };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  // ---- MakerWorld --------------------------------------------------------
  // The https address in a link made by intercept.js, or null. Any script in the
  // page could have sent it, so check it.
  function addressIn(link) {
    if (typeof link !== 'string' || !link.startsWith(ORCA)) return null;
    try {
      const url = decodeURIComponent(link.slice(ORCA.length));
      return new URL(url).protocol === 'https:' && ORCA + encodeURIComponent(url) === link ? url : null;
    } catch { return null; }
  }

  function fileName(title, ext) {
    const name = String(title ?? '')
      .replace(/[<>:"/\\|?*\p{Cc}\s]+/gu, ' ')
      .trim()
      .slice(0, 100)
      .replace(/[\uD800-\uDBFF]$/, '') // half an emoji
      .trim();
    return `${name || 'MakerWorld model'}.${ext}`;
  }

  function save({ data, mime }, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: mime }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  const loading = new Set(); // so that a second click doesn't download it twice

  async function downloadModel(link, url) {
    if (loading.has(url)) return;
    loading.add(url);
    toast('Getting the model from MakerWorld...');
    const answer = await ask({ type: 'model', url });
    loading.delete(url);
    if (answer.noAccess) {
      toast('Firefox has not given this add-on access to MakerWorld\'s files yet. Click the add-on\'s icon, choose "Allow MakerWorld downloads", then try again.');
      return;
    }
    try {
      if (!answer.ok) throw new Error(answer.error);
      const name = fileName(answer.title, answer.ext);
      save(answer, name);
      let text = `Downloaded ${name}.`;
      if (answer.ext === '3mf') text += ' It stays a 3MF to keep its separate parts or colours, but the Bambu settings are gone.';
      if (answer.plates > 1) text += ` It has ${answer.plates} plates: press A in Orca to arrange the parts on them.`;
      toast(`${text} If it did not open, right-click it in Firefox's downloads and choose "Always Open Similar Files".`);
    } catch (error) {
      toast(`Could not take out the Bambu settings (${error.message}), so Orca is opening the original file.`);
      location.href = link;
    }
  }

  if (onSite('makerworld.com')) {
    document.addEventListener('ohsnap-link', (event) => {
      const url = settings.modelOnly && addressIn(event.detail);
      if (!url) return;
      event.preventDefault(); // tells intercept.js that we have taken over
      downloadModel(event.detail, url);
    });
  }

  // ---- Thingiverse -------------------------------------------------------
  // Only in the page itself, not in frames.
  if (!onSite('thingiverse.com') || window !== window.top) return;

  const MODEL_FILE = /\.(stl|3mf|obj|step|stp|amf)$/i;
  const DOWNLOAD = 'Download ';
  const NOT_LOADED = 'Thingiverse has not loaded the file list for this page. Reload the page and try again.';
  const currentThing = () => location.pathname.match(/\/thing:(\d+)/)?.[1];

  // File lists sent by thingiverse.js: thing ID -> [{ id, name }], model files only.
  const lists = new Map();
  const isId = (id) => ['string', 'number'].includes(typeof id) && /^\d+$/.test(id);

  document.addEventListener('ohsnap-files', (event) => {
    if (typeof event.detail !== 'string') return;
    let sent;
    try { sent = JSON.parse(event.detail); } catch { return; }
    if (!isId(sent?.id) || !Array.isArray(sent.files)) return;
    lists.set(String(sent.id), sent.files
      .filter((file) => isId(file?.id) && typeof file.name === 'string' && MODEL_FILE.test(file.name))
      .map((file) => ({ id: String(file.id), name: file.name })));
  });

  // The model files of a thing, waiting up to 8 seconds, or undefined.
  function filesOf(thing) {
    if (lists.has(thing)) return Promise.resolve(lists.get(thing));
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        document.removeEventListener('ohsnap-files', check);
        resolve(lists.get(thing));
      };
      const check = () => { if (lists.has(thing)) finish(); }; // runs after the listener above
      const timer = setTimeout(finish, 8000);
      document.addEventListener('ohsnap-files', check);
    });
  }

  async function openFile(file) {
    const answer = await ask({ type: 'resolve', url: `https://api.thingiverse.com/v2/files/${file.id}/download` });
    if (answer.ok) location.href = ORCA + encodeURIComponent(answer.url);
    else toast(`Thingiverse did not provide a download link (${answer.error ?? answer.status}).`);
  }

  async function whileOpening(button, work) {
    if (button.disabled) return;
    const text = button.textContent;
    const hadFocus = document.activeElement === button;
    button.disabled = true;
    button.textContent = 'Opening...';
    try {
      await work();
    } catch (error) {
      toast(`Could not open the file (${error.message}).`);
    } finally {
      button.disabled = false;
      button.textContent = text;
      // Disabling a button can drop the keyboard focus.
      if (hadFocus && document.activeElement === document.body) button.focus({ preventScroll: true });
    }
  }

  // The button beside one of the site's own file buttons.
  async function openNamed(siteButton, name) {
    const label = DOWNLOAD + name;
    // Names can repeat: the second button with a name is for the second file with it.
    const position = [...document.querySelectorAll('button[aria-label]')]
      .filter((button) => button.getAttribute('aria-label') === label)
      .indexOf(siteButton);
    const matches = (await filesOf(currentThing()))?.filter((file) => file.name === name) ?? [];
    const file = matches.length === 1 ? matches[0] : matches[position];
    if (file) await openFile(file);
    else toast(NOT_LOADED);
  }

  // The large button for the whole thing.
  async function openThing(button) {
    const files = await filesOf(currentThing());
    if (!files) toast(NOT_LOADED);
    else if (files.length === 0) toast('This thing has no files that Orca can open.');
    else if (files.length === 1) await openFile(files[0]);
    else if (button.isConnected) showMenu(button, files);
  }

  // ---- Thingiverse: the file menu ----------------------------------------
  let menu; // { box, button, listeners } while it is open

  function closeMenu() {
    if (!menu) return;
    menu.box.remove();
    menu.listeners.abort();
    menu.button.removeAttribute('aria-expanded');
    menu = undefined;
  }

  // Under the button, or above it if there is no room, and always on screen.
  function placeMenu() {
    const gap = 8;
    const { box, button } = menu;
    const at = button.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const { width, height } = box.getBoundingClientRect();
    let top = at.bottom + 4;
    if (top + height > clientHeight - gap && at.top - height - 4 >= gap) top = at.top - height - 4;
    const keepIn = (start, size, room) => `${Math.max(gap, Math.min(start, room - size - gap))}px`;
    box.style.setProperty('left', keepIn(at.left, width, clientWidth), 'important');
    box.style.setProperty('top', keepIn(top, height, clientHeight), 'important');
  }

  function showMenu(button, files) {
    closeMenu();
    const box = document.createElement('div');
    box.className = 'ohsnap-menu';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Choose a file to open in Snapmaker Orca');
    for (const file of files) {
      const item = document.createElement('button');
      item.type = 'button';
      item.textContent = file.name;
      actions.set(item, () => {
        closeMenu();
        button.focus({ preventScroll: true });
        whileOpening(button, () => openFile(file));
      });
      box.append(item);
    }
    menu = { box, button, listeners: new AbortController() };
    button.setAttribute('aria-expanded', 'true');
    document.body.append(box);
    placeMenu();
    box.firstElementChild.focus({ preventScroll: true });

    const { signal } = menu.listeners;
    window.addEventListener('scroll', placeMenu, { capture: true, passive: true, signal });
    window.addEventListener('resize', placeMenu, { signal });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeMenu();
      button.focus({ preventScroll: true });
    }, { capture: true, signal });
  }

  // ---- Thingiverse: our buttons ------------------------------------------
  // Clicks on them are handled here, at the window and before any script of the
  // page, so that the site never sees them.
  const actions = new WeakMap(); // our button -> what it does

  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) {
    window.addEventListener(type, (event) => {
      const button = event.target.closest?.('button');
      const action = actions.get(button);
      if (type === 'click' && menu && button !== menu.button && !event.target.closest?.('.ohsnap-menu')) closeMenu();
      if (!action) return;
      event.stopImmediatePropagation();
      if (type !== 'click') return;
      event.preventDefault();
      action();
    }, true);
  }

  // The site's button -> { name, button }: the button we put beside it.
  const added = new WeakMap();

  // Adds our button beside one of the site's, unless it is there already.
  // `name` is the file's name, or null for the large button.
  function buttonBeside(siteButton, name) {
    let ours = added.get(siteButton);
    if (ours?.name !== name) { // also when the site reuses its button for another file
      const button = document.createElement('button');
      button.type = 'button';
      button.className = name === null ? 'ohsnap-button ohsnap-large' : 'ohsnap-button';
      button.textContent = 'Snapmaker Orca';
      button.title = name === null ? 'Open in Snapmaker Orca' : `Open ${name} in Snapmaker Orca`;
      actions.set(button, () => {
        if (menu?.button === button) closeMenu();
        else whileOpening(button, () => (name === null ? openThing(button) : openNamed(siteButton, name)));
      });
      ours = { name, button };
      added.set(siteButton, ours);
    }
    if (ours.button.parentNode !== siteButton.parentNode) siteButton.after(ours.button);
    return ours.button;
  }

  function updateButtons() {
    const wanted = new Set();
    if (currentThing()) {
      for (const siteButton of document.querySelectorAll(`button[aria-label^="${DOWNLOAD}"]`)) {
        const name = siteButton.getAttribute('aria-label').slice(DOWNLOAD.length);
        if (MODEL_FILE.test(name)) wanted.add(buttonBeside(siteButton, name));
      }
      for (const siteButton of document.querySelectorAll('button[aria-label="Open download modal"]')) {
        wanted.add(buttonBeside(siteButton, null));
      }
    }
    // Left behind when the site redraws or moves to another page.
    for (const button of document.querySelectorAll('.ohsnap-button')) {
      if (!wanted.has(button)) button.remove();
    }
    if (menu && !menu.button.isConnected) closeMenu();
  }

  // The site redraws itself without reloading. Look again at most 5 times a second.
  let waiting = false;
  new MutationObserver(() => {
    if (waiting) return;
    waiting = true;
    setTimeout(() => {
      waiting = false;
      updateButtons();
    }, 200);
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] });
})();
