import type { RawMemoryReport } from '../parser/types';

const MB = 1024 * 1024;

/**
 * 100% synthetic Firefox memory report for instant demo & visual inspection.
 * Contains zero real browsing history or personal identifiers.
 */
export const DEMO_MEMORY_REPORT: RawMemoryReport = {
  version: 1,
  hasMozMallocUsableSize: true,
  reports: [
    // Main Process
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/js-non-window/zones/zone(0x100)/strings/malloc-heap/latin1',
      kind: 1,
      units: 0,
      amount: 46 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/storage/sqlite/places.sqlite/cache-used',
      kind: 1,
      units: 0,
      amount: 38 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/images/chrome/vector/used',
      kind: 0,
      units: 0,
      amount: 18 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/heap-overhead/bin-unused',
      kind: 0,
      units: 0,
      amount: 14 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 102 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'resident',
      kind: 2,
      units: 0,
      amount: 210 * MB,
    },

    // Heavy Web App Tab (Fission single-tab attribution — 18 paths to exercise Show-all toggle)
    ...[
      ['dom/element-nodes', 22],
      ['dom/text-nodes', 12],
      ['dom/event-targets', 10],
      ['dom/orphan-nodes', 8],
      ['dom/media-elements', 7],
      ['dom/shadow-roots', 7],
      ['dom/slots', 6],
      ['dom/performance-entries', 5],
      ['dom/resize-observers', 5],
      ['dom/mutation-observers', 4],
      ['dom/intersection-observers', 4],
      ['dom/animations', 2],
      ['dom/other', 2],
    ].map(([leaf, mb]) => ({
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: `explicit/window-objects/top(https:\\\\app.designboard.example\\board\\roadmap-q4?id=19, id=301)/active/window(https:\\\\app.designboard.example\\board\\roadmap-q4?id=19)/${leaf}`,
      kind: 1,
      units: 0,
      amount: (mb as number) * MB,
    })),
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/window-objects/top(https:\\\\app.designboard.example\\board\\roadmap-q4?id=19, id=301)/js-zone(0x201)/gc-heap/arena-headers',
      kind: 1,
      units: 0,
      amount: 138 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/gfx/webrender/canvas-2d/textures',
      kind: 0,
      units: 0,
      amount: 64 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/workers/workers(app.designboard.example)/worker(0x70)/gc-heap',
      kind: 1,
      units: 0,
      amount: 42 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/images/content/raster/used',
      kind: 0,
      units: 0,
      amount: 55 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/js-non-window/zones/zone(0x901)/realm([Expanded Principal [https:\\\\app.designboard.example\\board\\roadmap-q4, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Sample Ad Blocker" (ID: sample-blocker@example.org, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts/gc-heap',
      kind: 1,
      units: 0,
      amount: 8 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 306 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'resident',
      kind: 2,
      units: 0,
      amount: 480 * MB,
    },

    // Video Streaming Tab
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/window-objects/top(https:\\\\www.video.example\\watch?v=demo42, id=302)/active/window(https:\\\\www.video.example\\watch?v=demo42)/dom/other',
      kind: 1,
      units: 0,
      amount: 48 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/window-objects/top(https:\\\\www.video.example\\watch?v=demo42, id=302)/js-zone(0x202)/gc-heap',
      kind: 1,
      units: 0,
      amount: 62 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/images/content/raster/used',
      kind: 0,
      units: 0,
      amount: 72 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/dom/media-buffers/source-buffer',
      kind: 1,
      units: 0,
      amount: 96 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 224 * MB,
    },

    // Docs Tab with parentheses in URL
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 5412)',
      path: 'explicit/window-objects/top(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing), id=303)/active/window(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing))/layout/style-sheets',
      kind: 1,
      units: 0,
      amount: 34 * MB,
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 5412)',
      path: 'explicit/window-objects/top(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing), id=303)/active/window(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing))/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 28 * MB,
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 5412)',
      path: 'explicit/images/content/raster/used',
      kind: 0,
      units: 0,
      amount: 22 * MB,
    },

    // Leaky Tab (ghost windows + high heap-unclassified)
    {
      process: 'webIsolated=https://dashboard.metrics.example (pid 5590)',
      path: 'explicit/window-objects/top(https:\\\\dashboard.metrics.example\\live, id=304)/js-zone(0x301)/gc-heap',
      kind: 1,
      units: 0,
      amount: 45 * MB,
    },
    {
      process: 'webIsolated=https://dashboard.metrics.example (pid 5590)',
      path: 'explicit/window-objects/top(none)/ghost/window(https:\\\\dashboard.metrics.example\\modal)/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 24 * MB,
    },
    {
      process: 'webIsolated=https://dashboard.metrics.example (pid 5590)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 120 * MB,
    },

    // Extensions
    {
      process: 'webExtensions (pid 4800)',
      path: 'explicit/window-objects/top(moz-extension://11111111-2222-3333-4444-555555555555/_generated_background_page.html, id=12)/js-zone(0x401)/gc-heap',
      kind: 1,
      units: 0,
      amount: 54 * MB,
    },
    {
      process: 'webExtensions (pid 4800)',
      path: 'explicit/window-objects/top(moz-extension://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/popup.html, id=13)/dom/other',
      kind: 1,
      units: 0,
      amount: 21 * MB,
    },
    {
      process: 'webExtensions (pid 4800)',
      path: 'explicit/js-non-window/zones/zone(0x401)/shapes/gc-heap',
      kind: 1,
      units: 0,
      amount: 16 * MB,
    },

    // GPU & Media Processes
    {
      process: 'GPU (pid 4250)',
      path: 'explicit/gfx/webrender/textures/other',
      kind: 0,
      units: 0,
      amount: 88 * MB,
    },
    {
      process: 'RDD (pid 4390)',
      path: 'explicit/media/decoded-video-frames',
      kind: 0,
      units: 0,
      amount: 32 * MB,
    },
  ],
};

