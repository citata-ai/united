# AI traffic on citata.ai

Status: v1, 2026-10-18.

We measure three things. The Ahrefs AEO guide uses the same three.

| What                         | Tool                                                    | Where to read it                          |
|------------------------------|---------------------------------------------------------|-------------------------------------------|
| People who come from AI      | Worker `landing/ai-traffic.js` + Ahrefs Web Analytics   | Workers Logs, Analytics Engine, Ahrefs    |
| AI crawlers that read pages  | Worker `landing/ai-traffic.js`                          | Workers Logs, Analytics Engine            |
| What the buyer says          | "How did you hear about us" line in the audit email     | Inbox `grow@citata.ai`                    |

AI referral numbers are low counts. ChatGPT drops the referrer on some links. Google AI Overviews and AI Mode show as `google.com`. Use the numbers for trends, not as exact totals.

## Worker

`landing/worker.js` calls `classify()` for each page request (not fonts, images or CSS). An AI hit goes to:

- **Workers Logs**: one JSON line, `event = "ai_traffic"`. Dashboard → Workers → `citata-landing` → Logs. Free plan keeps 3 days.
- **Analytics Engine** dataset `citata_ai_traffic` (keeps 3 months).

Analytics Engine columns:

| Column    | Value                                                        |
|-----------|--------------------------------------------------------------|
| `index1`  | `bot` or `referral`                                          |
| `blob1`   | `bot` or `referral`                                          |
| `blob2`   | source: `openai`, `anthropic`, `chatgpt`, `perplexity`, ...  |
| `blob3`   | user-agent token (bots), or `referer` / `utm` (referrals)    |
| `blob4`   | path                                                         |
| `blob5`   | country                                                      |
| `blob6`   | full Referer header                                          |
| `double1` | 1 (count)                                                    |
| `double2` | HTTP status                                                  |

Weekly report:

```sh
SPARK_INFISICAL_PROJECT_ID=62010fdb-0173-4156-b434-6f5dd884f359 \
  spark run -- python3 tools/ai-visibility/traffic.py --days 7
```

Token: `CF_ANALYTICS_TOKEN` in Infisical project `citata`, env `prod`. It is the Cloudflare account token `citata-ai-traffic-read` (Account Analytics Read only, expires 2027-10-18). Agent identity `cosmos-agent-optimus` has the Developer role on the project (2026-10-18).

Watch for fake bots: anyone can send a GPTBot or ClaudeBot user agent. Scanners do this to probe `/.env`. The report counts only HTTP 200 rows. Our own GEO audits (`geo audit`) also send bot user agents; ignore the days we run them.

Raw query:

```sh
curl -s "https://api.cloudflare.com/client/v4/accounts/1494c6f692bcb718f1c942d6801e83fe/analytics_engine/sql" \
  -H "Authorization: Bearer $CF_ANALYTICS_TOKEN" \
  --data "SELECT blob1 AS kind, blob2 AS source, blob4 AS path, SUM(_sample_interval * double1) AS hits
          FROM citata_ai_traffic WHERE timestamp > NOW() - INTERVAL '7' DAY
          GROUP BY kind, source, path ORDER BY hits DESC FORMAT JSON"
```

A bot that reads a page again and again is a sign that AI uses the page as a source.

## Ahrefs Web Analytics

Script in `landing/src/layouts/Base.astro`, key `ZBFZfEWCf4yVC1R7LkUI3w`, project "Citata" in the Ahrefs workspace. No cookies. It has an AI channel out of the box. The `ahrefs-site-verification` meta tag in the same file proves we own the site; it opens Site Audit for free.

Read actual visits, visitors and pageviews through the Web Analytics API:

```sh
SPARK_INFISICAL_PROJECT_ID=62010fdb-0173-4156-b434-6f5dd884f359 \
  spark run -- python3 tools/ai-visibility/ahrefs_traffic.py --project-id <numeric-project-id>
```

The script needs `AHREFS_API_KEY` at runtime. The Web Analytics project ID is
numeric; the script key in the page is not that ID. A workspace owner or admin
creates API keys at <https://app.ahrefs.com/account/api-keys>. The `stats` endpoint
does not consume API units, per the [API reference](https://docs.ahrefs.com/en/api/reference/web-analytics/get-stats).
Account access still applies. On 2026-12-14 the workspace's Free plan offered
only a public-endpoint API key. That key is stored in
[Executor's Ahrefs app](https://executor.warmdevs.com/org/executor/apps/app_02fe1e06-e4bc-4357-8e3b-e56b404e416c?view=accounts)
as `Citata · Free public API`. Use Executor for its supported calls; do not copy
the saved key into local files or Infisical. The public domain-rating call
passed, but `/v3/web-analytics/stats` returned `Unauthorized`. The local stats
reader therefore still needs an account with Web Analytics API access.

The signed-in Arc dashboard can read Web Analytics. Citata project IDs
`10551207` and `10551199` both showed the same totals on 2026-12-14. Their
displayed scope is `*.citata.ai/*`, including subdomains; do not call these
production-only totals without a hostname filter. Do not add the two copies
together. Do not report estimates from Site Explorer as measured Web Analytics
visits.

## Google Search Console

Local API access works as of 2026-12-14. Older growth reports that say GSC access
is missing describe the state before this change. Bing access is still separate.

```sh
python3 tools/ai-visibility/search_console.py
python3 tools/ai-visibility/search_console.py --inspect https://citata.ai/guides/property-management-fees-chicago
```

The reader uses the existing local `gcloud` login for `grow@citata.ai`. Read
commands obtain a short-lived token for `gsc-sitemap@citata-ai-ops.iam.gserviceaccount.com`
with the `webmasters.readonly` scope. No service-account key file is created. This
service account already has Full access to `sc-domain:citata.ai` for the CI
sitemap step. Its IAM policy also lets `grow@citata.ai` use
`roles/iam.serviceAccountTokenCreator`; the existing GitHub access stays in place.
The local reader does not change the default gcloud account.

The default report compares two 7-day windows ending 3 days before today, using
final web-search data. Search Console dates follow Pacific Time. `--end` sets
the last date, inclusive. URL inspection reads Google's stored index state; it
does not run a live test or request indexing. A page with no impressions is not
necessarily absent from the index. Inspect its URL to check.

To notify Google about the current live sitemap from the command line:

```sh
python3 tools/ai-visibility/search_console.py --submit-sitemap
```

This explicit write command requests the `webmasters` scope and submits only
`https://citata.ai/sitemap.xml`. The deploy workflow already submits that sitemap
after a production deploy with changed pages. Submission does not force crawling
or indexing. Do not send repeated requests to try to speed up the queue.

For a few individual pages, a Search Console Full user can use URL Inspection
in the web UI and select **Request indexing**. The URL Inspection API only reads
the stored index state; it has no request-indexing operation. Google's Indexing
API is limited to JobPosting and BroadcastEvent pages and does not apply to
these articles. Sources: [recrawl requests](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl),
[sitemap submission API](https://developers.google.com/webmaster-tools/v1/sitemaps/submit),
[Indexing API scope](https://developers.google.com/search/apis/indexing-api/v3/using-api).

## Library discovery

The library route renders topic navigation as plain HTML. It links the previous
and next published article in the same cluster, plus the latest one. Drafts and
self-links are excluded. This gives each article links from topic peers as the
library grows. It helps readers and crawlers find pages; it does not guarantee
that Google will index them. `landing/library-navigation.test.ts` checks that
published topic peers stay connected and drafts do not leak into navigation.
