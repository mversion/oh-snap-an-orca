// Runs inside the page on Printables and MakerWorld. When the page tries to open
// a model in another slicer, open it in Snapmaker Orca instead.
//
// Not covered: `location.href = "prusaslicer://..."`, location.assign() and
// location.replace(). Browsers don't let a script wrap those, and Firefox does not
// fire the Navigation API's `navigate` event for links that open an app.
(() => {
  const SLICERS = new Set([
    'prusaslicer', 'bambustudio', 'bambustudioopen', 'orcaslicer', 'cura',
    'crealityprintlink', 'elegooslicer', 'anycubicslicer',
  ]);

  // ---- Converting a link -------------------------------------------------
  // The https address in `value`, or null. A raw address keeps its "&"; an encoded
  // one ends at the next "&", where the link's other parameters start.
  function modelUrl(value) {
    // Parsing "bambustudio://https://..." as a URL drops the second colon.
    const raw = /^https:?\/\//i;
    let url;
    if (raw.test(value)) {
      url = value.replace(raw, 'https://');
    } else {
      try { url = decodeURIComponent(value.split('&')[0]); } catch { return null; }
    }
    return /^https:\/\//i.test(url) && URL.canParse(url) ? url : null;
  }

  // The Snapmaker Orca link for another slicer's link, or null for anything else.
  function convert(link) {
    const [, scheme, rest] = String(link).replace(/[\t\r\n]/g, '').trim().match(/^([a-z]+):\/\/(.+)$/i) ?? [];
    if (!scheme || !SLICERS.has(scheme.toLowerCase())) return null;
    const query = rest.match(/^open\/?\?(.*)$/i)?.[1];
    // scheme://open?file=<url>, or scheme://<url>
    const value = query === undefined ? rest : query.match(/(?:^|&)file=(.*)$/)?.[1];
    const url = value && modelUrl(value);
    return url ? `snapmaker-orca://open?file=${encodeURIComponent(url)}` : null;
  }

  // sites.js sets this from the add-on's settings.
  const isOff = () => document.documentElement?.dataset.ohsnapRedirect === 'off';
  const caught = (link) => (isOff() ? null : convert(link));

  const dispatchEvent = EventTarget.prototype.dispatchEvent;
  function follow(link) {
    const offer = new CustomEvent('ohsnap-link', { detail: link, cancelable: true });
    if (dispatchEvent.call(document, offer)) location.href = link;
  }

  // ---- Clicks on links ---------------------------------------------------
  function onClick(event) {
    // Browsers follow links for mouse events only, not for a plain Event('click').
    if (event.defaultPrevented || event.button === undefined) return;
    const a = event.composedPath().find((node) => node.localName === 'a' && node.hasAttribute('href'));
    const href = a?.getAttribute('href');
    const link = a && caught(href);
    if (!link) return;
    event.stopImmediatePropagation();
    if (event.cancelable) {
      event.preventDefault();
    } else {
      // Scripts can send clicks that can't be cancelled: take the address away until it is over.
      a.removeAttribute('href');
      queueMicrotask(() => { if (!a.hasAttribute('href')) a.setAttribute('href', href); });
    }
    follow(link);
  }
  window.addEventListener('click', onClick, true);

  // ---- Functions that open links -----------------------------------------
  // A proxy keeps the original's name, length and behaviour. `around` gets a
  // function that makes the original call, then `this` and the arguments.
  const wrap = (original, around) => new Proxy(original, {
    apply: (target, self, args) => around(() => Reflect.apply(target, self, args), self, args),
  });

  // A script's click on a link outside the document, or in a shadow root, may never
  // reach the window. Listen at the top of the link's own tree for that one click.
  function clickOn(node, call) {
    const top = node instanceof Element ? node.getRootNode() : null;
    if (!top || top === node.ownerDocument) return call();
    top.addEventListener('click', onClick, true);
    try { return call(); } finally { top.removeEventListener('click', onClick, true); }
  }

  HTMLElement.prototype.click = wrap(HTMLElement.prototype.click, (call, self) => clickOn(self, call));

  EventTarget.prototype.dispatchEvent = wrap(dispatchEvent, (call, self, [event]) => (
    event?.type === 'click' ? clickOn(self, call) : call()
  ));

  window.open = wrap(window.open, (call, self, [url]) => {
    const link = caught(url);
    if (!link) return call();
    follow(link);
    return null;
  });

  // Pages also open app links by pointing a hidden frame at them.
  function setFrameSource(value, call) {
    const link = caught(value);
    if (!link) return call();
    follow(link);
    return undefined;
  }

  const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
  Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
    ...src,
    set: wrap(src.set, (call, self, [value]) => setFrameSource(value, call)),
  });

  Element.prototype.setAttribute = wrap(Element.prototype.setAttribute, (call, self, args) => (
    args.length > 1 && self?.localName === 'iframe' && String(args[0]).toLowerCase() === 'src'
      ? setFrameSource(args[1], call)
      : call()
  ));

  window.navigation?.addEventListener('navigate', (event) => {
    const link = event.cancelable && caught(event.destination.url);
    if (!link) return;
    event.preventDefault();
    follow(link);
  });
})();
