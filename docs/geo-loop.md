# GEO loop for citata.ai (dog food)

Status: v1, 2026-10-18. Owner: Tao. Account 2 in `business/strategy.md` §4.

Goal: AI assistants name and link citata.ai when a property management company asks about GEO, AEO, AI search or fewer owner leads. Key result: `CTT-O3` in `business/goals.toml`.

## The loop

```
verify ──▶ find gaps ──▶ improve ──▶ wait 7 days ──▶ verify again
   ▲                                                      │
   └──────────────────────────────────────────────────────┘
```

1. **Verify.** `python3 tools/ai-visibility/run.py --runs 2`. It asks ChatGPT, Gemini and Claude (with web search) each prompt in `tools/ai-visibility/prompts.toml`. Output: `business/marketing/ai-visibility/<date>/report.md`. From the second run on, the report shows the change since the last run.
2. **Find gaps.** Read the report:
   - Prompts where we are not named, but other agencies are: we need a mention on the pages AI cites (list in "Sources AI cites").
   - Prompts where AI gives a how-to answer: we need an exact answer page for that question.
   - Wrong facts about us (for example Citate.ai): fix the entity data (schema, `llms.txt`, profiles).
3. **Improve.** One change a day, human check. Log it in the table below.
4. **Track traffic.** `docs/ai-traffic.md`.
5. **Wait 7 days, then verify again.** Same prompts. Add new prompts at the end; never edit old ones, so the runs stay comparable.

Rules:
- Take the baseline before a change goes live. The 2026-10-18 run is point A.
- Do not claim a result that the reports do not show.
- Answers change between runs. Use `--runs 2` or more and compare counts, not one answer.

## Point A (2026-10-18)

- Non-brand prompts: named in 0 of 108 answers. Our site cited in 0 of 120.
- Brand prompts: AI does not know us. It says "could not find citata.ai" and offers Citate.ai, Citant.ai, Citala or Citeca. Name clash is gap 1.
- Technical score (`uvx --from geo-optimizer-skill geo audit --url https://citata.ai`): 58/100. Canonical on every page pointed to a `.html` URL that answers 307.
- Most cited for our niche: clearleaddigital.com (22 answers), firstpagesage.com (15), gogoodjuju.com (13), propertymanagerwebsites.com (11), reddit.com (8), youtube.com (7).

## Weekly report format

`tools/ai-visibility/run.py` writes `report.md` with TOML front matter between `+++` lines: the standard metrics (non-brand and brand mentions and cites, per engine, top companies and sources, token usage per model). A script can compare weeks from the front matter alone. Below it come the tables and two sections the analyst fills: **Gaps** and **Actions**. Re-render an old run without API calls: `python3 tools/ai-visibility/run.py --report-only <dir>`.

Each weekly run also appends one `measure` entry to `business/journal/citata.toml`.

## Change log

