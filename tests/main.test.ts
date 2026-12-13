// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeMemoryReport } from '../src/parser/memory';
import type { RawMemoryReport } from '../src/parser/types';
import type { ParseWorkerRequest, ParseWorkerResponse } from '../src/worker/parser.worker';
import { MB } from './fixtures/sample-report';

const INDEX_HTML = readFileSync(resolve(import.meta.dirname, '../src/index.html'), 'utf8').replace(
  /<link[^>]*rel="stylesheet"[^>]*>/i,
  ''
);

class MockWorker {
  static instances: MockWorker[] = [];
  private listeners = new Map<string, Set<(event: unknown) => void>>();
  public lastMessage: ParseWorkerRequest | null = null;
  public terminated = false;

  constructor(_url: URL, _opts?: WorkerOptions) {
    MockWorker.instances.push(this);
  }

  addEventListener(type: string, fn: (event: unknown) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  postMessage(msg: ParseWorkerRequest) {
    this.lastMessage = msg;
  }

  terminate() {
    this.terminated = true;
  }

  emitMessage(data: ParseWorkerResponse) {
    for (const fn of this.listeners.get('message') ?? []) {
      fn({ data });
    }
  }

  emitError(message: string) {
    for (const fn of this.listeners.get('error') ?? []) {
      fn({ message });
    }
  }
}

function createMockCanvasCtx() {
  const grad = { addColorStop: vi.fn() };
  return {
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    clearRect: vi.fn(),
    setTransform: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
    createLinearGradient: vi.fn(() => grad),
  };
}

let trackedDocListeners: Array<{ type: string; fn: EventListenerOrEventListenerObject }> = [];

async function mountDashboard(clearStorage = true) {
  vi.resetModules();
  MockWorker.instances = [];
  trackedDocListeners = [];

  const origDocAdd = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation((type, fn, opts) => {
    trackedDocListeners.push({ type, fn });
    origDocAdd(type, fn, opts);
  });

  document.documentElement.innerHTML = INDEX_HTML;
  if (clearStorage) {
    localStorage.clear();
  }

  const ctx = createMockCanvasCtx();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D
  );
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});

  const treemapContainer = document.getElementById('treemap-container')!;
  Object.defineProperty(treemapContainer, 'clientWidth', {
    configurable: true,
    get: () => 900,
  });

  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
  );
  vi.stubGlobal('Worker', MockWorker);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    media: '(prefers-color-scheme: light)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

  await import('../src/main');
}

function makeFileWithBuffer(name: string, content = '{}'): File {
  const file = new File([content], name, { type: 'application/json' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => new TextEncoder().encode(content).buffer,
  });
  return file;
}

