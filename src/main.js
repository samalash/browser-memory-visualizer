import { inflate } from 'pako';
import { buildGroupedReport, MAX_CHILDREN_PER_GROUP } from './memory.js';
import { formatBytes } from './format.js';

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

function createBar(widthPercent) {
  const wrap = document.createElement('div');
  wrap.className = 'bar-wrap';
  const bar = document.createElement("div");
  bar.className = 'bar';
  bar.style.width = `${widthPercent}%`;
  wrap.append(bar);
  return wrap;
}

function renderGroupChildren(group, maxGroupBytes) {
  const list = document.createElement('ol');
  list.className = 'group__paths';

  const visible = group.children.slice(0, MAX_CHILDREN_PER_GROUP);
  const hiddenCount = group.totalChildCount - visible.length;

  for (const child of visible) {
    const li = document.createElement('li');
    li.className = 'group-path';

    const pathEl = document.createElement('span');
    pathEl.className = 'group-path__raw';
    pathEl.textContent = child.path;

    const sizeEl = document.createElement('span');
    sizeEl.className = 'group-path__size';
    sizeEl.textContent = formatBytes(child.bytes);

    const bar = createBar(
      maxGroupBytes > 0 ? (child.bytes / maxGroupBytes) * 100 : 0
    );
    bar.classList.add('bar-wrap--compact');

    li.append(pathEl, sizeEl, bar);
    list.append(li);
  }

  const fragment = document.createDocumentFragment();
  fragment.append(list);

  if (hiddenCount > 0) {
    const note = document.createElement('p');
    note.className = 'group__more';
    note.textContent = `+ ${hiddenCount} more path${hiddenCount === 1 ? '' : 's'} not shown`;
    fragment.append(note);
  }

  return fragment;
}

function renderResults(groups, fileName) {
  resultsEl.hidden = false;
  resultsList.replaceChildren();

  if (groups.length === 0) {
    resultsMeta.textContent = `Parsed ${fileName}, but no entries in the explicit/ tree were found.`;
    return;
  }

  const maxGroupBytes = groups[0].totalBytes;
  const totalExplicit = groups.reduce((sum, g) => sum + g.totalBytes, 0);
  const totalPaths = groups.reduce((sum, g) => sum + g.totalChildCount, 0);

  resultsMeta.textContent = `${groups.length} groups · ${formatBytes(totalExplicit)} explicit · ${totalPaths.toLocaleString()} paths from ${fileName}`;

  for (const group of groups) {
    const details = document.createElement('details');
    details.className = `group group--${group.category}`;

    const summary = document.createElement('summary');
    summary.className = 'group__summary';

    const nameEl = document.createElement('span');
    nameEl.className = 'group__name';
    nameEl.textContent = group.displayName;

    const sizeEl = document.createElement('span');
    sizeEl.className = 'group__size';
    sizeEl.textContent = formatBytes(group.totalBytes);

    const bar = createBar(
      maxGroupBytes > 0 ? (group.totalBytes / maxGroupBytes) * 100 : 0
    );
    bar.classList.add('group__bar');

    summary.append(nameEl, sizeEl, bar);
    details.append(summary);

    if (group.fullUrl) {
      const urlEl = document.createElement('p');
      urlEl.className = 'group__full-url';
      urlEl.textContent = `Full URL: ${group.fullUrl}`;
      details.append(urlEl);
    }

    details.append(renderGroupChildren(group, group.totalBytes));
    resultsList.append(details);
  }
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
    const bytes = new Uint8Array(buffer);
    const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

    showStatus(isGzip ? 'Decompressing…' : 'Decoding JSON…', 'info');
    const jsonText = isGzip
      ? inflate(bytes, { to: 'string' })
      : new TextDecoder('utf-8').decode(bytes);

    showStatus('Analyzing explicit memory…', 'info');
    const data = JSON.parse(jsonText);
    const groups = buildGroupedReport(data);

    hideStatus();
    renderResults(groups, file.name);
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
