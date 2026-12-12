// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeMemoryReport } from '../src/parser/memory';
import type { MemoryGroup, RawMemoryReport, SubsystemId } from '../src/parser/types';
import { MemoryTreemap, type TreemapItem } from '../src/ui/treemap';
import { MB, SYNTHETIC_REPORT } from './fixtures/sample-report';

interface SpyCtx {
  fillRect: ReturnType<typeof vi.fn>;
  strokeRect: ReturnType<typeof vi.fn>;
  fillText: ReturnType<typeof vi.fn>;
  clearRect: ReturnType<typeof vi.fn>;
  setTransform: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  beginPath: ReturnType<typeof vi.fn>;
  rect: ReturnType<typeof vi.fn>;
  clip: ReturnType<typeof vi.fn>;
  measureText: ReturnType<typeof vi.fn>;
  createLinearGradient: ReturnType<typeof vi.fn>;
  gradientAddColorStop: ReturnType<typeof vi.fn>;
}

function createSpyCtx(): SpyCtx {
  const gradientAddColorStop = vi.fn();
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
    measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
    createLinearGradient: vi.fn(() => ({ addColorStop: gradientAddColorStop })),
    gradientAddColorStop,
  };
}

function buildLargeGroupItems(): { items: TreemapItem[]; manyPathsGroup: MemoryGroup } {
  // Build a report where one tab has 45 distinct js paths so Level 2 triggers "Other N paths"
  const reports: RawMemoryReport['reports'] = [];
  for (let i = 1; i <= 45; i++) {
    reports.push({
      process: 'webIsolated=https://heavy-app.example.com (pid 101)',
      path: `explicit/window-objects/top(https:\\\\heavy-app.example.com\\workspace\\very-long-route-name-${i}, id=1)/active/window(https:\\\\heavy-app.example.com\\workspace)/js-realm(https:\\\\heavy-app.example.com\\workspace)/classes/class(ArrayBuffer)/objects/non-heap/chunk-${i}`,
      kind: 1,
      units: 0,
      amount: (50 - i) * MB,
    });
  }
  reports.push({
    process: 'webIsolated=https://heavy-app.example.com (pid 101)',
    path: 'explicit/window-objects/top(https:\\\\heavy-app.example.com\\workspace\\very-long-route-name-1, id=1)/active/window(https:\\\\heavy-app.example.com\\workspace)/dom/element-nodes',
    kind: 1,
    units: 0,
    amount: 20 * MB,
  });
  reports.push({
    process: 'Main Process (pid 1)',
    path: 'explicit/storage/sqlite/places.sqlite',
    kind: 1,
    units: 0,
    amount: 120 * MB,
  });

  const analyzed = analyzeMemoryReport({ reports });
  const items: TreemapItem[] = analyzed.groups.map((group) => ({
    id: group.id,
    label:
      group.category === 'tab'
        ? `Extremely Long Tab Title For Testing Truncation (${group.displayName})`
        : group.displayName,
    bytes: group.totalBytes,
    category: group.category,
    group,
  }));

  const manyPathsGroup = analyzed.groups.find((g) => g.category === 'tab')!;
  return { items, manyPathsGroup };
}

