## Purpose

Define the zero-permission, 100% offline privacy posture and Firefox Manifest V3 release metadata invariants for Browser Memory Visualizer.

## Requirements

### Requirement: Zero Required Install Permissions and Zero Data Collection

The extension manifest (`public/manifest.json`) MUST omit required `permissions` and MUST declare `browser_specific_settings.gecko.data_collection_permissions.required` as `["none"]`.

#### Scenario: Inspecting manifest permissions and data collection metadata
- **WHEN** `public/manifest.json` is parsed for install permissions and Gecko data collection settings
- **THEN** `permissions` is undefined and `browser_specific_settings.gecko.data_collection_permissions.required` equals `["none"]`

### Requirement: Opt-In Optional Permissions Only

Any elevated browser capability MUST be declared strictly under `optional_permissions` in `public/manifest.json` and MUST be requested only upon explicit user action.

#### Scenario: Installing and opening the dashboard without granting optional permissions
- **WHEN** the user installs the extension and opens the dashboard from the toolbar action
- **THEN** the extension functions fully for report analysis without prompting for or holding optional permissions such as `tabs`

### Requirement: 100% Client-Side and Offline Processing

The extension SHALL perform all report decompression, parsing, treemap layout, snapshot diffing, and summary scrubbing locally in the browser with zero network requests, telemetry, or analytics.

#### Scenario: Analyzing a memory report offline
- **WHEN** a user loads a `memory-report.json.gz` or `.json` file or synthetic sample report
- **THEN** all processing completes locally inside the extension context and Web Worker without issuing network requests

### Requirement: AMO Release Metadata and Version Synchronization

`package.json` and `public/manifest.json` SHALL keep identical `version` strings, declare `AGPL-3.0-only` licensing with a matching `LICENSE` file, declare a non-`@local` Gecko add-on ID, and declare `strict_min_version` of `"140.0"` or higher with all manifest-declared icon files present under `public/`.

#### Scenario: Running manifest and license verification tests
- **WHEN** `tests/manifest.test.ts` and `web-ext lint --source-dir dist` run
- **THEN** manifest and package versions match, required icon files exist, the license is verified as AGPL-3.0-only, and `web-ext lint` reports zero errors

### Requirement: Synthetic-Only Fixtures and Demo Data

All bundled sample reports, test fixtures, and documentation screenshots MUST use 100% synthetic data and MUST NOT contain real `about:memory` dumps, personal names, emails, or local filesystem paths.

#### Scenario: Exploring built-in sample reports
- **WHEN** a user loads **Try sample report** or **Try sample diff** from `src/sample/demo-report.ts`
- **THEN** all URLs, process names, extension identifiers, and memory numbers come strictly from synthetic data
