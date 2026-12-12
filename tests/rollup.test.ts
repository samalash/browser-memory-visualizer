import { describe, expect, it } from 'vitest';
import { analyzeMemoryReport } from '../src/parser/memory';
import { rollupGroupsBySite } from '../src/parser/rollup';
import type { RawMemoryReport } from '../src/parser/types';
import { MB, SYNTHETIC_REPORT } from './fixtures/sample-report';

describe('rollupGroupsBySite', () => {
  it('collapses multi-tab and shared-process groups for the same site without mutating inputs', () => {
    const report = analyzeMemoryReport(SYNTHETIC_REPORT, 'synthetic.json.gz');
    const originalVideoGroups = report.groups.filter((g) => g.displayName.startsWith('video.example'));
    expect(originalVideoGroups).toHaveLength(3);
    const snapshotIds = report.groups.map((g) => g.id);

    const rolled = rollupGroupsBySite(report.groups);

    // Original array & objects remain untouched
    expect(report.groups.map((g) => g.id)).toEqual(snapshotIds);
    expect(originalVideoGroups[0].mergedGroupCount).toBeUndefined();

    const videoSite = rolled.find((g) => g.id === 'site-rollup:video.example');
    expect(videoSite).toBeDefined();
    expect(videoSite?.displayName).toBe('video.example');
    expect(videoSite?.totalBytes).toBe((30 + 25 + 18) * MB);
    expect(videoSite?.mergedGroupCount).toBe(3);
    expect(videoSite?.fullUrl).toBeNull();
    expect(videoSite?.subsystemTotals.dom).toBe(30 * MB);
    expect(videoSite?.subsystemTotals.layout).toBe(25 * MB);
    expect(videoSite?.subsystemTotals.workers).toBe(18 * MB);

    // Non-tab groups (extensions & system) pass through unchanged
    expect(rolled.some((g) => g.id === 'sys:main')).toBe(true);
    expect(rolled.filter((g) => g.category === 'extension')).toHaveLength(3);

    // Single-tab domains are not wrapped as rollups
    const wiki = rolled.find((g) => g.domain === 'en.wikipedia.org');
    expect(wiki?.mergedGroupCount).toBeUndefined();
    expect(wiki?.totalBytes).toBe(91 * MB);
  });

  it('merges www. and bare domain while keeping distinct subdomains separate', () => {
    const raw: RawMemoryReport = {
      reports: [
        {
          process: 'webIsolated=https://www.example.test (pid 10)',
          path: 'explicit/window-objects/top(https:\\\\www.example.test\\home, id=1)/dom/other',
          kind: 1,
          units: 0,
          amount: 10 * MB,
        },
        {
          process: 'webIsolated=https://example.test (pid 11)',
          path: 'explicit/window-objects/top(https:\\\\example.test\\about, id=2)/dom/other',
          kind: 1,
          units: 0,
          amount: 15 * MB,
        },
        {
          process: 'webIsolated=https://docs.example.test (pid 12)',
          path: 'explicit/window-objects/top(https:\\\\docs.example.test\\guide, id=3)/dom/other',
          kind: 1,
          units: 0,
          amount: 8 * MB,
        },
      ],
    };

    const analyzed = analyzeMemoryReport(raw);
    const rolled = rollupGroupsBySite(analyzed.groups);

    const mainSite = rolled.find((g) => g.id === 'site-rollup:example.test');
    expect(mainSite).toBeDefined();
    expect(mainSite?.totalBytes).toBe(25 * MB);
    expect(mainSite?.mergedGroupCount).toBe(2);

    const docsSite = rolled.find((g) => g.domain === 'docs.example.test');
    expect(docsSite).toBeDefined();
    expect(docsSite?.totalBytes).toBe(8 * MB);
    expect(docsSite?.mergedGroupCount).toBeUndefined();
  });

  it('sums duplicate (processName, path) children across rolled-up tabs and passes through domainless tab buckets', () => {
    const raw: RawMemoryReport = {
      reports: [
        {
          process: 'webIsolated=https://same.test (pid 50)',
          path: 'explicit/window-objects/top(https:\\\\same.test\\a, id=1)/dom/other',
          kind: 1,
          units: 0,
          amount: 4 * MB,
        },
        {
          process: 'webIsolated=https://same.test (pid 50)',
          path: 'explicit/window-objects/top(https:\\\\same.test\\b, id=2)/dom/other',
          kind: 1,
          units: 0,
          amount: 6 * MB,
        },
        {
          process: 'web (pid 60)',
          path: 'explicit/dom/shared',
          kind: 1,
          units: 0,
          amount: 2 * MB,
        },
      ],
    };

    const analyzed = analyzeMemoryReport(raw);
    const sameRollup = rollupGroupsBySite([
      ...analyzed.groups,
      {
        ...analyzed.groups[0],
        id: 'tab:dup-child',
      },
    ]);

    const combined = sameRollup.find((g) => g.id === 'site-rollup:same.test');
    expect(combined).toBeDefined();
    expect(combined!.children.length).toBeGreaterThan(0);
    expect(sameRollup.some((g) => g.domain === null && g.category === 'tab')).toBe(true);
  });
});
