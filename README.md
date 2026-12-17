# Browser Memory Visualizer

An offline, zero-permission Firefox (and Gecko fork) Manifest V3 extension that turns massive `about:memory` reports (`memory-report.json.gz` or `.json`) into an interactive WinDirStat-style memory treemap, subsystem breakdown, process inspector, and before/after snapshot diff tool.

## Privacy & Permissions

- **Zero Required Permissions:** Installs with no required `permissions` and declares `data_collection_permissions.required: ["none"]` in `public/manifest.json`.
- **Optional Open-Tab Actions:** Uses `optional_permissions: ["tabs"]` only if you click **Connect open tabs** to match live tabs and Focus, Suspend, or Close them.
- **100% Client-Side & Offline:** Reports are decompressed natively via `DecompressionStream('gzip')` and parsed locally in a Web Worker. Nothing leaves your browser.
- **No Telemetry:** Zero network requests, analytics, or external dependencies at runtime.

## Features

- **Interactive Treemap (3-Level Drill-Down & Cushion Shading):** Squarified HiDPI Canvas treemap (`d3-hierarchy`) with hover tooltips, clickable breadcrumbs, keyboard navigation (arrow keys + `Enter` + `Esc`), optional WinDirStat-style cushion shading, and 3-level zoom (`All Memory` → `Group Subsystems` → `Top Paths`).
- **Process-Aware Fission Attribution:** Preserves `report.process` boundaries so single-tab `webIsolated` allocations (`js-non-window`, `images`, `workers`, `heap-overhead`, `heap-unclassified`) are attributed to the owning tab instead of being lumped into system memory.
- **Per-Process `heap-unclassified`:** Computes `heap-allocated - sum(explicit heap)` per process just like `about:memory`.
- **Readable Short Paths & Raw Toggle:** Strips redundant `explicit/window-objects/top(...)/active/window(...)` prefixes by default, with a **Raw paths** toggle to inspect verbatim paths.
- **Tabs vs. By Site Rollup:** Switch between individual tab cards and a domain-level **By Site** rollup that combines multi-tab and shared site-process allocations.
- **Auto-Labeled Extensions & Local Aliases:** Extracts verified `Expanded Principal` `Content Script` extension names and Add-on IDs automatically, and lets you store local aliases for `moz-extension://<uuid>` groups in `localStorage`.
- **Leak & Anomaly Callouts:** Surfaces `top(none)/ghost` windows and processes with high `heap-unclassified` (>25% and ≥20 MB), while folding normal `top(none)/detached` frames cleanly under **System**.
- **Global Subsystem Bar & Process Inspector:** Filter groups by clicking any browser-wide subsystem share (`JavaScript`, `DOM & Windows`, `Images`, `Graphics / WebGL`, `Workers`, etc.) or switch to the sortable **Processes** table.
- **Snapshot Diff Mode:** Compare two reports (Before vs. After) to isolate grown, newly opened, shrunk, and closed groups across PID changes.
- **One-Click Anonymized Summary:** Export a Markdown report with URLs scrubbed to domains and internal extension UUIDs redacted—safe for Bugzilla, GitHub, or Reddit.
- **Gecko Fork Compatible:** Works in Firefox as well as Gecko-based forks (LibreWolf, Waterfox, Zen, Floorp) using the same `about:memory` schema.

## Exporting a Memory Report

1. Open `about:memory` in Firefox (or a Gecko fork).
2. Click **Measure and save…** to export `memory-report.json.gz`.
3. Open **Browser Memory Visualizer** from the toolbar button and drag-and-drop the file (or click **Try sample report** / **Try sample diff** to explore with synthetic data).

## Local Development

```bash
npm install
npm run typecheck
npm test
npm run test:coverage
npm run spec:validate
npm run build
npm run lint:ext
```

To run directly in a temporary Firefox profile with `web-ext`, or load manually:

```bash
npm run start:firefox
```

Or manually:
1. Run `npm run dev` (watches and rebuilds into `dist/`) or `npm run build`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `dist/manifest.json`.

### Packaging & Reproducible Build (AMO Review)

- **Node.js version:** `24` (matching `.github/workflows/ci.yml`)
- **Reproducible build commands from source:**

```bash
npm ci
npm run build        # outputs extension bundle into dist/
npm run lint:ext     # runs web-ext lint --source-dir dist
```

- **Build distributable extension & source zips into `web-ext-artifacts/`:**

```bash
npm run package:ext
npm run package:source
```

### Git Hooks, Spec-Driven Development & Commit Format

Running `npm install` (via `npm run prepare`) automatically configures Git to use `.githooks/`:

- **`pre-commit`:** Runs `npm run typecheck`, `npm test`, and `npm run spec:validate` before committing.
- **`commit-msg`:** Enforces [Conventional Commits](https://www.conventionalcommits.org/) (`<type>(<optional-scope>): <description>`, e.g., `feat(ui): add category badges` or `chore: update deps`). CI also validates PR titles on pull requests.
- **OpenSpec SDD (`openspec/`, `.agents/skills/`, `AGENTS.md`):** Non-trivial features and behavioral changes follow the Issue → OpenSpec (`explore` → `propose` → `apply` → `verify` → `archive`) → PR workflow using IDE-agnostic skills in `.agents/skills/` and living specifications in `openspec/specs/` (smaller fixes that skip a full change proposal still update `openspec/specs/` in the same PR if any documented behavior changes). See [AGENTS.md](AGENTS.md) for invariants and workflow details.

## Project Structure

```text
.agents/
  skills/                  # Portable, IDE-agnostic OpenSpec Agent Skills (SKILL.md)
openspec/
  config.yaml              # OpenSpec schema, invariants, and artifact rules
  specs/                   # Living specifications for repository capabilities
  changes/                 # Active and archived OpenSpec change proposals
AGENTS.md                  # Cross-tool contributor & AI agent workflow guide
public/
  manifest.json            # Firefox MV3 manifest (zero required permissions; optional tabs)
  icons/                   # Generated 48/96/128 PNGs + SVG extension icons
src/
  background.ts            # Opens dashboard tab on toolbar action click
  index.html               # Dashboard markup
  styles.css               # Light/dark responsive styles
  main.ts                  # Dashboard state, filters, process table, Diff UI
  format.ts                # Byte, delta, percentage, domain, and readable path formatters
  parser/
    types.ts               # Typed report, process, subsystem, and anomaly models
    decompress.ts          # Native DecompressionStream('gzip') + JSON decoding
    memory.ts              # Process-aware about:memory parser & grouping engine
    rollup.ts              # Domain-level "By Site" group aggregator
    diff.ts                # Before/After snapshot diff engine
    summary.ts             # Anonymized Markdown summary & URL/UUID scrubber
  worker/
    parser.worker.ts       # Web Worker for non-blocking decompression & analysis
  ui/
    treemap.ts             # d3-hierarchy HiDPI Canvas treemap, 3-level zoom & cushion shading
    aliases.ts             # localStorage-backed extension UUID alias store
    live-tabs.ts           # Optional open-tab matcher & Focus/Suspend/Close helpers
  sample/
    demo-report.ts         # Synthetic baseline + after demo reports
scripts/                   # Git hooks, commit validator, icon generator, source packager
tests/                     # Vitest unit tests & synthetic fixtures
```

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`).
