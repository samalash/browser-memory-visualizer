import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from 'd3-hierarchy';
import { formatBytes, formatPercent, formatReadablePath, formatSignedBytes } from '../format';
import { ALL_SUBSYSTEMS, SUBSYSTEM_LABELS } from '../parser/memory';
import type { GroupCategory, MemoryGroup, SubsystemId } from '../parser/types';

export interface TreemapItem {
  id: string;
  label: string;
  bytes: number;
  deltaBytes?: number;
  category: GroupCategory;
  group: MemoryGroup;
}

interface TreeNodeData {
  name: string;
  value?: number;
  id?: string;
  category?: GroupCategory;
  subsystem?: SubsystemId;
  deltaBytes?: number;
  rawPath?: string;
  processName?: string;
  group?: MemoryGroup;
  children?: TreeNodeData[];
}

export interface TreemapOptions {
  container: HTMLElement;
  breadcrumbEl: HTMLElement;
  tooltipEl: HTMLElement;
  onSelectGroup: (groupId: string) => void;
  onSelectSubsystem?: (groupId: string, subsystem: SubsystemId | null) => void;
  onZoomChange?: (zoomedGroupId: string | null) => void;
}

const MAX_PATH_TILES = 40;

const CATEGORY_PALETTE: Record<GroupCategory, [string, string]> = {
  tab: ['#1d4ed8', '#3b82f6'],
  extension: ['#6d28d9', '#a78bfa'],
  system: ['#334155', '#64748b'],
};

