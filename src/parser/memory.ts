import { formatPercent, formatTabDisplayLabel } from '../format';
import type {
  AnalyzedReport,
  GroupCategory,
  MemoryAnomaly,
  MemoryGroup,
  MemoryLeaf,
  ProcessKind,
  ProcessSummary,
  RawMemoryReport,
  RawReportEntry,
  SubsystemId,
} from './types';

/**
 * Firefox nsIMemoryReporter:
 *   kind 0 = NONHEAP, 1 = HEAP, 2 = OTHER (vsize, address-space, etc.)
 *   units 0 = BYTES
 * Explicit allocations live under the "explicit/" path tree with kind HEAP or NONHEAP.
 */
export const KIND_NONHEAP = 0;
export const KIND_HEAP = 1;
export const UNITS_BYTES = 0;
export const MAX_CHILDREN_PER_GROUP = 15;

const HIGH_UNCLASSIFIED_RATIO = 0.25;
const HIGH_UNCLASSIFIED_MIN_BYTES = 20 * 1024 * 1024;
const DETACHED_MIN_BYTES = 5 * 1024 * 1024;

export const ALL_SUBSYSTEMS: readonly SubsystemId[] = [
  'js',
  'dom',
  'images',
  'layout',
  'workers',
  'gfx',
  'storage',
  'network',
  'heap-overhead',
  'heap-unclassified',
  'other',
] as const;

export const SUBSYSTEM_LABELS: Record<SubsystemId, string> = {
  js: 'JavaScript',
  dom: 'DOM & Windows',
  images: 'Images',
  layout: 'Layout & CSS',
  workers: 'Workers',
  gfx: 'Graphics / WebGL',
  storage: 'Storage & DB',
  network: 'Network',
  'heap-overhead': 'Heap Overhead',
  'heap-unclassified': 'Heap Unclassified',
  other: 'Other',
};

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

function pathToString(path: string | string[] | undefined): string {
  if (typeof path === 'string') return path;
  if (Array.isArray(path)) return path.join('/');
  return String(path ?? '');
}

function isExplicitPath(pathStr: string): boolean {
  return /(^|\/)explicit(\/|$)/.test(pathStr);
}

function isExplicitReport(node: RawReportEntry): boolean {
  if (!node || typeof node !== 'object') return false;
  const pathStr = pathToString(node.path);
  if (!pathStr || !isExplicitPath(pathStr)) return false;
  if (node.units !== UNITS_BYTES) return false;
  return node.kind === KIND_HEAP || node.kind === KIND_NONHEAP;
}

/** Firefox JSON escapes URL slashes inside segments as backslashes (e.g. https:\\host\\path). */
export function normalizePathForMatching(path: string): string {
  return path.replace(/\\/g, '/');
}

/**
 * Extract the inner content of window-objects/top(...) from a raw Firefox path.
 * Splitting on '/' before normalizing backslashes isolates the top(...) segment even
 * when the page URL contains parentheses like Memory_(computing).
 */
