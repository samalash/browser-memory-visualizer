import { ALL_SUBSYSTEMS } from './memory';
import type { AnalyzedReport, GroupCategory, MemoryGroup, SubsystemId } from './types';

export type DiffStatus = 'grown' | 'new' | 'shrunk' | 'closed' | 'unchanged';

export interface DiffItem {
  key: string;
  displayName: string;
  category: GroupCategory;
  fullUrl: string | null;
  domain: string | null;
  extensionUuid: string | null;
  status: DiffStatus;
  baselineBytes: number;
  currentBytes: number;
  deltaBytes: number;
  subsystemDeltas: Record<SubsystemId, number>;
  baselineGroup: MemoryGroup | null;
  currentGroup: MemoryGroup | null;
}

export interface DiffReport {
  baselineFileName: string;
  currentFileName: string;
  baselineTotalBytes: number;
  currentTotalBytes: number;
  totalDeltaBytes: number;
  grownBytes: number;
  shrunkBytes: number;
  items: DiffItem[];
}

function buildMatchKeys(groups: MemoryGroup[]): Map<MemoryGroup, string> {
  const urlCounts = new Map<string, number>();
  for (const g of groups) {
    if (g.category === 'tab' && g.fullUrl) {
      urlCounts.set(g.fullUrl, (urlCounts.get(g.fullUrl) ?? 0) + 1);
    }
  }

  const assigned = new Map<MemoryGroup, string>();
  const domainRankCounters = new Map<string, number>();
  const nameRankCounters = new Map<string, number>();

  for (const g of groups) {
    if (g.category === 'extension') {
      assigned.set(g, g.extensionUuid ? `ext:${g.extensionUuid}` : g.id);
      continue;
    }

    if (g.category === 'system' || g.category === 'leak') {
      assigned.set(g, g.id);
      continue;
    }

    // Tabs: match by unique fullUrl first (resilient to PID changes across snapshots)
    if (g.fullUrl && urlCounts.get(g.fullUrl) === 1) {
      assigned.set(g, `tab-url:${g.fullUrl}`);
      continue;
    }

    if (g.domain) {
      const baseKey = g.fullUrl ? `tab-url:${g.fullUrl}` : `tab-domain:${g.domain}`;
      const rank = (domainRankCounters.get(baseKey) ?? 0) + 1;
      domainRankCounters.set(baseKey, rank);
      assigned.set(g, `${baseKey}#${rank}`);
      continue;
    }

    const rank = (nameRankCounters.get(g.displayName) ?? 0) + 1;
    nameRankCounters.set(g.displayName, rank);
    assigned.set(g, `tab-name:${g.displayName}#${rank}`);
  }

  return assigned;
}

function computeSubsystemDeltas(
  base: MemoryGroup | null,
  curr: MemoryGroup | null
): Record<SubsystemId, number> {
  const deltas = {} as Record<SubsystemId, number>;
  for (const sub of ALL_SUBSYSTEMS) {
    deltas[sub] = (curr?.subsystemTotals[sub] ?? 0) - (base?.subsystemTotals[sub] ?? 0);
  }
  return deltas;
}

export function diffReports(baseline: AnalyzedReport, current: AnalyzedReport): DiffReport {
  const baseKeys = buildMatchKeys(baseline.groups);
  const currKeys = buildMatchKeys(current.groups);

  const baseByKey = new Map<string, MemoryGroup>();
  for (const [group, key] of baseKeys.entries()) {
    baseByKey.set(key, group);
  }

  const currByKey = new Map<string, MemoryGroup>();
  for (const [group, key] of currKeys.entries()) {
    currByKey.set(key, group);
  }

  const allKeys = new Set<string>([...baseByKey.keys(), ...currByKey.keys()]);
  const items: DiffItem[] = [];

  let grownBytes = 0;
  let shrunkBytes = 0;

  for (const key of allKeys) {
    const baseGroup = baseByKey.get(key) ?? null;
    const currGroup = currByKey.get(key) ?? null;
    const ref = currGroup ?? baseGroup!;

    const baselineBytes = baseGroup?.totalBytes ?? 0;
    const currentBytes = currGroup?.totalBytes ?? 0;
    const deltaBytes = currentBytes - baselineBytes;

    let status: DiffStatus;
    if (!baseGroup && currGroup) {
      status = 'new';
    } else if (baseGroup && !currGroup) {
      status = 'closed';
    } else if (deltaBytes > 0) {
      status = 'grown';
    } else if (deltaBytes < 0) {
      status = 'shrunk';
    } else {
      status = 'unchanged';
    }

    if (deltaBytes > 0) grownBytes += deltaBytes;
    if (deltaBytes < 0) shrunkBytes += Math.abs(deltaBytes);

    items.push({
      key,
      displayName: ref.displayName,
      category: ref.category,
      fullUrl: ref.fullUrl,
      domain: ref.domain,
      extensionUuid: ref.extensionUuid,
      status,
      baselineBytes,
      currentBytes,
      deltaBytes,
      subsystemDeltas: computeSubsystemDeltas(baseGroup, currGroup),
      baselineGroup: baseGroup,
      currentGroup: currGroup,
    });
  }

  items.sort((a, b) => {
    if (b.deltaBytes !== a.deltaBytes) return b.deltaBytes - a.deltaBytes;
    return b.currentBytes - a.currentBytes;
  });

  return {
    baselineFileName: baseline.fileName,
    currentFileName: current.fileName,
    baselineTotalBytes: baseline.totalExplicitBytes,
    currentTotalBytes: current.totalExplicitBytes,
    totalDeltaBytes: current.totalExplicitBytes - baseline.totalExplicitBytes,
    grownBytes,
    shrunkBytes,
    items,
  };
}
