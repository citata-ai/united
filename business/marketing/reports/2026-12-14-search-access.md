# Search access check, 2026-12-14

Google Search Console now works from the publisher Mac. Ahrefs Web Analytics
is readable in the signed-in Arc session. The Free-plan public API key is
connected to Executor, but cannot read Web Analytics through the API.

## Google web search

Final data from `sc-domain:citata.ai`, read through the Search Console API:

| Dates, inclusive (Pacific Time) | Clicks | Impressions |
|---|---|---|
| 2026-11-28 to 2026-12-04 | 0 | 15 |
| 2026-12-05 to 2026-12-11 | 0 | 7 |

No growth in Google search traffic is shown in these windows. The latest window
has page rows for the home page (5 impressions),
`/guides/buy-property-management-book-of-business` (1) and
`/guides/section-8-hap-contract-explained` (1).

Property totals and page totals can differ because Google groups them in
different ways. Do not add page rows to replace the property total.

## Index checks

URL Inspection API returned `URL is unknown to Google` for both:

- `https://citata.ai/guides/property-management-fees-chicago`
- `https://citata.ai/guides/first-come-first-served-application-policy`

These are two checks, not a count of the whole site's indexed pages. They read
Google's stored index state, not a live fetch. The first page also received two
requests marked as ChatGPT referrals on 2026-12-11; those requests do not prove
Google indexing.

## Setup

`grow@citata.ai` already owned GCP project `citata-ai-ops`. Added
`roles/iam.serviceAccountTokenCreator` for that user on the existing
`gsc-sitemap` service account only. The reader requests short-lived tokens with
the `webmasters.readonly` scope. Existing GitHub federation access is preserved.
Performance queries and both URL inspections passed.

Readers and usage: [AI traffic](../../../docs/ai-traffic.md).
Ahrefs reader CLI checks pass. Its live stats request returned `Unauthorized`
with the workspace's public-only key.

## Ahrefs dashboard, read in Arc on 2026-12-14

The dashboard shows 2026-11-15 to 2026-12-14, UTC, with no comparison selected.
The current day is incomplete. Scope: `*.citata.ai/*`, so these totals include
subdomains and are not a production-only count.

| Metric | Value |
|---|---|
| Unique visitors | 70 |
| Visits | 71 |
| Pageviews | 89 |
| Visitors from AI search | 6 |
| Visitors from organic search | 2 |

Two Citata projects (`10551207`, `10551199`) show the same data. Do not sum them.
The dashboard's previous-period control displayed overlapping date ranges;
no clean month-over-month growth conclusion is recorded here.

## Executor connection

App: `app_02fe1e06-e4bc-4357-8e3b-e56b404e416c`, account label
`Citata · Free public API`. The key expires 2027-12-14 and stays in Executor's
secure account store. Public domain rating for citata.ai returned 0.1.

The catalog health check rejected this valid limited key because it called
`/subscription-info/limits-and-usage`. Changed health to the free
`/public/domain-rating-free` endpoint and checked its response shape. Valid key:
200; missing key: 403; invalid key: 401. Local TypeScript check passed. Commit
`6ff03b915779d28bf2f7df2298db8a17567a2095` is deployed; Executor now shows Working.
This verifies the credential's public scope, not access to private endpoints.
No paid plan was enabled.
