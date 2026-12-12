# Browser Memory Visualizer

An offline, zero-permission Firefox Manifest V3 extension that turns massive `about:memory` reports (`memory-report.json.gz` or `.json`) into an interactive WinDirStat-style memory treemap, subsystem breakdown, process inspector, and before/after snapshot diff tool.

## Privacy & Permissions

- **Zero Required Permissions:** Installs with an empty `permissions` list and declares `data_collection_permissions.required: ["none"]` in `public/manifest.json`.
- **100% Client-Side & Offline:** Reports are decompressed natively via `DecompressionStream('gzip')` and parsed locally in a Web Worker. Nothing leaves your browser.
- **No Telemetry:** Zero network requests, analytics, or external dependencies at runtime.

## Features

- **Interactive WinDirStat Treemap:** Squarified HiDPI Canvas treemap (`d3-hierarchy`) with hover tooltips, clickable breadcrumbs, and two-level zoom (`All Memory` → per-group **Subsystem** breakdown).
- **Process-Aware Fission Attribution:** Preserves `report.process` boundaries so single-tab `webIsolated` allocations (`js-non-window`, `images`, `workers`, `heap-overhead`, `heap-unclassified`) are attributed to the owning tab instead of being lumped into system memory.
- **Per-Process `heap-unclassified`:** Computes `heap-allocated - sum(explicit heap)` per process just like `about:memory`.
- **Leak & Anomaly Callouts:** Surfaces `top(none)/ghost` windows, large `top(none)/detached` windows, and processes with high `heap-unclassified` (>25% and ≥20 MB).
- **Global Subsystem Bar & Process Inspector:** Filter groups by clicking any browser-wide subsystem share (`JavaScript`, `DOM & Windows`, `Images`, `Graphics / WebGL`, `Workers`, etc.) or switch to the sortable **Processes** table.
- **Snapshot Diff Mode:** Compare two reports (Before vs. After) to isolate grown, newly opened, shrunk, and closed groups across PID changes.
- **Local Extension Aliases:** Label `moz-extension://<uuid>` groups locally in `localStorage` without requiring extra permissions.

## Exporting a Memory Report from Firefox

1. Open `about:memory` in Firefox.
2. Click **Measure and save…** to export `memory-report.json.gz`.
3. Open **Browser Memory Visualizer** from the toolbar button and drag-and-drop the file (or click **Try sample report** / **Try sample diff** to explore with synthetic data).

## Local Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

To load the built extension temporarily in Firefox:

1. Run `npm run dev` (watches and rebuilds into `dist/`) or `npm run build`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `dist/manifest.json`.

### Git Hooks & Commit Format

Running `npm install` (via `npm run prepare`) automatically configures Git to use `.githooks/`:

- **`pre-commit`:** Runs `npm run typecheck` and `npm test` before committing.
- **`commit-msg`:** Enforces [Conventional Commits](https://www.conventionalcommits.org/) (`<type>(<optional-scope>): <description>`, e.g., `feat(ui): add category badges` or `chore: update deps`). CI also validates PR titles on pull requests.

## Project Structure

```text
public/
  manifest.json            # Firefox MV3 manifest (zero permissions)
  icons/                   # Extension icons
src/
  background.ts            # Opens dashboard tab on toolbar action click
  index.html               # Dashboard markup
  styles.css               # Light/dark responsive styles
  main.ts                  # Dashboard state, filters, process table, Diff UI
  format.ts                # Byte, delta, percentage, and domain formatters
  parser/
    types.ts               # Typed report, process, subsystem, and anomaly models
    decompress.ts          # Native DecompressionStream('gzip') + JSON decoding
    memory.ts              # Process-aware about:memory parser & grouping engine
    diff.ts                # Before/After snapshot diff engine
  worker/
    parser.worker.ts       # Web Worker for non-blocking decompression & analysis
  ui/
    treemap.ts             # d3-hierarchy HiDPI Canvas treemap & zoom controller
    aliases.ts             # localStorage-backed extension UUID alias store
  sample/
    demo-report.ts         # Synthetic baseline + after demo reports
tests/                     # Vitest unit tests & synthetic fixtures
```
