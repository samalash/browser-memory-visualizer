import { formatBytes, formatPercent, formatSignedBytes } from './format';
import { diffReports, type DiffItem, type DiffReport } from './parser/diff';
import {
  ALL_SUBSYSTEMS,
  MAX_CHILDREN_PER_GROUP,
  SUBSYSTEM_LABELS,
  analyzeMemoryReport,
} from './parser/memory';
import type { AnalyzedReport, GroupCategory, MemoryGroup } from './parser/types';
import { DEMO_MEMORY_REPORT } from './sample/demo-report';
import {
  loadExtensionAliases,
  resolveGroupDisplayName,
  saveExtensionAlias,
  type AliasMap,
} from './ui/aliases';
import { MemoryTreemap, type TreemapItem } from './ui/treemap';
import type { ParseWorkerRequest, ParseWorkerResponse } from './worker/parser.worker';

type FilterCategory = 'all' | GroupCategory;
type SortMode = 'size' | 'name' | 'paths';

const dropZone = document.getElementById('drop-zone') as HTMLElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const compareInput = document.getElementById('compare-input') as HTMLInputElement;
const sampleBtn = document.getElementById('sample-btn') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLElement;
const dashboardEl = document.getElementById('dashboard') as HTMLElement;
const toolbarFilenameEl = document.getElementById('toolbar-filename') as HTMLElement;
const diffBadgeEl = document.getElementById('diff-badge') as HTMLElement;
const summaryPillsEl = document.getElementById('summary-pills') as HTMLElement;
const loadAnotherBtn = document.getElementById('load-another-btn') as HTMLButtonElement;
const compareBtn = document.getElementById('compare-btn') as HTMLButtonElement;
const exitDiffBtn = document.getElementById('exit-diff-btn') as HTMLButtonElement;
const anomaliesEl = document.getElementById('anomalies') as HTMLElement;
const treemapBreadcrumbsEl = document.getElementById('treemap-breadcrumbs') as HTMLElement;
const treemapContainerEl = document.getElementById('treemap-container') as HTMLElement;
const treemapTooltipEl = document.getElementById('treemap-tooltip') as HTMLElement;
const categoryFiltersEl = document.getElementById('category-filters') as HTMLElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const sortSelect = document.getElementById('sort-select') as HTMLSelectElement;
const resultsMetaEl = document.getElementById('results-meta') as HTMLElement;
const resultsListEl = document.getElementById('results-list') as HTMLElement;

let activeReport: AnalyzedReport | null = null;
let diffReport: DiffReport | null = null;
let activeCategory: FilterCategory = 'all';
let searchQuery = '';
let sortMode: SortMode = 'size';
let aliasMap: AliasMap = loadExtensionAliases();
const expandedAllPaths = new Set<string>();
const groupElementById = new Map<string, HTMLDetailsElement>();

let activeWorker: Worker | null = null;
let requestSeq = 0;

const treemap = new MemoryTreemap({
  container: treemapContainerEl,
  breadcrumbEl: treemapBreadcrumbsEl,
  tooltipEl: treemapTooltipEl,
  onSelectGroup: (groupId) => {
    const card = groupElementById.get(groupId);
    if (!card) return;
    card.open = true;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    card.classList.add('group--highlighted');
    window.setTimeout(() => card.classList.remove('group--highlighted'), 1400);
  },
});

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

function createMetricPill(
  label: string,
  value: string,
  tone: 'neutral' | 'positive' | 'negative' = 'neutral'
): HTMLSpanElement {
  const pill = document.createElement('span');
  pill.className = `metric-pill${tone !== 'neutral' ? ` metric-pill--${tone}` : ''}`;
  const strong = document.createElement('strong');
  strong.textContent = value;
  pill.append(`${label} `, strong);
  return pill;
}

