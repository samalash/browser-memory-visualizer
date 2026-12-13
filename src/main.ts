import { formatBytes, formatPercent, formatReadablePath, formatSignedBytes } from './format';
import { diffReports, type DiffItem, type DiffReport } from './parser/diff';
import {
  ALL_SUBSYSTEMS,
  MAX_CHILDREN_PER_GROUP,
  SUBSYSTEM_LABELS,
  analyzeMemoryReport,
} from './parser/memory';
import { rollupGroupsBySite } from './parser/rollup';
import { formatAnonymizedDiffSummary, formatAnonymizedSummary } from './parser/summary';
import type {
  AnalyzedReport,
  GroupCategory,
  MemoryGroup,
  ProcessSummary,
  SubsystemId,
} from './parser/types';
import { DEMO_MEMORY_REPORT, DEMO_MEMORY_REPORT_AFTER } from './sample/demo-report';
import {
  loadExtensionAliases,
  resolveGroupDisplayName,
  saveExtensionAlias,
  type AliasMap,
} from './ui/aliases';
import {
  closeLiveTab,
  focusLiveTab,
  hasTabsPermission,
  isExtensionTabControlAvailable,
  matchGroupsToLiveTabs,
  queryLiveTabs,
  requestTabsPermission,
  suspendLiveTab,
  type LiveTabMatch,
} from './ui/live-tabs';
import { MemoryTreemap, SUBSYSTEM_COLORS, type TreemapItem } from './ui/treemap';
import type { ParseWorkerRequest, ParseWorkerResponse } from './worker/parser.worker';

type FilterCategory = 'all' | GroupCategory;
type SortMode = 'size' | 'name' | 'paths';
type ViewMode = 'groups' | 'processes';
type ProcessSortKey = 'label' | 'explicit' | 'unclassified' | 'resident' | 'residentUnique';

const homeTitleBtn = document.getElementById('home-title-btn') as HTMLButtonElement;
const headerNavEl = document.getElementById('header-nav') as HTMLElement;
const homeBtn = document.getElementById('home-btn') as HTMLButtonElement;
const privacyBadgeEl = document.getElementById('privacy-badge') as HTMLElement;
const settingsBtn = document.getElementById('settings-btn') as HTMLButtonElement;
const settingsModalEl = document.getElementById('settings-modal') as HTMLElement;
const settingsCloseBtn = document.getElementById('settings-close-btn') as HTMLButtonElement;
const showStatusPillInput = document.getElementById('setting-show-status-pill') as HTMLInputElement;
const dropZone = document.getElementById('drop-zone') as HTMLElement;
const exportWalkthroughEl = document.getElementById('export-walkthrough') as HTMLDetailsElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const compareInput = document.getElementById('compare-input') as HTMLInputElement;
const copyAboutMemoryBtn = document.getElementById('copy-about-memory-btn') as HTMLButtonElement;
const sampleBtn = document.getElementById('sample-btn') as HTMLButtonElement;
const sampleDiffBtn = document.getElementById('sample-diff-btn') as HTMLButtonElement;
const sampleActionsEl = document.getElementById('sample-actions') as HTMLElement;
const statusEl = document.getElementById('status') as HTMLElement;
const dashboardEl = document.getElementById('dashboard') as HTMLElement;
const toolbarFilenameEl = document.getElementById('toolbar-filename') as HTMLElement;
const diffBadgeEl = document.getElementById('diff-badge') as HTMLElement;
const summaryPillsEl = document.getElementById('summary-pills') as HTMLElement;
const copySummaryBtn = document.getElementById('copy-summary-btn') as HTMLButtonElement;
const connectTabsBtn = document.getElementById('connect-tabs-btn') as HTMLButtonElement;
const loadAnotherBtn = document.getElementById('load-another-btn') as HTMLButtonElement;
const compareBtn = document.getElementById('compare-btn') as HTMLButtonElement;
const exitDiffBtn = document.getElementById('exit-diff-btn') as HTMLButtonElement;
const anomaliesEl = document.getElementById('anomalies') as HTMLElement;
const subsystemOverviewEl = document.getElementById('subsystem-overview') as HTMLElement;
const subsystemBarEl = document.getElementById('subsystem-bar') as HTMLElement;
const subsystemPillsEl = document.getElementById('subsystem-pills') as HTMLElement;
const treemapBreadcrumbsEl = document.getElementById('treemap-breadcrumbs') as HTMLElement;
const treemapContainerEl = document.getElementById('treemap-container') as HTMLElement;
const treemapTooltipEl = document.getElementById('treemap-tooltip') as HTMLElement;
const cushionToggleBtn = document.getElementById('cushion-toggle-btn') as HTMLButtonElement;
const viewSwitcherEl = document.getElementById('view-switcher') as HTMLElement;
const viewGroupsBtn = document.getElementById('view-groups-btn') as HTMLButtonElement;
const viewProcessesBtn = document.getElementById('view-processes-btn') as HTMLButtonElement;
const groupingSwitcherEl = document.getElementById('grouping-switcher') as HTMLElement;
const groupTabsBtn = document.getElementById('group-tabs-btn') as HTMLButtonElement;
const groupSiteBtn = document.getElementById('group-site-btn') as HTMLButtonElement;
const categoryFiltersEl = document.getElementById('category-filters') as HTMLElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const sortSelect = document.getElementById('sort-select') as HTMLSelectElement;
const rawPathsBtn = document.getElementById('raw-paths-btn') as HTMLButtonElement;
const activeFiltersBarEl = document.getElementById('active-filters-bar') as HTMLElement;
const resultsMetaEl = document.getElementById('results-meta') as HTMLElement;
const resultsListEl = document.getElementById('results-list') as HTMLElement;
const processesViewEl = document.getElementById('processes-view') as HTMLElement;

