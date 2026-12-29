// Edits Harpo's settings. They are kept in storage.local (this device only),
// not storage.sync, because custom terms are often confidential names.
const api = globalThis.browser ?? globalThis.chrome;
const { DEFAULT_SETTINGS, toMatchPattern } = globalThis.Harpo;
const terms = document.getElementById('terms');
const extraSitesInput = document.getElementById('extra-sites');
const allSitesBox = document.getElementById('all-sites');
const restoreOnCopyBox = document.getElementById('restore-on-copy');
const status = document.getElementById('status');
const categoryBoxes = [...document.querySelectorAll('[data-category]')];

// One checkbox per built-in AI site from manifest.json.
const siteBoxes = api.runtime.getManifest().content_scripts[0].matches.map((pattern) => {
  const label = document.createElement('label');
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.dataset.site = pattern;
  label.append(box, ` ${pattern.split('/')[2].replace(/^\*\./, '')}`);
  document.getElementById('built-in-sites').append(label);
  return box;
});

api.storage.local.get(DEFAULT_SETTINGS).then((settings) => {
  terms.value = settings.customTerms.join('\n');
  for (const box of categoryBoxes) box.checked = settings.categories[box.dataset.category] !== false;
  for (const box of siteBoxes) box.checked = !settings.disabledSites.includes(box.dataset.site);
  extraSitesInput.value = settings.extraSites.map((pattern) => pattern.split('/')[2]).join('\n');
  allSitesBox.checked = settings.allSites;
  restoreOnCopyBox.checked = settings.restoreOnCopy;
});

document.getElementById('save').addEventListener('click', async () => {
  const lines = extraSitesInput.value.split('\n').map((line) => line.trim()).filter(Boolean);
  const invalid = lines.filter((line) => !toMatchPattern(line));
  if (invalid.length) {
    status.textContent = `Not a site name: ${invalid.join(', ')}`;
    return;
  }
  const extraSites = [...new Set(lines.map(toMatchPattern))];
  const allSites = allSitesBox.checked;
  const origins = allSites ? ['*://*/*'] : extraSites;

  // Browsers only show a permission request directly in response to a
  // click, so it has to come before anything else that waits.
  if (origins.length && !(await api.permissions.request({ origins }))) {
    status.textContent = 'Harpo was not allowed on those sites, so nothing was saved.';
    return;
  }

  const customTerms = [...new Set(terms.value.split('\n').map((term) => term.trim()).filter(Boolean))];
  const categories = Object.fromEntries(categoryBoxes.map((box) => [box.dataset.category, box.checked]));
  const disabledSites = siteBoxes.filter((box) => !box.checked).map((box) => box.dataset.site);
  const restoreOnCopy = restoreOnCopyBox.checked;
  await api.storage.local.set({ customTerms, categories, disabledSites, extraSites, allSites, restoreOnCopy });
  terms.value = customTerms.join('\n');
  extraSitesInput.value = extraSites.map((pattern) => pattern.split('/')[2]).join('\n');
  status.textContent = 'Saved.';
});
