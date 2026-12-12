import { describe, expect, it } from 'vitest';
import { analyzeMemoryReport } from '../src/parser/memory';
import { rollupGroupsBySite } from '../src/parser/rollup';
import type { RawMemoryReport } from '../src/parser/types';
import { matchGroupsToLiveTabs, type LiveTabInfo } from '../src/ui/live-tabs';
import { MB, SYNTHETIC_REPORT } from './fixtures/sample-report';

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
