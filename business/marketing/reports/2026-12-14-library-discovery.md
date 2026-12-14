# Library discovery check and fix, 2026-12-14

The index audit found 18 of 382 library articles in Google's index. This run
checked the live pages and prepared a fix for weak internal links. Google's
stored index states do not disclose the exact reason for its decisions. This
change must not be reported as a proven cure for indexing.

## Live checks before the change

- All 382 canonical library URLs returned HTTP 200.
- Every canonical tag matched its requested URL.
- No page returned a noindex meta tag or X-Robots-Tag restriction.
- No broken internal page links or links to library drafts were found.
- The `/guides` hub linked all 382 articles in server-rendered HTML. Its HTML
  response was 420,974 bytes.
- Only 12 library articles received a link from another library article's
  Markdown body. The other 370 depended on the hub and any links outside the
  library. They were not technically orphaned, but lacked links from topic peers.

This rules out a blanket HTTP, canonical, noindex or missing-sitemap failure in
these live checks. It does not rule out Google-side crawl prioritization,
content overlap, quality decisions or past availability problems.

## Fix

Each published library article now has a plain HTML **More on this topic**
section. It links its previous and next published topic peer, plus the latest
published article in the same topic. The order is stable. Drafts, self-links
and repeated links are excluded. Existing article dates are preserved.

The built site has 1,116 new topic links. All 382 articles receive at least two
of them. This improves the paths between pages for readers and crawlers; it
does not guarantee inclusion in Google's index.

Validation: graph tests, pinned Astro type check, landing build, and a scan of
all 382 built pages. Every related link points to a different, published library
article. Full HTTP and built-link results:
[382-row TSV](2026-12-14-library-discovery.tsv).

## Notification to Google

Ran `python3 tools/ai-visibility/search_console.py --submit-sitemap` on
2026-12-14 at 03:17 UTC. The Search Console API accepted the submission of
`https://citata.ai/sitemap.xml`. The deploy workflow already submits this sitemap
when production pages change; adding another notification does not force a crawl.

The new local command explicitly requests the `webmasters` scope. Read commands
keep `webmasters.readonly`. No service-account key file is created.

For a few individual URLs, Search Console's web UI has **Request indexing**.
The URL Inspection API is read-only. Google's Indexing API accepts JobPosting
and BroadcastEvent pages, not this article library. Repeating requests does not
make Google index a URL faster.

Sources read in this run:

- https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl
- https://developers.google.com/webmaster-tools/v1/sitemaps/submit
- https://developers.google.com/search/apis/indexing-api/v3/using-api

## AI referral measurement

The AI source comes from the request's Referer hostname or utm_source. That
identifies a marked source such as ChatGPT or Perplexity, not the person's chat
prompt. Search Console query data describes Google searches in aggregate; it
cannot reveal the private prompt behind a ChatGPT referral. Our own AI audit
prompts are tests we supplied, not observed visitor prompts.
