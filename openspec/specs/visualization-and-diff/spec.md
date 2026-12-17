## Purpose

Define the interactive treemap, dashboard views, snapshot diff mode, anonymized summary export, opt-in live-tab actions, onboarding navigation, and settings UI behavior.

## Requirements

### Requirement: Interactive 3-Level HiDPI Canvas Treemap

`MemoryTreemap` (`src/ui/treemap.ts`) SHALL render a theme-aware squarified treemap (`d3-hierarchy`) on a HiDPI `<canvas>` supporting hover tooltips, clickable breadcrumbs, 3-level drill-down (`All Memory` -> `Group Subsystems` -> `Top Paths`), an optional persisted cushion shading toggle, and keyboard navigation (`Arrow*`, `Enter`, `Esc`) without using canvas pixel readback APIs.

#### Scenario: Drilling down and navigating the treemap via keyboard
- **WHEN** a user selects a group tile and presses `Enter`, then selects a subsystem tile and presses `Enter`, then presses `Esc`
- **THEN** the treemap zooms from `All Memory` to `Group Subsystems` to `Top Paths` and steps back up through breadcrumbs cleanly

### Requirement: Dashboard Views, Filtering, and Stable Path Expansion

The dashboard (`src/main.ts`) SHALL provide `Groups | Processes` and `Tabs | By Site` switchers, a clickable global subsystem breakdown bar, category filter pills, search/sort controls, keyboard shortcuts (`/` to search, `Esc` to clear), in-place `.group__children-wrap` updates via `renderGroupChildren()` for **Show all paths** and card subsystem chips, and `openGroupIds` + `expandedAllPaths` preservation across full re-renders so expanded cards remain open without scroll jumps.

#### Scenario: Expanding a group's paths and toggling raw paths or filters
- **WHEN** a user expands **Show all paths** on a group card (updating `.group__children-wrap` in place) and toggles **Raw paths** or filters (triggering a full re-render)
- **THEN** the group card remains expanded across re-renders without collapsing or losing scroll position

### Requirement: Process-Resilient Snapshot Diff Mode

`diffReports()` (`src/parser/diff.ts`) SHALL compare baseline and current `AnalyzedReport` snapshots by matching tab groups on unique `fullUrl` (resilient to PID changes) and classify groups as `grown`, `new`, `shrunk`, `closed`, or `unchanged`.

#### Scenario: Comparing two snapshots after a tab process PID changes
- **WHEN** a tab has the same `fullUrl` in baseline and after snapshots under different PIDs
- **THEN** `diffReports()` matches the tab across snapshots and computes its net memory delta accurately

### Requirement: One-Click Anonymized Summary Export

`formatAnonymizedSummary()` and `formatAnonymizedDiffSummary()` (`src/parser/summary.ts`) SHALL scrub full URLs to domains, omit report filenames, redact `file://` paths (`file://(redacted)`), and redact internal `moz-extension://<uuid>` identifiers before copying a Markdown summary via the **Copy summary** action.

#### Scenario: Copying an anonymized Markdown summary
- **WHEN** the user triggers **Copy summary** on an analyzed report or diff
- **THEN** the generated Markdown contains domain-level summaries with omitted report filenames and redacted `file://` paths and extension UUIDs without full page URLs

### Requirement: Opt-In Live Tab Actions

When the user explicitly grants optional `tabs` permission via **Connect open tabs**, `matchGroupsToLiveTabs()` (`src/ui/live-tabs.ts`) SHALL match report groups 1-to-1 to open browser tabs and expose **Focus**, **Suspend**, and **Close** controls along with `Active tab`, `Suspended`, or `Closed since report` status badges.

#### Scenario: Connecting open tabs after granting optional permission
- **WHEN** the user clicks **Connect open tabs** and grants the `tabs` permission
- **THEN** live tabs are matched to report groups and safe action buttons and status badges render on matching group cards

### Requirement: Onboarding Start Screen, Home Navigation, and Settings Modal

The dashboard SHALL provide an onboarding drop zone with a **Copy `about:memory`** button, a collapsible 3-step inline-SVG walkthrough, quiet secondary **Try sample report** / **Try sample diff** triggers, a **Home** navigation button/header title that terminates active workers when returning to the start screen, and an accessible `#settings-modal` with a persisted **Show status pill** toggle (`bmv.showStatusPill.v1`).

#### Scenario: Returning home and toggling the status pill visibility
- **WHEN** the user opens `#settings-modal` and toggles **Show status pill**, or clicks **Home** from an active report
- **THEN** the status pill visibility persists in `localStorage` and returning home resets the view to the start screen while terminating any active parse worker
