# Library night check, 2026-12-16

Window: 2026-12-15 04:00 to 2026-12-16 04:00, Europe/Kyiv.
Worktree: standalone publisher clone, branch stage, clean on entry.

## Publish runs

| Completed, Kyiv | Result | Published |
|---|---|---|
| 2026-12-15 06:04:53 | OK | 2 |
| 2026-12-15 14:04:24 | OK | 1 |
| 2026-12-15 22:04:53 | OK | 1 |

All 4 published URLs returned HTTP 200 on HEAD requests:

- `/guides/how-long-live-in-house-before-renting`
- `/guides/how-long-to-show-up-in-chatgpt`
- `/guides/how-many-reviews-property-management-needs`
- `/guides/how-much-to-charge-pet-rent` (last slug)

No publish FAIL or unfinished stage-to-main step was found. Current repository
policy records Tao's 2026-12-14 change to 4/day. The older scheduled prompt still
says 16/day; the schedule file was not changed in this check.

## Cover runs

Timestamps below are the final failure/stop markers of each observed run.

| Completed, Kyiv | Result | Note |
|---|---|---|
| 2026-12-15 04:34:03 | FAIL | 2 consecutive image failures |
| 2026-12-15 06:33:44 | FAIL | 2 consecutive image failures |
| 2026-12-15 08:37:38 | FAIL | 1 cover made and committed; then 2 image failures |
| 2026-12-15 10:34:11 | FAIL | 2 consecutive image failures |
| 2026-12-15 12:34:32 | FAIL | 2 consecutive image failures |
| 2026-12-15 14:34:42 | FAIL | 2 consecutive image failures |
| 2026-12-15 16:37:17 | FAIL | 2 consecutive image failures |
| 2026-12-15 18:34:30 | FAIL | 2 consecutive image failures |
| 2026-12-15 20:37:10 | FAIL | 2 consecutive image failures |
| 2026-12-15 22:36:29 | FAIL | 2 consecutive image failures |
| 2026-12-16 00:34:44 | FAIL | 2 consecutive image failures |
| 2026-12-16 02:38:03 | FAIL | 2 consecutive image failures |

Nothing-to-do runs observed: 0. Provider logs for the current failed slugs show
403/account verification required, followed by an invalid default-provider
fallback and an exhausted image chain. This needs the provider account owner.
Missing covers did not block any publication.

## New cover review

Commit `20275e3` added one cover, for `how-many-reviews-property-management-needs`.
Opened `landing/public/img/guide-how-many-reviews-property-management-needs-v1-960.webp`.
The sky is flat, no letters are visible and the main figure is present. Reject
for the lower frame and the flat cartoon treatment instead of style-N engraving.
The article is already live, so its cover and files were preserved as required.
Made: 1. Removed: 0. Live covers needing replacement: 1.

## Next drafts and fixes

Ran `node landing/scripts/publish-library.mjs 16 --no-cover --dry`. The queue is:

1. how-to-check-eviction-history
2. how-to-deny-a-rental-application
3. how-to-find-reliable-rental-contractors
4. how-to-increase-rental-income
5. how-to-not-renew-a-lease
6. how-to-respond-to-rental-inquiries-fast
7. hud-vash-landlord-guide
8. ideal-owner-profile-property-management
9. illinois-rent-increase-and-notice-rules
10. in-house-maintenance-vs-vendors
11. in-house-marketer-vs-agency
12. indiana-security-deposit-law
13. integrate-acquired-doors
14. ipropertymanagement-listing
15. is-rental-income-passive-income-time
16. landlord-reference-check-questions

The general state-law review note applies to two queued drafts. Illinois's
50 ILCS 825/5 and 735 ILCS 5/9-207 were checked against the official ILGA text
through r.jina.ai. The rent-control preemption and 30-day termination notice
match. Updated those two source URLs to ILGA's direct documents and recorded
the check date. The review note now excludes this completed spot-check while
retaining checks needed for other drafts.

Official sources checked:

- https://www.ilga.gov/Documents/legislation/ilcs/documents/005008250K5.htm
- https://www.ilga.gov/Documents/legislation/ilcs/documents/073500050K9-207.htm

Indiana's official code still returned only the JavaScript application through
available fetch methods. Its apparent PDF paths also returned HTML. The current
Justia sources do not satisfy the requested official-code spot-check. Added a
specific pending note for `indiana-security-deposit-law`; confirmation of the
current IC 32-31-3 remains open for Tao. The draft stays invisible.

Validation: library and cover tests, 1327 passed; `git diff --check`.
No change in `tools/library` or `tools/library/schedule.toml`.

## Open asks for Tao

- Complete verification of the image-provider account.
- Replace the live review-count cover after generation access is restored.
- Confirm Indiana's current official security-deposit chapter before that draft publishes.
