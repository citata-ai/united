# Library night check, 2026-12-30

Window: 2026-12-29 04:00 to 2026-12-30 04:00, Europe/Kyiv. First check on cosmobox (NixOS).

## Runs

- Publish: 4 articles live, all HTTP 200. Last slug: owner-distributions-timing. The journal on this host has no publish run yet; the first one is 2026-12-30 06:00.
- Covers 23:50: FAIL. `brand/cover.sh` had a shebang that NixOS lacks. Commit 1b09ee1 fixed it.
- Covers 00:30: FAIL. 4 covers made, then the cover test failed: the new clone had no `node_modules`.
- Covers 02:30: FAIL. Dirty tree from the 00:30 run.

## Fixes

- `tools/library/common.sh`: run `bun install --frozen-lockfile` after each pull; set `MISE_DISABLE_TOOLS=node` off macOS. Without it the git hooks compile Node from source.
- `landing/package.json`: `bun build --allow-overwrite`. The service uses bun 1.5.0, which refuses to overwrite its input. The 06:00 publish run would have failed.
- Proof in the service environment: build passes, G2 passes, `git push --dry-run` passes.
- gitleaks does not run in G2 here: mise finds no path to it. CI still runs it on `stage`.

## Covers

Looked at 4, kept 4, removed 0: owner-landing-page-template, owner-lead-form-best-practices, owner-newsletter-property-management, owner-repair-approval-limit.

## Drafts

`phoenix-rental-registration-and-rental-tax`: cut two lease rules cited to ARS 33-1414. That law covers mobile home parks only (ARS 33-1401).
Open official checks are in `business/marketing/content-plan/review-notes.md`.
