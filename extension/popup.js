// The settings. The sites pick up changes straight away through storage.onChanged.
const DEFAULTS = { redirect: true, modelOnly: true };
const MAKERWORLD_FILES = { origins: ['https://makerworld.bblmw.com/*'] };
const find = (id) => document.getElementById(id);

async function showSettings() {
  const saved = await browser.storage.sync.get(DEFAULTS);
  for (const key of Object.keys(DEFAULTS)) find(key).checked = saved[key];
}

async function showAccess() {
  find('access').hidden = await browser.permissions.contains(MAKERWORLD_FILES);
}

for (const key of Object.keys(DEFAULTS)) {
  find(key).addEventListener('change', (event) => browser.storage.sync.set({ [key]: event.target.checked }));
}

// Firefox only shows its question if we ask straight from the click.
find('allow').addEventListener('click', () => {
  browser.permissions.request(MAKERWORLD_FILES).then(showAccess, showAccess);
});
browser.permissions.onAdded.addListener(showAccess);
browser.permissions.onRemoved.addListener(showAccess);

showSettings();
showAccess();
