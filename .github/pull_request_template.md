## Summary

<!-- Briefly explain what this PR changes, why it is needed, and link any related context or issues (e.g. Closes #123). -->

## Implementation

<!-- Describe key design choices, edge cases handled, or trade-offs. -->

### File-by-File Changes

<!-- List every file edited, added, or deleted with a one-sentence summary of what changed and why. -->

| File | Action | Summary |
| --- | --- | --- |
| `path/to/file` | Edited / Added / Deleted | One-sentence summary of the change and its purpose. |

## Evidence

### Verification & Measurements (Before vs. After)

| Check / Metric | Before PR (`main`) | After PR |
| --- | --- | --- |
| `npm run typecheck` | Pass / Fail | Pass / Fail |
| `npm run test:coverage` (tests) | X/X passed | Y/Y passed |
| Coverage (Stmts / Branch / Funcs / Lines) | —% / —% / —% / —% | —% / —% / —% / —% |
| `npm run spec:validate` | Pass / Fail | Pass / Fail |
| `npm run build` | Pass / Fail | Pass / Fail |
| `npm run lint:ext` | Pass / Fail | Pass / Fail |

### Visual Evidence (Before vs. After)

<!-- For UI changes, include Before/After screenshots captured strictly from synthetic sample data (never real about:memory dumps). For non-UI PRs, state why screenshots are N/A in one sentence. -->

| Before | After |
| --- | --- |
| _Screenshot or N/A explanation_ | _Screenshot or N/A explanation_ |

## Checklist

> **Rule:** Every unchecked or `N/A` item **must** include at least a one-sentence explanation of why it does not apply (for example: `N/A — README/documentation modification is not needed for this PR's changes.`).

- [ ] PR title and commits follow Conventional Commits (`<type>(<scope>): <description>`) and cover a single logical concern.
- [ ] `npm run typecheck` passes with zero errors.
- [ ] `npm run test:coverage` passes (including enforced coverage thresholds) and includes new or updated tests for behavior changes.
- [ ] `npm run spec:validate` passes strictly (and any feature/behavior changes include updated or archived OpenSpec specs).
- [ ] `npm run build` and `npm run lint:ext` pass with zero errors.
- [ ] `README.md` and any other relevant documentation are updated if needed.
- [ ] Privacy & permissions checked: zero unintended required `permissions`, zero runtime network/telemetry calls, and all fixtures/screenshots use synthetic data only (no personal info or real `about:memory` dumps).
- [ ] `package.json` and `public/manifest.json` versions are kept in sync if cutting a release.
