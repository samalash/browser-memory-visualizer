import { describe, expect, it } from 'vitest';
import { diffReports } from '../src/parser/diff';
import { analyzeMemoryReport } from '../src/parser/memory';
import { rollupGroupsBySite } from '../src/parser/rollup';
import {
  formatAnonymizedDiffSummary,
  formatAnonymizedGroupLabel,
  formatAnonymizedSummary,
  scrubUrls,
} from '../src/parser/summary';
import { DEMO_MEMORY_REPORT, DEMO_MEMORY_REPORT_AFTER } from '../src/sample/demo-report';
import { MB, SYNTHETIC_REPORT } from './fixtures/sample-report';

describe('anonymized summary export', () => {
  it('scrubs full URLs, file paths, and extension UUIDs from text', () => {
    expect(
      scrubUrls(
        'Visited https://en.wikipedia.org/wiki/Memory_(computing)?id=42#top and file:///C:/Users/example/secret.html'
      )
    ).toBe('Visited en.wikipedia.org and file://(redacted)');

    expect(
      scrubUrls('Extension moz-extension://11111111-2222-3333-4444-555555555555/popup.html')
    ).toBe('Extension moz-extension://(redacted)');
  });

  it('produces an anonymized Markdown summary without private URL paths, query strings, filenames, or UUIDs', () => {
    const report = analyzeMemoryReport(SYNTHETIC_REPORT, 'secret-local-report.json.gz');
    const markdown = formatAnonymizedSummary(report, {
      aliases: {
        '11111111-2222-3333-4444-555555555555': 'My AdBlocker',
      },
    });

    expect(markdown).toContain('## Browser Memory Summary');
    expect(markdown).toContain('en.wikipedia.org');
    expect(markdown).toContain('video.example');
    expect(markdown).toContain('My AdBlocker');
    expect(markdown).toContain('Extension (unlabeled)');
    expect(markdown).toContain('Ghost windows detected');

    // Sensitive fields must never leak
    expect(markdown).not.toContain('secret-local-report.json.gz');
    expect(markdown).not.toContain('Memory_(computing)');
    expect(markdown).not.toContain('?id=42');
    expect(markdown).not.toContain('watch?v=1');
    expect(markdown).not.toContain('11111111-2222-3333-4444-555555555555');
    expect(markdown).not.toContain('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  });

  it('formats anonymized diff summaries without filenames or full URLs', () => {
    const before = analyzeMemoryReport(DEMO_MEMORY_REPORT, 'before-private.json.gz');
    const after = analyzeMemoryReport(DEMO_MEMORY_REPORT_AFTER, 'after-private.json.gz');
    const diff = diffReports(before, after);

    const markdown = formatAnonymizedDiffSummary(diff);

    expect(markdown).toContain('## Browser Memory Diff Summary');
    expect(markdown).toContain('app.designboard.example');
    expect(markdown).toContain('docs.framework.example');
    expect(markdown).toContain('en.wikipedia.org');

    expect(markdown).not.toContain('before-private.json.gz');
    expect(markdown).not.toContain('after-private.json.gz');
    expect(markdown).not.toContain('https://');
  });

  it('formats merged site rollups, process buckets, auto-named extensions, shared runtime, and escapes pipes', () => {
    const report = analyzeMemoryReport({
      reports: [
        {
          process: 'webIsolated=https://video.example (pid 1)',
          path: 'explicit/window-objects/top(https:\\\\video.example\\a, id=1)/dom/other',
          kind: 1,
          units: 0,
          amount: 10 * MB,
        },
        {
          process: 'webIsolated=https://video.example (pid 1)',
          path: 'explicit/window-objects/top(https:\\\\video.example\\b, id=2)/dom/other',
          kind: 1,
          units: 0,
          amount: 12 * MB,
        },
        {
          process: 'webIsolated=https://video.example (pid 1)',
          path: 'explicit/workers/worker/gc-heap',
          kind: 1,
          units: 0,
          amount: 5 * MB,
        },
        {
          process: 'webExtensions (pid 2)',
          path: 'explicit/js-non-window/zones/zone(0x1)/realm([Expanded Principal [moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Pipe | Blocker" (ID: pipe@ext, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/gc-heap',
          kind: 1,
          units: 0,
          amount: 20 * MB,
        },
      ],
    });

    const processGroup = report.groups.find((g) => g.displayName.endsWith('(process)'))!;
    expect(formatAnonymizedGroupLabel(processGroup)).toBe('video.example (process)');

    const extGroup = report.groups.find((g) => g.extensionAutoName === 'Pipe | Blocker')!;
    expect(formatAnonymizedGroupLabel(extGroup)).toBe('Pipe | Blocker (pipe@ext)');

    const rolled = rollupGroupsBySite(report.groups);
    const rolledVideo = rolled.find((g) => g.id === 'site-rollup:video.example')!;
    expect(formatAnonymizedGroupLabel(rolledVideo)).toBe('video.example (3 tabs)');

    const md = formatAnonymizedSummary(report, { topGroups: 2, topProcesses: 1 });
    expect(md).toContain('Pipe \\| Blocker (pipe@ext)');
    expect(md).toContain('### Top 2 Groups');
    expect(md).toContain('### Top 1 Processes');
  });
});
