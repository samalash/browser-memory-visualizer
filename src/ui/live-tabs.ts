import type { MemoryGroup } from '../parser/types';

export interface LiveTabInfo {
  id: number;
  windowId?: number;
  url?: string;
  title?: string;
  active?: boolean;
  discarded?: boolean;
}

export type LiveTabMatch =
  | { status: 'open'; tab: LiveTabInfo }
  | { status: 'closed' };

function stripUrlHash(url: string): string {
  const hashIdx = url.indexOf('#');
  return hashIdx === -1 ? url : url.slice(0, hashIdx);
}

/**
 * Matches analyzed tab groups (with a non-null fullUrl) 1-to-1 against currently open browser tabs.
 * Pass 1 matches exact URLs; Pass 2 falls back to hash-stripped URLs; remaining tab groups are marked closed.
 */
export function matchGroupsToLiveTabs(
  groups: readonly MemoryGroup[],
  liveTabs: readonly LiveTabInfo[]
): Map<string, LiveTabMatch> {
  const matches = new Map<string, LiveTabMatch>();
  const usedTabIndices = new Set<number>();

  const tabGroups = groups.filter((g) => g.category === 'tab' && Boolean(g.fullUrl));
  const unmatched: MemoryGroup[] = [];

  // Pass 1: exact URL match
  for (const group of tabGroups) {
    const targetUrl = group.fullUrl!;
    const idx = liveTabs.findIndex(
      (tab, i) => !usedTabIndices.has(i) && tab.url === targetUrl
    );
    if (idx !== -1) {
      usedTabIndices.add(idx);
      matches.set(group.id, { status: 'open', tab: liveTabs[idx] });
    } else {
      unmatched.push(group);
    }
  }

  // Pass 2: hash-stripped fallback
  for (const group of unmatched) {
    const targetBase = stripUrlHash(group.fullUrl!);
    const idx = liveTabs.findIndex(
      (tab, i) =>
        !usedTabIndices.has(i) &&
        typeof tab.url === 'string' &&
        stripUrlHash(tab.url) === targetBase
    );
    if (idx !== -1) {
      usedTabIndices.add(idx);
      matches.set(group.id, { status: 'open', tab: liveTabs[idx] });
    } else {
      matches.set(group.id, { status: 'closed' });
    }
  }

  return matches;
}

function getExtApi() {
  return globalThis.browser ?? globalThis.chrome;
}

export function isExtensionTabControlAvailable(): boolean {
  const api = getExtApi();
  return Boolean(
    api &&
      typeof api.permissions?.contains === 'function' &&
      typeof api.permissions?.request === 'function' &&
      api.tabs
  );
}

export async function hasTabsPermission(): Promise<boolean> {
  const api = getExtApi();
  if (!api?.permissions?.contains) return false;
  try {
    return await api.permissions.contains({ permissions: ['tabs'] });
  } catch {
    return false;
  }
}

export async function requestTabsPermission(): Promise<boolean> {
  const api = getExtApi();
  if (!api?.permissions?.request) return false;
  try {
    return await api.permissions.request({ permissions: ['tabs'] });
  } catch {
    return false;
  }
}

export async function queryLiveTabs(): Promise<LiveTabInfo[]> {
  const api = getExtApi();
  if (!api?.tabs?.query) return [];
  const rawTabs = await api.tabs.query({});
  return rawTabs.filter((tab): tab is LiveTabInfo => typeof tab.id === 'number');
}

export async function focusLiveTab(tabId: number, windowId?: number): Promise<void> {
  const api = getExtApi();
  if (!api?.tabs?.update) return;
  if (typeof windowId === 'number' && api.windows?.update) {
    await api.windows.update(windowId, { focused: true });
  }
  await api.tabs.update(tabId, { active: true });
}

export async function suspendLiveTab(tabId: number): Promise<void> {
  const api = getExtApi();
  if (!api?.tabs?.discard) return;
  await api.tabs.discard(tabId);
}

export async function closeLiveTab(tabId: number): Promise<void> {
  const api = getExtApi();
  if (!api?.tabs?.remove) return;
  await api.tabs.remove(tabId);
}