export const SUBSYSTEM_COLORS: Record<SubsystemId, string> = {
  js: '#f59e0b',
  dom: '#3b82f6',
  images: '#ec4899',
  layout: '#14b8a6',
  workers: '#8b5cf6',
  gfx: '#06b6d4',
  storage: '#10b981',
  network: '#6366f1',
  'heap-overhead': '#64748b',
  'heap-unclassified': '#ef4444',
  other: '#475569',
};

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - clamped) + ((b >> 16) & 255) * clamped);
  const g = Math.round(((a >> 8) & 255) * (1 - clamped) + ((b >> 8) & 255) * clamped);
  const bl = Math.round((a & 255) * (1 - clamped) + (b & 255) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

export class MemoryTreemap {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly breadcrumbEl: HTMLElement;
  private readonly tooltipEl: HTMLElement;
  private readonly onSelectGroup: (groupId: string) => void;
  private readonly onSelectSubsystem?: (groupId: string, subsystem: SubsystemId | null) => void;
  private readonly onZoomChange?: (zoomedGroupId: string | null) => void;
  private readonly resizeObserver: ResizeObserver;
  private readonly colorSchemeMedia: MediaQueryList | null;
  private readonly onColorSchemeChange: () => void;

  private items: TreemapItem[] = [];
  private zoomedGroupId: string | null = null;
  private zoomedSubsystem: SubsystemId | null = null;
  private cushionShading = false;
  private leaves: HierarchyRectangularNode<TreeNodeData>[] = [];
  private hoveredLeaf: HierarchyRectangularNode<TreeNodeData> | null = null;
  private focusedLeafIndex = -1;
  private totalRootBytes = 0;
  private resizeRafId: number | null = null;
  private lastMeasuredWidth = 0;

  constructor(options: TreemapOptions) {
    this.container = options.container;
    this.breadcrumbEl = options.breadcrumbEl;
    this.tooltipEl = options.tooltipEl;
    this.onSelectGroup = options.onSelectGroup;
    this.onSelectSubsystem = options.onSelectSubsystem;
    this.onZoomChange = options.onZoomChange;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'treemap-canvas';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Interactive memory usage treemap');
    this.container.replaceChildren(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for treemap.');
    }
    this.ctx = ctx;

    this.bindEvents();

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      const nextWidth = Math.floor(entry?.contentRect.width ?? this.container.clientWidth);
      if (nextWidth <= 0 || nextWidth === this.lastMeasuredWidth) return;
      if (this.resizeRafId !== null) {
        cancelAnimationFrame(this.resizeRafId);
      }
      this.resizeRafId = requestAnimationFrame(() => {
        this.resizeRafId = null;
        this.render();
      });
    });
    this.resizeObserver.observe(this.container);

    this.colorSchemeMedia =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)')
        : null;
    this.onColorSchemeChange = () => {
      this.render();
    };
    this.colorSchemeMedia?.addEventListener?.('change', this.onColorSchemeChange);
  }

  public setData(items: TreemapItem[], preserveZoom = true): void {
    this.items = items.filter((item) => item.bytes > 0);
    const zoomedItem =
      preserveZoom && this.zoomedGroupId
        ? this.items.find((item) => item.id === this.zoomedGroupId) ?? null
        : null;
    if (!zoomedItem) {
      this.zoomedGroupId = null;
      this.zoomedSubsystem = null;
    } else if (
      this.zoomedSubsystem &&
      zoomedItem.group.subsystemTotals[this.zoomedSubsystem] <= 0
    ) {
      this.zoomedSubsystem = null;
    }
    this.hoveredLeaf = null;
    this.focusedLeafIndex = -1;
    this.hideTooltip();
    this.render();
  }

  public zoomToGroup(groupId: string | null): void {
    if (groupId && !this.items.some((item) => item.id === groupId)) {
      return;
    }
    this.zoomedGroupId = groupId;
    this.zoomedSubsystem = null;
    this.hoveredLeaf = null;
    this.focusedLeafIndex = -1;
    this.hideTooltip();
    this.onZoomChange?.(groupId);
    this.render();
  }

  public zoomToSubsystem(groupId: string, subsystem: SubsystemId | null): void {
    const item = this.items.find((entry) => entry.id === groupId);
    if (!item) return;
    if (subsystem && item.group.subsystemTotals[subsystem] <= 0) return;

    this.zoomedGroupId = groupId;
    this.zoomedSubsystem = subsystem;
    this.hoveredLeaf = null;
    this.focusedLeafIndex = -1;
    this.hideTooltip();
    this.onZoomChange?.(groupId);
    this.render();
  }

  public getZoomedGroupId(): string | null {
    return this.zoomedGroupId;
  }

  public getZoomedSubsystem(): SubsystemId | null {
    return this.zoomedSubsystem;
  }

  public setCushionShading(enabled: boolean): void {
    if (this.cushionShading === enabled) return;
    this.cushionShading = enabled;
    this.draw();
  }

  public isCushionShadingEnabled(): boolean {
    return this.cushionShading;
  }

  public destroy(): void {
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    this.resizeObserver.disconnect();
    this.colorSchemeMedia?.removeEventListener?.('change', this.onColorSchemeChange);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('mousemove', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = this.hitTest(x, y);

      if (hit !== this.hoveredLeaf) {
        this.hoveredLeaf = hit;
        this.draw();
      }

      if (hit) {
        this.canvas.style.cursor = 'pointer';
        this.showTooltip(hit, event.clientX, event.clientY);
      } else {
        this.canvas.style.cursor = 'default';
        this.hideTooltip();
      }
    });

    this.canvas.addEventListener('mouseleave', () => {
      if (this.hoveredLeaf) {
        this.hoveredLeaf = null;
        this.draw();
      }
      this.hideTooltip();
    });

    this.canvas.addEventListener('click', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = this.hitTest(x, y);
      if (!hit) return;
      this.activateLeaf(hit);
    });

    this.canvas.addEventListener('blur', () => {
      if (this.focusedLeafIndex !== -1) {
        this.focusedLeafIndex = -1;
        this.draw();
      }
      if (!this.hoveredLeaf) {
        this.hideTooltip();
      }
    });

    this.canvas.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (this.zoomedGroupId && this.zoomedSubsystem) {
          const gid = this.zoomedGroupId;
          this.zoomToSubsystem(gid, null);
          this.onSelectSubsystem?.(gid, null);
        } else if (this.zoomedGroupId) {
          const prevGroupId = this.zoomedGroupId;
          this.zoomToGroup(null);
          this.onSelectSubsystem?.(prevGroupId, null);
        }
        return;
      }

      if (this.leaves.length === 0) return;

      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault();
        this.focusedLeafIndex =
          this.focusedLeafIndex < 0 ? 0 : (this.focusedLeafIndex + 1) % this.leaves.length;
        this.draw();
        this.showTooltipForLeafCenter(this.leaves[this.focusedLeafIndex]);
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault();
        this.focusedLeafIndex =
          this.focusedLeafIndex <= 0 ? this.leaves.length - 1 : this.focusedLeafIndex - 1;
        this.draw();
        this.showTooltipForLeafCenter(this.leaves[this.focusedLeafIndex]);
        return;
      }

      if ((event.key === 'Enter' || event.key === ' ') && this.focusedLeafIndex >= 0) {
        event.preventDefault();
        const leaf = this.leaves[this.focusedLeafIndex];
        if (leaf) {
          this.activateLeaf(leaf);
        }
      }
    });
  }

  private activateLeaf(hit: HierarchyRectangularNode<TreeNodeData>): void {
    if (!this.zoomedGroupId && hit.data.id) {
      this.zoomToGroup(hit.data.id);
      this.onSelectGroup(hit.data.id);
    } else if (this.zoomedGroupId && !this.zoomedSubsystem && hit.data.subsystem) {
      const gid = this.zoomedGroupId;
      this.zoomToSubsystem(gid, hit.data.subsystem);
      this.onSelectSubsystem?.(gid, hit.data.subsystem);
    } else if (this.zoomedGroupId) {
      this.onSelectGroup(this.zoomedGroupId);
    }
  }

  private showTooltipForLeafCenter(leaf: HierarchyRectangularNode<TreeNodeData> | undefined): void {
    if (!leaf) return;
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.left + (leaf.x0 + leaf.x1) / 2;
    const cy = rect.top + (leaf.y0 + leaf.y1) / 2;
    this.showTooltip(leaf, cx, cy);
  }

  private hitTest(x: number, y: number): HierarchyRectangularNode<TreeNodeData> | null {
    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const leaf = this.leaves[i];
      if (x >= leaf.x0 && x <= leaf.x1 && y >= leaf.y0 && y <= leaf.y1) {
        return leaf;
      }
    }
    return null;
  }

  private buildTreeData(): TreeNodeData {
    const zoomedItem = this.zoomedGroupId
      ? this.items.find((item) => item.id === this.zoomedGroupId) ?? null
      : null;

    if (zoomedItem && this.zoomedSubsystem) {
      const matching = zoomedItem.group.children.filter(
        (child) => child.subsystem === this.zoomedSubsystem && child.bytes > 0
      );
      const top = matching.slice(0, MAX_PATH_TILES);
      const children: TreeNodeData[] = top.map((child) => ({
        name: formatReadablePath(child.path),
        value: child.bytes,
        subsystem: child.subsystem,
        category: zoomedItem.category,
        rawPath: child.path,
        processName: child.processName,
        group: zoomedItem.group,
      }));
      if (matching.length > MAX_PATH_TILES) {
        const rest = matching.slice(MAX_PATH_TILES);
        const restBytes = rest.reduce((sum, c) => sum + c.bytes, 0);
        if (restBytes > 0) {
          children.push({
            name: `Other ${rest.length} paths`,
            value: restBytes,
            subsystem: this.zoomedSubsystem,
            category: zoomedItem.category,
            group: zoomedItem.group,
          });
        }
      }
      return {
        name: SUBSYSTEM_LABELS[this.zoomedSubsystem],
        children,
      };
    }

    if (zoomedItem) {
      const children: TreeNodeData[] = [];
      for (const sub of ALL_SUBSYSTEMS) {
        const val = zoomedItem.group.subsystemTotals[sub];
        if (val > 0) {
          children.push({
            name: SUBSYSTEM_LABELS[sub],
            value: val,
            subsystem: sub,
            category: zoomedItem.category,
            group: zoomedItem.group,
          });
        }
      }
      return {
        name: zoomedItem.label,
        children,
      };
    }

    return {
      name: 'All Memory',
      children: this.items.map((item) => ({
        name: item.label,
        value: item.bytes,
        id: item.id,
        category: item.category,
        deltaBytes: item.deltaBytes,
        group: item.group,
      })),
    };
  }

  private renderBreadcrumbs(): void {
    this.breadcrumbEl.replaceChildren();
    const zoomedItem = this.zoomedGroupId
      ? this.items.find((item) => item.id === this.zoomedGroupId) ?? null
      : null;

    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = 'treemap-crumb' + (zoomedItem ? '' : ' treemap-crumb--active');
    rootBtn.textContent = 'All Memory';
    rootBtn.addEventListener('click', () => {
      if (this.zoomedGroupId) {
        const prevGroupId = this.zoomedGroupId;
        this.zoomToGroup(null);
        this.onSelectSubsystem?.(prevGroupId, null);
      }
    });
    this.breadcrumbEl.append(rootBtn);

    if (zoomedItem && this.zoomedSubsystem) {
      const sep1 = document.createElement('span');
      sep1.className = 'treemap-crumb__sep';
      sep1.textContent = '›';

      const groupBtn = document.createElement('button');
      groupBtn.type = 'button';
      groupBtn.className = 'treemap-crumb';
      groupBtn.textContent = `${zoomedItem.label} (${formatBytes(zoomedItem.bytes)})`;
      groupBtn.addEventListener('click', () => {
        this.zoomToSubsystem(zoomedItem.id, null);
        this.onSelectSubsystem?.(zoomedItem.id, null);
      });

      const sep2 = document.createElement('span');
      sep2.className = 'treemap-crumb__sep';
      sep2.textContent = '›';

      const subBytes = zoomedItem.group.subsystemTotals[this.zoomedSubsystem];
      const subSpan = document.createElement('span');
      subSpan.className = 'treemap-crumb treemap-crumb--active';
      subSpan.textContent = `${SUBSYSTEM_LABELS[this.zoomedSubsystem]} (${formatBytes(subBytes)} · Top paths)`;

      const hint = document.createElement('span');
      hint.className = 'treemap-crumb__hint';
      hint.textContent = 'Press Esc to go back';

      this.breadcrumbEl.append(sep1, groupBtn, sep2, subSpan, hint);
    } else if (zoomedItem) {
      const sep = document.createElement('span');
      sep.className = 'treemap-crumb__sep';
      sep.textContent = '›';

      const currentSpan = document.createElement('span');
      currentSpan.className = 'treemap-crumb treemap-crumb--active';
      currentSpan.textContent = `${zoomedItem.label} (${formatBytes(zoomedItem.bytes)} · Subsystems)`;

      const hint = document.createElement('span');
      hint.className = 'treemap-crumb__hint';
      hint.textContent = 'Click a subsystem tile to zoom into paths · Esc to zoom out';

      this.breadcrumbEl.append(sep, currentSpan, hint);
    } else if (this.items.length > 0) {
      const hint = document.createElement('span');
      hint.className = 'treemap-crumb__hint';
      hint.textContent = 'Click any tile to inspect its subsystems (or use arrow keys + Enter)';
      this.breadcrumbEl.append(hint);
    }
  }

  public render(): void {
    this.renderBreadcrumbs();

    const width = Math.max(260, Math.floor(this.container.clientWidth));
    this.lastMeasuredWidth = Math.floor(this.container.clientWidth);
    const height = Math.max(260, Math.min(440, Math.round(width * 0.42)));
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1);

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const treeData = this.buildTreeData();
    if (!treeData.children || treeData.children.length === 0) {
      this.leaves = [];
      this.totalRootBytes = 0;
      this.drawEmpty(width, height);
      return;
    }

    const root = hierarchy<TreeNodeData>(treeData)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    const layout = treemap<TreeNodeData>()
      .tile(treemapSquarify.ratio(1.35))
      .size([width, height])
      .paddingInner(2)
      .paddingOuter(2)
      .round(true);

    const laidOut = layout(root);
    this.leaves = laidOut.leaves();
    this.totalRootBytes = laidOut.value ?? 0;

    this.draw();
  }

  private getThemeColor(varName: string, fallback: string): string {
    const val = getComputedStyle(this.container).getPropertyValue(varName).trim();
    return val || fallback;
  }

  private drawEmpty(width: number, height: number): void {
    this.ctx.clearRect(0, 0, width, height);
    this.ctx.fillStyle = this.getThemeColor('--treemap-empty-bg', '#141d2b');
    this.ctx.fillRect(0, 0, width, height);
    this.ctx.fillStyle = this.getThemeColor('--treemap-empty-text', '#9aa8bc');
    this.ctx.font = '14px system-ui, -apple-system, sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('No positive memory entries match the current filter.', width / 2, height / 2);
  }

  private getLeafFillColor(leaf: HierarchyRectangularNode<TreeNodeData>, maxVal: number): string {
    if (leaf.data.subsystem) {
      return SUBSYSTEM_COLORS[leaf.data.subsystem];
    }
    const category = leaf.data.category ?? 'system';
    const [low, high] = CATEGORY_PALETTE[category];
    const ratio = maxVal > 0 ? Math.sqrt((leaf.value ?? 0) / maxVal) : 0.5;
    return lerpHex(low, high, ratio);
  }

  private draw(): void {
    const width = this.canvas.clientWidth || 600;
    const height = this.canvas.clientHeight || 320;

    this.ctx.clearRect(0, 0, width, height);
    this.ctx.fillStyle = this.getThemeColor('--treemap-bg', '#0c121b');
    this.ctx.fillRect(0, 0, width, height);

    if (this.leaves.length === 0) return;
    const maxVal = this.leaves[0]?.value ?? 0;
    const focusedLeaf =
      this.focusedLeafIndex >= 0 ? this.leaves[this.focusedLeafIndex] ?? null : null;

    for (const leaf of this.leaves) {
      const w = leaf.x1 - leaf.x0;
      const h = leaf.y1 - leaf.y0;
      if (w < 1 || h < 1) continue;

      const isActive = leaf === this.hoveredLeaf || leaf === focusedLeaf;
      const fill = this.getLeafFillColor(leaf, maxVal);

      this.ctx.fillStyle = fill;
      this.ctx.fillRect(leaf.x0, leaf.y0, w, h);

      if (this.cushionShading && w >= 4 && h >= 4) {
        const vGrad = this.ctx.createLinearGradient(leaf.x0, leaf.y0, leaf.x0, leaf.y1);
        vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
        vGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
        vGrad.addColorStop(1, 'rgba(0, 0, 0, 0.3)');
        this.ctx.fillStyle = vGrad;
        this.ctx.fillRect(leaf.x0, leaf.y0, w, h);

        const hGrad = this.ctx.createLinearGradient(leaf.x0, leaf.y0, leaf.x1, leaf.y0);
        hGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
        hGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
        hGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
        this.ctx.fillStyle = hGrad;
        this.ctx.fillRect(leaf.x0, leaf.y0, w, h);

        if (isActive) {
          this.ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          this.ctx.fillRect(leaf.x0, leaf.y0, w, h);
        }
      } else {
        // Subtle glossy top highlight
        this.ctx.fillStyle = isActive ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
        this.ctx.fillRect(leaf.x0, leaf.y0, w, Math.min(4, h));
      }

      this.ctx.strokeStyle = isActive ? '#ffffff' : 'rgba(10, 14, 22, 0.72)';
      this.ctx.lineWidth = isActive ? 2 : 1;
      this.ctx.strokeRect(leaf.x0 + 0.5, leaf.y0 + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));

      if (w >= 54 && h >= 24) {
        this.drawTileLabel(leaf, w, h);
      }
    }
  }

  private drawTileLabel(
    leaf: HierarchyRectangularNode<TreeNodeData>,
    w: number,
    h: number
  ): void {
    const padX = 6;
    const padY = 5;
    const maxTextWidth = w - padX * 2;
    if (maxTextWidth < 20) return;

    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(leaf.x0 + 2, leaf.y0 + 2, w - 4, h - 4);
    this.ctx.clip();

    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'top';
    this.ctx.fillStyle = '#f8fafc';
    this.ctx.font = '600 12px system-ui, -apple-system, sans-serif';

    const title = this.truncateText(leaf.data.name, maxTextWidth);
    this.ctx.fillText(title, leaf.x0 + padX, leaf.y0 + padY);

    if (h >= 40) {
      this.ctx.font = '500 11px system-ui, -apple-system, sans-serif';
      this.ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
      const valueText =
        leaf.data.deltaBytes !== undefined
          ? `${formatSignedBytes(leaf.data.deltaBytes)}`
          : formatBytes(leaf.value ?? 0);
      this.ctx.fillText(this.truncateText(valueText, maxTextWidth), leaf.x0 + padX, leaf.y0 + padY + 15);
    }

    this.ctx.restore();
  }

  private truncateText(text: string, maxWidth: number): string {
    if (this.ctx.measureText(text).width <= maxWidth) return text;
    const ellipsis = '…';
    let end = text.length;
    while (end > 1 && this.ctx.measureText(text.slice(0, end) + ellipsis).width > maxWidth) {
      end--;
    }
    return text.slice(0, end) + ellipsis;
  }

  private showTooltip(
    leaf: HierarchyRectangularNode<TreeNodeData>,
    clientX: number,
    clientY: number
  ): void {
    const value = leaf.value ?? 0;
    const pct = formatPercent(value, this.totalRootBytes);

    this.tooltipEl.replaceChildren();

    const title = document.createElement('div');
    title.className = 'treemap-tooltip__title';
    title.textContent = leaf.data.name;

    const metric = document.createElement('div');
    metric.className = 'treemap-tooltip__metric';
    metric.textContent =
      leaf.data.deltaBytes !== undefined
        ? `${formatSignedBytes(leaf.data.deltaBytes)} (${pct} of positive growth)`
        : `${formatBytes(value)} · ${pct}`;

    this.tooltipEl.append(title, metric);

    if (leaf.data.rawPath) {
      const rawEl = document.createElement('div');
      rawEl.className = 'treemap-tooltip__url';
      rawEl.textContent = leaf.data.rawPath;
      this.tooltipEl.append(rawEl);
    }

    if (leaf.data.processName) {
      const procEl = document.createElement('div');
      procEl.className = 'treemap-tooltip__subs';
      procEl.textContent = `Process: ${leaf.data.processName}`;
      this.tooltipEl.append(procEl);
    }

    if (leaf.data.group?.fullUrl && !leaf.data.subsystem) {
      const url = document.createElement('div');
      url.className = 'treemap-tooltip__url';
      url.textContent = leaf.data.group.fullUrl;
      this.tooltipEl.append(url);
    }

    if (leaf.data.group && !leaf.data.subsystem) {
      const topSubs = ALL_SUBSYSTEMS.map((s) => ({
        label: SUBSYSTEM_LABELS[s],
        bytes: leaf.data.group!.subsystemTotals[s],
      }))
        .filter((s) => s.bytes > 0)
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3);

      if (topSubs.length > 0) {
        const subLine = document.createElement('div');
        subLine.className = 'treemap-tooltip__subs';
        subLine.textContent = topSubs.map((s) => `${s.label}: ${formatBytes(s.bytes)}`).join(' · ');
        this.tooltipEl.append(subLine);
      }
    }

    this.tooltipEl.hidden = false;

    const offset = 14;
    const maxLeft = window.innerWidth - this.tooltipEl.offsetWidth - 12;
    const maxTop = window.innerHeight - this.tooltipEl.offsetHeight - 12;
    const left = Math.max(8, Math.min(maxLeft, clientX + offset));
    const top = Math.max(8, Math.min(maxTop, clientY + offset));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.hidden = true;
  }
}