export function extractTopWindowInner(path: string): string | null {
  if (typeof path !== 'string') return null;

  const segments = path.split('/');
  const winIdx = segments.indexOf('window-objects');
  if (winIdx !== -1 && winIdx + 1 < segments.length) {
    const nextSeg = segments[winIdx + 1];
    if (/^top\(/i.test(nextSeg) && nextSeg.endsWith(')')) {
      return nextSeg.slice(4, -1);
    }
  }

  // Fallback for pre-normalized paths where URL slashes were already '/'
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

export interface ParsedTabInfo {
  domain: string;
  tabId: string | null;
  fullUrl: string;
}

function extractDomainFromUrl(url: string): string | null {
  const unwrapped = url.replace(/^view-source:/i, '');
  if (/^about:/i.test(unwrapped)) {
    const aboutMatch = unwrapped.match(/^(about:[^/?#]+)/i);
    return aboutMatch ? aboutMatch[1].toLowerCase() : 'about:';
  }
  if (/^file:\/\//i.test(unwrapped)) {
    return 'file://';
  }
  const hostMatch = unwrapped.match(/^[a-z][a-z0-9+.-]*:\/\/([^/)\s,(]+)/i);
  if (!hostMatch) return null;
  return hostMatch[1].toLowerCase();
}

/**
 * Tab identity lives in window-objects/top(https://host/…, id=N).
 * Parses only that segment so nested window(...) iframes do not override the tab.
 */
export function extractTabInfo(path: string): ParsedTabInfo | null {
  const inner = extractTopWindowInner(path);
  if (!inner) return null;

  const normalizedInner = normalizePathForMatching(inner);
  const idIndex = normalizedInner.search(/,\s*id=\d+\s*$/i);
  const tabIdMatch = normalizedInner.match(/,\s*id=(\d+)\s*$/i);
  const rawUrl = (idIndex >= 0 ? normalizedInner.slice(0, idIndex) : normalizedInner).trim();

  if (!rawUrl || /^none$/i.test(rawUrl)) return null;
  if (/^moz-extension:\/\//i.test(rawUrl)) return null;
  if (!/^(https?:|file:|about:|view-source:)/i.test(rawUrl)) return null;

  const domain = extractDomainFromUrl(rawUrl);
  if (!domain) return null;

  return {
    domain,
    tabId: tabIdMatch ? tabIdMatch[1] : null,
    fullUrl: rawUrl,
  };
}

export function extractTabFullUrl(path: string): string | null {
  return extractTabInfo(path)?.fullUrl ?? null;
}

export function classifySubsystem(path: string): SubsystemId {
  const normalized = normalizePathForMatching(path).toLowerCase();

  if (normalized === 'explicit/heap-unclassified' || normalized.endsWith('/heap-unclassified')) {
    return 'heap-unclassified';
  }
  if (normalized.includes('heap-overhead')) {
    return 'heap-overhead';
  }
  if (normalized.includes('/workers/') || normalized.startsWith('explicit/workers/')) {
    return 'workers';
  }
  if (normalized.includes('/images/') || normalized.startsWith('explicit/images/')) {
    return 'images';
  }
  if (
    normalized.includes('/layout/') ||
    normalized.startsWith('explicit/layout/') ||
    normalized.includes('style-sheets') ||
    normalized.includes('style-sets')
  ) {
    return 'layout';
  }
  if (
    normalized.startsWith('explicit/gfx/') ||
    normalized.includes('/gfx/') ||
    normalized.includes('webgl') ||
    normalized.includes('canvas')
  ) {
    return 'gfx';
  }
  if (
    normalized.startsWith('explicit/storage/') ||
    normalized.includes('/storage/') ||
    normalized.includes('indexeddb') ||
    normalized.includes('sqlite') ||
    normalized.includes('/dom/cache')
  ) {
    return 'storage';
  }
  if (
    normalized.startsWith('explicit/network/') ||
    normalized.includes('/network/') ||
    normalized.includes('necko')
  ) {
    return 'network';
  }
  if (
    normalized.startsWith('explicit/js-non-window/') ||
    normalized.includes('/js-realm(') ||
    normalized.includes('/js-zone(') ||
    normalized.includes('/js-compartment(') ||
    normalized.includes('/js-main-runtime') ||
    normalized.includes('/gc-heap') ||
    normalized.includes('/jit-') ||
    normalized.includes('/ion-') ||
    normalized.includes('/baseline-') ||
    normalized.includes('/string-chars') ||
    normalized.includes('/shapes/')
  ) {
    return 'js';
  }
  if (
    normalized.includes('/dom/') ||
    normalized.startsWith('explicit/dom/') ||
    normalized.includes('window-objects/')
  ) {
    return 'dom';
  }

  return 'other';
}

export interface ParsedProcessInfo {
  rawName: string;
  label: string;
  kind: ProcessKind;
  pid: string | null;
  origin: string | null;
  domain: string | null;
}

export function parseProcessInfo(rawName: string): ParsedProcessInfo {
  const trimmed = rawName.trim() || 'Main Process';
  const pidMatch = trimmed.match(/\(pid\s+(\d+)\)\s*$/i);
  const pid = pidMatch ? pidMatch[1] : null;
  const base = pidMatch ? trimmed.slice(0, pidMatch.index).trim() : trimmed;

  if (/^main process$/i.test(base)) {
    return {
      rawName: trimmed,
      label: 'Main Process',
      kind: 'main',
      pid,
      origin: null,
      domain: null,
    };
  }

  const webIsolatedMatch = base.match(/^webIsolated=(.+)$/i);
  if (webIsolatedMatch) {
    const rawOrigin = webIsolatedMatch[1].trim();
    const originWithoutAttrs = rawOrigin.split('^')[0];
    const domain = extractDomainFromUrl(originWithoutAttrs);
    const label = domain ? formatTabDisplayLabel(domain) : originWithoutAttrs;
    return {
      rawName: trimmed,
      label,
      kind: 'web-isolated',
      pid,
      origin: originWithoutAttrs,
      domain,
    };
  }

  if (/^(webextensions|extension)$/i.test(base)) {
    return {
      rawName: trimmed,
      label: 'Extensions',
      kind: 'extension',
      pid,
      origin: null,
      domain: null,
    };
  }

  if (/^gpu$/i.test(base)) {
    return { rawName: trimmed, label: 'GPU Process', kind: 'gpu', pid, origin: null, domain: null };
  }

  if (/^socket process$/i.test(base)) {
    return {
      rawName: trimmed,
      label: 'Socket Process',
      kind: 'socket',
      pid,
      origin: null,
      domain: null,
    };
  }

  if (/^rdd$/i.test(base)) {
    return {
      rawName: trimmed,
      label: 'Media Decoder (RDD)',
      kind: 'rdd',
      pid,
      origin: null,
      domain: null,
    };
  }

  if (/^utility/i.test(base)) {
    return { rawName: trimmed, label: base, kind: 'utility', pid, origin: null, domain: null };
  }

  if (/^privileged about$/i.test(base)) {
    return {
      rawName: trimmed,
      label: 'Privileged About',
      kind: 'privileged-about',
      pid,
      origin: null,
      domain: null,
    };
  }

  if (/^file$/i.test(base)) {
    return { rawName: trimmed, label: 'File Content', kind: 'file', pid, origin: null, domain: null };
  }

  if (/^prealloc$/i.test(base)) {
    return {
      rawName: trimmed,
      label: 'Preallocated Process',
      kind: 'prealloc',
      pid,
      origin: null,
      domain: null,
    };
  }

  if (/^web(coop\+coep=.*)?$/i.test(base)) {
    return {
      rawName: trimmed,
      label: base === 'web' ? 'Shared Web Content' : base,
      kind: 'web-shared',
      pid,
      origin: null,
      domain: null,
    };
  }

  return { rawName: trimmed, label: base, kind: 'other', pid, origin: null, domain: null };
}

const EXTENSION_TOP_RE = /top\(moz-extension:\/\/([a-f0-9-]{36})/i;
const EXTENSION_ANY_RE = /moz-extension:\/\/([a-f0-9-]{36})/i;
const GHOST_WINDOW_RE = /window-objects\/top\(none\)\/ghost\b/i;
const DETACHED_WINDOW_RE = /window-objects\/top\(none\)\/detached\b/i;
const REALM_CONTENT_SCRIPT_RE =
  /^realm\(\[Expanded Principal \[(.+?)\]\],\s*Content Script "(.+)"\s*\(ID:\s*([^,)]+),\s*moz-extension:(?:\/\/|\\\\)([a-f0-9-]{36})(?:\/|\\)?\)\)(?:\/|$)/i;
const MAX_EXTENSION_NAME_LENGTH = 80;

export interface VerifiedExtensionMeta {
  uuid: string;
  name: string;
  addonId: string;
}

function sanitizeLabelText(value: string): string {
  // Strip ASCII control characters (C0 + DEL) and normalize whitespace.
  return value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Strictly extracts verified extension metadata from Firefox's C++-generated
 * Expanded Principal realm path:
 *   explicit/js-non-window/zones/zone(...)/realm([Expanded Principal [..., moz-extension://<uuid>/]], Content Script "<name>" (ID: <addonId>, moz-extension://<uuid>/))/...
 * Rejects matches outside that exact path prefix or where the principal list UUID mismatches.
 */
export function extractVerifiedExtensionMetadata(rawPath: string): VerifiedExtensionMeta | null {
  if (typeof rawPath !== 'string') return null;

  const segments = rawPath.split('/');
  if (segments.length < 5) return null;
  if (
    segments[0] !== 'explicit' ||
    segments[1] !== 'js-non-window' ||
    segments[2] !== 'zones' ||
    !/^zone\([^/]+\)$/i.test(segments[3])
  ) {
    return null;
  }

  const realmRest = segments.slice(4).join('/');
  const match = realmRest.match(REALM_CONTENT_SCRIPT_RE);
  if (!match) return null;

  const [, rawPrincipalList, rawName, rawAddonId, rawUuid] = match;
  const principalList = normalizePathForMatching(rawPrincipalList);
  const uuid = rawUuid.toLowerCase();

  // Require the same extension UUID inside the Expanded Principal list itself.
  const principalUuidRe = new RegExp(`(?:^|,\\s*)moz-extension:\\/\\/${uuid}\\/?(?:$|,)`, 'i');
  if (!principalUuidRe.test(principalList)) {
    return null;
  }

  let name = sanitizeLabelText(rawName);
  const addonId = sanitizeLabelText(rawAddonId);
  if (!name || !addonId) return null;

  if (name.length > MAX_EXTENSION_NAME_LENGTH) {
    name = `${name.slice(0, MAX_EXTENSION_NAME_LENGTH - 1).trimEnd()}…`;
  }

  return { uuid, name, addonId };
}

interface ProcessBucket {
  info: ParsedProcessInfo;
  explicitMap: Map<string, { path: string; kind: number; bytes: number }>;
  heapAllocatedBytes: number;
  residentBytes: number;
  residentUniqueBytes: number;
}

function collectByProcess(data: RawMemoryReport): Map<string, ProcessBucket> {
  const processes = new Map<string, ProcessBucket>();

  function getOrCreateBucket(rawProcessName: string): ProcessBucket {
    const key = rawProcessName.trim() || 'Main Process';
    let bucket = processes.get(key);
    if (!bucket) {
      bucket = {
        info: parseProcessInfo(key),
        explicitMap: new Map(),
        heapAllocatedBytes: 0,
        residentBytes: 0,
        residentUniqueBytes: 0,
      };
      processes.set(key, bucket);
    }
    return bucket;
  }

  function visitReport(node: RawReportEntry): void {
    if (!node || typeof node !== 'object') return;
    const amount = node.amount;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return;
    if (node.units !== UNITS_BYTES) return;

    const pathStr = pathToString(node.path);
    if (!pathStr) return;

    const processName = typeof node.process === 'string' && node.process.trim()
      ? node.process.trim()
      : 'Main Process';

    if (isExplicitReport(node)) {
      const bucket = getOrCreateBucket(processName);
      const mapKey = `${pathStr}\0${node.kind}`;
      const existing = bucket.explicitMap.get(mapKey);
      if (existing) {
        existing.bytes += amount;
      } else {
        bucket.explicitMap.set(mapKey, {
          path: pathStr,
          kind: node.kind as number,
          bytes: amount,
        });
      }
      return;
    }

    if (pathStr === 'heap-allocated') {
      const bucket = getOrCreateBucket(processName);
      bucket.heapAllocatedBytes += amount;
    } else if (pathStr === 'resident') {
      const bucket = getOrCreateBucket(processName);
      bucket.residentBytes += amount;
    } else if (pathStr === 'resident-unique') {
      const bucket = getOrCreateBucket(processName);
      bucket.residentUniqueBytes += amount;
    }
  }

  if (Array.isArray(data.reports)) {
    for (const report of data.reports) {
      visitReport(report);
    }
    return processes;
  }

  // Fallback for non-standard/fragment fixtures
  function walk(node: unknown): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const candidate = node as RawReportEntry;
    if (typeof candidate.path === 'string' || Array.isArray(candidate.path)) {
      visitReport(candidate);
    }
    for (const key of Object.keys(node)) {
      if (key === 'reports') continue;
      walk((node as Record<string, unknown>)[key]);
    }
  }

  walk(data);
  return processes;
}

interface GroupAccumulator {
  id: string;
  displayName: string;
  category: GroupCategory;
  fullUrl: string | null;
  domain: string | null;
  extensionUuid: string | null;
  extensionAddonId: string | null;
  extensionAutoName: string | null;
  processNames: Set<string>;
  totalBytes: number;
  subsystemTotals: Record<SubsystemId, number>;
  childMap: Map<string, { path: string; bytes: number; subsystem: SubsystemId; processName: string }>;
}

interface PrimaryMatch {
  groupId: string;
  displayName: string;
  category: GroupCategory;
  fullUrl: string | null;
  domain: string | null;
  extensionUuid: string | null;
  extensionAddonId?: string | null;
  extensionAutoName?: string | null;
}

function makeExtensionMatch(
  uuid: string,
  extensionMetaByUuid: Map<string, VerifiedExtensionMeta>
): PrimaryMatch {
  const meta = extensionMetaByUuid.get(uuid);
  return {
    groupId: `ext:${uuid}`,
    displayName: meta ? meta.name : `Extension: ${uuid}`,
    category: 'extension',
    fullUrl: null,
    domain: null,
    extensionUuid: uuid,
    extensionAddonId: meta?.addonId ?? null,
    extensionAutoName: meta?.name ?? null,
  };
}

function classifyPrimaryEntry(
  path: string,
  processKey: string,
  procInfo: ParsedProcessInfo,
  extensionMetaByUuid: Map<string, VerifiedExtensionMeta>
): PrimaryMatch | null {
  const normalized = normalizePathForMatching(path);

  const extTop = normalized.match(EXTENSION_TOP_RE);
  if (extTop) {
    return makeExtensionMatch(extTop[1].toLowerCase(), extensionMetaByUuid);
  }

  if (GHOST_WINDOW_RE.test(normalized)) {
    return {
      groupId: 'leak:ghost',
      displayName: 'Ghost Windows (Potential Leak)',
      category: 'leak',
      fullUrl: null,
      domain: null,
      extensionUuid: null,
    };
  }

  if (DETACHED_WINDOW_RE.test(normalized)) {
    return {
      groupId: 'leak:detached',
      displayName: 'Detached Windows',
      category: 'leak',
      fullUrl: null,
      domain: null,
      extensionUuid: null,
    };
  }

  const tab = extractTabInfo(path);
  if (tab) {
    const procQualifier = procInfo.pid ? `p${procInfo.pid}` : processKey;
    const idSuffix = tab.tabId ? `${procQualifier}:${tab.tabId}` : `${procQualifier}:unknown`;
    return {
      groupId: `tab:${tab.domain}:${idSuffix}`,
      displayName: formatTabDisplayLabel(tab.domain),
      category: 'tab',
      fullUrl: tab.fullUrl,
      domain: tab.domain,
      extensionUuid: null,
    };
  }

  const extAny = normalized.match(EXTENSION_ANY_RE);
  if (extAny) {
    return makeExtensionMatch(extAny[1].toLowerCase(), extensionMetaByUuid);
  }

  return null;
}

function getSystemGroupMeta(procInfo: ParsedProcessInfo): PrimaryMatch {
  switch (procInfo.kind) {
    case 'main':
      return {
        groupId: 'sys:main',
        displayName: 'Main Process (Browser UI)',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'gpu':
      return {
        groupId: 'sys:gpu',
        displayName: 'GPU Process',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'privileged-about':
      return {
        groupId: 'sys:privileged-about',
        displayName: 'Privileged About',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'socket':
      return {
        groupId: 'sys:socket',
        displayName: 'Socket Process',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'rdd':
      return {
        groupId: 'sys:rdd',
        displayName: 'Media Decoder (RDD)',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'utility':
      return {
        groupId: `sys:utility:${procInfo.label.toLowerCase()}`,
        displayName: procInfo.label,
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'file':
      return {
        groupId: 'sys:file',
        displayName: 'File Content',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    case 'prealloc':
      return {
        groupId: 'sys:prealloc',
        displayName: 'Preallocated Process',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
    default:
      return {
        groupId: 'sys:firefox',
        displayName: 'Firefox System',
        category: 'system',
        fullUrl: null,
        domain: null,
        extensionUuid: null,
      };
  }
}

export function analyzeMemoryReport(
  data: RawMemoryReport,
  fileName = 'memory-report.json'
): AnalyzedReport {
  const processBuckets = collectByProcess(data);

  // Pre-scan all processes for verified Expanded Principal Content Script extension metadata
  const extensionMetaByUuid = new Map<string, VerifiedExtensionMeta>();
  for (const bucket of processBuckets.values()) {
    for (const entry of bucket.explicitMap.values()) {
      const meta = extractVerifiedExtensionMetadata(entry.path);
      if (meta && !extensionMetaByUuid.has(meta.uuid)) {
        extensionMetaByUuid.set(meta.uuid, meta);
      }
    }
  }

  const groupsMap = new Map<string, GroupAccumulator>();
  const processSummaries: ProcessSummary[] = [];
  const anomalies: MemoryAnomaly[] = [];

  const categoryTotals: Record<GroupCategory, number> = {
    tab: 0,
    extension: 0,
    leak: 0,
    system: 0,
  };
  const subsystemTotals = createEmptySubsystemTotals();

  let totalExplicitBytes = 0;
  let totalResidentBytes = 0;
  let totalResidentUniqueBytes = 0;
  let totalHeapUnclassifiedBytes = 0;

  function addEntryToGroup(
    meta: PrimaryMatch,
    path: string,
    bytes: number,
    processLabel: string
  ): void {
    let group = groupsMap.get(meta.groupId);
    if (!group) {
      group = {
        id: meta.groupId,
        displayName: meta.displayName,
        category: meta.category,
        fullUrl: meta.fullUrl,
        domain: meta.domain,
        extensionUuid: meta.extensionUuid,
        extensionAddonId: meta.extensionAddonId ?? null,
        extensionAutoName: meta.extensionAutoName ?? null,
        processNames: new Set(),
        totalBytes: 0,
        subsystemTotals: createEmptySubsystemTotals(),
        childMap: new Map(),
      };
      groupsMap.set(meta.groupId, group);
    } else if (!group.fullUrl && meta.fullUrl) {
      group.fullUrl = meta.fullUrl;
    }

    const subsystem = classifySubsystem(path);
    group.processNames.add(processLabel);
    group.totalBytes += bytes;
    group.subsystemTotals[subsystem] += bytes;

    categoryTotals[group.category] += bytes;
    subsystemTotals[subsystem] += bytes;

    const childKey = `${processLabel}\0${path}`;
    const existingChild = group.childMap.get(childKey);
    if (existingChild) {
      existingChild.bytes += bytes;
    } else {
      group.childMap.set(childKey, {
        path,
        bytes,
        subsystem,
        processName: processLabel,
      });
    }
  }

  for (const [processKey, bucket] of processBuckets.entries()) {
    let explicitBytes = 0;
    let explicitHeapBytes = 0;

    for (const entry of bucket.explicitMap.values()) {
      explicitBytes += entry.bytes;
      if (entry.kind === KIND_HEAP) {
        explicitHeapBytes += entry.bytes;
      }
    }

    let heapUnclassifiedBytes = 0;
    if (bucket.heapAllocatedBytes > explicitHeapBytes) {
      heapUnclassifiedBytes = bucket.heapAllocatedBytes - explicitHeapBytes;
      const syntheticKey = `explicit/heap-unclassified\0${KIND_HEAP}`;
      const existingUnclassified = bucket.explicitMap.get(syntheticKey);
      if (existingUnclassified) {
        existingUnclassified.bytes += heapUnclassifiedBytes;
      } else {
        bucket.explicitMap.set(syntheticKey, {
          path: 'explicit/heap-unclassified',
          kind: KIND_HEAP,
          bytes: heapUnclassifiedBytes,
        });
      }
      explicitBytes += heapUnclassifiedBytes;
      explicitHeapBytes += heapUnclassifiedBytes;
    }

    const procLabel = bucket.info.pid
      ? `${bucket.info.label} (pid ${bucket.info.pid})`
      : bucket.info.label;

    const summary: ProcessSummary = {
      rawName: bucket.info.rawName,
      label: procLabel,
      kind: bucket.info.kind,
      pid: bucket.info.pid,
      origin: bucket.info.origin,
      domain: bucket.info.domain,
      explicitBytes,
      explicitHeapBytes,
      heapAllocatedBytes: bucket.heapAllocatedBytes,
      heapUnclassifiedBytes,
      residentBytes: bucket.residentBytes,
      residentUniqueBytes: bucket.residentUniqueBytes,
    };
    processSummaries.push(summary);

    totalExplicitBytes += explicitBytes;
    totalResidentBytes += bucket.residentBytes;
    totalResidentUniqueBytes += bucket.residentUniqueBytes;
    totalHeapUnclassifiedBytes += heapUnclassifiedBytes;

    // Pass 1: match direct tab / extension / leak entries in this process
    const unattributed: { path: string; bytes: number }[] = [];
    const tabMatchesInProcess = new Map<string, PrimaryMatch>();
    const extMatchesInProcess = new Map<string, PrimaryMatch>();

    for (const entry of bucket.explicitMap.values()) {
      const match = classifyPrimaryEntry(
        entry.path,
        processKey,
        bucket.info,
        extensionMetaByUuid
      );
      if (match) {
        if (match.category === 'tab') {
          tabMatchesInProcess.set(match.groupId, match);
        } else if (match.category === 'extension') {
          extMatchesInProcess.set(match.groupId, match);
        }
        addEntryToGroup(match, entry.path, entry.bytes, procLabel);
      } else {
        unattributed.push({ path: entry.path, bytes: entry.bytes });
      }
    }

    // Pass 2: attribute process-level entries (js-non-window, images, heap-unclassified, etc.)
    if (unattributed.length > 0) {
      let fallbackMeta: PrimaryMatch;

      if (bucket.info.kind === 'web-isolated') {
        if (tabMatchesInProcess.size === 1) {
          fallbackMeta = [...tabMatchesInProcess.values()][0];
        } else {
          const siteDomain = bucket.info.domain ?? bucket.info.label;
          const siteQualifier = bucket.info.pid ? `p${bucket.info.pid}` : processKey;
          fallbackMeta = {
            groupId: `site:${siteDomain}:${siteQualifier}`,
            displayName: `${formatTabDisplayLabel(siteDomain)} (process)`,
            category: 'tab',
            fullUrl: bucket.info.origin,
            domain: bucket.info.domain,
            extensionUuid: null,
          };
        }
      } else if (bucket.info.kind === 'extension') {
        if (extMatchesInProcess.size === 1) {
          fallbackMeta = [...extMatchesInProcess.values()][0];
        } else {
          fallbackMeta = {
            groupId: 'ext:shared',
            displayName: 'Extensions (Shared Runtime)',
            category: 'extension',
            fullUrl: null,
            domain: null,
            extensionUuid: null,
          };
        }
      } else if (bucket.info.kind === 'web-shared') {
        fallbackMeta = {
          groupId: `site:shared:${bucket.info.pid ?? processKey}`,
          displayName: bucket.info.label,
          category: 'tab',
          fullUrl: null,
          domain: null,
          extensionUuid: null,
        };
      } else {
        fallbackMeta = getSystemGroupMeta(bucket.info);
      }

      for (const entry of unattributed) {
        addEntryToGroup(fallbackMeta, entry.path, entry.bytes, procLabel);
      }
    }

    // Check per-process high heap-unclassified anomaly
    if (
      heapUnclassifiedBytes >= HIGH_UNCLASSIFIED_MIN_BYTES &&
      explicitBytes > 0 &&
      heapUnclassifiedBytes / explicitBytes > HIGH_UNCLASSIFIED_RATIO
    ) {
      anomalies.push({
        kind: 'high-unclassified',
        severity: 'warning',
        title: `High heap-unclassified in ${procLabel}`,
        detail: `${formatPercent(heapUnclassifiedBytes, explicitBytes)} of explicit memory is unclassified heap. This often points to fragmentation, graphics/driver caches, or an untracked leak.`,
        bytes: heapUnclassifiedBytes,
        processName: procLabel,
      });
    }
  }

  const groups: MemoryGroup[] = [...groupsMap.values()]
    .map((group) => {
      const children: MemoryLeaf[] = [...group.childMap.values()].sort(
        (a, b) => b.bytes - a.bytes
      );
      return {
        id: group.id,
        displayName: group.displayName,
        category: group.category,
        fullUrl: group.fullUrl,
        domain: group.domain,
        extensionUuid: group.extensionUuid,
        extensionAddonId: group.extensionAddonId,
        extensionAutoName: group.extensionAutoName,
        processNames: [...group.processNames],
        totalBytes: group.totalBytes,
        subsystemTotals: group.subsystemTotals,
        children,
        totalChildCount: children.length,
      };
    })
    .sort((a, b) => b.totalBytes - a.totalBytes);

  const ghostGroup = groups.find((g) => g.id === 'leak:ghost');
  if (ghostGroup && ghostGroup.totalBytes > 0) {
    anomalies.unshift({
      kind: 'ghost-windows',
      severity: 'warning',
      title: 'Ghost windows detected',
      detail:
        'Closed tabs or windows are still pinned in memory by lingering references. Try "Minimize memory usage" in about:memory or restart Firefox.',
      bytes: ghostGroup.totalBytes,
      groupId: ghostGroup.id,
    });
  }

  const detachedGroup = groups.find((g) => g.id === 'leak:detached');
  if (
    detachedGroup &&
    (detachedGroup.totalBytes >= DETACHED_MIN_BYTES || detachedGroup.totalChildCount >= 3)
  ) {
    anomalies.push({
      kind: 'detached-windows',
      severity: 'warning',
      title: 'Large detached windows retained',
      detail:
        'Detached DOM windows are still consuming memory after navigation or close.',
      bytes: detachedGroup.totalBytes,
      groupId: detachedGroup.id,
    });
  }

  processSummaries.sort((a, b) => b.explicitBytes - a.explicitBytes);

  const totalPathCount = groups.reduce((sum, g) => sum + g.totalChildCount, 0);

  return {
    fileName,
    totalExplicitBytes,
    totalResidentBytes,
    totalResidentUniqueBytes,
    totalHeapUnclassifiedBytes,
    totalPathCount,
    processCount: processSummaries.length,
    categoryTotals,
    subsystemTotals,
    processes: processSummaries,
    anomalies,
    groups,
  };
}
