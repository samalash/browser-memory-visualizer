import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeMemoryReport } from '../src/parser/memory';
import { rollupGroupsBySite } from '../src/parser/rollup';
import type { RawMemoryReport } from '../src/parser/types';
import {
  closeLiveTab,
  focusLiveTab,
  hasTabsPermission,
  isExtensionTabControlAvailable,
  matchGroupsToLiveTabs,
  queryLiveTabs,
  requestTabsPermission,
  suspendLiveTab,
  type LiveTabInfo,
} from '../src/ui/live-tabs';
import { MB, SYNTHETIC_REPORT } from './fixtures/sample-report';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('matchGroupsToLiveTabs', () => {
  it('matches exact URLs 1-to-1, falls back to hash-stripped URLs, and marks unmatched tabs closed', () => {
    const raw: RawMemoryReport = {
      reports: [
        {
          process: 'webIsolated=https://docs.example (pid 101)',
          path: 'explicit/window-objects/top(https:\\\\docs.example\\guide#section-1, id=1)/dom/other',
          kind: 1,
          units: 0,
          amount: 10 * MB,
        },
        {
          process: 'webIsolated=https://docs.example (pid 101)',
          path: 'explicit/window-objects/top(https:\\\\docs.example\\guide#section-2, id=2)/dom/other',
          kind: 1,
          units: 0,
          amount: 12 * MB,
        },
        {
          process: 'webIsolated=https://dup.example (pid 102)',
          path: 'explicit/window-objects/top(https:\\\\dup.example\\app, id=3)/dom/other',
          kind: 1,
          units: 0,
          amount: 20 * MB,
        },
        {
          process: 'webIsolated=https://dup.example (pid 102)',
          path: 'explicit/window-objects/top(https:\\\\dup.example\\app, id=4)/dom/other',
          kind: 1,
          units: 0,
          amount: 22 * MB,
        },
        {
          process: 'webIsolated=https://gone.example (pid 103)',
          path: 'explicit/window-objects/top(https:\\\\gone.example\\old, id=5)/dom/other',
          kind: 1,
          units: 0,
          amount: 8 * MB,
        },
      ],
    };

    const report = analyzeMemoryReport(raw);
    const liveTabs: LiveTabInfo[] = [
      { id: 10, windowId: 1, url: 'https://docs.example/guide#section-2', active: true },
      { id: 11, windowId: 1, url: 'https://docs.example/guide#moved-anchor', discarded: true },
      { id: 12, windowId: 2, url: 'https://dup.example/app' },
      { id: 13, windowId: 2, url: 'https://dup.example/app' },
    ];

    const matches = matchGroupsToLiveTabs(report.groups, liveTabs);

    const sec2 = report.groups.find((g) => g.fullUrl === 'https://docs.example/guide#section-2')!;
    const sec1 = report.groups.find((g) => g.fullUrl === 'https://docs.example/guide#section-1')!;
    const dupGroups = report.groups.filter((g) => g.fullUrl === 'https://dup.example/app');
    const gone = report.groups.find((g) => g.fullUrl === 'https://gone.example/old')!;

    expect(matches.get(sec2.id)).toEqual({ status: 'open', tab: liveTabs[0] });
    expect(matches.get(sec1.id)).toEqual({ status: 'open', tab: liveTabs[1] });
    expect(matches.get(dupGroups[0].id)).toEqual({ status: 'open', tab: liveTabs[2] });
    expect(matches.get(dupGroups[1].id)).toEqual({ status: 'open', tab: liveTabs[3] });
    expect(matches.get(gone.id)).toEqual({ status: 'closed' });
  });

  it('ignores non-tab groups and rolled-up site groups without a fullUrl', () => {
    const report = analyzeMemoryReport(SYNTHETIC_REPORT);
    const rolled = rollupGroupsBySite(report.groups);

    const matches = matchGroupsToLiveTabs(rolled, [
      { id: 1, url: 'https://www.video.example/watch?v=1' },
    ]);

    const videoRollup = rolled.find((g) => g.id === 'site-rollup:video.example')!;
    const ext = rolled.find((g) => g.category === 'extension')!;
    const sys = rolled.find((g) => g.id === 'sys:main')!;

    expect(matches.has(videoRollup.id)).toBe(false);
    expect(matches.has(ext.id)).toBe(false);
    expect(matches.has(sys.id)).toBe(false);
  });
});

describe('WebExtension live tab helpers', () => {
  it('returns safe defaults when extension APIs are unavailable', async () => {
    vi.stubGlobal('browser', undefined);
    vi.stubGlobal('chrome', undefined);

    expect(isExtensionTabControlAvailable()).toBe(false);
    await expect(hasTabsPermission()).resolves.toBe(false);
    await expect(requestTabsPermission()).resolves.toBe(false);
    await expect(queryLiveTabs()).resolves.toEqual([]);
    await expect(focusLiveTab(1, 2)).resolves.toBeUndefined();
    await expect(suspendLiveTab(1)).resolves.toBeUndefined();
    await expect(closeLiveTab(1)).resolves.toBeUndefined();
  });

  it('invokes browser permissions, tabs, and windows APIs when available and catches permission errors', async () => {
    const contains = vi.fn(async () => true);
    const request = vi.fn(async () => true);
    const query = vi.fn(async () => [
      { id: 10, windowId: 2, url: 'https://example.com' },
      { url: 'https://no-id.example' },
    ]);
    const tabUpdate = vi.fn(async () => ({}));
    const winUpdate = vi.fn(async () => ({}));
    const discard = vi.fn(async () => ({}));
    const remove = vi.fn(async () => undefined);

    vi.stubGlobal('browser', {
      action: { onClicked: { addListener: vi.fn() } },
      runtime: { getURL: (p: string) => p },
      permissions: { contains, request },
      tabs: { create: vi.fn(), query, update: tabUpdate, discard, remove },
      windows: { update: winUpdate },
    });

    expect(isExtensionTabControlAvailable()).toBe(true);
    await expect(hasTabsPermission()).resolves.toBe(true);
    await expect(requestTabsPermission()).resolves.toBe(true);
    await expect(queryLiveTabs()).resolves.toEqual([
      { id: 10, windowId: 2, url: 'https://example.com' },
    ]);

    await focusLiveTab(10, 2);
    expect(winUpdate).toHaveBeenCalledWith(2, { focused: true });
    expect(tabUpdate).toHaveBeenCalledWith(10, { active: true });

    await focusLiveTab(11);
    expect(tabUpdate).toHaveBeenCalledWith(11, { active: true });

    await suspendLiveTab(10);
    expect(discard).toHaveBeenCalledWith(10);

    await closeLiveTab(10);
    expect(remove).toHaveBeenCalledWith(10);

    // Permission error catch paths
    vi.stubGlobal('browser', {
      action: { onClicked: { addListener: vi.fn() } },
      runtime: { getURL: (p: string) => p },
      permissions: {
        contains: async () => {
          throw new Error('denied');
        },
        request: async () => {
          throw new Error('denied');
        },
      },
      tabs: { create: vi.fn() },
    });
    await expect(hasTabsPermission()).resolves.toBe(false);
    await expect(requestTabsPermission()).resolves.toBe(false);
  });
});
