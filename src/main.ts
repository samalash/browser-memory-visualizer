import { formatBytes, formatPercent } from './format';
import { MAX_CHILDREN_PER_GROUP } from './parser/memory';
import type { AnalyzedReport, MemoryGroup } from './parser/types';
import type { ParseWorkerRequest, ParseWorkerResponse } from './worker/parser.worker';

const dropZone = document.getElementById('drop-zone') as HTMLElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const statusEl = document.getElementById('status') as HTMLElement;
const resultsEl = document.getElementById('results') as HTMLElement;
const resultsMeta = document.getElementById('results-meta') as HTMLElement;
const resultsList = document.getElementById('results-list') as HTMLElement;

let activeWorker: Worker | null = null;
let requestSeq = 0;

function showStatus(message: string, type: 'info' | 'error' | 'success' = 'info'): void {
  statusEl.hidden = false;
  statusEl.textContent = message;
  statusEl.className = `status status--${type}`;
}

function hideStatus(): void {
  statusEl.hidden = true;
}

function createBar(widthPercent: number): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'bar-wrap';
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.style.width = `${Math.max(0, Math.min(100, widthPercent))}%`;
  wrap.append(bar);
  return wrap;
}

function renderGroupChildren(group: MemoryGroup, maxBytes: number): DocumentFragment {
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

    const bar = createBar(maxBytes > 0 ? (child.bytes / maxBytes) * 100 : 0);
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

function renderResults(report: AnalyzedReport): void {
  resultsEl.hidden = false;
  resultsList.replaceChildren();

  if (report.groups.length === 0) {
    resultsMeta.textContent = `Parsed ${report.fileName}, but no entries in the explicit/ tree were found.`;
    return;
  }

  const maxGroupBytes = report.groups[0].totalBytes;
  const residentNote =
    report.totalResidentBytes > 0 ? ` · ${formatBytes(report.totalResidentBytes)} resident` : '';
  const unclassifiedNote =
    report.totalHeapUnclassifiedBytes > 0
      ? ` · ${formatBytes(report.totalHeapUnclassifiedBytes)} unclassified`
      : '';

  resultsMeta.textContent =
    `${report.groups.length} groups across ${report.processCount} processes · ` +
    `${formatBytes(report.totalExplicitBytes)} explicit${residentNote}${unclassifiedNote} · ` +
    `${report.totalPathCount.toLocaleString()} paths from ${report.fileName}`;

  for (const group of report.groups) {
    const details = document.createElement('details');
    details.className = `group group--${group.category}`;

    const summary = document.createElement('summary');
    summary.className = 'group__summary';

    const nameEl = document.createElement('span');
    nameEl.className = 'group__name';
    nameEl.textContent = group.displayName;

    const sizeEl = document.createElement('span');
    sizeEl.className = 'group__size';
    sizeEl.textContent = `${formatBytes(group.totalBytes)} (${formatPercent(
      group.totalBytes,
      report.totalExplicitBytes
    )})`;

    const bar = createBar(maxGroupBytes > 0 ? (group.totalBytes / maxGroupBytes) * 100 : 0);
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

function runWorkerParse(fileName: string, buffer: ArrayBuffer): Promise<AnalyzedReport> {
  if (activeWorker) {
    activeWorker.terminate();
  }
  const worker = new Worker(new URL('./worker/parser.worker.ts', import.meta.url), {
    type: 'module',
  });
  activeWorker = worker;
  const requestId = ++requestSeq;

  return new Promise((resolve, reject) => {
    worker.addEventListener('message', (event: MessageEvent<ParseWorkerResponse>) => {
      const msg = event.data;
      if (!msg || msg.id !== requestId) return;

      if (msg.type === 'progress') {
        showStatus(msg.stage, 'info');
      } else if (msg.type === 'result') {
        resolve(msg.report);
      } else if (msg.type === 'error') {
        reject(new Error(msg.message));
      }
    });

    worker.addEventListener('error', (event) => {
      reject(new Error(event.message || 'Worker failed while parsing memory report.'));
    });

    const request: ParseWorkerRequest = {
      type: 'parse',
      id: requestId,
      fileName,
      buffer,
    };
    worker.postMessage(request, [buffer]);
  });
}

async function processFile(file: File | undefined): Promise<void> {
  if (!file) return;

  const name = file.name.toLowerCase();
  if (!name.endsWith('.gz') && !name.endsWith('.json')) {
    showStatus('Please drop a .json.gz or .json memory report from Firefox about:memory.', 'error');
    return;
  }

  showStatus(`Reading ${file.name}…`, 'info');
  resultsEl.hidden = true;

  try {
    const buffer = await file.arrayBuffer();
    const report = await runWorkerParse(file.name, buffer);
    hideStatus();
    renderResults(report);
  } catch (err) {
    console.error(err);
    showStatus(
      `Failed to process file: ${err instanceof Error ? err.message : String(err)}`,
      'error'
    );
    resultsEl.hidden = true;
  }
}

function preventDefaults(event: Event): void {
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
  void processFile(file);
});

dropZone.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.closest('label')) return;
  fileInput.click();
});

dropZone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', () => {
  void processFile(fileInput.files?.[0]);
  fileInput.value = '';
});
