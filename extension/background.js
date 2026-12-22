// Fetches for sites.js, which can't read other sites itself. Every message gets a
// plain object back. Runs after model.js, which provides Model.
const THINGIVERSE = ['https://api.thingiverse.com', 'https://cdn.thingiverse.com'];
const MAKERWORLD = 'https://makerworld.bblmw.com';

function allowed(address, origins) {
  const url = new URL(address);
  if (!origins.includes(url.origin)) throw new Error('that address is not allowed');
  return url.href;
}

const requests = {
  // The final address behind a download link. Orca names the file after the address
  // it is given, so it needs the one that ends in the real file name.
  async resolve(address) {
    const url = allowed(address, THINGIVERSE);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(new Error('no answer after 30 seconds')), 30000);
    try {
      const response = await fetch(url, { signal: stop.signal });
      if (!response.url.startsWith('https:')) throw new Error('the link is not secure');
      return { ok: response.ok, status: response.status, url: response.url };
    } finally {
      clearTimeout(timer);
      stop.abort(); // the address is all we need, so don't download the file
    }
  },

  // The model without the Bambu Studio settings.
  async model(address) {
    const url = allowed(address, [MAKERWORLD]);
    // Firefox keeps the access from the first install when an update adds a site.
    if (!(await browser.permissions.contains({ origins: [`${MAKERWORLD}/*`] }))) return { ok: false, noAccess: true };
    const response = await fetch(url);
    if (!response.ok) throw new Error(`MakerWorld answered ${response.status}`);
    const { blob, ext, title, plates } = await Model.clean(await response.arrayBuffer());
    return { ok: true, data: await blob.arrayBuffer(), mime: blob.type, ext, title, plates };
  },
};

browser.runtime.onMessage.addListener(async (message) => {
  try {
    if (!Object.hasOwn(requests, message?.type)) throw new Error('unknown request');
    return await requests[message.type](message.url);
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
});
