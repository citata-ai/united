# Library night check, 2026-12-17

Window: 2026-12-16 04:00 to 2026-12-17 04:00, Europe/Kyiv.
Standalone publisher clone, stage; clean on entry.

## Publish runs

| Completed, Kyiv | Result | Articles |
|---|---|---|
| 2026-12-16 06:04:16 | OK | 2 |
| 2026-12-16 14:04:49 | OK | 1 |
| 2026-12-16 22:04:44 | OK | 1 |

Four articles were published. All returned HTTP 200 on HEAD requests:

- `/guides/how-to-check-eviction-history`
- `/guides/how-to-deny-a-rental-application`
- `/guides/how-to-find-reliable-rental-contractors`
- `/guides/how-to-increase-rental-income` (last slug)

No publish FAIL or unfinished stage-to-main step was found.

## Cover runs

These times are the final failure/stop markers of the observed runs.

| Completed, Kyiv | Result |
|---|---|
| 2026-12-16 04:36:31 | FAIL |
| 2026-12-16 06:37:16 | FAIL |
| 2026-12-16 08:39:48 | FAIL |
| 2026-12-16 10:36:57 | FAIL |
| 2026-12-16 12:33:53 | FAIL |
| 2026-12-16 14:35:36 | FAIL |
| 2026-12-16 16:36:42 | FAIL |
| 2026-12-16 18:39:13 | FAIL |
| 2026-12-16 20:34:42 | FAIL |
| 2026-12-16 22:36:04 | FAIL |
| 2026-12-17 00:34:08 | FAIL |
| 2026-12-17 02:34:38 | FAIL |

Nothing-to-do runs observed: 0. No new guide-covers.ts commits in the last
24 hours. Covers made: 0; removed: 0. There were no new images to inspect.

The current per-slug logs show account-verification errors (403), TOS_VIOLATION,
and an invalid fallback provider for model default. These are provider/account
failures, not evidence that the publishing job is blocked.

## Small fix in tools/library

`tools/library/covers.sh` previously extracted only quota-related words, so
the main log showed empty failure reasons and a speculative quota message.
It now logs deduplicated known provider rejection markers, without copying
account URLs or raw responses. Unknown failures point to the per-slug log.
The two-failure stop remains; the speculative quota label is removed.

Validation: `bash -n tools/library/covers.sh`; the exact reason-extraction line
was run against both current failed-slug logs. Verification and TOS markers
were retained, with no account URLs or addresses. No image generation was run.
This fixes diagnostics only; provider access is still unresolved.

## Next 16 drafts

Ran `node landing/scripts/publish-library.mjs 16 --no-cover --dry`:

1. how-to-not-renew-a-lease
2. how-to-respond-to-rental-inquiries-fast
3. hud-vash-landlord-guide
4. ideal-owner-profile-property-management
5. illinois-rent-increase-and-notice-rules
6. in-house-maintenance-vs-vendors
7. in-house-marketer-vs-agency
8. indiana-security-deposit-law
9. integrate-acquired-doors
10. ipropertymanagement-listing
11. is-rental-income-passive-income-time
12. landlord-reference-check-questions
13. lease-renewal-fee-property-management
14. lease-violation-notice-how-to
15. llc-vs-sole-proprietor-landlord
16. lock-in-rate-keep-house-as-rental

Reviewed review-notes.md. The Illinois statutory spot-check was completed on
2026-12-16 and remains recorded there. Indiana security-deposit law still needs
confirmation against the current official IC 32-31-3: a new request to
https://iga.in.gov/laws/2026/ic/titles/32 through r.jina.ai returned only the
application shell and loading text. The existing pending review note stays;
the draft remains invisible. No other slug-specific open note matches the queue.

## Open asks for Tao

- Restore/verify the image-provider account; the logs include a TOS rejection.
- Confirm the current official Indiana security-deposit chapter before publication.
- The live review-count cover flagged on 2026-12-16 still needs replacement; no live cover was removed.

The schedule was not changed. Current repository policy records Tao's
2026-12-14 reduction to 4/day; the older scheduled prompt still says 16/day.
