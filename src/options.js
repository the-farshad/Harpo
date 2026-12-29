// Edits the custom term list. Terms are kept in storage.local (this device
// only), not storage.sync, because they are often confidential names.
const api = globalThis.browser ?? globalThis.chrome;
const terms = document.getElementById('terms');
const status = document.getElementById('status');

api.storage.local.get({ customTerms: [] }).then((items) => {
  terms.value = items.customTerms.join('\n');
});

document.getElementById('save').addEventListener('click', async () => {
  const customTerms = [...new Set(terms.value.split('\n').map((term) => term.trim()).filter(Boolean))];
  await api.storage.local.set({ customTerms });
  terms.value = customTerms.join('\n');
  status.textContent = 'Saved.';
});
