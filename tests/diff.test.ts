import { describe, expect, it } from 'vitest';
import { diffReports } from '../src/parser/diff';
import { analyzeMemoryReport } from '../src/parser/memory';
import type { RawMemoryReport } from '../src/parser/types';
import { DEMO_MEMORY_REPORT, DEMO_MEMORY_REPORT_AFTER } from '../src/sample/demo-report';
import { MB } from './fixtures/sample-report';

describe('diffReports', () => {
  it('detects grown, new, shrunk, and closed groups across PID changes', () => {
    const baselineRaw: RawMemoryReport = {
      reports: [
        {
          process: 'webIsolated=https://app.example (pid 101)',
          path: 'explicit/window-objects/top(https:\\\\app.example\\dashboard, id=1)/js-zone(0x1)/gc-heap',
          kind: 1,
          units: 0,
          amount: 20 * MB,
        },
        {
          process: 'webIsolated=https://old.example (pid 102)',
          path: 'explicit/window-objects/top(https:\\\\old.example\\, id=2)/dom/other',
          kind: 1,
          units: 0,
          amount: 15 * MB,
        },
        {
          process: 'Main Process (pid 100)',
          path: 'explicit/storage/sqlite/cache',
          kind: 1,
          units: 0,
          amount: 10 * MB,
        },
      ],
    };

    const currentRaw: RawMemoryReport = {
      reports: [
        // Same URL on a new PID, grew by +30 MB
        {
          process: 'webIsolated=https://app.example (pid 999)',
          path: 'explicit/window-objects/top(https:\\\\app.example\\dashboard, id=77)/js-zone(0x1)/gc-heap',
          kind: 1,
          units: 0,
          amount: 50 * MB,
        },
        // New tab (+12 MB)
        {
          process: 'webIsolated=https://fresh.example (pid 888)',
          path: 'explicit/window-objects/top(https:\\\\fresh.example\\, id=88)/dom/other',
          kind: 1,
          units: 0,
          amount: 12 * MB,
        },
        // Main process shrunk by -4 MB
        {
          process: 'Main Process (pid 100)',
          path: 'explicit/storage/sqlite/cache',
          kind: 1,
          units: 0,
          amount: 6 * MB,
        },
      ],
    };

    const baseline = analyzeMemoryReport(baselineRaw, 'before.json.gz');
    const current = analyzeMemoryReport(currentRaw, 'after.json.gz');
    const diff = diffReports(baseline, current);

    expect(diff.totalDeltaBytes).toBe((50 + 12 + 6 - (20 + 15 + 10)) * MB);
    expect(diff.grownBytes).toBe((30 + 12) * MB);
    expect(diff.shrunkBytes).toBe((15 + 4) * MB);

    const appItem = diff.items.find((i) => i.domain === 'app.example');
    expect(appItem).toMatchObject({
      status: 'grown',
      baselineBytes: 20 * MB,
      currentBytes: 50 * MB,
      deltaBytes: 30 * MB,
    });
    expect(appItem?.subsystemDeltas.js).toBe(30 * MB);

    const freshItem = diff.items.find((i) => i.domain === 'fresh.example');
    expect(freshItem).toMatchObject({
      status: 'new',
      deltaBytes: 12 * MB,
    });

    const oldItem = diff.items.find((i) => i.domain === 'old.example');
    expect(oldItem).toMatchObject({
      status: 'closed',
      deltaBytes: -15 * MB,
    });

    const mainItem = diff.items.find((i) => i.key === 'sys:main');
    expect(mainItem).toMatchObject({
      status: 'shrunk',
      deltaBytes: -4 * MB,
    });
  });

  it('diffs the synthetic demo baseline and after reports accurately', () => {
    const before = analyzeMemoryReport(DEMO_MEMORY_REPORT, 'sample-before.json');
    const after = analyzeMemoryReport(DEMO_MEMORY_REPORT_AFTER, 'sample-after.json');
    const diff = diffReports(before, after);

    const designboard = diff.items.find((i) => i.domain === 'app.designboard.example');
    expect(designboard).toMatchObject({ status: 'grown', deltaBytes: 95 * MB });

    const newDocs = diff.items.find((i) => i.domain === 'docs.framework.example');
    expect(newDocs).toMatchObject({ status: 'new', deltaBytes: 80 * MB });

    const closedWiki = diff.items.find((i) => i.domain === 'en.wikipedia.org');
    expect(closedWiki).toMatchObject({ status: 'closed', deltaBytes: -84 * MB });
  });

  it('handles unchanged groups, duplicate URLs, extension UUID matching, and missing-domain tabs', () => {
    const sharedEntries: RawMemoryReport['reports'] = [
      {
        process: 'webIsolated=https://dup.example (pid 10)',
        path: 'explicit/window-objects/top(https:\\\\dup.example\\page, id=1)/dom/other',
        kind: 1,
        units: 0,
        amount: 10 * MB,
      },
      {
        process: 'webIsolated=https://dup.example (pid 10)',
        path: 'explicit/window-objects/top(https:\\\\dup.example\\page, id=2)/dom/other',
        kind: 1,
        units: 0,
        amount: 15 * MB,
      },
      {
        process: 'webExtensions (pid 20)',
        path: 'explicit/window-objects/top(moz-extension://11111111-2222-3333-4444-555555555555/bg.html, id=3)/js-zone(0x1)/gc-heap',
        kind: 1,
        units: 0,
        amount: 5 * MB,
      },
      {
        process: 'web (pid 30)',
        path: 'explicit/dom/shared-no-domain',
        kind: 1,
        units: 0,
        amount: 3 * MB,
      },
    ];

    const baseline = analyzeMemoryReport({ reports: sharedEntries });
    const current = analyzeMemoryReport({ reports: sharedEntries });
    const diff = diffReports(baseline, current);

    expect(diff.totalDeltaBytes).toBe(0);
    expect(diff.items.every((item) => item.status === 'unchanged')).toBe(true);
    expect(diff.items.some((item) => item.key.startsWith('tab-url:https://dup.example/page#1'))).toBe(true);
    expect(diff.items.some((item) => item.key.startsWith('tab-url:https://dup.example/page#2'))).toBe(true);
    expect(diff.items.some((item) => item.key === 'ext:11111111-2222-3333-4444-555555555555')).toBe(true);
    expect(diff.items.some((item) => item.key.startsWith('tab-name:Shared Web Content#1'))).toBe(true);
  });
});
