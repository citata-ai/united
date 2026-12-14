# Search access check, 2026-12-14

Google Search Console now works from the publisher Mac. Ahrefs Web Analytics
still needs the workspace owner's API key and numeric project ID.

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
Ahrefs reader CLI checks pass; its live API test is pending credentials.
