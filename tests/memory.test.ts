import { describe, expect, it } from 'vitest';
import {
  analyzeMemoryReport,
  classifySubsystem,
  extractTabFullUrl,
  extractTabInfo,
  extractVerifiedExtensionMetadata,
  parseProcessInfo,
} from '../src/parser/memory';
import { MB, SYNTHETIC_REPORT } from './fixtures/sample-report';

describe('extractTabInfo & extractTabFullUrl', () => {
  it('handles parentheses, ?id= query params, and embedded URLs without corruption', () => {
    const rawPath =
      'explicit/window-objects/top(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing)?id=42&next=https:\\\\example.com\\done, id=901)/active/window(https:\\\\en.wikipedia.org\\wiki\\Other)/dom/element-nodes';

    const info = extractTabInfo(rawPath);
    expect(info).toEqual({
      domain: 'en.wikipedia.org',
      tabId: '901',
      fullUrl: 'https://en.wikipedia.org/wiki/Memory_(computing)?id=42&next=https://example.com/done',
    });

    expect(extractTabFullUrl(rawPath)).toBe(
      'https://en.wikipedia.org/wiki/Memory_(computing)?id=42&next=https://example.com/done'
    );
  });

  it('supports about: and file: top windows and ignores top(none)', () => {
    expect(extractTabInfo('explicit/window-objects/top(about:config, id=7)/dom')).toEqual({
      domain: 'about:config',
      tabId: '7',
      fullUrl: 'about:config',
    });

    expect(
      extractTabInfo('explicit/window-objects/top(none)/ghost/window(https:\\\\leak.example)/dom')
    ).toBeNull();
  });
});

describe('parseProcessInfo', () => {
  it('parses Main Process, webIsolated with origin attrs, webExtensions, and GPU', () => {
    expect(parseProcessInfo('Main Process (pid 1001)')).toMatchObject({
      kind: 'main',
      pid: '1001',
      label: 'Main Process',
    });

    expect(
      parseProcessInfo('webIsolated=https://www.example.com^userContextId=2 (pid 444)')
    ).toMatchObject({
      kind: 'web-isolated',
      pid: '444',
      domain: 'www.example.com',
      label: 'example.com',
      origin: 'https://www.example.com',
    });

    expect(parseProcessInfo('webExtensions (pid 3001)')).toMatchObject({
      kind: 'extension',
      pid: '3001',
    });

    expect(parseProcessInfo('GPU (pid 4001)')).toMatchObject({
      kind: 'gpu',
      pid: '4001',
    });
  });
});

describe('classifySubsystem', () => {
  it('classifies major Firefox memory subsystems accurately', () => {
    expect(classifySubsystem('explicit/heap-unclassified')).toBe('heap-unclassified');
    expect(classifySubsystem('explicit/heap-overhead/bin-unused')).toBe('heap-overhead');
    expect(classifySubsystem('explicit/window-objects/top(https://a.test, id=1)/js-zone(0x1)/gc-heap')).toBe('js');
    expect(classifySubsystem('explicit/window-objects/top(https://a.test, id=1)/active/window(x)/dom/element-nodes')).toBe('dom');
    expect(classifySubsystem('explicit/window-objects/top(https://a.test, id=1)/active/window(x)/layout/style-sheets')).toBe('layout');
    expect(classifySubsystem('explicit/images/content/raster/used')).toBe('images');
    expect(classifySubsystem('explicit/workers/workers(a.test)/worker(0x1)/gc-heap')).toBe('workers');
    expect(classifySubsystem('explicit/gfx/webrender/textures/other')).toBe('gfx');
    expect(classifySubsystem('explicit/storage/sqlite/places.sqlite/cache-used')).toBe('storage');
    expect(
      classifySubsystem(
        'explicit/window-objects/top(moz-extension:\\\\11111111-2222-3333-4444-555555555555\\background.html, id=51)/active/window(moz-extension:\\\\11111111-2222-3333-4444-555555555555\\background.html)/js-realm(moz-extension:\\\\11111111-2222-3333-4444-555555555555\\background.html)/classes/class(ArrayBuffer)/objects/non-heap/elements/wasm'
      )
    ).toBe('js');
    expect(
      classifySubsystem(
        'explicit/window-objects/top(https:\\\\example.com\\app, id=10)/active/window(https:\\\\example.com\\app)/js-realm(https:\\\\example.com\\app)/classes/objects/gc-heap'
      )
    ).toBe('js');
    expect(
      classifySubsystem(
        'explicit/window-objects/top(https:\\\\example.com\\wasm\\demo, id=11)/active/window(https:\\\\example.com\\wasm\\demo)/dom/element-nodes'
      )
    ).toBe('dom');
  });
});

