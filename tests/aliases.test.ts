import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MemoryGroup } from '../src/parser/types';
import {
  loadExtensionAliases,
  resolveGroupDisplayName,
  saveExtensionAlias,
} from '../src/ui/aliases';

function makeStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, val);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
}

function makeGroup(overrides: Partial<MemoryGroup> = {}): MemoryGroup {
  return {
    id: 'ext:11111111-2222-3333-4444-555555555555',
    displayName: 'Extension: 11111111-2222-3333-4444-555555555555',
    category: 'extension',
    fullUrl: null,
    domain: null,
    extensionUuid: '11111111-2222-3333-4444-555555555555',
    extensionAddonId: null,
    extensionAutoName: null,
    processNames: ['Extensions (pid 3001)'],
    totalBytes: 1024,
    subsystemTotals: {
      js: 1024,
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
    },
    children: [],
    totalChildCount: 0,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('extension aliases store', () => {
  it('returns empty map when localStorage is absent, empty, malformed, or non-object', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(loadExtensionAliases()).toEqual({});

    vi.stubGlobal('localStorage', makeStorage());
    expect(loadExtensionAliases()).toEqual({});

    vi.stubGlobal('localStorage', makeStorage({ 'bmv.extensionAliases.v1': '{broken' }));
    expect(loadExtensionAliases()).toEqual({});

    vi.stubGlobal('localStorage', makeStorage({ 'bmv.extensionAliases.v1': '["not-an-object"]' }));
    expect(loadExtensionAliases()).toEqual({});

    vi.stubGlobal(
      'localStorage',
      makeStorage({
        'bmv.extensionAliases.v1': JSON.stringify({
          'AAAA-BBBB': '  My Extension  ',
          empty: '   ',
          num: 123,
        }),
      })
    );
    expect(loadExtensionAliases()).toEqual({ 'aaaa-bbbb': 'My Extension' });
  });

  it('saves, normalizes UUID casing, deletes on blank alias, and ignores storage errors', () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);

    const saved = saveExtensionAlias('11111111-AAAA-BBBB-CCCC-555555555555', '  Custom Blocker  ');
    expect(saved).toEqual({
      '11111111-aaaa-bbbb-cccc-555555555555': 'Custom Blocker',
    });
    expect(loadExtensionAliases()).toEqual({
      '11111111-aaaa-bbbb-cccc-555555555555': 'Custom Blocker',
    });

    const cleared = saveExtensionAlias('11111111-aaaa-bbbb-cccc-555555555555', '   ');
    expect(cleared).toEqual({});

    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    });
    expect(loadExtensionAliases()).toEqual({});
    expect(saveExtensionAlias('abcd', 'Name')).toEqual({ abcd: 'Name' });
  });

  it('resolves group display name case-insensitively with fallback to displayName', () => {
    const aliases = { '11111111-2222-3333-4444-555555555555': 'Friendly Name' };
    expect(
      resolveGroupDisplayName(
        makeGroup({ extensionUuid: '11111111-2222-3333-4444-555555555555' }),
        aliases
      )
    ).toBe('Friendly Name');

    expect(
      resolveGroupDisplayName(
        makeGroup({ extensionUuid: '99999999-2222-3333-4444-555555555555', displayName: 'Fallback' }),
        aliases
      )
    ).toBe('Fallback');

    expect(
      resolveGroupDisplayName(
        makeGroup({ extensionUuid: null, displayName: 'Main Process' }),
        aliases
      )
    ).toBe('Main Process');
  });
});
