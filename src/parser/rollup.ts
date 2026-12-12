import { formatTabDisplayLabel } from '../format';
import { ALL_SUBSYSTEMS } from './memory';
import type { MemoryGroup, MemoryLeaf, SubsystemId } from './types';

function createEmptySubsystemTotals(): Record<SubsystemId, number> {
  return {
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
    other: 0,
  };
}

/**
 * Roll up tab and site-process groups sharing the same display domain
 * (e.g. www.example.com + example.com + example.com (process)) into a single combined group.
 * Non-tab groups and tab groups without a domain pass through unchanged.
 */
export function rollupGroupsBySite(groups: readonly MemoryGroup[]): MemoryGroup[] {
  const passthrough: MemoryGroup[] = [];
  const buckets = new Map<string, MemoryGroup[]>();

  for (const group of groups) {
    if (group.category !== 'tab' || !group.domain) {
      passthrough.push(group);
      continue;
    }

    const siteKey = formatTabDisplayLabel(group.domain);
    const existing = buckets.get(siteKey);
    if (existing) {
      existing.push(group);
    } else {
      buckets.set(siteKey, [group]);
    }
  }

  const rolledUp: MemoryGroup[] = [...passthrough];

  for (const [siteKey, bucket] of buckets.entries()) {
    if (bucket.length === 1) {
      rolledUp.push(bucket[0]);
      continue;
    }

    const processNames = new Set<string>();
    const subsystemTotals = createEmptySubsystemTotals();
    const childMap = new Map<string, MemoryLeaf>();
    let totalBytes = 0;

    for (const group of bucket) {
      totalBytes += group.totalBytes;
      for (const proc of group.processNames) {
        processNames.add(proc);
      }
      for (const sub of ALL_SUBSYSTEMS) {
        subsystemTotals[sub] += group.subsystemTotals[sub];
      }
      for (const child of group.children) {
        const key = `${child.processName}\0${child.path}`;
        const existingChild = childMap.get(key);
        if (existingChild) {
          existingChild.bytes += child.bytes;
        } else {
          childMap.set(key, {
            path: child.path,
            bytes: child.bytes,
            subsystem: child.subsystem,
            processName: child.processName,
          });
        }
      }
    }

    const children = [...childMap.values()].sort((a, b) => b.bytes - a.bytes);

    rolledUp.push({
      id: `site-rollup:${siteKey}`,
      displayName: siteKey,
      category: 'tab',
      fullUrl: null,
      domain: siteKey,
      extensionUuid: null,
      extensionAddonId: null,
      extensionAutoName: null,
      processNames: [...processNames],
      totalBytes,
      subsystemTotals,
      children,
      totalChildCount: children.length,
      mergedGroupCount: bucket.length,
    });
  }

  rolledUp.sort((a, b) => b.totalBytes - a.totalBytes);
  return rolledUp;
}
