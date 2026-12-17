# Agent & Contributor Guide

This repository uses **OpenSpec** (`openspec/` + portable `.agents/skills/`) for IDE-agnostic, spec-driven development alongside strict TypeScript, coverage, WebExtension lint, and specification checks.

## Hard Project Invariants

Every change—human or AI-assisted—must preserve these invariants:

1. **Zero Required Permissions & Zero Data Collection:**
   - `public/manifest.json` MUST omit `permissions` (zero required permissions on install).
   - `browser_specific_settings.gecko.data_collection_permissions.required` MUST remain `["none"]`.
   - Optional permissions (such as `tabs`) MUST remain strictly opt-in and local.
2. **100% Client-Side & Offline:**
   - Zero runtime network requests, telemetry, analytics, or external runtime dependencies.
   - All decompression (`DecompressionStream('gzip')`) and report parsing run locally inside a Web Worker.
3. **Synthetic Data Only (Public Repo):**
   - Never commit real `about:memory` dumps, real browsing URLs, personal names, emails, or local filesystem paths in `tests/`, `src/sample/`, `openspec/`, docs, or PR screenshots.
4. **Release & AMO Integrity:**
   - Keep `version` synced between `package.json` and `public/manifest.json` (verified by `tests/manifest.test.ts`).
   - Keep a non-`@local` `browser_specific_settings.gecko.id` (immutable once published on AMO), `strict_min_version` (`"140.0"`), and `AGPL-3.0-only` licensing.

## Spec-Driven Development Workflow (Issue → OpenSpec → PR)

All workflow skills live in portable [`.agents/skills/`](.agents/skills/) (following the vendor-neutral Agent Skills format) and living specifications live in [`openspec/specs/`](openspec/specs/).

For non-trivial features, architectural changes, or behavior-changing bug fixes:

1. **Issue:** Open or reference a GitHub Issue describing the motivation, scope, and acceptance criteria.
2. **Explore (`openspec-explore`):** Clarify requirements, edge cases, and Gecko/WebExtension constraints before drafting changes.
3. **Propose (`openspec-propose`):** Create `openspec/changes/<change-name>/` containing `proposal.md`, `design.md`, delta `specs/`, and `tasks.md` following [`openspec/config.yaml`](openspec/config.yaml).
4. **Apply (`openspec-apply-change`):** Implement the tasks on a focused feature branch, adding or updating tests with 100% synthetic fixtures.
5. **Verify (`openspec-verify-change` + `npm run spec:validate`):** Audit implementation completeness, spec coverage, and design adherence, and ensure strict OpenSpec validation passes.
6. **Archive (`openspec-archive-change`):** Merge delta specs back into [`openspec/specs/`](openspec/specs/) and move the change folder into `openspec/changes/archive/` as part of completing the change.
7. **Pull Request:** Open a single-intent PR following [`.github/pull_request_template.md`](.github/pull_request_template.md) with `Closes #<issue>` and wait for maintainer review.

*(Trivial fixes such as typo corrections or small dependency/metadata chores do not require an OpenSpec change proposal or GitHub Issue, but if a change affects any detail documented in [`openspec/specs/`](openspec/specs/), update the matching spec directly in the same PR. All verification checks still apply.)*

## Local Verification Commands

Run these before committing or opening a PR:

```bash
npm run typecheck      # tsc --noEmit
npm run test:coverage  # vitest run --coverage (enforced 90/82/90/92 thresholds)
npm run spec:validate  # openspec validate --all --strict --no-interactive
npm run build          # vite build -> dist/
npm run lint:ext       # web-ext lint --source-dir dist
```

Local Git hooks in `.githooks/` (installed via `npm run prepare`) enforce Conventional Commits (`commit-msg`) and run `typecheck`, `test`, and `spec:validate` (`pre-commit`).
