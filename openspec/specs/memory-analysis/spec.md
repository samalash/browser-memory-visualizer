## Purpose

Define the Firefox `about:memory` decompression, process-aware Fission attribution, subsystem classification, extension auto-labeling, anomaly detection, and rollup/path formatting behavior.

## Requirements

### Requirement: Off-Thread Gzip and JSON Report Decoding

The parser worker (`src/worker/parser.worker.ts`) and decoder (`src/parser/decompress.ts`) SHALL detect gzip payloads by magic bytes (`0x1f 0x8b`), decompress them locally using native `DecompressionStream('gzip')`, decode plain UTF-8 JSON reports, and emit progress updates off the main UI thread.

#### Scenario: Loading a compressed memory-report.json.gz file
- **WHEN** a valid gzip-compressed `about:memory` file is passed to the decoder and Web Worker
- **THEN** the payload is decompressed natively without external runtime libraries and parsed into a `RawMemoryReport`

### Requirement: Process-Aware Fission Attribution and Per-Process Heap Unclassified

`analyzeMemoryReport()` SHALL preserve `report.process` boundaries, compute per-process `heap-unclassified` as `max(0, heap-allocated - sum(explicit heap))`, and attribute single-tab `webIsolated` process allocations (`js-non-window`, `images`, `workers`, `heap-overhead`, `heap-unclassified`) to the owning tab group.

#### Scenario: Analyzing a single-tab Fission webIsolated process
- **WHEN** a `webIsolated` process hosts a single top-level tab window and contains explicit non-window heap entries plus `heap-allocated`
- **THEN** those allocations and the computed per-process `heap-unclassified` bytes are attributed to that owning tab group rather than an unrelated system bucket

### Requirement: Eleven-Subsystem Classification

The memory analyzer SHALL classify every explicit allocation and computed `heap-unclassified` entry into one of eleven `SubsystemId` categories (`js`, `dom`, `images`, `layout`, `workers`, `gfx`, `storage`, `network`, `heap-overhead`, `heap-unclassified`, `other`), including classifying `/js-realm(` paths under `js`.

#### Scenario: Classifying a js-realm allocation path
- **WHEN** an explicit path contains `/js-realm(` under a window or non-window zone
- **THEN** `classifySubsystem()` assigns it to `js` rather than `dom`

### Requirement: Verified Extension Auto-Labeling and Alias Priority

`extractVerifiedExtensionMetadata()` (`src/parser/memory.ts`) SHALL extract and sanitize `{ uuid, name, addonId }` only from `Expanded Principal` `Content Script` realms whose UUID matches the principal header, while `makeExtensionMatch()` and `resolveGroupDisplayName()` (`src/ui/aliases.ts`) SHALL resolve labels by priority: manual `localStorage` alias (`bmv.extensionAliases.v1`) > verified auto-detected name > `Extension: <uuid>`.

#### Scenario: Spoofed webpage URL versus verified Content Script principal
- **WHEN** a report contains a verified `Expanded Principal` `Content Script` realm whose UUID matches the principal header
- **THEN** the extension group receives the sanitized `extensionAutoName` and `extensionAddonId`, whereas a regular webpage URL mentioning `Content Script` does not trigger auto-labeling

### Requirement: System Grouping and Leak Anomaly Callouts

The analyzer SHALL narrow `GroupCategory` to `'tab' | 'extension' | 'system'`, fold `top(none)/detached` under **System** (`Closed windows (pending cleanup)`), fold `top(none)/ghost` under **System** (`Ghost windows (stuck in memory)`), emit a `ghost-windows` anomaly warning when ghost windows exist, and emit a `high-unclassified` anomaly when a process's `heap-unclassified` exceeds 25% of per-process explicit memory (`explicitBytes`) and at least 20 MB.

#### Scenario: Detecting ghost windows and high heap-unclassified in a report
- **WHEN** a report includes `top(none)/ghost` entries and a process with >25% of `explicitBytes` and >=20 MB `heap-unclassified`
- **THEN** the ghost entries appear under the `system` category and `anomalies` includes both `ghost-windows` and `high-unclassified` callouts

### Requirement: Site Domain Rollup and Readable Path Formatting

`rollupGroupsBySite()` SHALL aggregate tab and shared site-process groups by domain for the **By Site** view, and `formatReadablePath()` SHALL strip redundant `explicit/window-objects/top(...)/active/window(...)` prefixes by default while preserving raw paths for toggle inspection and dual search matching.

#### Scenario: Formatting long window-objects paths and rolling up by site
- **WHEN** `formatReadablePath()` runs on a `window-objects/top(...)/active/window(...)` path and `rollupGroupsBySite()` runs on multiple tabs sharing a domain
- **THEN** the readable path strips the boilerplate prefix and the `By Site` view combines matching domain allocations into a single site group