describe('analyzeMemoryReport', () => {
  it('computes per-process heap-unclassified, Fission attribution, extensions, leaks, and anomalies', () => {
    const report = analyzeMemoryReport(SYNTHETIC_REPORT, 'synthetic.json.gz');

    // Single-tab webIsolated (pid 2001): 40 (dom) + 20 (js) + 15 (images) + 10 (js-non-window) + 6 (heap-unclassified) = 91 MB
    const wikiGroup = report.groups.find((g) => g.domain === 'en.wikipedia.org');
    expect(wikiGroup).toBeDefined();
    expect(wikiGroup!.totalBytes).toBe(91 * MB);
    expect(wikiGroup!.subsystemTotals.dom).toBe(40 * MB);
    expect(wikiGroup!.subsystemTotals.js).toBe(30 * MB);
    expect(wikiGroup!.subsystemTotals.images).toBe(15 * MB);
    expect(wikiGroup!.subsystemTotals['heap-unclassified']).toBe(6 * MB);

    // Multi-tab webIsolated (pid 2002): keeps 2 tabs separate + shared process worker bucket
    const videoGroups = report.groups.filter((g) => g.displayName.startsWith('video.example'));
    expect(videoGroups).toHaveLength(3); // 2 watch tabs + 1 shared process bucket
    expect(videoGroups.reduce((s, g) => s + g.totalBytes, 0)).toBe((30 + 25 + 18) * MB);

    // Extensions: 2 individual UUIDs + 1 shared extension runtime
    const extGroups = report.groups.filter((g) => g.category === 'extension');
    expect(extGroups).toHaveLength(3);
    expect(report.categoryTotals.extension).toBe((14 + 8 + 5) * MB);

    // Ghost & Closed windows grouped under system
    const ghost = report.groups.find((g) => g.id === 'sys:ghost-windows');
    expect(ghost?.category).toBe('system');
    expect(ghost?.displayName).toBe('Ghost windows (stuck in memory)');
    expect(ghost?.totalBytes).toBe(10 * MB);

    const closed = report.groups.find((g) => g.id === 'sys:closed-windows');
    expect(closed?.category).toBe('system');
    expect(closed?.displayName).toBe('Closed windows (pending cleanup)');
    expect(closed?.totalBytes).toBe(6 * MB);

    // System processes: Main Process (12+18+4+5 = 39 MB) and GPU (22 MB)
    const mainSys = report.groups.find((g) => g.id === 'sys:main');
    expect(mainSys?.totalBytes).toBe(39 * MB);

    const gpuSys = report.groups.find((g) => g.id === 'sys:gpu');
    expect(gpuSys?.totalBytes).toBe(22 * MB);

    // Anomalies: ghost windows + high heap-unclassified (no warning for normal closed/detached windows)
    const anomalyKinds = report.anomalies.map((a) => a.kind);
    expect(anomalyKinds).toContain('ghost-windows');
    expect(anomalyKinds).toContain('high-unclassified');
    expect(anomalyKinds).toHaveLength(2);

    // Totals ignore non-explicit and UNITS_COUNT entries
    expect(report.totalExplicitBytes).toBe((39 + 91 + 73 + 50 + 27 + 22) * MB);
    expect(report.totalHeapUnclassifiedBytes).toBe((5 + 6 + 34) * MB);
    expect(report.totalResidentBytes).toBe((80 + 120) * MB);
  });

  it('auto-labels extensions strictly from verified Expanded Principal Content Script realms', () => {
    const valid = extractVerifiedExtensionMetadata(
      'explicit/js-non-window/zones/zone(0x10)/realm([Expanded Principal [https:\\\\example.com\\app, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Sample "Pro" Blocker" (ID: {a1b2c3d4-0000-1111-2222-333344445555}, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts/gc-heap'
    );
    expect(valid).toEqual({
      uuid: '11111111-2222-3333-4444-555555555555',
      name: 'Sample "Pro" Blocker',
      addonId: '{a1b2c3d4-0000-1111-2222-333344445555}',
    });

    // Spoofing rejections:
    // 1. Crafted webpage URL containing Content Script text
    expect(
      extractVerifiedExtensionMetadata(
        'explicit/window-objects/top(https:\\\\evil.example\\realm([Expanded Principal [moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Fake" (ID: x@y, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\)), id=9)/dom/other'
      )
    ).toBeNull();

    // 2. Mismatched UUID between Expanded Principal list and trailing ID metadata
    expect(
      extractVerifiedExtensionMetadata(
        'explicit/js-non-window/zones/zone(0x10)/realm([Expanded Principal [https:\\\\example.com, moz-extension:\\\\aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee\\]], Content Script "Mismatch" (ID: x@y, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts/gc-heap'
      )
    ).toBeNull();

    // 3. Outside explicit/js-non-window/zones/zone(...)/realm(...)
    expect(
      extractVerifiedExtensionMetadata(
        'explicit/dom/zones/zone(0x10)/realm([Expanded Principal [moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "WrongRoot" (ID: x@y, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts'
      )
    ).toBeNull();

    // 4. Control characters stripped and names capped at 80 chars
    const longName = 'A'.repeat(100);
    const sanitized = extractVerifiedExtensionMetadata(
      `explicit/js-non-window/zones/zone(0x10)/realm([Expanded Principal [moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Hi\u0007  ${longName}" (ID: id@example, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts`
    );
    expect(sanitized?.name.length).toBe(80);
    expect(sanitized?.name.endsWith('…')).toBe(true);
    expect(sanitized?.name.includes('\u0007')).toBe(false);

    // End-to-end: Content Script in webIsolated process names the extension group whose background lives in webExtensions
    const report = analyzeMemoryReport({
      reports: [
        {
          process: 'webExtensions (pid 3001)',
          path: 'explicit/window-objects/top(moz-extension://11111111-2222-3333-4444-555555555555/background.html, id=1)/js-realm(moz-extension://11111111-2222-3333-4444-555555555555/background.html)/gc-heap',
          kind: 1,
          units: 0,
          amount: 20 * MB,
        },
        {
          process: 'webIsolated=https://example.com (pid 4001)',
          path: 'explicit/js-non-window/zones/zone(0x1)/realm([Expanded Principal [https:\\\\example.com\\, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Sample Guard" (ID: guard@example.org, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts/gc-heap',
          kind: 1,
          units: 0,
          amount: 2 * MB,
        },
      ],
    });

    const extGroup = report.groups.find((g) => g.extensionUuid === '11111111-2222-3333-4444-555555555555');
    expect(extGroup).toBeDefined();
    expect(extGroup?.displayName).toBe('Sample Guard');
    expect(extGroup?.extensionAutoName).toBe('Sample Guard');
    expect(extGroup?.extensionAddonId).toBe('guard@example.org');
    expect(extGroup?.totalBytes).toBe(22 * MB);
  });

  it('uses fork-neutral Browser System fallback for unknown system processes', () => {
    const report = analyzeMemoryReport({
      reports: [
        {
          process: 'ForkServer (pid 5001)',
          path: 'explicit/other/custom-cache',
          kind: 1,
          units: 0,
          amount: 4 * MB,
        },
      ],
    });
    const sysGroup = report.groups.find((g) => g.id === 'sys:browser');
    expect(sysGroup?.displayName).toBe('Browser System');
  });
});
