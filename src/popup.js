// Shows the placeholder -> original mapping of the active tab. Values are
// written with textContent only, never as HTML.
const api = globalThis.browser ?? globalThis.chrome;
const status = document.getElementById('status');
const table = document.getElementById('mappings');
const clearButton = document.getElementById('clear');

async function render() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  let entries;
  try {
    entries = await api.tabs.sendMessage(tab.id, { type: 'get-mapping' });
  } catch {
    status.textContent = 'Harpo is not running on this page. Use the masked-paste shortcut to start it here.';
    return;
  }
  const rows = entries.map(({ placeholder, value }) => {
    const row = document.createElement('tr');
    for (const text of [placeholder, value]) {
      const cell = row.insertCell();
      cell.textContent = text;
      cell.title = text;
    }
    return row;
  });
  table.tBodies[0].replaceChildren(...rows);
  table.hidden = clearButton.hidden = entries.length === 0;
  status.textContent = entries.length ? '' : 'Nothing has been masked in this tab yet.';
  clearButton.onclick = async () => {
    await api.tabs.sendMessage(tab.id, { type: 'clear-mapping' });
    render();
  };
}

document.getElementById('options').addEventListener('click', () => api.runtime.openOptionsPage());
render();
