import { inflate } from 'pako';

const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const statusEl = document.getElementById('status');
const resultsEl = document.getElementById('results');
const resultsMeta = document.getElementById('results-meta');
const resultsList = document.getElementById('results-list');

function showStatus(message, type = 'info') {
  statusEl.hidden = false;
  statusEl.textContent = message;
  statusEl.className = `status status--${type}`;
}

function hideStatus() {
  statusEl.hidden = true;
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / 1024 ** i;
  return `${value.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function pathToString(path) {
  if (typeof path === 'string') return path;
  if (Array.isArray(path)) return path.join('/');
  return String(path ?? '');
}

function readSize(node) {
  const candidates = ['amount', 'size', 'bytes', 'value'];
  for (const key of candidates) {
    const n = node[key];
    if (typeof n === 'number' && Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Walk the full JSON tree and collect entries whose path contains "explicit".
 */
function collectExplicitNodes(value, found = []) {
  if (value === null || value === undefined) return found;

  if (Array.isArray(value)) {
    for (const item of value) collectExplicitNodes(item, found);
    return found;
  }

  if (typeof value !== 'object') return found;

  const pathStr = pathToString(value.path);
  const size = readSize(value);

  if (pathStr.includes('explicit') && size !== null && size >= 0) {
    found.push({ path: pathStr, bytes: size });
  }

  for (const key of Object.keys(value)) {
    collectExplicitNodes(value[key], found);
  }

  return found;
}

function topExplicitPaths(data, limit = 10) {
  const entries = collectExplicitNodes(data);
  const deduped = new Map();

  for (const entry of entries) {
    const existing = deduped.get(entry.path);
    if (existing === undefined || entry.bytes > existing) {
      deduped.set(entry.path, entry.bytes);
    }
  }

  return [...deduped.entries()]
    .map(([path, bytes]) => ({ path, bytes }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, limit);
}

function renderResults(entries, fileName) {
  resultsEl.hidden = false;
  resultsList.replaceChildren();

  if (entries.length === 0) {
    resultsMeta.textContent = `Parsed ${fileName}, but no paths containing "explicit" were found.`;
    return;
  }

  const maxBytes = entries[0].bytes;
  resultsMeta.textContent = `Showing ${entries.length} largest explicit paths from ${fileName}.`;

  entries.forEach((entry, index) => {
    const li = document.createElement('li');
    li.className = 'result-item';

    const pathEl = document.createElement('p');
    pathEl.className = 'result-item__path';
    pathEl.textContent = entry.path;

    const rankEl = document.createElement('span');
    rankEl.className = 'result-item__rank';
    rankEl.textContent = `#${index + 1}`;

    const sizeEl = document.createElement('span');
    sizeEl.className = 'result-item__size';
    sizeEl.textContent = formatBytes(entry.bytes);

    const barWrap = document.createElement("div");
    barWrap.className = 'result-item__bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'result-item__bar';
    bar.style.width = `${maxBytes > 0 ? (entry.bytes / maxBytes) * 100 : 0}%`;
    barWrap.append(bar);

    li.append(pathEl, rankEl, sizeEl, barWrap);
    resultsList.append(li);
  });
}

async function processFile(file) {
  if (!file) return;

  const name = file.name.toLowerCase();
  if (!name.endsWith('.gz') && !name.endsWith('.json')) {
    showStatus('Please drop a .json.gz memory report from Firefox about:memory.', 'error');
    return;
  }

  showStatus(`Reading ${file.name}…`, 'info');
  resultsEl.hidden = true;

  try {
    const buffer = await file.arrayBuffer();
    showStatus('Decompressing…', 'info');

    const decompressed = inflate(new Uint8Array(buffer), { to: 'string' });
    showStatus('Parsing JSON…', 'info');

    const data = JSON.parse(decompressed);
    const top = topExplicitPaths(data);

    hideStatus();
    renderResults(top, file.name);
  } catch (err) {
    console.error(err);
    showStatus(
      `Failed to process file: ${err instanceof Error ? err.message : String(err)}`,
      'error'
    );
    resultsEl.hidden = true;
  }
}

function preventDefaults(event) {
  event.preventDefault();
  event.stopPropagation();
}

['dragenter', 'dragover', 'dragleave', 'drop'].forEach((eventName) => {
  dropZone.addEventListener(eventName, preventDefaults);
  document.body.addEventListener(eventName, preventDefaults);
});

['dragenter', 'dragover'].forEach((eventName) => {
  dropZone.addEventListener(eventName, () => dropZone.classList.add('drop-zone--active'));
});

['dragleave', 'drop'].forEach((eventName) => {
  dropZone.addEventListener(eventName, () => dropZone.classList.remove('drop-zone--active'));
});

dropZone.addEventListener('drop', (event) => {
  const file = event.dataTransfer?.files?.[0];
  processFile(file);
});

dropZone.addEventListener('click', (event) => {
  if (event.target.closest('label')) return;
  fileInput.click();
});

dropZone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', () => {
  processFile(fileInput.files?.[0]);
  fileInput.value = '';
});
