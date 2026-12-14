# Audit: 28 library articles "Crawled - currently not indexed", 2026-12-14

Asked by Tao on 2026-12-14. Input: the 28 rows with that state in
[2026-12-14-library-index.tsv](2026-12-14-library-index.tsv). Baseline: the 18
library articles that Google indexed. GSC data: 2026-10-18 to 2026-12-13,
`dataState: all`, read 2026-12-14.

## Result

The 28 rejected articles and the 18 indexed articles look the same on the page.
A per-article fix (noindex, rewrite, merge) has no data to support it now.

| Median per article | 28 not indexed | 18 indexed |
|---|---|---|
| Words in body | 1,092 | 1,109 |
| Sources | 6.5 | 7 |
| FAQ items | 5 | 5 |
| Numbers in body | 62.5 | 57 |
| Tables | 2 | 2 |
| Links out to other guides (body) | 1 | 1 |
| Links in from other library bodies | 0 | 0 |
| Has `inspired_by` (rewrite of another site's article) | 26 of 28 | 17 of 18 |
| Published | all October | all October |
| Had GSC impressions | 23 of 28 (213, 0 clicks) | 15 of 18 (200, 1 click) |

- Text overlap with any other live library article or static guide: highest
  5-word-shingle Jaccard 0.05 (`can-a-landlord-refuse-section-8` vs
  `source-of-income-discrimination-laws-by-state`). No on-site duplicates.
- Google tested both groups in October: 23 of the 28 got impressions, then
  Google dropped them. The same happened to 49 of 50 Section 8 metro pages
  (90-91% the same text; see `2026-W51.md`).
- Links in from peer articles were 0 for both groups. The 2026-12-14 discovery
  fix (`2026-12-14-library-discovery.md`) adds at least 2 topic links to every
  article. Its effect is not measured yet.

## What this means

The data points to a site-level decision, not to weak single pages: a new
domain (live 2026-10-18, Ahrefs DR 0.1), few outside links, 50 template metro
pages and 4-16 new articles a day. Not proven: Google gives no reason.

## Actions

1. Done 2026-12-14: library speed 16 to 4 a day (`tools/library/schedule.toml`, Tao's choice).
2. Do not noindex or delete the 28: the indexed 18 are no better by any measure here.
3. Upgrade the 5 with the most Google demand with first-party data (our AI answer runs, our crawler log, a dated price check), then ask for indexing in the GSC web UI:
   `section-8-hap-contract-explained` (45 impressions, position 14.3),
   `best-property-management-software-50-200-doors` (24, 18.5),
   `new-york-eviction-process` (23, 33.7),
   `rent-increase-letter-template` (22, 51.2),
   `appfolio-alternatives` (17, 44.8).
4. Fix the metro pages first (49 of 50 out): merge or give each metro its own data.
5. Re-run the index audit on 2026-12-28 and compare: 18 of 382 today.