function renderToolbar(): void {
  if (!activeReport) return;

  summaryPillsEl.replaceChildren();

  if (diffReport) {
    toolbarFilenameEl.textContent = `${diffReport.baselineFileName} → ${diffReport.currentFileName}`;
    diffBadgeEl.hidden = false;
    exitDiffBtn.hidden = false;

    const netTone =
      diffReport.totalDeltaBytes > 0
        ? 'positive'
        : diffReport.totalDeltaBytes < 0
          ? 'negative'
          : 'neutral';

    summaryPillsEl.append(
      createMetricPill('Net Delta', formatSignedBytes(diffReport.totalDeltaBytes), netTone),
      createMetricPill('Grown', `+${formatBytes(diffReport.grownBytes)}`, 'positive'),
      createMetricPill('Freed', `-${formatBytes(diffReport.shrunkBytes)}`, 'negative'),
      createMetricPill('Current Explicit', formatBytes(diffReport.currentTotalBytes))
    );
    return;
  }

  toolbarFilenameEl.textContent = activeReport.fileName;
  diffBadgeEl.hidden = true;
  exitDiffBtn.hidden = true;

  summaryPillsEl.append(
    createMetricPill('Explicit', formatBytes(activeReport.totalExplicitBytes)),
    createMetricPill('Processes', String(activeReport.processCount)),
    createMetricPill('Groups', String(activeReport.groups.length))
  );

  if (activeReport.totalResidentBytes > 0) {
    summaryPillsEl.append(
      createMetricPill('Resident', formatBytes(activeReport.totalResidentBytes))
    );
  }

  if (activeReport.totalHeapUnclassifiedBytes > 0) {
    summaryPillsEl.append(
      createMetricPill(
        'Unclassified',
        `${formatBytes(activeReport.totalHeapUnclassifiedBytes)} (${formatPercent(
          activeReport.totalHeapUnclassifiedBytes,
          activeReport.totalExplicitBytes
        )})`
      )
    );
  }
}

function renderAnomalies(): void {
  if (!activeReport || diffReport || activeReport.anomalies.length === 0) {
    anomaliesEl.hidden = true;
    anomaliesEl.replaceChildren();
    return;
  }

  anomaliesEl.hidden = false;
  anomaliesEl.replaceChildren();

  for (const anomaly of activeReport.anomalies) {
    const card = document.createElement('div');
    card.className = 'anomaly-card';

    const body = document.createElement('div');
    body.className = 'anomaly-card__body';

    const title = document.createElement('p');
    title.className = 'anomaly-card__title';
    title.textContent = `⚠ ${anomaly.title}`;

    const detail = document.createElement('p');
    detail.className = 'anomaly-card__detail';
    detail.textContent = anomaly.detail;

    body.append(title, detail);

    const size = document.createElement('span');
    size.className = 'anomaly-card__size';
    size.textContent = formatBytes(anomaly.bytes);

    card.append(body, size);
    anomaliesEl.append(card);
  }
}

function getGroupTitle(group: MemoryGroup): string {
  return resolveGroupDisplayName(group, aliasMap);
}

function matchesSearch(group: MemoryGroup, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (getGroupTitle(group).toLowerCase().includes(q)) return true;
  if (group.displayName.toLowerCase().includes(q)) return true;
  if (group.fullUrl?.toLowerCase().includes(q)) return true;
  if (group.processNames.some((p) => p.toLowerCase().includes(q))) return true;
  return group.children.some((c) => c.path.toLowerCase().includes(q));
}

