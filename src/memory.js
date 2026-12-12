import { formatTabDisplayLabel } from './format.js';

/**
 * Firefox nsIMemoryReporter:
 *   kind 0 = NONHEAP, 1 = HEAP, 2 = OTHER (vsize, address-space, etc.)
 *   units 0 = BYTES
 * Explicit allocations live under the "explicit/" path tree with kind HEAP or NONHEAP.
 */
export const KIND_HEAP = 1;
export const KIND_NONHEAP = 0;
export const UNITS_BYTES = 0;

export const MAX_CHILDREN_PER_GROUP = 15;

function pathToString(path) {
  if (typeof path === 'string') return path;
  if (Array.isArray(path)) return path.join('/');
  return String(path ?? '');
}

function isExplicitPath(pathStr) {
  return /(^|\/)explicit(\/|$)/.test(pathStr);
}

function isExplicitReport(node) {
  if (!node || typeof node !== 'object') return false;

  const pathStr = pathToString(node.path);
  if (!pathStr || !isExplicitPath(pathStr)) return false;

  if (node.units !== UNITS_BYTES) return false;

  const kind = node.kind;
  return kind === KIND_HEAP || kind === KIND_NONHEAP;
}

function reportToEntry(node) {
  const amount = node.amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
    return null;
  }
  return { path: pathToString(node.path), bytes: amount };
}

/**
 * Collect explicit-tree memory reports (bytes only, heap / non-heap kind).
 */
export function collectExplicitNodes(data, found = []) {
  if (!data || typeof data !== 'object') return found;

  if (Array.isArray(data.reports)) {
    for (const report of data.reports) {
      if (!isExplicitReport(report)) continue;
      const entry = reportToEntry(report);
      if (entry) found.push(entry);
    }
    return found;
  }

  if (Array.isArray(data)) {
    for (const item of data) collectExplicitNodes(item, found);
    return found;
  }

  if (isExplicitReport(data)) {
    const entry = reportToEntry(data);
    if (entry) found.push(entry);
  }

  for (const key of Object.keys(data)) {
    if (key === 'reports') continue;
    collectExplicitNodes(data[key], found);
  }

  return found;
}

/** Merge duplicate paths by summing bytes (e.g. same path across processes). */
export function dedupePaths(entries) {
  const byPath = new Map();
  for (const { path, bytes } of entries) {
    byPath.set(path, (byPath.get(path) ?? 0) + bytes);
  }
  return [...byPath.entries()].map(([path, bytes]) => ({ path, bytes }));
}

/** Firefox JSON escapes URL slashes as backslashes (e.g. https:\\host\\path). */
export function normalizePathForMatching(path) {
  return path.replace(/\\/g, '/');
}