describe('MemoryTreemap', () => {
  let container: HTMLDivElement;
  let breadcrumbEl: HTMLDivElement;
  let tooltipEl: HTMLDivElement;
  let spyCtx: SpyCtx;
  let containerWidth = 800;
  let resizeCallback: ResizeObserverCallback | null = null;
  let resizeDisconnect: ReturnType<typeof vi.fn>;
  let colorChangeListener: (() => void) | null = null;
  let colorRemoveListener: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    breadcrumbEl = document.createElement('div');
    tooltipEl = document.createElement('div');
    tooltipEl.hidden = true;
    document.body.append(container, breadcrumbEl, tooltipEl);

    containerWidth = 800;
    Object.defineProperty(container, 'clientWidth', {
      configurable: true,
      get: () => containerWidth,
    });

    spyCtx = createSpyCtx();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      return spyCtx as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          left: 0,
          top: 0,
          right: containerWidth,
          bottom: 336,
          width: containerWidth,
          height: 336,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    );

    resizeDisconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          resizeCallback = cb;
        }
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = resizeDisconnect;
      }
    );

    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(16);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    colorRemoveListener = vi.fn();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      media: '(prefers-color-scheme: light)',
      addEventListener: (_event: string, fn: () => void) => {
        colorChangeListener = fn;
      },
      removeEventListener: colorRemoveListener,
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('throws if 2D canvas context cannot be created', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(
      () =>
        new MemoryTreemap({
          container,
          breadcrumbEl,
          tooltipEl,
          onSelectGroup: vi.fn(),
        })
    ).toThrow(/2D canvas context/i);
  });

  it('renders empty state when there are no positive entries', () => {
    const map = new MemoryTreemap({
      container,
      breadcrumbEl,
      tooltipEl,
      onSelectGroup: vi.fn(),
    });
    map.setData([]);

    expect(spyCtx.fillText).toHaveBeenCalledWith(
      'No positive memory entries match the current filter.',
      expect.any(Number),
      expect.any(Number)
    );
    expect(breadcrumbEl.textContent).toBe('All Memory');
    map.destroy();
  });

  it('supports hover tooltips, 3-level drill-down clicks, breadcrumbs, and >40 path aggregation', () => {
    const onSelectGroup = vi.fn();
    const onSelectSubsystem = vi.fn();
    const onZoomChange = vi.fn();
    const { items, manyPathsGroup } = buildLargeGroupItems();

    const map = new MemoryTreemap({
      container,
      breadcrumbEl,
      tooltipEl,
      onSelectGroup,
      onSelectSubsystem,
      onZoomChange,
    });
    map.setData(items);

    // Label truncation occurred for the long tab label
    const drawnTexts = spyCtx.fillText.mock.calls.map((c) => String(c[0]));
    expect(drawnTexts.some((t) => t.endsWith('…'))).toBe(true);

    const canvas = container.querySelector('canvas')!;
    // Hover over top-left tile (biggest group: manyPathsGroup)
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 25, clientY: 25 }));
    expect(tooltipEl.hidden).toBe(false);
    expect(tooltipEl.textContent).toContain('Extremely Long Tab Title');
    expect(tooltipEl.textContent).toContain('JavaScript:');
    expect(canvas.style.cursor).toBe('pointer');

    // Hover outside bounds hides tooltip
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: -10, clientY: -10 }));
    expect(tooltipEl.hidden).toBe(true);
    expect(canvas.style.cursor).toBe('default');

    // Hover again and mouseleave clears hover
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 25, clientY: 25 }));
    canvas.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tooltipEl.hidden).toBe(true);

    // Click Level 0 -> zooms into manyPathsGroup (Level 1)
    canvas.dispatchEvent(new MouseEvent('click', { clientX: 25, clientY: 25 }));
    expect(map.getZoomedGroupId()).toBe(manyPathsGroup.id);
    expect(onSelectGroup).toHaveBeenCalledWith(manyPathsGroup.id);
    expect(onZoomChange).toHaveBeenCalledWith(manyPathsGroup.id);
    expect(breadcrumbEl.textContent).toContain('Subsystems');

    // Click Level 1 top-left tile (JavaScript subsystem) -> zooms into Level 2
    canvas.dispatchEvent(new MouseEvent('click', { clientX: 25, clientY: 25 }));
    expect(map.getZoomedSubsystem()).toBe('js');
    expect(onSelectSubsystem).toHaveBeenCalledWith(manyPathsGroup.id, 'js');
    expect(breadcrumbEl.textContent).toContain('JavaScript');
    expect(breadcrumbEl.textContent).toContain('Top paths');

    // Hover Level 2 path tile shows rawPath & processName
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 25, clientY: 25 }));
    expect(tooltipEl.hidden).toBe(false);
    expect(tooltipEl.textContent).toContain('Process:');
    expect(tooltipEl.textContent).toContain('explicit/window-objects');

    // Clicking Level 2 tile invokes onSelectGroup
    onSelectGroup.mockClear();
    canvas.dispatchEvent(new MouseEvent('click', { clientX: 25, clientY: 25 }));
    expect(onSelectGroup).toHaveBeenCalledWith(manyPathsGroup.id);

    // Clicking group breadcrumb steps back to Level 1
    const crumbs = breadcrumbEl.querySelectorAll<HTMLButtonElement>('button.treemap-crumb');
    expect(crumbs).toHaveLength(2);
    crumbs[1].click();
    expect(map.getZoomedGroupId()).toBe(manyPathsGroup.id);
    expect(map.getZoomedSubsystem()).toBeNull();
    expect(onSelectSubsystem).toHaveBeenLastCalledWith(manyPathsGroup.id, null);

    // Clicking All Memory breadcrumb returns to Level 0
    crumbs[0].click();
    expect(map.getZoomedGroupId()).toBeNull();

    map.destroy();
  });

  it('supports keyboard navigation, Escape stepping out, blur, cushion shading, and diff tiles', () => {
    const report = analyzeMemoryReport(SYNTHETIC_REPORT);
    const items: TreemapItem[] = report.groups.slice(0, 3).map((group, idx) => ({
      id: group.id,
      label: group.displayName,
      bytes: group.totalBytes,
      deltaBytes: idx === 0 ? 15 * MB : undefined,
      category: group.category,
      group,
    }));

    const onSelectSubsystem = vi.fn();
    const map = new MemoryTreemap({
      container,
      breadcrumbEl,
      tooltipEl,
      onSelectGroup: vi.fn(),
      onSelectSubsystem,
    });
    map.setData(items);

    const canvas = container.querySelector('canvas')!;

    // Toggle cushion shading
    expect(map.isCushionShadingEnabled()).toBe(false);
    map.setCushionShading(true);
    expect(map.isCushionShadingEnabled()).toBe(true);
    expect(spyCtx.createLinearGradient).toHaveBeenCalled();
    map.setCushionShading(true); // no-op when unchanged

    // Arrow navigation shows tooltip & moves focus across leaves
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(tooltipEl.hidden).toBe(false);
    expect(tooltipEl.textContent).toContain('positive growth');

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));

    // Enter activates focused tile -> Level 1
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    const zoomedId = map.getZoomedGroupId();
    expect(zoomedId).not.toBeNull();

    // ArrowRight + Space -> Level 2
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(map.getZoomedSubsystem()).not.toBeNull();

    // Escape steps Level 2 -> Level 1 -> Level 0
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(map.getZoomedSubsystem()).toBeNull();
    expect(map.getZoomedGroupId()).toBe(zoomedId);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(map.getZoomedGroupId()).toBeNull();

    // Blur clears focus
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    canvas.dispatchEvent(new Event('blur'));
    expect(tooltipEl.hidden).toBe(true);

    // Zoom preservation & invalid subsystem clearing on setData
    const firstSub = (Object.keys(items[0].group.subsystemTotals) as SubsystemId[]).find(
      (k) => items[0].group.subsystemTotals[k] > 0
    )!;
    map.zoomToSubsystem(items[0].id, firstSub);
    expect(map.getZoomedSubsystem()).not.toBeNull();

    // Updating group so subsystem total becomes 0 clears zoomedSubsystem
    const zeroSubGroup: MemoryGroup = {
      ...items[0].group,
      subsystemTotals: {
        ...items[0].group.subsystemTotals,
        js: 0,
        dom: 0,
        images: 0,
        layout: 0,
        workers: 0,
        gfx: 0,
        storage: 0,
        network: 0,
        'heap-overhead': 0,
        'heap-unclassified': 0,
        other: 100,
      },
    };
    map.setData([{ ...items[0], group: zeroSubGroup }], true);
    expect(map.getZoomedSubsystem()).toBeNull();

    map.setData(items, false);
    expect(map.getZoomedGroupId()).toBeNull();

    // ResizeObserver & color-scheme change listeners
    containerWidth = 960;
    resizeCallback?.([{ contentRect: { width: 960 } } as ResizeObserverEntry], {} as ResizeObserver);
    colorChangeListener?.();
    expect(spyCtx.clearRect).toHaveBeenCalled();

    map.destroy();
    expect(resizeDisconnect).toHaveBeenCalled();
    expect(colorRemoveListener).toHaveBeenCalled();
  });
});
