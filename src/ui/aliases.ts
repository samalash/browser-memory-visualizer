import type { MemoryGroup } from '../parser/types';

const STORAGE_KEY = 'bmv.extensionAliases.v1';

export type AliasMap = Record<string, string>;

export function loadExtensionAliases(): AliasMap {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: AliasMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        clean[k.toLowerCase()] = v.trim();
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveExtensionAlias(uuid: string, alias: string): AliasMap {
  const map = loadExtensionAliases();
  const normalizedUuid = uuid.toLowerCase();
  const trimmed = alias.trim();
  if (trimmed) {
    map[normalizedUuid] = trimmed;
  } else {
    delete map[normalizedUuid];
  }
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or disabled storage errors
  }
  return map;
}

export function resolveGroupDisplayName(group: MemoryGroup, aliases: AliasMap): string {
  if (group.extensionUuid) {
    const alias = aliases[group.extensionUuid.toLowerCase()];
    if (alias) return alias;
  }
  return group.displayName;
}