describe('dashboard main.ts integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    for (const { type, fn } of trackedDocListeners) {
      document.removeEventListener(type, fn);
    }
    trackedDocListeners = [];
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns to start screen via ← Home button or clickable title and terminates active worker', async () => {
    await mountDashboard();

    const dropZone = document.getElementById('drop-zone')!;
    const walkthrough = document.getElementById('export-walkthrough')!;
    const dashboard = document.getElementById('dashboard')!;
    const headerNav = document.getElementById('header-nav')!;
    const homeBtn = document.getElementById('home-btn') as HTMLButtonElement;
    const homeTitleBtn = document.getElementById('home-title-btn') as HTMLButtonElement;

    // On initial landing, header nav is hidden and clicking title is a safe no-op
    expect(headerNav.hidden).toBe(true);
    expect(dropZone.hidden).toBe(false);
    expect(walkthrough.hidden).toBe(false);
    homeTitleBtn.click();
    expect(dashboard.hidden).toBe(true);
    expect(dropZone.hidden).toBe(false);

    // Loading sample report shows ← Home nav and hides landing sections
    document.getElementById('sample-btn')!.click();
    expect(headerNav.hidden).toBe(false);
    expect(dashboard.hidden).toBe(false);
    expect(dropZone.hidden).toBe(true);
    expect(walkthrough.hidden).toBe(true);

    // Clicking ← Home returns to landing screen
    homeBtn.click();
    expect(headerNav.hidden).toBe(true);
    expect(dashboard.hidden).toBe(true);
    expect(dropZone.hidden).toBe(false);
    expect(walkthrough.hidden).toBe(false);

    // Loading sample diff then clicking header title returns to landing screen
    document.getElementById('sample-diff-btn')!.click();
    expect(headerNav.hidden).toBe(false);
    expect(dashboard.hidden).toBe(false);
    homeTitleBtn.click();
    expect(headerNav.hidden).toBe(true);
    expect(dashboard.hidden).toBe(true);
    expect(dropZone.hidden).toBe(false);

    // Starting a worker parse and clicking title terminates active worker and clears status
    const fileInput = document.getElementById('file-input') as HTMLInputElement;
    const goodFile = makeFileWithBuffer('in-flight.json', '{}');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [goodFile] });
    fileInput.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(MockWorker.instances).toHaveLength(1));
    expect(document.getElementById('status')!.hidden).toBe(false);

    homeTitleBtn.click();
    expect(MockWorker.instances[0].terminated).toBe(true);
    expect(document.getElementById('status')!.hidden).toBe(true);
  });

  it('loads sample report, switches categories/subsystems/grouping/processes/sort/search, and supports keyboard shortcuts', async () => {
    await mountDashboard();

    const dropZone = document.getElementById('drop-zone')!;
    const dashboard = document.getElementById('dashboard')!;
    const sampleBtn = document.getElementById('sample-btn') as HTMLButtonElement;

    expect(dropZone.hidden).toBe(false);
    expect(dashboard.hidden).toBe(true);

    sampleBtn.click();

    expect(dropZone.hidden).toBe(true);
    expect(dashboard.hidden).toBe(false);
    expect(document.getElementById('toolbar-filename')!.textContent).toContain('sample-report.json');
    expect(document.getElementById('anomalies')!.hidden).toBe(false);
    expect(document.getElementById('subsystem-overview')!.hidden).toBe(false);

    // Filter by category pill ("Extensions")
    const filterPills = [...document.querySelectorAll<HTMLButtonElement>('#category-filters .filter-pill')];
    const extPill = filterPills.find((b) => b.textContent?.includes('Extensions'))!;
    extPill.click();
    expect(document.querySelectorAll('#results-list .group').length).toBeGreaterThan(0);
    filterPills[0].click(); // back to All

    // Click a subsystem bar segment and pill, then clear via active-filters-bar
    const seg = document.querySelector<HTMLElement>('#subsystem-bar .subsystem-bar__segment')!;
    seg.click();
    expect(document.getElementById('active-filters-bar')!.hidden).toBe(false);
    const subPill = document.querySelector<HTMLButtonElement>('#subsystem-pills .subsystem-pill')!;
    subPill.click();
    document.querySelector<HTMLButtonElement>('#active-filters-bar button')?.click();
    expect(document.getElementById('active-filters-bar')!.hidden).toBe(true);

    // Toggle By Site / Tabs
    const groupSiteBtn = document.getElementById('group-site-btn') as HTMLButtonElement;
    const groupTabsBtn = document.getElementById('group-tabs-btn') as HTMLButtonElement;
    groupSiteBtn.click();
    groupSiteBtn.click(); // no-op when already active
    expect(groupSiteBtn.classList.contains('view-tab--active')).toBe(true);
    groupTabsBtn.click();
    groupTabsBtn.click(); // no-op when already active
    expect(groupTabsBtn.classList.contains('view-tab--active')).toBe(true);

    // Sort modes
    const sortSelect = document.getElementById('sort-select') as HTMLSelectElement;
    sortSelect.value = 'name';
    sortSelect.dispatchEvent(new Event('change'));
    sortSelect.value = 'paths';
    sortSelect.dispatchEvent(new Event('change'));
    sortSelect.value = 'size';
    sortSelect.dispatchEvent(new Event('change'));

    // Keyboard shortcuts: '/' focuses search, typing filters, Escape clears then blurs
    const searchInput = document.getElementById('search-input') as HTMLInputElement;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
    expect(document.activeElement).toBe(searchInput);

    searchInput.value = 'wikipedia';
    searchInput.dispatchEvent(new Event('input'));
    expect(document.querySelectorAll('#results-list .group').length).toBe(1);

    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(searchInput.value).toBe('');
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).not.toBe(searchInput);

    // ArrowDown / ArrowUp across group summaries
    const summaries = [...document.querySelectorAll<HTMLElement>('#results-list .group__summary')];
    summaries[0].focus();
    summaries[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(summaries[1]);
    summaries[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(summaries[0]);

    // Switch to Processes view, sort all columns, and activate a process row via Enter
    document.getElementById('view-processes-btn')!.click();
    expect(document.getElementById('processes-view')!.hidden).toBe(false);

    const sortBtns = [...document.querySelectorAll<HTMLButtonElement>('.process-table th button')];
    for (const btn of sortBtns) {
      btn.click();
      btn.click(); // toggle asc/desc
    }

    const firstRow = document.querySelector<HTMLTableRowElement>('.process-table tbody tr')!;
    firstRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(document.getElementById('processes-view')!.hidden).toBe(true);
    expect(document.getElementById('active-filters-bar')!.textContent).toContain('Process:');
    document.querySelector<HTMLButtonElement>('#active-filters-bar button')!.click();
  });

  it('supports sample diff mode, diff sorting, exit diff, and anonymized summary copy with fallback', async () => {
    await mountDashboard();

    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    document.getElementById('sample-diff-btn')!.click();
    expect(document.getElementById('diff-badge')!.hidden).toBe(false);
    expect(document.getElementById('exit-diff-btn')!.hidden).toBe(false);
    expect(document.getElementById('view-switcher')!.hidden).toBe(true);

    // Sort diff items
    const sortSelect = document.getElementById('sort-select') as HTMLSelectElement;
    sortSelect.value = 'name';
    sortSelect.dispatchEvent(new Event('change'));
    sortSelect.value = 'paths';
    sortSelect.dispatchEvent(new Event('change'));
    sortSelect.value = 'size';
    sortSelect.dispatchEvent(new Event('change'));

    // Copy summary in Diff Mode
    const copyBtn = document.getElementById('copy-summary-btn') as HTMLButtonElement;
    copyBtn.click();
    await vi.waitFor(() => expect(copyBtn.textContent).toBe('Copied!'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Browser Memory Diff Summary'));
    vi.advanceTimersByTime(1800);
    expect(copyBtn.textContent).toBe('Copy summary');

    // Exit Diff restores normal mode
    document.getElementById('exit-diff-btn')!.click();
    expect(document.getElementById('diff-badge')!.hidden).toBe(true);
    expect(document.getElementById('view-switcher')!.hidden).toBe(false);

    // Clipboard fallback via execCommand when navigator.clipboard is absent
    vi.stubGlobal('navigator', {});
    document.execCommand = vi.fn(() => true);
    copyBtn.click();
    await vi.waitFor(() => expect(copyBtn.textContent).toBe('Copied!'));
    expect(document.execCommand).toHaveBeenCalledWith('copy');

    // Clipboard failure shows error status
    document.execCommand = vi.fn(() => false);
    copyBtn.click();
    await vi.waitFor(() =>
      expect(document.getElementById('status')!.textContent).toContain('Could not copy summary')
    );
  });

  it('supports group card interactions: raw paths, subsystem chips, show all >15 paths, alias editor, and cushion toggle', async () => {
    await mountDashboard();

    // Load a custom report with >15 paths in one tab and an unlabeled extension via Worker
    const reports: RawMemoryReport['reports'] = [];
    for (let i = 1; i <= 18; i++) {
      reports.push({
        process: 'webIsolated=https://many.example (pid 101)',
        path: `explicit/window-objects/top(https:\\\\many.example\\page, id=1)/active/window(https:\\\\many.example\\page)/js-realm(https:\\\\many.example\\page)/chunk-${i}`,
        kind: 1,
        units: 0,
        amount: (20 - i) * MB,
      });
    }
    reports.push({
      process: 'webIsolated=https://many.example (pid 101)',
      path: 'explicit/window-objects/top(https:\\\\many.example\\page-2, id=2)/active/window(https:\\\\many.example\\page-2)/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 5 * MB,
    });
    reports.push({
      process: 'webExtensions (pid 301)',
      path: 'explicit/window-objects/top(moz-extension://11111111-2222-3333-4444-555555555555/bg.html, id=2)/js-zone(0x1)/gc-heap',
      kind: 1,
      units: 0,
      amount: 8 * MB,
    });

    const analyzed = analyzeMemoryReport({ reports }, 'custom.json.gz');
    const fileInput = document.getElementById('file-input') as HTMLInputElement;
    const goodFile = makeFileWithBuffer('custom.json.gz');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [goodFile] });
    fileInput.dispatchEvent(new Event('change'));

    await vi.waitFor(() => expect(MockWorker.instances).toHaveLength(1));
    const worker = MockWorker.instances[0];
    worker.emitMessage({ type: 'progress', id: 1, stage: 'Decompressing…' });
    expect(document.getElementById('status')!.textContent).toBe('Decompressing…');
    worker.emitMessage({ type: 'result', id: 1, report: analyzed });

    await vi.waitFor(() => expect(document.getElementById('dashboard')!.hidden).toBe(false));

    // Toggle raw paths
    const rawBtn = document.getElementById('raw-paths-btn') as HTMLButtonElement;
    rawBtn.click();
    expect(rawBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.group-path__raw')!.textContent).toContain('explicit/window-objects');
    rawBtn.click();

    // By Site rollup merges both tabs for many.example and displays tabs/buckets badge & note
    document.getElementById('group-site-btn')!.click();
    expect(document.getElementById('results-list')!.textContent).toContain('2 tabs/buckets');
    expect(document.getElementById('results-list')!.textContent).toContain('Combined from 2 tabs/process buckets');
    document.getElementById('group-tabs-btn')!.click();

    // Open tab card, expand >15 paths, click subsystem chip, and zoom in treemap
    const cards = [...document.querySelectorAll<HTMLDetailsElement>('#results-list .group')];
    const tabCard = cards.find((c) => c.classList.contains('group--tab'))!;
    tabCard.open = true;
    tabCard.dispatchEvent(new Event('toggle'));

    const moreBtn = tabCard.querySelector<HTMLButtonElement>('.group__more-wrap button')!;
    expect(moreBtn.textContent).toContain('Show all 18 paths');
    moreBtn.click();
    expect(tabCard.querySelectorAll('.group-path')).toHaveLength(18);
    tabCard.querySelector<HTMLButtonElement>('.group__more-wrap button')!.click();
    expect(tabCard.querySelectorAll('.group-path')).toHaveLength(15);

    // Put a dom path in tabCard? Let's just test js chip toggle on tabCard
    const jsChip = [...tabCard.querySelectorAll<HTMLButtonElement>('.subsystem-chip')].find((b) =>
      b.dataset.subsystem === 'js'
    )!;
    jsChip.click();
    expect(jsChip.classList.contains('subsystem-chip--active')).toBe(true);
    jsChip.click(); // toggle off

    const zoomBtn = [...tabCard.querySelectorAll<HTMLButtonElement>('.group__actions button')].find(
      (b) => b.textContent === 'Zoom in Treemap'
    )!;
    zoomBtn.click();
    expect(document.getElementById('treemap-breadcrumbs')!.textContent).toContain('Subsystems');

    // Extension alias editor: cancel with Escape, then save via Enter
    const extCard = cards.find((c) => c.classList.contains('group--extension'))!;
    const labelBtn = [...extCard.querySelectorAll<HTMLButtonElement>('.group__actions button')].find(
      (b) => b.textContent === 'Label extension'
    )!;
    labelBtn.click();
    const aliasInput = extCard.querySelector<HTMLInputElement>('.alias-editor input')!;
    aliasInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(extCard.querySelector('.alias-editor')).toBeNull();

    // Reopen and save via Enter
    [...extCard.querySelectorAll<HTMLButtonElement>('.group__actions button')]
      .find((b) => b.textContent === 'Label extension')!
      .click();
    const aliasInput2 = extCard.querySelector<HTMLInputElement>('.alias-editor input')!;
    aliasInput2.value = 'My Privacy Addon';
    aliasInput2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.getElementById('results-list')!.textContent).toContain('My Privacy Addon');

    // Cushion toggle persists to localStorage
    const cushionBtn = document.getElementById('cushion-toggle-btn') as HTMLButtonElement;
    cushionBtn.click();
    expect(cushionBtn.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('bmv.treemapCushion.v1')).toBe('true');
  });

  it('handles opt-in open tabs permission flow and Focus/Suspend/Close actions', async () => {
    let granted = false;
    const query = vi.fn(async () => [
      { id: 101, windowId: 1, url: 'https://app.designboard.example/board/roadmap-q4?id=19', active: true },
      { id: 102, windowId: 1, url: 'https://dashboard.metrics.example/live', discarded: true },
      { id: 103, windowId: 1, url: 'https://www.video.example/watch?v=demo42', active: false, discarded: false },
    ]);
    const update = vi.fn(async () => ({}));
    const winUpdate = vi.fn(async () => ({}));
    const discard = vi.fn(async () => ({}));
    const remove = vi.fn(async () => undefined);

    vi.stubGlobal('browser', {
      action: { onClicked: { addListener: vi.fn() } },
      runtime: { getURL: (p: string) => p },
      permissions: {
        contains: vi.fn(async () => granted),
        request: vi.fn(async () => {
          granted = !granted;
          return granted;
        }),
      },
      tabs: { create: vi.fn(), query, update, discard, remove },
      windows: { update: winUpdate },
    });

    await mountDashboard();
    document.getElementById('sample-btn')!.click();

    const connectBtn = document.getElementById('connect-tabs-btn') as HTMLButtonElement;
    expect(connectBtn.hidden).toBe(false);
    expect(connectBtn.textContent).toBe('Connect open tabs');

    // First request -> simulate denial (mock toggles granted; let's force false first)
    (globalThis.browser as unknown as { permissions: { request: () => Promise<boolean> } }).permissions.request =
      vi.fn(async () => false);
    connectBtn.click();
    await vi.waitFor(() =>
      expect(document.getElementById('status')!.textContent).toContain('Tabs permission was not granted')
    );

    // Grant permission -> matches tabs & renders badges + action buttons
    (globalThis.browser as unknown as { permissions: { request: () => Promise<boolean> } }).permissions.request =
      vi.fn(async () => true);
    connectBtn.click();
    await vi.waitFor(() => expect(connectBtn.textContent).toBe('Refresh open tabs'));

    const listText = document.getElementById('results-list')!.textContent!;
    expect(listText).toContain('Active tab');
    expect(listText).toContain('Suspended');
    expect(listText).toContain('Closed since report');

    // Trigger Focus, Suspend, Close on non-active, non-discarded tab (video.example)
    const videoCard = [...document.querySelectorAll<HTMLElement>('#results-list .group')].find((c) =>
      c.textContent?.includes('video.example')
    )!;
    const actionBtns = [...videoCard.querySelectorAll<HTMLButtonElement>('.group__actions button')];
    actionBtns.find((b) => b.textContent === 'Focus')!.click();
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(103, { active: true }));

    actionBtns.find((b) => b.textContent === 'Suspend')!.click();
    await vi.waitFor(() => expect(discard).toHaveBeenCalledWith(103));

    const closeBtn = [...videoCard.querySelectorAll<HTMLButtonElement>('.group__actions button')].find(
      (b) => b.textContent === 'Close'
    )!;
    closeBtn.click();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith(103));
  });

  it('validates file extensions, drag-and-drop events, and Worker error responses', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mountDashboard();

    const dropZone = document.getElementById('drop-zone')!;
    const fileInput = document.getElementById('file-input') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});

    // Keyboard & drag visual states
    dropZone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    dropZone.dispatchEvent(new Event('dragenter'));
    expect(dropZone.classList.contains('drop-zone--active')).toBe(true);
    dropZone.dispatchEvent(new Event('dragleave'));
    expect(dropZone.classList.contains('drop-zone--active')).toBe(false);

    // Drop invalid file extension
    const badExt = makeFileWithBuffer('notes.txt', 'hello');
    const dropEv = new Event('drop') as Event & { dataTransfer: { files: File[] } };
    Object.defineProperty(dropEv, 'dataTransfer', { value: { files: [badExt] } });
    dropZone.dispatchEvent(dropEv);
    expect(document.getElementById('status')!.textContent).toContain('.json.gz or .json');

    // Drop valid .json file -> Worker returns error payload
    const jsonFile = makeFileWithBuffer('broken.json', '{bad');
    const dropGood = new Event('drop') as Event & { dataTransfer: { files: File[] } };
    Object.defineProperty(dropGood, 'dataTransfer', { value: { files: [jsonFile] } });
    dropZone.dispatchEvent(dropGood);

    await vi.waitFor(() => expect(MockWorker.instances).toHaveLength(1));
    MockWorker.instances[0].emitMessage({ type: 'error', id: 1, message: 'Corrupt JSON' });
    await vi.waitFor(() =>
      expect(document.getElementById('status')!.textContent).toContain('Corrupt JSON')
    );

    // Second file terminates first worker and handles worker 'error' event
    const jsonFile2 = makeFileWithBuffer('crash.json', '{}');
    const dropCrash = new Event('drop') as Event & { dataTransfer: { files: File[] } };
    Object.defineProperty(dropCrash, 'dataTransfer', { value: { files: [jsonFile2] } });
    document.body.dispatchEvent(dropCrash);

    await vi.waitFor(() => expect(MockWorker.instances).toHaveLength(2));
    expect(MockWorker.instances[0].terminated).toBe(true);
    MockWorker.instances[1].emitError('Worker crashed');
    await vi.waitFor(() =>
      expect(document.getElementById('status')!.textContent).toContain('Worker crashed')
    );
  });

  it('copies about:memory with feedback reset, ignores child button Enter on dropZone, and hides walkthrough on report load', async () => {
    await mountDashboard();

    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const copyAboutBtn = document.getElementById('copy-about-memory-btn') as HTMLButtonElement;
    const walkthrough = document.getElementById('export-walkthrough') as HTMLDetailsElement;
    const fileInput = document.getElementById('file-input') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});

    expect(walkthrough.hidden).toBe(false);
    expect(walkthrough.querySelectorAll('.walkthrough-step')).toHaveLength(3);
    expect(walkthrough.querySelectorAll('.walkthrough-step__visual svg')).toHaveLength(3);

    // Clicking or pressing Enter on the Copy about:memory button must not trigger fileInput.click()
    copyAboutBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    copyAboutBtn.click();
    await vi.waitFor(() => expect(copyAboutBtn.textContent).toBe('Copied!'));
    expect(writeText).toHaveBeenCalledWith('about:memory');
    expect(copyAboutBtn.classList.contains('btn--toggle-active')).toBe(true);
    expect(clickSpy).not.toHaveBeenCalled();

    // Repeated click resets the timer cleanly
    copyAboutBtn.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    vi.advanceTimersByTime(1800);
    expect(copyAboutBtn.textContent).toBe('Copy about:memory');
    expect(copyAboutBtn.classList.contains('btn--toggle-active')).toBe(false);

    // Clipboard failure surfaces an error status
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('Clipboard blocked'))) },
    });
    copyAboutBtn.click();
    await vi.waitFor(() =>
      expect(document.getElementById('status')!.textContent).toContain(
        'Could not copy about:memory: Clipboard blocked'
      )
    );

    // Loading a report hides the walkthrough along with the drop zone
    document.getElementById('sample-btn')!.click();
    expect(walkthrough.hidden).toBe(true);
  });

  it('places sample report and diff buttons below the export walkthrough and hides them on report load', async () => {
    await mountDashboard();

    const dropZone = document.getElementById('drop-zone')!;
    const walkthrough = document.getElementById('export-walkthrough')!;
    const sampleActions = document.getElementById('sample-actions')!;
    const sampleBtn = document.getElementById('sample-btn')!;
    const sampleDiffBtn = document.getElementById('sample-diff-btn')!;

    expect(sampleActions.hidden).toBe(false);
    expect(sampleActions.hasAttribute('data-landing-section')).toBe(true);
    expect(sampleActions.contains(sampleBtn)).toBe(true);
    expect(sampleActions.contains(sampleDiffBtn)).toBe(true);
    expect(dropZone.contains(sampleBtn)).toBe(false);
    expect(dropZone.contains(sampleDiffBtn)).toBe(false);
    expect(
      Boolean(walkthrough.compareDocumentPosition(sampleActions) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);

    sampleBtn.click();
    expect(sampleActions.hidden).toBe(true);
  });

  it('opens and closes Settings modal and toggles + persists header status pill visibility', async () => {
    await mountDashboard();

    const privacyBadge = document.getElementById('privacy-badge')!;
    const settingsBtn = document.getElementById('settings-btn') as HTMLButtonElement;
    const settingsModal = document.getElementById('settings-modal')!;
    const settingsCloseBtn = document.getElementById('settings-close-btn') as HTMLButtonElement;
    const showStatusPillInput = document.getElementById(
      'setting-show-status-pill'
    ) as HTMLInputElement;

    // Defaults: pill visible, toggle checked, modal hidden
    expect(privacyBadge.hidden).toBe(false);
    expect(showStatusPillInput.checked).toBe(true);
    expect(settingsModal.hidden).toBe(true);

    // Open via gear button and close via Escape on the landing screen
    settingsBtn.click();
    expect(settingsModal.hidden).toBe(false);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(settingsModal.hidden).toBe(true);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false');

    // Open and close via close button
    settingsBtn.click();
    expect(settingsModal.hidden).toBe(false);
    settingsCloseBtn.click();
    expect(settingsModal.hidden).toBe(true);

    // Open, toggle status pill off, and close via backdrop click
    settingsBtn.click();
    showStatusPillInput.checked = false;
    showStatusPillInput.dispatchEvent(new Event('change'));
    expect(privacyBadge.hidden).toBe(true);
    expect(localStorage.getItem('bmv.showStatusPill.v1')).toBe('false');

    settingsModal.click();
    expect(settingsModal.hidden).toBe(true);
  });

  it('restores hidden status pill preference from localStorage and re-enables during loaded report', async () => {
    localStorage.setItem('bmv.showStatusPill.v1', 'false');
    await mountDashboard(false);

    expect(document.getElementById('privacy-badge')!.hidden).toBe(true);
    expect((document.getElementById('setting-show-status-pill') as HTMLInputElement).checked).toBe(
      false
    );

    // Load sample report, open settings, re-enable pill, and verify dashboard stays open
    document.getElementById('sample-btn')!.click();
    const loadedDashboard = document.getElementById('dashboard')!;
    const toggle = document.getElementById('setting-show-status-pill') as HTMLInputElement;
    document.getElementById('settings-btn')!.click();
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));

    expect(document.getElementById('privacy-badge')!.hidden).toBe(false);
    expect(localStorage.getItem('bmv.showStatusPill.v1')).toBe('true');
    expect(loadedDashboard.hidden).toBe(false);
  });
});