| Date       | Change                                                                 | Live since |
|------------|------------------------------------------------------------------------|-------|
| 2026-10-18 | Baseline run (point A), 20 prompts × 3 engines × 2 runs                 | —     |
| 2026-10-18 | Organization JSON-LD with `sameAs` and Citate.ai disambiguation         | 2026-10-18 |
| 2026-10-18 | Canonical and og:url without `.html` (was a 307 target)                  | 2026-10-18 |
| 2026-10-18 | robots.txt names AI crawlers with `Allow: /`                            | 2026-10-18 |
| 2026-10-18 | AI traffic tracking in the Worker; Ahrefs Web Analytics; audit email asks "how did you hear" | 2026-10-18 |
| 2026-10-18 | Home page for property management companies only: FAQ (FAQPage), Service schema, fit / not fit, llms.txt | 2026-10-18 |
| 2026-10-18 | Ahrefs project "Citata" verified; Site Audit weekly, Sundays 15:00 Kyiv | — |
| 2026-10-19 | Guide /guides/appfolio-vs-buildium (H06-E1, B001): plan prices, minimums, Buildium fees, fit by door count | 2026-10-19 |
| 2026-10-20 | Guide /guides/best-property-management-software-50-200-doors (H06-E1, B002): monthly cost at 50/100/200 doors, 5 vendors, fees, trust accounting test | 2026-10-20 |
| 2026-10-21 | Tool /tools/rent-vs-sell-calculator (H02-E1, B015): sell now vs rent then sell, pre-tax, break-even growth, IRS Pub 523 / Topic 409 rules | 2026-10-21 |
| 2026-10-22 | Data page /guides/section-8-rent-limits/payment-standard-cuts-2026 (H01-E1, B019): 22 housing authorities that cut payment standards or paused vouchers in 2025-2026, start date, who it hits, source per row | 2026-10-22 |
| 2026-10-23 | Tool /tools/owner-lead-value-calculator (H02-E1, B023): owner lifetime value, max cost per lead and per new owner, leads to replace churn; NARPM/ProfitCoach churn, RentScale lead volume | 2026-10-23 |
| 2026-10-24 | Research /research/ai-readiness-property-managers-2026 (H03-E1, B024): robots.txt, llms.txt, schema and fee links on 144 manager sites AI cited; CSV without domains; script tools/ai-visibility/readiness_audit.py | 2026-10-24 |
| 2026-10-28 | Data page /guides/section-8-rent-limits/section-8-funding-2027 (H01-E1, B020): FY2027 stopgap law to 2026-12-11, voucher funding table (CRS), shortfall rules (PIH 2026-12), HAP termination rule, EHV to TPV by 2026-12-31 | 2026-10-28 |
| 2026-10-29 | Guide /guides/emergency-housing-vouchers-landlords (H01-E1, B021): EHV ends 2026-12-31, TPV for families leased 2026-09-30 (PIH 2026-25), dated table of 6 PHA notices, owner changes; 12 sources read 2026-10-29 | 2026-10-29 |
| 2026-10-30 | Data page /guides/property-management-fees-by-state (H01-E1, B005): 16-state averages for monthly (7.10% WI to 9.79% NM), flat, leasing, renewal, setup and inspection fees (iPropertyManagement, updated 2026-09-23); first-year cost on $2,000 rent ($2,848 UT to $3,664 WA, our math) | 2026-10-30 |
| 2026-10-31 | Refresh /guides/how-owners-choose-a-property-manager-with-ai (H07-E1, B027): PM Trends Harris Poll AI numbers, Buildium 2026 hiring data, false "no public survey" claim removed | live (found 2026-11-02) |
| 2026-11-02 | Research /research/ai-property-manager-index-2026 update 1 (H03-E1, B026): re-run 50 cities x 3 engines; 58% of names came back, 3 of 150 same lists, Expertise.com still top source (93 -> 87); second CSV | 2026-11-02 |
| 2026-11-03 | Refresh /guides/geo-agencies-for-property-management (H07-E1, B025): who AI answers name on 4 agency prompts, 2026-10-19 vs 2026-11-02 (24 answers each); 7 price pages re-read; FirstIndex terms and Goodjuju notice updated | 2026-11-03 |
| 2026-11-04 | Guide /guides/landlord-laws-2027 (H07-E2, B028): 2027 state table, WA and OR 10% caps, IL HB 3564 fee rules, VA HB 678 90-day notice; 8 sources read 2026-11-04; cover style N lilac | 2026-11-04 |
| 2026-11-09 | Guide /guides/property-management-software-switching-costs (H06-E1, B022): 6-vendor table of onboarding fee, timeline, migration scope, exit access; 11 vendor pages read 2026-11-09; Rent Manager HTTP 503; cover style N yellow | 2026-11-09 |
| 2026-11-10 | Refresh /guides/rentvine-vs-appfolio-vs-buildium-vs-doorloop (H06-E1, B003): 4 pricing pages re-read; Buildium +5%, DoorLoop shown minimums removed; 50/100/200-door table and usage fees | 2026-11-10 |
| 2026-11-11 | Refresh /guides/how-to-choose-a-property-manager (H06-E1, B018): 50-city AI index data replaces Chicago-only data; fee benchmark table (iPropertyManagement, re-read 2026-11-11); blank scorecard; FAQ on normal fees | 2026-11-11 |
| 2026-11-12 | Guide /guides/claim-property-management-company-in-chatgpt (H07-E3, B031): OpenAI Business Hub claim steps, limits for local firms, insights, what a claim does not fix; OpenAI pages read in a browser 2026-11-12; cover style N cyan | 2026-11-12 |
| 2026-11-13 | Comparison /guides/property-management-marketing-agencies (H07-E4, B032): 9 agencies, prices and terms read 2026-11-13, door-payback math, fit by door count; checklist /guides/questions-to-ask-property-management-marketing-agency published; covers style N yellow, lilac | 2026-11-13 |
| 2026-11-14 | Guide /guides/ai-visibility-audit-property-management (H07-E5, B033): draft refreshed and published; 5 owner prompts, free tools (Ahrefs, HubSpot, ChatGPT Business Hub) read 2026-11-14, our pm-ai-visibility-check data (Ahrefs 6/6, us 0/6); cover style N cyan | 2026-11-14 |
| 2026-11-16 | Research /research/ai-property-manager-index-2026 update 2 (H03-E1, B034): ChatGPT + Claude re-run (99 of 100; Gemini 403), sources per engine over 3 dates and per city, Goodjuju 30-city comparison (read 2026-11-16), third CSV; tools/ai-visibility/cities_sources.py | 2026-11-16 |
| 2026-11-17 | Tracking: 10 landlord data prompts (H11-E1, B040), group landlord-data in tools/ai-visibility/prompts.toml; run.py cites per group, cited URLs, same-tag base run, extractor claude-haiku-5-5; baseline 0 of 20 cited (ChatGPT, Claude) | tool only, no page |
| 2026-11-27 | Refresh /guides/landlord-laws-2027 (H07-E2, B036): California SB 1296 pet policy (2027-04-01) and SB 1365 emergency rent limit for any lease term (2027-01-01), HUD NSPIRE for vouchers (2027-02-01); chaptered texts and FR notice read 2026-11-27; WA flood row dropped (no primary) | 2026-11-27 |
| 2026-11-28 | Refresh /guides/section-8-rent-limits/payment-standard-cuts-2026 (H01-E1, B035): 22 → 25 housing authorities (Chattanooga, Decatur, East Greenwich; local news read 2026-11-28), new section "Will Section 8 pay in January 2027?" (stopgap ends 2026-12-11) | 2026-11-28 |
| 2026-11-30 | Refresh /guides/track-ai-traffic-property-management (H07-E1, B006): our 30-day AI traffic table (4,076 bot fetches, 4 ChatGPT visits), step 6 ChatGPT Business Hub insights, utm step on our own data (OpenAI publishers FAQ URL gone), 2 FAQ, change note | 2026-11-30 |
| 2026-12-04 | Outreach template H10-E1 (B008): Pitch A webtonic.io list review, Pitch B llmpulse.ai data source (no agency list there), Pitch C for other h10-targets.csv rows; llmpulse.ai row added to h10-targets.csv; nothing sent | data only, no page |
| 2026-12-05 | Guide /guides/llms-txt-template-property-management (B039, H07-E6): draft refreshed with our data (57 of 144 AI-cited manager sites have llms.txt; our /llms.txt got 7 crawler fetches in 48 days, robots.txt 1,405) and published | page |
| 2026-12-07 | Guide /guides/property-management-website-vendors-compared (B041, H12-E1): draft refreshed (9 vendor pages re-read 2026-12-07, no list price changed since 2026-10-19), AI mention counts from run 2026-11-30 (ClearLead 7, Goodjuju 5, PMW 4, Fourandhalf 4 of 42 answers), 1 FAQ, published | page |
| 2026-12-08 | ChatGPT Business Hub claim kit (B038, H09-E1, H13) in `business/marketing/listing-kit.md`: steps for Tao, fields, description with prices; guide /guides/claim-property-management-company-in-chatgpt refreshed (OpenAI help page re-read 2026-12-08: non-US online businesses eligible since 2026-11-19, new local listings generally unavailable, 7 or 28-day insights, agent share link 2026-12-07) | page |
| 2026-12-10 | Guide /guides/llms-txt-template-property-management (B042, H07-E6): refresh with ClearLead 70-market homepage check (llms.txt on 50% of most-cited vs 53% of never-cited, November 2026) and our 30-day crawler log (0 of 6,044 fetches to /llms.txt, 2026-11-10 to 2026-12-10), 1 FAQ; on stage | page |
| 2026-12-14 | Library duplicate check (B044, H07-E7): 10 drafts that repeat another page's question deleted before publish (9 repeat a live page, 1 repeats a draft); content-plan topics `dropped` with `duplicate_of`; new headline-duplicate test in `landing/library.test.ts`; on stage | fix |
| 2026-12-15 | Guides /guides/section-8-rent-limits/payment-standard-cuts-2026 and /section-8-funding-2027 (B046, H07-E8): second stopgap H.R. 1520 (signed 2026-12-12, HUD at 2026 rates to 2027-03-19), answer first, visible checked-on date; live 2026-12-15 | refresh |
| 2026-12-16 | Prices answer (B043, H13-E2): "Does Citata.ai publish prices?" on /about (section, facts row, FAQPage JSON-LD) and /property-management (FAQ, JSON-LD), price paragraph in llms.txt, all from offers.json; on stage | fix |
| 2026-12-17 | Guide /guides/geo-agencies-for-property-management (B055, H12-E2): 9 price pages re-checked (no change since 2026-11-03), Skyfield Digital and Aergos added with the competitor rule, table of who ChatGPT and Claude name in 16 agency answers on 2026-12-14; live 2026-12-17 | refresh |
| 2026-12-18 | Guide /guides/section-8-rent-limits/section-8-funding-2027 (B052, H07-E9): FY2027 AAFs (FR 2026-25534, not for vouchers), 2027 OCAFs (FR 2026-25220, from 2027-02-11), renewal factor waits for FY27 funding, December HAP status (NAHRO), 120th Congress date; llms.txt line refreshed; live 2026-12-18 | refresh |
| 2026-12-19 | Guide /guides/why-owner-leads-are-dropping (B051, H07-E10): dated table of published AI shares of owner leads (1.6%, 2.1%, 3.4%, about 11%; all Goodjuju), own count, Citata.ai in the short answer, 1 FAQ swapped; /guides/ai-lead-share-property-management caveat and link; on stage | refresh |
| 2026-12-21 | Section 8 hub /guides/section-8-rent-limits (B056, H04-E3): GSC showed 0 impressions for all 50 metro pages since 2026-11-20 ("crawled, not indexed"); 11 pages with local payment standard data kept, 39 folded into hub rows with 301 to #<slug>, new counties and PHA section, 47 internal links moved; live 2026-12-21 | fix |
| 2026-12-22 | Research /research/agentic-browsing-property-manager-websites-2026 (B054, H03-E2): Lighthouse 13.9.1 Agentic Browsing check on 182 cited manager sites; 36% pass every check; named 35% vs not named 38%; 0 WebMCP; CSV + tool `tools/ai-visibility/agentic_audit.py`; on stage | research |
| 2026-12-23 | Research /research/homepage-text-property-manager-websites-2026 (B045, H03-E3): home page words and JSON-LD on 168 cited manager sites; median words named 1,593 vs not named 1,522 (1.05x, not ClearLead's 3x); JSON-LD 91% vs 74%; CSV + tool `tools/ai-visibility/homepage_text.py`; Google rank part open; on stage | research |
| 2026-12-24 | Guide /guides/google-updates-property-management-websites (B060, H07-E11): draft refreshed and made visible; November and December 2026 core, December 2026 spam, January 2027 pre-announce (freshness), rater guidelines 2026-12-10 section 9.4 fake dates; Search Console owner pages vs rest check; change notes; on stage | refresh |
| 2026-12-25 | Guide /guides/property-management-license-by-state (B063, H07-E12): Utah property manager license from 2027-01-01 added (Utah DRE update 2026-11-05 and FAQ 2026-08-26: 24-hour course, exam, fingerprints, principal broker affiliation, trust account rule, rule R162-2i pending); 8 states; on stage | refresh |
| 2026-12-29 | Date honesty audit of the library (B061, H07-E13): 13 re-dates in git history, all real (3 to 94 changed lines), 0 trivial; 8 live pages with `updated` after `published` now show a "What changed" note (new `changes` field); `landing/library-dates.test.ts` blocks a moved date without a note; audit `tools/library/date_audit.py`; on stage | audit |
| 2026-12-30 | Guide /guides/landlord-laws-2027 (B048, H07-E14): 7 to 17 rules; San Francisco, Colorado, Tennessee, Utah added, new California, Virginia and Washington rules; Illinois checked against the Public Acts; 3 new FAQ; change note; on stage | refresh |
| 2026-12-31 | Guide /guides/section-8-rent-limits/section-8-funding-2027 (B065, H07-E15): wrong line "December payments went out" corrected; 2 housing authorities with unpaid December 2026 HAP; what an owner can and cannot do when HAP is late; 2 new FAQ; tracker: Chattanooga vote of 2026-12-29; llms.txt; change notes; on stage | refresh |
| 2027-01-01 | Guide /guides/ai-visibility-tools-property-management (B064, H12-E3): 7 free AI visibility checks, answer counts for the free audit prompt (20 answers), 6 paid tools read again, HubSpot AEO added, price per prompt recalculated; 3 new FAQ; llms.txt; change note; live | refresh |
| 2027-01-02 | Guide /guides/why-owner-leads-are-dropping (B067, H07-E16): Goodjuju AI share claim now about 19% (was about 11%), estimate of the GA4 gap (3.4% to about 6%), Harris Poll survey of 500 owners added, wrong "no survey" line removed; /guides/ai-lead-share-property-management updated; on stage | refresh |

Technical score after the deploy: 58 → 72/100. Open items from the audit: page dates and author in markup, About page, WebSite schema, Wikidata / LinkedIn / Crunchbase in `sameAs`.

Score after the second deploy (2026-10-18): 96/100. Added: About page, WebSite / Article / Person schema, dates and author, Markdown copy of each page (`Accept: text/markdown`), `llms-full.txt`, `/.well-known/ai.txt`, `/ai/*.json`, RSS. The last 4 points need 3 knowledge-graph profiles in `sameAs` (LinkedIn, Crunchbase, Wikidata). The LINK BUILD thread owns them.

## Date rule (2026-12-29)

Google rater guidelines (2026-12-10, section 9.4) rate fake dates that make old content look new as Low or Lowest. So:

- Move `updated` only for a real change: a new fact, number, source, section or FAQ. A typo, a link fix or a source label is not a reason.
- Each move of `updated` on a live library page gets a `changes` entry with the same date and one sentence on what changed. The page shows it under "What changed".
- The first publish sets `published` and `updated` to the same day. No note is needed.
- `landing/library-dates.test.ts` enforces the note. `python3 tools/library/date_audit.py` checks git history for trivial re-dates (fewer than 3 other changed lines).

## Search consoles (2026-10-18)

- Google Search Console: Domain property `sc-domain:citata.ai`, owner `dread9ko@gmail.com`, verified by DNS TXT `google-site-verification=…` on the apex. Do not delete that record. Sitemap submitted.
- Bing Webmaster Tools: `https://citata.ai/`, imported from GSC (same Google account). Sitemap submitted. Its AI Performance report shows Copilot citations: export the CSV weekly.
- Ahrefs Webmaster Tools: project "Citata", verified, weekly Site Audit.

## Publish step (automatic since 2026-10-19)

Merge `stage` into `main`. The deploy job (`.github/workflows/deploy.yml`) then:

1. Lists the sitemap pages whose new HTML differs from live citata.ai (`landing/scripts/changed-urls.mjs`).
2. Deploys prod with Alchemy and runs the smoke test.
3. Pings IndexNow (Bing, Yandex, Seznam, Naver, Yep) with only the changed pages. No change, no ping. Google does not use IndexNow: it reads the sitemap (`lastmod` comes from the build), and new pages can be sent through GSC "Request indexing" by hand.

Cloudflare **Crawler Hints** is on (2026-10-19, Caching → Configuration). It sends IndexNow signals when cached content changes. Our HTML is served by a Worker, so it may not fire for pages; the CI ping covers that. Check once: Bing Webmaster Tools → IndexNow shows which URLs arrived and from where.

First full ping: 2026-10-19, 10 URLs, HTTP 202 (`node landing/scripts/indexnow.mjs`).