/**
 * Synthetic "30 minutes later" snapshot for one-click Diff Mode demonstrations.
 * Shows growth in app.designboard.example (+95 MB), worsening ghost leak,
 * a newly opened docs.framework.example tab, and a closed en.wikipedia.org tab.
 */
export const DEMO_MEMORY_REPORT_AFTER: RawMemoryReport = {
  version: 1,
  hasMozMallocUsableSize: true,
  reports: [
    // Main Process (slightly larger SQLite cache)
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/js-non-window/zones/zone(0x100)/strings/malloc-heap/latin1',
      kind: 1,
      units: 0,
      amount: 50 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/storage/sqlite/places.sqlite/cache-used',
      kind: 1,
      units: 0,
      amount: 42 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/images/chrome/vector/used',
      kind: 0,
      units: 0,
      amount: 18 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'explicit/heap-overhead/bin-unused',
      kind: 0,
      units: 0,
      amount: 14 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 112 * MB,
    },
    {
      process: 'Main Process (pid 4120)',
      path: 'resident',
      kind: 2,
      units: 0,
      amount: 224 * MB,
    },

    // Heavy Web App Tab grew +95 MB (JS +60 MB, Canvas +35 MB)
    ...[
      ['dom/element-nodes', 22],
      ['dom/text-nodes', 12],
      ['dom/event-targets', 10],
      ['dom/orphan-nodes', 8],
      ['dom/media-elements', 7],
      ['dom/shadow-roots', 7],
      ['dom/slots', 6],
      ['dom/performance-entries', 5],
      ['dom/resize-observers', 5],
      ['dom/mutation-observers', 4],
      ['dom/intersection-observers', 4],
      ['dom/animations', 2],
      ['dom/other', 2],
    ].map(([leaf, mb]) => ({
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: `explicit/window-objects/top(https:\\\\app.designboard.example\\board\\roadmap-q4?id=19, id=301)/active/window(https:\\\\app.designboard.example\\board\\roadmap-q4?id=19)/${leaf}`,
      kind: 1,
      units: 0,
      amount: (mb as number) * MB,
    })),
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/window-objects/top(https:\\\\app.designboard.example\\board\\roadmap-q4?id=19, id=301)/js-zone(0x201)/gc-heap/arena-headers',
      kind: 1,
      units: 0,
      amount: 198 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/gfx/webrender/canvas-2d/textures',
      kind: 0,
      units: 0,
      amount: 99 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/workers/workers(app.designboard.example)/worker(0x70)/gc-heap',
      kind: 1,
      units: 0,
      amount: 42 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/images/content/raster/used',
      kind: 0,
      units: 0,
      amount: 55 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'explicit/js-non-window/zones/zone(0x901)/realm([Expanded Principal [https:\\\\app.designboard.example\\board\\roadmap-q4, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Sample Ad Blocker" (ID: sample-blocker@example.org, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts/gc-heap',
      kind: 1,
      units: 0,
      amount: 10 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 368 * MB,
    },
    {
      process: 'webIsolated=https://app.designboard.example (pid 5210)',
      path: 'resident',
      kind: 2,
      units: 0,
      amount: 580 * MB,
    },

    // Video Streaming Tab shrunk slightly (-18 MB images freed)
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/window-objects/top(https:\\\\www.video.example\\watch?v=demo42, id=302)/active/window(https:\\\\www.video.example\\watch?v=demo42)/dom/other',
      kind: 1,
      units: 0,
      amount: 48 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/window-objects/top(https:\\\\www.video.example\\watch?v=demo42, id=302)/js-zone(0x202)/gc-heap',
      kind: 1,
      units: 0,
      amount: 62 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/images/content/raster/used',
      kind: 0,
      units: 0,
      amount: 54 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'explicit/dom/media-buffers/source-buffer',
      kind: 1,
      units: 0,
      amount: 96 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 5340)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 224 * MB,
    },

    // Newly opened tab (docs.framework.example)
    {
      process: 'webIsolated=https://docs.framework.example (pid 6012)',
      path: 'explicit/window-objects/top(https:\\\\docs.framework.example\\guide\\reactivity, id=410)/active/window(https:\\\\docs.framework.example\\guide\\reactivity)/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 44 * MB,
    },
    {
      process: 'webIsolated=https://docs.framework.example (pid 6012)',
      path: 'explicit/window-objects/top(https:\\\\docs.framework.example\\guide\\reactivity, id=410)/js-zone(0x501)/gc-heap',
      kind: 1,
      units: 0,
      amount: 36 * MB,
    },

    // Leaky Tab: ghost window leak grew (+28 MB ghost, +25 MB heap-unclassified)
    {
      process: 'webIsolated=https://dashboard.metrics.example (pid 5590)',
      path: 'explicit/window-objects/top(https:\\\\dashboard.metrics.example\\live, id=304)/js-zone(0x301)/gc-heap',
      kind: 1,
      units: 0,
      amount: 45 * MB,
    },
    {
      process: 'webIsolated=https://dashboard.metrics.example (pid 5590)',
      path: 'explicit/window-objects/top(none)/ghost/window(https:\\\\dashboard.metrics.example\\modal)/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 52 * MB,
    },
    {
      process: 'webIsolated=https://dashboard.metrics.example (pid 5590)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 173 * MB,
    },

    // Extensions
    {
      process: 'webExtensions (pid 4800)',
      path: 'explicit/window-objects/top(moz-extension://11111111-2222-3333-4444-555555555555/_generated_background_page.html, id=12)/js-zone(0x401)/gc-heap',
      kind: 1,
      units: 0,
      amount: 64 * MB,
    },
    {
      process: 'webExtensions (pid 4800)',
      path: 'explicit/window-objects/top(moz-extension://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/popup.html, id=13)/dom/other',
      kind: 1,
      units: 0,
      amount: 21 * MB,
    },
    {
      process: 'webExtensions (pid 4800)',
      path: 'explicit/js-non-window/zones/zone(0x401)/shapes/gc-heap',
      kind: 1,
      units: 0,
      amount: 16 * MB,
    },

    // GPU & Media Processes
    {
      process: 'GPU (pid 4250)',
      path: 'explicit/gfx/webrender/textures/other',
      kind: 0,
      units: 0,
      amount: 96 * MB,
    },
    {
      process: 'RDD (pid 4390)',
      path: 'explicit/media/decoded-video-frames',
      kind: 0,
      units: 0,
      amount: 32 * MB,
    },
  ],
};