function renderCategoryFilters(): void {
  if (!activeReport) return;

  categoryFiltersEl.replaceChildren();
  const categories: { id: FilterCategory; label: string; bytes: number }[] = [
    { id: 'all', label: 'All', bytes: activeReport.totalExplicitBytes },
    { id: 'tab', label: 'Tabs', bytes: activeReport.categoryTotals.tab },
    { id: 'extension', label: 'Extensions', bytes: activeReport.categoryTotals.extension },
    { id: 'leak', label: 'Leaks', bytes: activeReport.categoryTotals.leak },
    { id: 'system', label: 'System', bytes: activeReport.categoryTotals.system },
  ];

  for (const cat of categories) {
    if (cat.id === 'leak' && cat.bytes === 0) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill${activeCategory === cat.id ? ' filter-pill--active' : ''}`;
    btn.textContent = `${cat.label} (${formatBytes(cat.bytes)})`;
    btn.addEventListener('click', () => {
      activeCategory = cat.id;
      renderCategoryFilters();
      renderMainViews();
    });
    categoryFiltersEl.append(btn);
  }
}

function renderSubsystemChips(group: MemoryGroup): HTMLDivElement | null {
  const entries = ALL_SUBSYSTEMS.map((id) => ({
    id,
    label: SUBSYSTEM_LABELS[id],
    bytes: group.subsystemTotals[id],
  }))
    .filter((item) => item.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);

  if (entries.length === 0) return null;

  const strip = document.createElement('div');
  strip.className = 'subsystem-strip';

  for (const item of entries) {
    const chip = document.createElement('span');
    chip.className = 'subsystem-chip';
    const val = document.createElement('strong');
    val.textContent = formatBytes(item.bytes);
    chip.append(`${item.label}: `, val);
    strip.append(chip);
  }

  return strip;
}

function renderGroupChildren(group: MemoryGroup, groupId: string): DocumentFragment {
  const list = document.createElement('ol');
  list.className = 'group__paths';

  const showAll = expandedAllPaths.has(groupId);
  const visible = showAll ? group.children : group.children.slice(0, MAX_CHILDREN_PER_GROUP);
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

    const bar = createBar(group.totalBytes > 0 ? (child.bytes / group.totalBytes) * 100 : 0);
    bar.classList.add('bar-wrap--compact');

    li.append(pathEl, sizeEl, bar);
    list.append(li);
  }

  const fragment = document.createDocumentFragment();
  fragment.append(list);

  if (group.totalChildCount > MAX_CHILDREN_PER_GROUP) {
    const wrap = document.createElement('div');
    wrap.className = 'group__more-wrap';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn--ghost btn--xs';
    toggleBtn.textContent = showAll
      ? 'Show top 15 paths'
      : `Show all ${group.totalChildCount} paths (+${hiddenCount} hidden)`;
    toggleBtn.addEventListener('click', () => {
      if (expandedAllPaths.has(groupId)) {
        expandedAllPaths.delete(groupId);
      } else {
        expandedAllPaths.add(groupId);
      }
      renderMainViews();
    });
    wrap.append(toggleBtn);
    fragment.append(wrap);
  }

  return fragment;
}

function createGroupCard(
  group: MemoryGroup,
  maxBytes: number,
  totalExplicitBytes: number,
  diffItem?: DiffItem
): HTMLDetailsElement {
  const cardId = diffItem ? diffItem.key : group.id;
  const details = document.createElement('details');
  details.className = `group group--${group.category}`;
  groupElementById.set(cardId, details);

  const summary = document.createElement('summary');
  summary.className = 'group__summary';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'group__title-wrap';

  const nameEl = document.createElement('span');
  nameEl.className = 'group__name';
  nameEl.textContent = getGroupTitle(group);
  titleWrap.append(nameEl);

  if (diffItem && (diffItem.status === 'new' || diffItem.status === 'closed')) {
    const statusBadge = document.createElement('span');
    statusBadge.className = `group__badge group__badge--${diffItem.status}`;
    statusBadge.textContent = diffItem.status === 'new' ? 'NEW' : 'CLOSED';
    titleWrap.append(statusBadge);
  }

  if (group.processNames.length > 0 && group.category !== 'system') {
    const procBadge = document.createElement('span');
    procBadge.className = 'group__badge';
    procBadge.textContent =
      group.processNames.length === 1
        ? group.processNames[0]
        : `${group.processNames.length} processes`;
    titleWrap.append(procBadge);
  }

  const sizeEl = document.createElement('span');
  if (diffItem) {
    const toneClass =
      diffItem.deltaBytes > 0
        ? ' group__size--grown'
        : diffItem.deltaBytes < 0
          ? ' group__size--shrunk'
          : '';
    sizeEl.className = `group__size${toneClass}`;
    sizeEl.textContent = `${formatSignedBytes(diffItem.deltaBytes)} (${formatBytes(
      diffItem.baselineBytes
    )} → ${formatBytes(diffItem.currentBytes)})`;
  } else {
    sizeEl.className = 'group__size';
    sizeEl.textContent = `${formatBytes(group.totalBytes)} (${formatPercent(
      group.totalBytes,
      totalExplicitBytes
    )})`;
  }

  const barRatio = diffItem
    ? maxBytes > 0
      ? (Math.abs(diffItem.deltaBytes) / maxBytes) * 100
      : 0
    : maxBytes > 0
      ? (group.totalBytes / maxBytes) * 100
      : 0;
  const bar = createBar(barRatio);
  bar.classList.add('group__bar');

  summary.append(titleWrap, sizeEl, bar);
  details.append(summary);

  // Top action / URL bar inside expanded card
  const detailsBar = document.createElement('div');
  detailsBar.className = 'group__details-bar';

  if (group.fullUrl) {
    const urlEl = document.createElement('p');
    urlEl.className = 'group__full-url';
    urlEl.textContent = `Full URL: ${group.fullUrl}`;
    detailsBar.append(urlEl);
  } else if (group.extensionUuid) {
    const uuidNote = document.createElement('p');
    uuidNote.className = 'group__full-url';
    uuidNote.textContent = `Internal UUID: ${group.extensionUuid}`;
    detailsBar.append(uuidNote);
  } else {
    const spacer = document.createElement('span');
    spacer.className = 'group__full-url';
    spacer.textContent = `${group.totalChildCount} explicit memory path${
      group.totalChildCount === 1 ? '' : 's'
    }`;
    detailsBar.append(spacer);
  }

  const actions = document.createElement('div');
  actions.className = 'group__actions';

  if (group.extensionUuid) {
    const uuid = group.extensionUuid;
    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'btn btn--ghost btn--xs';
    renameBtn.textContent = aliasMap[uuid] ? 'Edit alias' : 'Label extension';

    renameBtn.addEventListener('click', () => {
      const editor = document.createElement('span');
      editor.className = 'alias-editor';

      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = 'e.g. uBlock Origin';
      input.value = aliasMap[uuid] ?? '';

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn--primary btn--xs';
      saveBtn.textContent = 'Save';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn--ghost btn--xs';
      cancelBtn.textContent = 'Cancel';

      const commit = () => {
        aliasMap = saveExtensionAlias(uuid, input.value);
        renderMainViews();
      };

      saveBtn.addEventListener('click', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') editor.replaceWith(renameBtn);
      });
      cancelBtn.addEventListener('click', () => editor.replaceWith(renameBtn));

      editor.append(input, saveBtn, cancelBtn);
      renameBtn.replaceWith(editor);
      input.focus();
      input.select();
    });

    actions.append(renameBtn);
  }

  if (!diffItem || diffItem.deltaBytes > 0) {
    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'btn btn--ghost btn--xs';
    zoomBtn.textContent = 'Zoom in Treemap';
    zoomBtn.addEventListener('click', () => {
      treemap.zoomToGroup(cardId);
      treemapContainerEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    actions.append(zoomBtn);
  }

  detailsBar.append(actions);
  details.append(detailsBar);

  const subChips = renderSubsystemChips(group);
  if (subChips) details.append(subChips);

  details.append(renderGroupChildren(group, cardId));
  return details;
}

function renderMainViews(): void {
  if (!activeReport) return;

  groupElementById.clear();
  resultsListEl.replaceChildren();

  const q = searchQuery.trim();

  if (diffReport) {
    const filtered = diffReport.items.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      const refGroup = item.currentGroup ?? item.baselineGroup!;
      return matchesSearch(refGroup, q);
    });

    if (sortMode === 'name') {
      filtered.sort((a, b) =>
        getGroupTitle(a.currentGroup ?? a.baselineGroup!).localeCompare(
          getGroupTitle(b.currentGroup ?? b.baselineGroup!)
        )
      );
    } else if (sortMode === 'paths') {
      filtered.sort(
        (a, b) =>
          (b.currentGroup ?? b.baselineGroup!).totalChildCount -
          (a.currentGroup ?? a.baselineGroup!).totalChildCount
      );
    } else {
      filtered.sort((a, b) => b.deltaBytes - a.deltaBytes);
    }

    const treemapItems: TreemapItem[] = filtered
      .filter((item) => item.deltaBytes > 0)
      .map((item) => {
        const ref = item.currentGroup ?? item.baselineGroup!;
        return {
          id: item.key,
          label: getGroupTitle(ref),
          bytes: item.deltaBytes,
          deltaBytes: item.deltaBytes,
          category: item.category,
          group: ref,
        };
      });

    treemap.setData(treemapItems);

    const maxAbsDelta = filtered.reduce((m, i) => Math.max(m, Math.abs(i.deltaBytes)), 0);
    resultsMetaEl.textContent = `Showing ${filtered.length} diff groups (sorted by ${sortMode})`;

    for (const item of filtered) {
      const refGroup = item.currentGroup ?? item.baselineGroup!;
      resultsListEl.append(
        createGroupCard(refGroup, maxAbsDelta, diffReport.currentTotalBytes, item)
      );
    }
    return;
  }

  const filtered = activeReport.groups.filter((g) => {
    if (activeCategory !== 'all' && g.category !== activeCategory) return false;
    return matchesSearch(g, q);
  });

  if (sortMode === 'name') {
    filtered.sort((a, b) => getGroupTitle(a).localeCompare(getGroupTitle(b)));
  } else if (sortMode === 'paths') {
    filtered.sort((a, b) => b.totalChildCount - a.totalChildCount);
  } else {
    filtered.sort((a, b) => b.totalBytes - a.totalBytes);
  }

  const treemapItems: TreemapItem[] = filtered.map((group) => ({
    id: group.id,
    label: getGroupTitle(group),
    bytes: group.totalBytes,
    category: group.category,
    group,
  }));

  treemap.setData(treemapItems);

  const visibleBytes = filtered.reduce((sum, g) => sum + g.totalBytes, 0);
  resultsMetaEl.textContent = `Showing ${filtered.length} of ${activeReport.groups.length} groups · ${formatBytes(
    visibleBytes
  )} (${formatPercent(visibleBytes, activeReport.totalExplicitBytes)})`;

  const maxGroupBytes = filtered.reduce((m, g) => Math.max(m, g.totalBytes), 0);
  for (const group of filtered) {
    resultsListEl.append(createGroupCard(group, maxGroupBytes, activeReport.totalExplicitBytes));
  }
}

function showDashboard(report: AnalyzedReport, asCompare = false): void {
  dropZone.hidden = true;
  dashboardEl.hidden = false;

  if (asCompare && activeReport) {
    diffReport = diffReports(activeReport, report);
  } else {
    activeReport = report;
    diffReport = null;
    activeCategory = 'all';
    searchQuery = '';
    searchInput.value = '';
    expandedAllPaths.clear();
  }

  renderToolbar();
  renderAnomalies();
  renderCategoryFilters();
  renderMainViews();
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

async function processFile(file: File | undefined, asCompare = false): Promise<void> {
  if (!file) return;

  const name = file.name.toLowerCase();
  if (!name.endsWith('.gz') && !name.endsWith('.json')) {
    showStatus('Please select a .json.gz or .json memory report from Firefox about:memory.', 'error');
    return;
  }

  showStatus(`Reading ${file.name}…`, 'info');

  try {
    const buffer = await file.arrayBuffer();
    const report = await runWorkerParse(file.name, buffer);
    hideStatus();
    showDashboard(report, asCompare);
  } catch (err) {
    console.error(err);
    showStatus(
      `Failed to process file: ${err instanceof Error ? err.message : String(err)}`,
      'error'
    );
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
  void processFile(file, false);
});

document.body.addEventListener('drop', (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    void processFile(file, false);
  }
});

dropZone.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.closest('label') || target?.closest('button')) return;
  fileInput.click();
});

dropZone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', () => {
  void processFile(fileInput.files?.[0], false);
  fileInput.value = '';
});

compareInput.addEventListener('change', () => {
  void processFile(compareInput.files?.[0], true);
  compareInput.value = '';
});

sampleBtn.addEventListener('click', () => {
  hideStatus();
  const analyzed = analyzeMemoryReport(DEMO_MEMORY_REPORT, 'sample-report.json (synthetic demo)');
  showDashboard(analyzed, false);
});

loadAnotherBtn.addEventListener('click', () => fileInput.click());
compareBtn.addEventListener('click', () => compareInput.click());
exitDiffBtn.addEventListener('click', () => {
  diffReport = null;
  renderToolbar();
  renderAnomalies();
  renderCategoryFilters();
  renderMainViews();
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  renderMainViews();
});

sortSelect.addEventListener('change', () => {
  sortMode = sortSelect.value as SortMode;
  renderMainViews();
});
