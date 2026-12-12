import type { RawMemoryReport } from '../../src/parser/types';

export const MB = 1024 * 1024;

export const SYNTHETIC_REPORT: RawMemoryReport = {
  version: 1,
  hasMozMallocUsableSize: true,
  reports: [
    // Main Process
    {
      process: 'Main Process (pid 1001)',
      path: 'explicit/js-non-window/zones/zone(0x1)/strings',
      kind: 1,
      units: 0,
      amount: 12 * MB,
    },
    {
      process: 'Main Process (pid 1001)',
      path: 'explicit/storage/sqlite/places.sqlite/cache-used',
      kind: 1,
      units: 0,
      amount: 18 * MB,
    },
    {
      process: 'Main Process (pid 1001)',
      path: 'explicit/heap-overhead/bin-unused',
      kind: 0,
      units: 0,
      amount: 4 * MB,
    },
    {
      process: 'Main Process (pid 1001)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 35 * MB, // 35 - (12+18) = 5 MB unclassified
    },
    {
      process: 'Main Process (pid 1001)',
      path: 'resident',
      kind: 2,
      units: 0,
      amount: 80 * MB,
    },
    {
      process: 'Main Process (pid 1001)',
      path: 'resident-unique',
      kind: 2,
      units: 0,
      amount: 60 * MB,
    },

    // Single-tab Fission webIsolated process with parenthesis + ?id= + embedded https:// + js-non-window
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 2001)',
      path: 'explicit/window-objects/top(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing)?id=42&next=https:\\\\example.com\\done, id=901)/active/window(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing)?id=42&next=https:\\\\example.com\\done)/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 40 * MB,
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 2001)',
      path: 'explicit/window-objects/top(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing)?id=42&next=https:\\\\example.com\\done, id=901)/js-zone(0x2)/gc-heap/arena-headers',
      kind: 1,
      units: 0,
      amount: 20 * MB,
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 2001)',
      path: 'explicit/images/content/raster/used',
      kind: 0,
      units: 0,
      amount: 15 * MB,
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 2001)',
      path: 'explicit/js-non-window/zones/zone(0x2)/gc-heap/unused-gc-things',
      kind: 1,
      units: 0,
      amount: 10 * MB,
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 2001)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 76 * MB, // 76 - (40+20+10) = 6 MB unclassified (also attributed to single tab!)
    },
    {
      process: 'webIsolated=https://en.wikipedia.org (pid 2001)',
      path: 'resident',
      kind: 2,
      units: 0,
      amount: 120 * MB,
    },

    // Multi-tab Fission webIsolated process (two tabs on video.example + shared process entries)
    {
      process: 'webIsolated=https://video.example (pid 2002)',
      path: 'explicit/window-objects/top(https:\\\\www.video.example\\watch?v=1, id=101)/active/window(https:\\\\www.video.example\\watch?v=1)/dom/other',
      kind: 1,
      units: 0,
      amount: 30 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 2002)',
      path: 'explicit/window-objects/top(https:\\\\www.video.example\\watch?v=2, id=102)/active/window(https:\\\\www.video.example\\watch?v=2)/layout/style-sheets',
      kind: 1,
      units: 0,
      amount: 25 * MB,
    },
    {
      process: 'webIsolated=https://video.example (pid 2002)',
      path: 'explicit/workers/workers(video.example)/worker(0x1)/gc-heap',
      kind: 1,
      units: 0,
      amount: 18 * MB,
    },

    // Leak process: ghost + detached windows + high heap-unclassified (>25% and >=20 MB)
    {
      process: 'webIsolated=https://leak.example (pid 2003)',
      path: 'explicit/window-objects/top(none)/ghost/window(https:\\\\leak.example\\app)/dom/element-nodes',
      kind: 1,
      units: 0,
      amount: 10 * MB,
    },
    {
      process: 'webIsolated=https://leak.example (pid 2003)',
      path: 'explicit/window-objects/top(none)/detached/window(https:\\\\leak.example\\modal)/dom/other',
      kind: 1,
      units: 0,
      amount: 6 * MB,
    },
    {
      process: 'webIsolated=https://leak.example (pid 2003)',
      path: 'heap-allocated',
      kind: 2,
      units: 0,
      amount: 50 * MB, // 50 - (10+6) = 34 MB unclassified (>25% and >20 MB!)
    },

    // Extensions process
    {
      process: 'webExtensions (pid 3001)',
      path: 'explicit/window-objects/top(moz-extension://11111111-2222-3333-4444-555555555555/_generated_background_page.html, id=12)/js-zone(0x9)/gc-heap',
      kind: 1,
      units: 0,
      amount: 14 * MB,
    },
    {
      process: 'webExtensions (pid 3001)',
      path: 'explicit/window-objects/top(moz-extension://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/popup.html, id=13)/dom/other',
      kind: 1,
      units: 0,
      amount: 8 * MB,
    },
    {
      process: 'webExtensions (pid 3001)',
      path: 'explicit/js-non-window/zones/zone(0x9)/shapes/gc-heap',
      kind: 1,
      units: 0,
      amount: 5 * MB,
    },

    // GPU process
    {
      process: 'GPU (pid 4001)',
      path: 'explicit/gfx/webrender/textures/other',
      kind: 0,
      units: 0,
      amount: 22 * MB,
    },

    // Non-explicit / non-bytes entries that should NOT count as explicit
    {
      process: 'GPU (pid 4001)',
      path: 'gpu-committed',
      kind: 2,
      units: 0,
      amount: 999 * MB,
    },
    {
      process: 'Main Process (pid 1001)',
      path: 'explicit/ignored-count',
      kind: 1,
      units: 1, // UNITS_COUNT, not BYTES
      amount: 500,
    },
  ],
};
