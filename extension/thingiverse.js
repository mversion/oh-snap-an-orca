// Runs inside the page on Thingiverse. Thingiverse only gives a thing's file list
// to requests that carry a sign-in token (401 NO_TOKEN_PROVIDED otherwise). The
// page loads that list for itself, so pass the names and IDs on to sites.js as
// they arrive. Tokens and request headers are never read.
(() => {
  const LIST = /^\/(?:api\/)?(?:v2\/)?things\/(\d+)\/files\/?$/;

  function thingId(url) {
    try {
      const u = new URL(url, location.href);
      return /(^|\.)thingiverse\.com$/.test(u.hostname) ? u.pathname.match(LIST)?.[1] : undefined;
    } catch { return undefined; }
  }

  function share(id, list) {
    if (!Array.isArray(list)) return;
    const files = list.map((f) => ({ id: f?.id, name: f?.name }));
    // A string, because Firefox hides page objects from add-on code.
    document.dispatchEvent(new CustomEvent('ohsnap-files', { detail: JSON.stringify({ id, files }) }));
  }

  const realOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const id = thingId(url);
    if (id) {
      this.addEventListener('load', () => {
        if (this.status !== 200) return;
        try { share(id, this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch { /* not a list */ }
      }, { once: true });
    }
    return realOpen.call(this, method, url, ...rest);
  };

  const realFetch = window.fetch;
  window.fetch = function (input, ...rest) {
    const answer = realFetch.call(this, input, ...rest);
    const id = thingId(input instanceof Request ? input.url : input);
    if (id) answer.then((r) => r.ok && r.clone().json().then((list) => share(id, list))).catch(() => {});
    return answer;
  };
})();