let activeReport: AnalyzedReport | null = null;
let diffReport: DiffReport | null = null;
let viewMode: ViewMode = 'groups';
let groupBySite = false;
let activeCategory: FilterCategory = 'all';
let activeSubsystem: SubsystemId | null = null;
let activeProcessFilter: string | null = null;
let searchQuery = '';
let sortMode: SortMode = 'size';
let showRawPaths = false;
let processSortKey: ProcessSortKey = 'explicit';
let processSortAsc = false;
let aliasMap: AliasMap = loadExtensionAliases();
const CUSHION_STORAGE_KEY = 'bmv.treemapCushion.v1';
const SHOW_STATUS_PILL_STORAGE_KEY = 'bmv.showStatusPill.v1';

function loadCushionPreference(): boolean {
  try {
    return globalThis.localStorage?.getItem(CUSHION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveCushionPreference(enabled: boolean): void {
  try {
    globalThis.localStorage?.setItem(CUSHION_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota or disabled storage errors
  }
}

function loadShowStatusPillPreference(): boolean {
  try {
    return globalThis.localStorage?.getItem(SHOW_STATUS_PILL_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function saveShowStatusPillPreference(visible: boolean): void {
  try {
    globalThis.localStorage?.setItem(SHOW_STATUS_PILL_STORAGE_KEY, String(visible));
  } catch {
    // Ignore storage quota or disabled storage errors
  }
}

function applyShowStatusPillPreference(visible: boolean): void {
  privacyBadgeEl.hidden = !visible;
  showStatusPillInput.checked = visible;
}

applyShowStatusPillPreference(loadShowStatusPillPreference());

function openSettingsModal(): void {
  settingsModalEl.hidden = false;
  settingsBtn.setAttribute('aria-expanded', 'true');
  settingsCloseBtn.focus();
}

function closeSettingsModal(): void {
  settingsModalEl.hidden = true;
  settingsBtn.setAttribute('aria-expanded', 'false');
  settingsBtn.focus();
}

const expandedAllPaths = new Set<string>();
const openGroupIds = new Set<string>();
const groupElementById = new Map<string, HTMLDetailsElement>();
const groupSubsystemFilter = new Map<string, SubsystemId>();
const groupDataById = new Map<string, MemoryGroup>();

let activeWorker: Worker | null = null;
let requestSeq = 0;
let copyFeedbackTimer: number | null = null;
let copyAboutMemoryTimer: number | null = null;
let tabsConnected = false;
let liveTabMatches: Map<string, LiveTabMatch> | null = null;

function focusGroupCard(groupId: string): void {
  if (viewMode !== 'groups') {
    viewMode = 'groups';
    renderViewTabs();
    renderMainViews();
  }
  const card = groupElementById.get(groupId);
  if (!card) return;
  card.open = true;
  openGroupIds.add(groupId);
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  card.classList.add('group--highlighted');
  window.setTimeout(() => card.classList.remove('group--highlighted'), 1400);
}

function updateCardSubsystemFilterUI(groupId: string): void {
  const card = groupElementById.get(groupId);
  const group = groupDataById.get(groupId);
  if (!card || !group) return;

  const activeSub = groupSubsystemFilter.get(groupId) ?? null;
  const chips = card.querySelectorAll<HTMLButtonElement>('.subsystem-chip');
  for (const chip of chips) {
    const isMatch = chip.dataset.subsystem === activeSub;
    chip.classList.toggle('subsystem-chip--active', isMatch);
    chip.setAttribute('aria-pressed', String(isMatch));
  }

  const childrenWrap = card.querySelector<HTMLElement>('.group__children-wrap');
  if (childrenWrap) {
    renderGroupChildren(group, groupId, childrenWrap);
  }
}

const treemap = new MemoryTreemap({
  container: treemapContainerEl,
  breadcrumbEl: treemapBreadcrumbsEl,
  tooltipEl: treemapTooltipEl,
  onSelectGroup: (groupId) => {
    focusGroupCard(groupId);
  },
  onSelectSubsystem: (groupId, subsystem) => {
    if (subsystem) {
      groupSubsystemFilter.set(groupId, subsystem);
      focusGroupCard(groupId);
    } else {
      groupSubsystemFilter.delete(groupId);
    }
    updateCardSubsystemFilterUI(groupId);
  },
});

const initialCushion = loadCushionPreference();
treemap.setCushionShading(initialCushion);
cushionToggleBtn.setAttribute('aria-pressed', String(initialCushion));
cushionToggleBtn.classList.toggle('btn--toggle-active', initialCushion);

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

function renderSubsystemOverview(): void {
  if (!activeReport || diffReport || activeReport.totalExplicitBytes <= 0) {
    subsystemOverviewEl.hidden = true;
    subsystemBarEl.replaceChildren();
    subsystemPillsEl.replaceChildren();
    return;
  }

  const entries = ALL_SUBSYSTEMS.map((id) => ({
    id,
    label: SUBSYSTEM_LABELS[id],
    bytes: activeReport!.subsystemTotals[id],
    color: SUBSYSTEM_COLORS[id],
  }))
    .filter((item) => item.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);

  if (entries.length === 0) {
    subsystemOverviewEl.hidden = true;
    return;
  }

  subsystemOverviewEl.hidden = false;
  subsystemBarEl.replaceChildren();
  subsystemPillsEl.replaceChildren();

  for (const item of entries) {
    const pct = (item.bytes / activeReport.totalExplicitBytes) * 100;
    const seg = document.createElement('div');
    seg.className = 'subsystem-bar__segment';
    seg.style.width = `${pct}%`;
    seg.style.backgroundColor = item.color;
    seg.title = `${item.label}: ${formatBytes(item.bytes)} (${formatPercent(
      item.bytes,
      activeReport.totalExplicitBytes
    )})`;
    seg.addEventListener('click', () => {
      activeSubsystem = activeSubsystem === item.id ? null : item.id;
      viewMode = 'groups';
      renderViewTabs();
      renderSubsystemOverview();
      renderMainViews();
    });
    subsystemBarEl.append(seg);

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `subsystem-pill${activeSubsystem === item.id ? ' subsystem-pill--active' : ''}`;

    const dot = document.createElement('span');
    dot.className = 'subsystem-pill__dot';
    dot.style.backgroundColor = item.color;

    const strong = document.createElement('strong');
    strong.textContent = `${formatBytes(item.bytes)} (${formatPercent(
      item.bytes,
      activeReport.totalExplicitBytes
    )})`;

    pill.append(dot, `${item.label} `, strong);
    pill.addEventListener('click', () => {
      activeSubsystem = activeSubsystem === item.id ? null : item.id;
      viewMode = 'groups';
      renderViewTabs();
      renderSubsystemOverview();
      renderMainViews();
    });
    subsystemPillsEl.append(pill);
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
  return group.children.some(
    (c) =>
      c.path.toLowerCase().includes(q) ||
      formatReadablePath(c.path).toLowerCase().includes(q)
  );
}

function renderViewTabs(): void {
  const isDiff = Boolean(diffReport);
  viewSwitcherEl.hidden = isDiff;
  if (isDiff) {
    viewMode = 'groups';
  }

  const isGroups = viewMode === 'groups';
  viewGroupsBtn.classList.toggle('view-tab--active', isGroups);
  viewGroupsBtn.setAttribute('aria-selected', String(isGroups));
  viewProcessesBtn.classList.toggle('view-tab--active', !isGroups);
  viewProcessesBtn.setAttribute('aria-selected', String(!isGroups));

  groupingSwitcherEl.hidden = isDiff || !isGroups;
  groupTabsBtn.classList.toggle('view-tab--active', !groupBySite);
  groupTabsBtn.setAttribute('aria-selected', String(!groupBySite));
  groupSiteBtn.classList.toggle('view-tab--active', groupBySite);
  groupSiteBtn.setAttribute('aria-selected', String(groupBySite));

  categoryFiltersEl.hidden = !isGroups;
  sortSelect.hidden = !isGroups;
  rawPathsBtn.hidden = !isGroups;
}

function renderActiveFiltersBar(): void {
  activeFiltersBarEl.replaceChildren();
  const hasFilters = Boolean(activeSubsystem || activeProcessFilter);
  activeFiltersBarEl.hidden = !hasFilters;
  if (!hasFilters) return;

  if (activeSubsystem) {
    const tag = document.createElement('span');
    tag.className = 'active-filter-tag';
    tag.textContent = `Subsystem: ${SUBSYSTEM_LABELS[activeSubsystem]}`;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = '×';
    clear.setAttribute('aria-label', 'Clear subsystem filter');
    clear.addEventListener('click', () => {
      activeSubsystem = null;
      renderSubsystemOverview();
      renderMainViews();
    });
    tag.append(clear);
    activeFiltersBarEl.append(tag);
  }

  if (activeProcessFilter) {
    const tag = document.createElement('span');
    tag.className = 'active-filter-tag';
    tag.textContent = `Process: ${activeProcessFilter}`;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = '×';
    clear.setAttribute('aria-label', 'Clear process filter');
    clear.addEventListener('click', () => {
      activeProcessFilter = null;
      renderMainViews();
    });
    tag.append(clear);
    activeFiltersBarEl.append(tag);
  }
}

const CATEGORY_LABELS: Record<GroupCategory, string> = {
  tab: 'Tab',
  extension: 'Extension',
  system: 'System',
};

function renderCategoryFilters(): void {
  if (!activeReport) return;

  categoryFiltersEl.replaceChildren();
  const categories: { id: FilterCategory; label: string; bytes: number }[] = [
    { id: 'all', label: 'All', bytes: activeReport.totalExplicitBytes },
    { id: 'tab', label: 'Tabs', bytes: activeReport.categoryTotals.tab },
    { id: 'extension', label: 'Extensions', bytes: activeReport.categoryTotals.extension },
    { id: 'system', label: 'System', bytes: activeReport.categoryTotals.system },
  ];

  for (const cat of categories) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill${activeCategory === cat.id ? ' filter-pill--active' : ''}`;
    if (cat.id !== 'all') {
      const dot = document.createElement('span');
      dot.className = `filter-pill__dot filter-pill__dot--${cat.id}`;
      btn.append(dot);
    }
    btn.append(`${cat.label} (${formatBytes(cat.bytes)})`);
    btn.addEventListener('click', () => {
      activeCategory = cat.id;
      renderCategoryFilters();
      renderMainViews();
    });
    categoryFiltersEl.append(btn);
  }
}

function renderSubsystemChips(group: MemoryGroup, groupId: string): HTMLDivElement | null {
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
  const activeSub = groupSubsystemFilter.get(groupId) ?? null;

  for (const item of entries) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.dataset.subsystem = item.id;
    const isActive = activeSub === item.id;
    chip.className = `subsystem-chip${isActive ? ' subsystem-chip--active' : ''}`;
    chip.setAttribute('aria-pressed', String(isActive));
    chip.title = `Filter paths in this card to ${item.label}`;
    const val = document.createElement('strong');
    val.textContent = formatBytes(item.bytes);
    chip.append(`${item.label}: `, val);
    chip.addEventListener('click', () => {
      if (groupSubsystemFilter.get(groupId) === item.id) {
        groupSubsystemFilter.delete(groupId);
      } else {
        groupSubsystemFilter.set(groupId, item.id);
      }
      updateCardSubsystemFilterUI(groupId);
    });
    strip.append(chip);
  }

  return strip;
}

function renderGroupChildren(
  group: MemoryGroup,
  groupId: string,
  container: HTMLElement
): void {
  const list = document.createElement('ol');
  list.className = 'group__paths';

  const activeSub = groupSubsystemFilter.get(groupId) ?? null;
  const filteredChildren = activeSub
    ? group.children.filter((c) => c.subsystem === activeSub)
    : group.children;

  const showAll = expandedAllPaths.has(groupId);
  const visible = showAll
    ? filteredChildren
    : filteredChildren.slice(0, MAX_CHILDREN_PER_GROUP);
  const hiddenCount = filteredChildren.length - visible.length;

  for (const child of visible) {
    const li = document.createElement('li');
    li.className = 'group-path';

    const pathEl = document.createElement('span');
    pathEl.className = `group-path__raw${showRawPaths ? '' : ' group-path__raw--readable'}`;
    pathEl.textContent = showRawPaths ? child.path : formatReadablePath(child.path);
    pathEl.title = child.path;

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

  if (filteredChildren.length > MAX_CHILDREN_PER_GROUP) {
    const wrap = document.createElement('div');
    wrap.className = 'group__more-wrap';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn--ghost btn--xs';
    toggleBtn.textContent = showAll
      ? `Show top ${MAX_CHILDREN_PER_GROUP} paths`
      : `Show all ${filteredChildren.length} paths (+${hiddenCount} hidden)`;
    toggleBtn.addEventListener('click', () => {
      if (expandedAllPaths.has(groupId)) {
        expandedAllPaths.delete(groupId);
      } else {
        expandedAllPaths.add(groupId);
      }
      renderGroupChildren(group, groupId, container);
    });
    wrap.append(toggleBtn);
    fragment.append(wrap);
  }

  container.replaceChildren(fragment);
}

function createGroupCard(
  group: MemoryGroup,
  maxBytes: number,
  totalExplicitBytes: number,
  diffItem?: DiffItem
): HTMLDetailsElement {
  const cardId = diffItem ? diffItem.key : group.id;
  groupDataById.set(cardId, group);
  const details = document.createElement('details');
  details.className = `group group--${group.category}`;
  details.open = openGroupIds.has(cardId);
  details.addEventListener('toggle', () => {
    if (details.open) {
      openGroupIds.add(cardId);
    } else {
      openGroupIds.delete(cardId);
    }
  });
  groupElementById.set(cardId, details);

  const summary = document.createElement('summary');
  summary.className = 'group__summary';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'group__title-wrap';

  const catTag = document.createElement('span');
  catTag.className = `category-tag category-tag--${group.category}`;
  catTag.textContent = CATEGORY_LABELS[group.category];
  titleWrap.append(catTag);

  const rawTitle = getGroupTitle(group);
  const displayTitle =
    group.category === 'extension' && rawTitle.startsWith('Extension: ')
      ? rawTitle.slice('Extension: '.length)
      : rawTitle;

  const nameEl = document.createElement('span');
  nameEl.className = 'group__name';
  nameEl.textContent = displayTitle;
  titleWrap.append(nameEl);

  if (diffItem && (diffItem.status === 'new' || diffItem.status === 'closed')) {
    const statusBadge = document.createElement('span');
    statusBadge.className = `group__badge group__badge--${diffItem.status}`;
    statusBadge.textContent = diffItem.status === 'new' ? 'NEW' : 'CLOSED';
    titleWrap.append(statusBadge);
  }

  if (group.mergedGroupCount && group.mergedGroupCount > 1) {
    const mergedBadge = document.createElement('span');
    mergedBadge.className = 'group__badge';
    mergedBadge.textContent = `${group.mergedGroupCount} tabs/buckets`;
    titleWrap.append(mergedBadge);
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

  const liveMatch = !diffItem && liveTabMatches ? liveTabMatches.get(group.id) : undefined;
  if (liveMatch) {
    const tabBadge = document.createElement('span');
    if (liveMatch.status === 'closed') {
      tabBadge.className = 'group__badge group__badge--closed-since';
      tabBadge.textContent = 'Closed since report';
      titleWrap.append(tabBadge);
    } else if (liveMatch.tab.discarded) {
      tabBadge.className = 'group__badge';
      tabBadge.textContent = 'Suspended';
      titleWrap.append(tabBadge);
    } else if (liveMatch.tab.active) {
      tabBadge.className = 'group__badge';
      tabBadge.textContent = 'Active tab';
      titleWrap.append(tabBadge);
    }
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

  const detailsBar = document.createElement('div');
  detailsBar.className = 'group__details-bar';

  if (group.fullUrl) {
    const urlEl = document.createElement('p');
    urlEl.className = 'group__full-url';
    urlEl.textContent = `Full URL: ${group.fullUrl}`;
    detailsBar.append(urlEl);
  } else if (group.mergedGroupCount && group.mergedGroupCount > 1) {
    const note = document.createElement('p');
    note.className = 'group__full-url';
    note.textContent = `Combined from ${group.mergedGroupCount} tabs/process buckets for ${group.domain ?? group.displayName}`;
    detailsBar.append(note);
  } else if (group.extensionUuid) {
    const uuidNote = document.createElement('p');
    uuidNote.className = 'group__full-url';
    uuidNote.textContent = group.extensionAddonId
      ? `Add-on ID: ${group.extensionAddonId} · Internal UUID: ${group.extensionUuid}`
      : `Internal UUID: ${group.extensionUuid}`;
    detailsBar.append(uuidNote);
  } else if (group.id === 'sys:closed-windows') {
    const note = document.createElement('p');
    note.className = 'group__full-url';
    note.textContent =
      'Closed tabs or embedded frames waiting for Firefox garbage collection — small amounts are normal.';
    detailsBar.append(note);
  } else if (group.id === 'sys:ghost-windows') {
    const note = document.createElement('p');
    note.className = 'group__full-url';
    note.textContent =
      'Closed windows that survived garbage collection — may indicate a lingering page or extension reference.';
    detailsBar.append(note);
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
      input.placeholder = group.extensionAutoName ?? 'e.g. Example Extension';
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

  if (liveMatch?.status === 'open') {
    const tab = liveMatch.tab;

    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'btn btn--ghost btn--xs';
    focusBtn.textContent = 'Focus';
    focusBtn.addEventListener('click', () => {
      void focusLiveTab(tab.id, tab.windowId).catch((err) => {
        showStatus(`Could not focus tab: ${err instanceof Error ? err.message : String(err)}`, 'error');
      });
    });

    const suspendBtn = document.createElement('button');
    suspendBtn.type = 'button';
    suspendBtn.className = 'btn btn--ghost btn--xs';
    suspendBtn.textContent = tab.discarded ? 'Suspended' : 'Suspend';
    suspendBtn.disabled = Boolean(tab.discarded || tab.active);
    if (tab.active && !tab.discarded) {
      suspendBtn.title = 'Active tab cannot be suspended';
    }
    suspendBtn.addEventListener('click', () => {
      void suspendLiveTab(tab.id)
        .then(() => refreshLiveTabs())
        .catch((err) => {
          showStatus(
            `Could not suspend tab: ${err instanceof Error ? err.message : String(err)}`,
            'error'
          );
        });
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn--danger btn--xs';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => {
      void closeLiveTab(tab.id)
        .then(() => refreshLiveTabs())
        .catch((err) => {
          showStatus(`Could not close tab: ${err instanceof Error ? err.message : String(err)}`, 'error');
        });
    });

    actions.append(focusBtn, suspendBtn, closeBtn);
  }

  detailsBar.append(actions);
  details.append(detailsBar);

  const subChips = renderSubsystemChips(group, cardId);
  if (subChips) details.append(subChips);

  const childrenWrap = document.createElement('div');
  childrenWrap.className = 'group__children-wrap';
  renderGroupChildren(group, cardId, childrenWrap);
  details.append(childrenWrap);
  return details;
}

function renderProcessesTable(): void {
  if (!activeReport) return;

  const q = searchQuery.trim().toLowerCase();
  const list = activeReport.processes.filter((proc) => {
    if (!q) return true;
    return (
      proc.label.toLowerCase().includes(q) ||
      proc.rawName.toLowerCase().includes(q) ||
      proc.kind.toLowerCase().includes(q)
    );
  });

  const compareValue = (a: ProcessSummary, b: ProcessSummary): number => {
    switch (processSortKey) {
      case 'label':
        return a.label.localeCompare(b.label);
      case 'unclassified':
        return a.heapUnclassifiedBytes - b.heapUnclassifiedBytes;
      case 'resident':
        return a.residentBytes - b.residentBytes;
      case 'residentUnique':
        return a.residentUniqueBytes - b.residentUniqueBytes;
      case 'explicit':
      default:
        return a.explicitBytes - b.explicitBytes;
    }
  };

  list.sort((a, b) => (processSortAsc ? compareValue(a, b) : compareValue(b, a)));

  resultsMetaEl.textContent = `Showing ${list.length} of ${activeReport.processes.length} processes · Click any process row to filter its groups`;

  const table = document.createElement('table');
  table.className = 'process-table';

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  const headers: { key: ProcessSortKey | null; label: string; numeric?: boolean }[] = [
    { key: 'label', label: 'Process' },
    { key: null, label: 'Kind' },
    { key: 'explicit', label: 'Explicit', numeric: true },
    { key: 'unclassified', label: 'Heap Unclassified', numeric: true },
    { key: 'resident', label: 'Resident', numeric: true },
    { key: 'residentUnique', label: 'Resident Unique', numeric: true },
  ];

  for (const h of headers) {
    const th = document.createElement('th');
    if (h.numeric) th.className = 'num';
    if (h.key) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const arrow = processSortKey === h.key ? (processSortAsc ? ' ▲' : ' ▼') : '';
      btn.textContent = `${h.label}${arrow}`;
      btn.addEventListener('click', () => {
        if (processSortKey === h.key) {
          processSortAsc = !processSortAsc;
        } else {
          processSortKey = h.key!;
          processSortAsc = h.key === 'label';
        }
        renderProcessesTable();
      });
      th.append(btn);
    } else {
      th.textContent = h.label;
    }
    headerRow.append(th);
  }
  thead.append(headerRow);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const proc of list) {
    const tr = document.createElement('tr');
    tr.tabIndex = 0;
    tr.title = 'Click to filter groups in this process';
    const activateProcessRow = () => {
      activeProcessFilter = proc.label;
      viewMode = 'groups';
      renderViewTabs();
      renderMainViews();
    };
    tr.addEventListener('click', activateProcessRow);
    tr.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activateProcessRow();
      }
    });

    const tdLabel = document.createElement('td');
    tdLabel.textContent = proc.label;

    const tdKind = document.createElement('td');
    const kindBadge = document.createElement('span');
    kindBadge.className = 'group__badge';
    kindBadge.textContent = proc.kind;
    tdKind.append(kindBadge);

    const tdExplicit = document.createElement('td');
    tdExplicit.className = 'num';
    tdExplicit.textContent = formatBytes(proc.explicitBytes);

    const tdUnclass = document.createElement('td');
    tdUnclass.className = 'num';
    if (proc.heapUnclassifiedBytes > 0) {
      const ratio = proc.explicitBytes > 0 ? proc.heapUnclassifiedBytes / proc.explicitBytes : 0;
      const span = document.createElement('span');
      if (ratio > 0.25) span.className = 'process-unclassified-warn';
      span.textContent = `${formatBytes(proc.heapUnclassifiedBytes)} (${formatPercent(
        proc.heapUnclassifiedBytes,
        proc.explicitBytes
      )})`;
      tdUnclass.append(span);
    } else {
      tdUnclass.textContent = '—';
    }

    const tdRes = document.createElement('td');
    tdRes.className = 'num';
    tdRes.textContent = proc.residentBytes > 0 ? formatBytes(proc.residentBytes) : '—';

    const tdResUnique = document.createElement('td');
    tdResUnique.className = 'num';
    tdResUnique.textContent =
      proc.residentUniqueBytes > 0 ? formatBytes(proc.residentUniqueBytes) : '—';

    tr.append(tdLabel, tdKind, tdExplicit, tdUnclass, tdRes, tdResUnique);
    tbody.append(tr);
  }

  table.append(tbody);
  processesViewEl.replaceChildren(table);
}

function renderMainViews(): void {
  if (!activeReport) return;

  renderActiveFiltersBar();

  const q = searchQuery.trim();

  if (viewMode === 'processes' && !diffReport) {
    resultsListEl.hidden = true;
    processesViewEl.hidden = false;
    treemap.setData(
      activeReport.groups.map((group) => ({
        id: group.id,
        label: getGroupTitle(group),
        bytes: group.totalBytes,
        category: group.category,
        group,
      }))
    );
    renderProcessesTable();
    return;
  }

  resultsListEl.hidden = false;
  processesViewEl.hidden = true;
  groupElementById.clear();
  groupDataById.clear();
  resultsListEl.replaceChildren();

  if (diffReport) {
    const filtered = diffReport.items.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      const refGroup = item.currentGroup ?? item.baselineGroup!;
      if (activeSubsystem && refGroup.subsystemTotals[activeSubsystem] <= 0) return false;
      if (activeProcessFilter && !refGroup.processNames.includes(activeProcessFilter)) return false;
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

  const sourceGroups = groupBySite
    ? rollupGroupsBySite(activeReport.groups)
    : activeReport.groups;

  const filtered = sourceGroups.filter((g) => {
    if (activeCategory !== 'all' && g.category !== activeCategory) return false;
    if (activeSubsystem && g.subsystemTotals[activeSubsystem] <= 0) return false;
    if (activeProcessFilter && !g.processNames.includes(activeProcessFilter)) return false;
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
  resultsMetaEl.textContent = `Showing ${filtered.length} of ${sourceGroups.length} groups · ${formatBytes(
    visibleBytes
  )} (${formatPercent(visibleBytes, activeReport.totalExplicitBytes)})`;

  const maxGroupBytes = filtered.reduce((m, g) => Math.max(m, g.totalBytes), 0);
  for (const group of filtered) {
    resultsListEl.append(createGroupCard(group, maxGroupBytes, activeReport.totalExplicitBytes));
  }
}

function updateConnectTabsButton(): void {
  const available = isExtensionTabControlAvailable();
  connectTabsBtn.hidden = !available || Boolean(diffReport);
  if (!available) return;
  connectTabsBtn.textContent = tabsConnected ? 'Refresh open tabs' : 'Connect open tabs';
  connectTabsBtn.classList.toggle('btn--toggle-active', tabsConnected);
  connectTabsBtn.setAttribute('aria-pressed', String(tabsConnected));
}

async function refreshLiveTabs(): Promise<void> {
  if (!activeReport || !tabsConnected) return;
  try {
    const liveTabs = await queryLiveTabs();
    liveTabMatches = matchGroupsToLiveTabs(activeReport.groups, liveTabs);
    renderMainViews();
  } catch (err) {
    showStatus(
      `Could not read open tabs: ${err instanceof Error ? err.message : String(err)}`,
      'error'
    );
  }
}

function setLandingVisible(visible: boolean): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-landing-section]')) {
    el.hidden = !visible;
  }
}

function showLanding(): void {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
  requestSeq++;
  activeReport = null;
  diffReport = null;
  liveTabMatches = null;
  dashboardEl.hidden = true;
  headerNavEl.hidden = true;
  hideStatus();
  setLandingVisible(true);
}

function showDashboard(report: AnalyzedReport, asCompare = false): void {
  setLandingVisible(false);
  headerNavEl.hidden = false;
  dashboardEl.hidden = false;

  if (asCompare && activeReport) {
    diffReport = diffReports(activeReport, report);
    viewMode = 'groups';
    activeSubsystem = null;
    activeProcessFilter = null;
  } else {
    activeReport = report;
    diffReport = null;
    viewMode = 'groups';
    groupBySite = false;
    activeCategory = 'all';
    activeSubsystem = null;
    activeProcessFilter = null;
    searchQuery = '';
    searchInput.value = '';
    expandedAllPaths.clear();
    openGroupIds.clear();
    groupSubsystemFilter.clear();
    liveTabMatches = null;
  }

  renderToolbar();
  updateConnectTabsButton();
  renderAnomalies();
  renderSubsystemOverview();
  renderViewTabs();
  renderCategoryFilters();
  renderMainViews();
  sampleActionsEl.hidden = true;

  if (!diffReport && isExtensionTabControlAvailable()) {
    if (tabsConnected) {
      void refreshLiveTabs();
    } else {
      void hasTabsPermission().then((granted) => {
        if (granted && !tabsConnected) {
          tabsConnected = true;
          updateConnectTabsButton();
          void refreshLiveTabs();
        }
      });
    }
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
  if (event.target !== dropZone) return;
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

copyAboutMemoryBtn.addEventListener('click', async () => {
  try {
    await copyTextToClipboard('about:memory');
    copyAboutMemoryBtn.textContent = 'Copied!';
    copyAboutMemoryBtn.classList.add('btn--toggle-active');
    if (copyAboutMemoryTimer !== null) {
      window.clearTimeout(copyAboutMemoryTimer);
    }
    copyAboutMemoryTimer = window.setTimeout(() => {
      copyAboutMemoryTimer = null;
      copyAboutMemoryBtn.textContent = 'Copy about:memory';
      copyAboutMemoryBtn.classList.remove('btn--toggle-active');
    }, 1800);
  } catch (err) {
    showStatus(
      `Could not copy about:memory: ${err instanceof Error ? err.message : String(err)}`,
      'error'
    );
  }
});

sampleBtn.addEventListener('click', () => {
  hideStatus();
  const analyzed = analyzeMemoryReport(DEMO_MEMORY_REPORT, 'sample-report.json (synthetic demo)');
  showDashboard(analyzed, false);
});

sampleDiffBtn.addEventListener('click', () => {
  hideStatus();
  const baseline = analyzeMemoryReport(DEMO_MEMORY_REPORT, 'sample-before.json');
  const after = analyzeMemoryReport(DEMO_MEMORY_REPORT_AFTER, 'sample-after.json (+30 min)');
  showDashboard(baseline, false);
  showDashboard(after, true);
});

viewGroupsBtn.addEventListener('click', () => {
  viewMode = 'groups';
  renderViewTabs();
  renderMainViews();
});

viewProcessesBtn.addEventListener('click', () => {
  viewMode = 'processes';
  renderViewTabs();
  renderMainViews();
});

groupTabsBtn.addEventListener('click', () => {
  if (!groupBySite) return;
  groupBySite = false;
  renderViewTabs();
  renderMainViews();
});

groupSiteBtn.addEventListener('click', () => {
  if (groupBySite) return;
  groupBySite = true;
  renderViewTabs();
  renderMainViews();
});

loadAnotherBtn.addEventListener('click', () => fileInput.click());
compareBtn.addEventListener('click', () => compareInput.click());

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  if (!ok) {
    throw new Error('Clipboard copy failed.');
  }
}

copySummaryBtn.addEventListener('click', async () => {
  if (!activeReport) return;
  const markdown = diffReport
    ? formatAnonymizedDiffSummary(diffReport, { aliases: aliasMap })
    : formatAnonymizedSummary(activeReport, { aliases: aliasMap });

  try {
    await copyTextToClipboard(markdown);
    copySummaryBtn.textContent = 'Copied!';
    if (copyFeedbackTimer !== null) {
      window.clearTimeout(copyFeedbackTimer);
    }
    copyFeedbackTimer = window.setTimeout(() => {
      copyFeedbackTimer = null;
      copySummaryBtn.textContent = 'Copy summary';
    }, 1800);
  } catch (err) {
    showStatus(
      `Could not copy summary: ${err instanceof Error ? err.message : String(err)}`,
      'error'
    );
  }
});

connectTabsBtn.addEventListener('click', async () => {
  if (!tabsConnected) {
    const granted = await requestTabsPermission();
    if (!granted) {
      showStatus('Tabs permission was not granted. Open tab actions remain disabled.', 'info');
      return;
    }
    tabsConnected = true;
    updateConnectTabsButton();
  }
  await refreshLiveTabs();
});
exitDiffBtn.addEventListener('click', () => {
  diffReport = null;
  renderToolbar();
  updateConnectTabsButton();
  renderAnomalies();
  renderSubsystemOverview();
  renderViewTabs();
  renderCategoryFilters();
  renderMainViews();
  sampleActionsEl.hidden = true;
});

homeBtn.addEventListener('click', () => {
  showLanding();
});

homeTitleBtn.addEventListener('click', () => {
  if (!dashboardEl.hidden || !statusEl.hidden) {
    showLanding();
  }
});

settingsBtn.addEventListener('click', () => {
  openSettingsModal();
});

settingsCloseBtn.addEventListener('click', () => {
  closeSettingsModal();
});

settingsModalEl.addEventListener('click', (event) => {
  if (event.target === settingsModalEl) {
    closeSettingsModal();
  }
});

showStatusPillInput.addEventListener('change', () => {
  const visible = showStatusPillInput.checked;
  applyShowStatusPillPreference(visible);
  saveShowStatusPillPreference(visible);
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  renderMainViews();
});

sortSelect.addEventListener('change', () => {
  sortMode = sortSelect.value as SortMode;
  renderMainViews();
});

rawPathsBtn.addEventListener('click', () => {
  showRawPaths = !showRawPaths;
  rawPathsBtn.setAttribute('aria-pressed', String(showRawPaths));
  rawPathsBtn.classList.toggle('btn--toggle-active', showRawPaths);
  renderMainViews();
});

cushionToggleBtn.addEventListener('click', () => {
  const next = !treemap.isCushionShadingEnabled();
  treemap.setCushionShading(next);
  saveCushionPreference(next);
  cushionToggleBtn.setAttribute('aria-pressed', String(next));
  cushionToggleBtn.classList.toggle('btn--toggle-active', next);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !settingsModalEl.hidden) {
    event.preventDefault();
    closeSettingsModal();
    return;
  }

  if (dashboardEl.hidden) return;
  const target = event.target as HTMLElement | null;
  const isEditing =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    Boolean(target?.isContentEditable);

  if (event.key === '/' && !isEditing && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
    return;
  }

  if (event.key === 'Escape' && target === searchInput) {
    if (searchQuery) {
      searchQuery = '';
      searchInput.value = '';
      renderMainViews();
    } else {
      searchInput.blur();
    }
    return;
  }

  if (
    (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
    target instanceof HTMLElement &&
    target.classList.contains('group__summary') &&
    resultsListEl.contains(target)
  ) {
    const summaries = [...resultsListEl.querySelectorAll<HTMLElement>('.group__summary')];
    const idx = summaries.indexOf(target);
    if (idx !== -1 && summaries.length > 0) {
      event.preventDefault();
      const nextIdx =
        event.key === 'ArrowDown'
          ? (idx + 1) % summaries.length
          : (idx - 1 + summaries.length) % summaries.length;
      summaries[nextIdx].focus();
    }
  }
});