const EXTENSION_TOP_RE = /top\(moz-extension:\/\/([a-f0-9-]{36})/i;
const EXTENSION_ANY_RE = /moz-extension:\/\/([a-f0-9-]{36})/i;

/**
 * Extract the inner content of window-objects/top(...) from a raw Firefox path.
 * Firefox escapes URL slashes inside segments as backslashes (\), so splitting on
 * '/' cleanly isolates the top(...) segment even when the URL contains ')'.
 * Also handles pre-normalized paths where slashes are already '/'.
 * @returns {string | null}
 */
function extractTopWindowInner(path) {
  if (typeof path !== 'string') return null;

  const segments = path.split('/');
  const winIdx = segments.indexOf('window-objects');
  if (winIdx !== -1 && winIdx + 1 < segments.length) {
    const nextSeg = segments[winIdx + 1];
    if (/^top\(/i.test(nextSeg) && nextSeg.endsWith(')')) {
      return nextSeg.slice(4, -1);
    }
  }

  // Fallback for pre-normalized paths where URL slashes were already converted to '/'
  const prefixMatch = path.match(/window-objects\/top\(/i);
  if (!prefixMatch || prefixMatch.index === undefined) return null;

  const start = prefixMatch.index + prefixMatch[0].length;
  const rest = path.slice(start);
  const idEnd = rest.match(/,\s*id=\d+\s*\)(?:\/|$)/i);
  if (idEnd && idEnd.index !== undefined) {
    return rest.slice(0, idEnd.index + idEnd[0].lastIndexOf(')'));
  }

  const end = rest.indexOf(')');
  return end === -1 ? null : rest.slice(0, end);
}

/**
 * Tab identity lives in window-objects/top(https://host/…, id=N).
 * We parse that segment only so nested window(https://…) URLs are not used.
 * @returns {{ domain: string, tabId: string | null } | null}
 */
export function extractTabInfo(path) {
  const inner = extractTopWindowInner(path);
  if (!inner) return null;

  const normalizedInner = normalizePathForMatching(inner);
  if (!/^https?:\/\//i.test(normalizedInner)) return null;

  const domainMatch = normalizedInner.match(/^https?:\/\/([^/)\s,(]+)/i);
  if (!domainMatch) return null;

  const tabIdMatch = normalizedInner.match(/,\s*id=(\d+)\s*$/i);

  return {
    domain: domainMatch[1].toLowerCase(),
    tabId: tabIdMatch ? tabIdMatch[1] : null,
  };
}

/**
 * Full page URL from window-objects/top(https://…[, id=N]).
 * @returns {string | null}
 */
export function extractTabFullUrl(path) {
  const inner = extractTopWindowInner(path);
  if (!inner) return null;

  const normalizedInner = normalizePathForMatching(inner);
  if (!/^https?:\/\//i.test(normalizedInner)) return null;

  const idIndex = normalizedInner.search(/,\s*id=\d+\s*$/i);
  const url = (idIndex >= 0 ? normalizedInner.slice(0, idIndex) : normalizedInner).trim();
  return url || null;
}

/**
 * @returns {{ groupKey: string, displayName: string, category: 'tab' | 'extension' | 'system' }}
 */
export function categorizePath(path) {
  const normalized = normalizePathForMatching(path);

  // Prefer the window's top(moz-extension://…) over nested moz-extension mentions.
  const extTop = normalized.match(EXTENSION_TOP_RE);
  if (extTop) {
    const uuid = extTop[1];
    return {
      groupKey: `ext:${uuid}`,
      displayName: `Extension: ${uuid}`,
      category: 'extension',
    };
  }

  const tab = extractTabInfo(path);
  if (tab) {
    const { domain, tabId } = tab;
    if (!tabId) {
      return {
        groupKey: `tab:${domain}:unknown`,
        displayName: formatTabDisplayLabel(domain),
        category: 'tab',
      };
    }
    return {
      groupKey: `tab:${domain}:${tabId}`,
      displayName: formatTabDisplayLabel(domain),
      category: 'tab',
    };
  }

  const extAny = normalized.match(EXTENSION_ANY_RE);
  if (extAny) {
    const uuid = extAny[1];
    return {
      groupKey: `ext:${uuid}`,
      displayName: `Extension: ${uuid}`,
      category: 'extension',
    };
  }

  return {
    groupKey: 'system:firefox',
    displayName: 'Firefox System',
    category: 'system',
  };
}

/**
 * @param {{ path: string, bytes: number }[]} entries
 */
export function groupExplicitEntries(entries) {
  const groups = new Map();

  for (const { path, bytes } of entries) {
    const { groupKey, displayName, category } = categorizePath(path);

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        displayName,
        category,
        fullUrl: category === 'tab' ? extractTabFullUrl(path) : null,
        totalBytes: 0,
        childMap: new Map(),
      });
    }

    const group = groups.get(groupKey);
    group.totalBytes += bytes;
    group.childMap.set(path, (group.childMap.get(path) ?? 0) + bytes);
  }

  return [...groups.values()]
    .map((group) => {
      const children = [...group.childMap.entries()]
        .map(([path, childBytes]) => ({ path, bytes: childBytes }))
        .sort((a, b) => b.bytes - a.bytes);

      return {
        displayName: group.displayName,
        category: group.category,
        fullUrl: group.fullUrl ?? null,
        totalBytes: group.totalBytes,
        children,
        totalChildCount: children.length,
      };
    })
    .sort((a, b) => b.totalBytes - a.totalBytes);
}

export function buildGroupedReport(data) {
  const raw = collectExplicitNodes(data);
  const deduped = dedupePaths(raw);
  return groupExplicitEntries(deduped);
}
