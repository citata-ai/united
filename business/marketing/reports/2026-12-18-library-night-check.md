# Library night check, 2026-12-18

Window: 2026-12-17 04:00 to 2026-12-18 04:00, Europe/Kyiv.
Standalone publisher clone, stage; clean on entry.

## Publish runs

| Completed, Kyiv | Result | Published |
|---|---|---|
| 2026-12-17 06:04:47 | OK | 2 |
| 2026-12-17 14:04:13 | OK | 1 |
| 2026-12-17 22:04:58 | OK | 1 |

All 4 published URLs returned HTTP 200 on HEAD requests:

- `/guides/how-to-not-renew-a-lease`
- `/guides/how-to-respond-to-rental-inquiries-fast`
- `/guides/hud-vash-landlord-guide`
- `/guides/ideal-owner-profile-property-management` (last slug)

No publish FAIL or unfinished stage-to-main step was found.

## Cover runs

| Completed, Kyiv | Result |
|---|---|
| 2026-12-17 04:34:25 | FAIL |
| 2026-12-17 06:34:33 | FAIL |
| 2026-12-17 08:33:49 | FAIL |
| 2026-12-17 10:35:20 | FAIL |
| 2026-12-17 12:50:08 | FAIL |
| 2026-12-17 14:38:34 | FAIL |
| 2026-12-17 16:34:05 | FAIL |
| 2026-12-17 18:50:10 | FAIL |
| 2026-12-17 20:35:01 | FAIL |
| 2026-12-17 22:34:07 | FAIL |
| 2026-12-18 00:34:29 | FAIL |
| 2026-12-18 02:34:18 | FAIL |

12 runs failed after two image failures each; 0 nothing-to-do runs.
Reasons in the main log: 403/account verification, TOS_VIOLATION, invalid
default-provider fallback, and occasional 429. The diagnostics fix from
70c052a now records these reasons. Provider access still needs the owner.
No new cover commits in the last 24 hours: made 0, removed 0. No new images
needed visual inspection. Library publication continues without covers.

## Next 16 drafts

1. illinois-rent-increase-and-notice-rules
2. in-house-maintenance-vs-vendors
3. in-house-marketer-vs-agency
4. indiana-security-deposit-law
5. integrate-acquired-doors
6. ipropertymanagement-listing
7. is-rental-income-passive-income-time
8. landlord-reference-check-questions
9. lease-renewal-fee-property-management
10. lease-violation-notice-how-to
11. llc-vs-sole-proprietor-landlord
12. lock-in-rate-keep-house-as-rental
13. maintenance-as-revenue-center
14. maintenance-request-policy-template
15. management-agreement-termination-clause
16. management-guarantees-marketing

Reviewed review-notes.md and the queue. Illinois's official-code spot-check
was completed on 2026-12-16. Indiana security-deposit law remains the only
specific unresolved review note in this queue. A fresh r.jina.ai fetch of
https://iga.in.gov/laws/2026/ic/titles/32 again returned the app shell and
loading text, not the current statute. Existing Justia citations are mirrors.
The pending line was retained; no official verification is claimed.

## Open asks

- Tao: restore/verify the image-provider account.
- Tao: supply or confirm the current official IC 32-31-3 text before the Indiana
  security-deposit draft publishes (currently fourth in the queue).
- Previously flagged live review-count cover still needs replacement.

No code or draft was changed. The actual configured rate remains 4/day under
Tao's 2026-12-14 instruction; the older scheduled prompt says 16/day.
tools/library/schedule.toml was not changed. Validation: all 4 live HEAD checks,
queue and review-note comparison, clean git status and git diff --check.
