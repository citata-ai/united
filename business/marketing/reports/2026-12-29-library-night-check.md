# Library night check, 2026-12-29

Window: 2026-12-28 04:00 to 2026-12-29 04:00, Europe/Kyiv.
Publisher standalone clone, stage; clean on entry.

## Publish runs

| Run | Original result | Verified outcome |
|---|---|---|
| 06:00 (failure marker 06:15:18) | FAIL prod deploy | Recovered: already deployed |
| 14:00 (failure marker 14:14:33) | FAIL prod deploy | Recovered: already deployed |
| 22:00 (failure marker 22:16:07) | FAIL prod deploy | Recovered: already deployed |

Four logged articles all returned HTTP 200 on HEAD: notice-of-non-renewal-of-lease-template,
nyc-fare-act-broker-fees-for-landlords, nyc-landlord-rules-rent-stabilization-good-cause,
ohio-rent-increase-and-notice-rules (last slug).

Cause: main has moved to synchronous Site CD in commit c67f07b, but the publisher
still waited for a GitHub Actions run. The most recent deploy.yml run is from
2026-12-18. The Dec 28 push logs contain successful Site CD LIVE markers; the
latest is f0192970d031ddf0a02af1704eb5fec541f0d30a. origin/stage is already an ancestor of origin/main.
No missing merge, push or redeploy was needed. Recorded the recovery in publish.log.

## Fix in tools/library

publish.sh now recognizes Site CD in the pushed commit only when site-cd is
available and SITE_CD_SKIP is not 1. After a successful synchronous push it goes
straight to the existing per-URL HTTP checks. The GitHub Actions wait remains for
legacy commits. Documentation updated. No SSH or deploy command was run in this check.

Validation: bash syntax; isolated function checks for Site CD, legacy Actions,
skipped Site CD and missing executable. Mocks verify no deployment is invoked
by the waiter. Library and cover tests were also run.

## Cover runs

| Final marker, Kyiv | Result |
|---|---|
| 2026-12-28 04:31:31 | FAIL |
| 2026-12-28 06:31:22 | FAIL |
| 2026-12-28 08:31:57 | FAIL |
| 2026-12-28 10:31:25 | FAIL |
| 2026-12-28 12:31:21 | FAIL |
| 2026-12-28 14:31:13 | FAIL |
| 2026-12-28 16:31:22 | FAIL |
| 2026-12-28 18:31:47 | FAIL |
| 2026-12-28 20:31:18 | FAIL |
| 2026-12-28 22:31:29 | FAIL |
| 2026-12-29 00:31:21 | FAIL |
| 2026-12-29 02:31:27 | FAIL |

12 cover runs failed; no nothing-to-do runs. Reasons: 403 account verification
and invalid default-model provider. No cover commits in 24 hours: made 0,
removed 0, no new images to inspect. Provider account access remains unresolved.

## Next 16 and review notes

1. one-percent-rule-rental-property
2. oregon-eviction-process
3. oregon-security-deposit-law
4. owner-distributions-timing
5. owner-landing-page-template
6. owner-lead-form-best-practices
7. owner-newsletter-property-management
8. owner-repair-approval-limit
9. pay-per-lead-vs-owned-leads
10. payroll-percent-of-revenue
11. pennsylvania-rent-increase-and-notice-rules
12. perplexity-property-management
13. pest-control-landlord-or-tenant
14. phoenix-rental-registration-and-rental-tax
15. portland-oregon-landlord-rules-relocation-fair
16. prescreening-questions-before-a-showing

Fetched official Oregon chapters 90 and 105 through r.jina.ai. Spot-checked
ORS 90.300 deposit return (31 days), 90.394 nonpayment notice (10/13 days),
and 105.135 first-appearance timing. Both Oregon drafts now cite the official
chapters instead of mirrors. Retained the general review note for other drafts.

Fetched the official Pennsylvania 1951 Act PDF through r.jina.ai. Section 501
supports termination notice, not a separate rent-increase notice. Replaced the
archived source URL and cut the draft's description/FAQ/intro conflation of the two.

For local drafts, official Portland Code 30.01.085 confirms the 90-day notice
and listed relocation amounts; Arizona 33-1902 confirms assessor registration
and updating information within ten days. No corrections from these spot-checks.

Official sources read:

- https://www.oregonlegislature.gov/bills_laws/ors/ors090.html
- https://www.oregonlegislature.gov/bills_laws/ors/ors105.html
- https://www.legis.state.pa.us/WU01/LI/LI/US/PDF/1951/0/0020..PDF
- https://www.portland.gov/code/30/01/085
- https://www.azleg.gov/ars/33/01902.htm

No schedule change. Current configured policy is 4/day; the older task prompt
still says 16/day. Ask for Tao: restore image-provider account access.
