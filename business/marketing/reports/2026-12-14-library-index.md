# Library Google index audit, 2026-12-14

Checked all 382 published library URLs through Google Search Console URL Inspection API.
Indexed (PASS): **18 of 382 (4.7%)**. API errors: **0**.

## Stored Google index states

| State returned by Google | URLs |
|---|---|
| URL is unknown to Google | 336 |
| Crawled - currently not indexed | 28 |
| Submitted and indexed | 18 |

URL is unknown to Google means that the URL Inspection API has no index record for that exact URL. It does not mean robots.txt blocks it.
Crawled - currently not indexed means Google fetched the page but has not included it in its index. Google does not give a content-quality diagnosis in this response.

## Checks and limits

- Snapshot: 2026-12-14T02:45:58.174475+00:00 to 2026-12-14T02:57:08.046758+00:00.
- Scope: only the 382 visible library articles. Static guides, tools, research and 723 drafts are outside this audit.
- All 382 URLs occur in the live sitemap. Google reports the sitemap last downloaded at 2026-12-13T20:04:08.016Z, with 453 submitted site URLs, 0 errors and 0 warnings.
- Explicit robots or indexing restrictions in these responses: 0.
- Google selected a different canonical URL for 0 inspected URLs.
- Unspecified robots/indexing fields on unknown URLs are not a recorded restriction.
- URL Inspection reads Google's stored state. It is not a live fetch or an indexing request. No pages were changed or submitted for indexing.
- The sitemap endpoint reports indexed=0, but per-URL inspections do return indexed URLs. Use the individual URL results for this audit, not that sitemap counter.

## By publish-log month

| Publish month | URLs checked | Indexed |
|---|---|---|
| 2026-10 | 65 | 18 |
| 2026-11 | 146 | 0 |
| 2026-12 | 164 | 0 |
| No publish-log date | 7 | 0 |

## Indexed library URLs

- https://citata.ai/guides/assistance-animal-requests
- https://citata.ai/guides/best-ways-to-collect-rent
- https://citata.ai/guides/buy-property-management-book-of-business
- https://citata.ai/guides/california-security-deposit-law
- https://citata.ai/guides/city-page-template-property-management
- https://citata.ai/guides/do-i-need-an-llc-for-my-rental
- https://citata.ai/guides/door-growth-ceiling-churn
- https://citata.ai/guides/expertise-com-property-management
- https://citata.ai/guides/florida-eviction-process
- https://citata.ai/guides/get-first-property-management-clients
- https://citata.ai/guides/get-more-google-reviews-property-management
- https://citata.ai/guides/google-ai-overviews-property-management
- https://citata.ai/guides/how-to-become-a-section-8-landlord
- https://citata.ai/guides/how-to-get-recommended-by-chatgpt-property-management
- https://citata.ai/guides/new-york-security-deposit-law
- https://citata.ai/guides/nspire-v-inspection-checklist-landlords
- https://citata.ai/guides/section-8-hap-abatement-explained
- https://citata.ai/guides/section-8-payment-standard-explained

## Next checks

- Compare the indexed articles with older crawled-but-not-indexed articles: topic overlap, distinct facts, internal links and user value. The API does not prove which of these affects inclusion.
- Check a small set of older unknown URLs in GSC and the live site before changing the publication rate. Missing URLs in the sitemap are not the cause here.
- Repeat this read-only audit after changes. Track indexed counts separately from published counts.

Full per-URL results: [382-row TSV](2026-12-14-library-index.tsv).
