#!/usr/bin/env python3
"""B045 / H03: home page text length and markup of property manager sites, named vs not named by AI.

Same site sample as B054 (agentic_audit.sample): every company site that AI cited as a source in the H03
city index runs, split into
  named      the answer that cited the site also named that company
  not_named  the answer cited the site but did not name that company
For each home page, headless Chrome renders the page (--dump-dom), then we count the words of visible
text (no script, style, svg, noscript, template) and read the JSON-LD types.

Output folder:
  sites.json   one row per domain (has the domain: gitignored, never commit, the repo is public)
  sites.csv    public download: row number, group, words, markup flags; no domain, rows in hash order
  summary.json counts and medians for the research page

Usage:
  python3 -I tools/ai-visibility/homepage_text.py OUT_DIR RUN_DIR [RUN_DIR ...]
  Add --reuse to rebuild sites.csv and summary.json from sites.json without new fetches.
Needs: Google Chrome. Stdlib only.
"""
import csv, hashlib, json, os, re, statistics, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html.parser import HTMLParser

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agentic_audit as aa  # noqa: E402

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
WORKERS = 6
SKIP = {"script", "style", "noscript", "template", "svg", "head"}
BUSINESS = {"LocalBusiness", "RealEstateAgent", "ProfessionalService", "Organization", "Corporation", "HomeAndConstructionBusiness"}
# Bot checks (Cloudflare and the like) are not the home page: such rows count as not measured.
BOT_CHECK = re.compile(r"Performing security verification|Verify you are human|Just a moment\.\.\.|Attention Required!|"
                       r"checking your browser|Access denied|Request unsuccessful\. Incapsula", re.I)
WORD = re.compile(r"[A-Za-z0-9][A-Za-z0-9'’\-]*")


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth, self.words, self.h1, self.ld, self._ld, self._buf = 0, 0, 0, [], False, []

    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("type", "").lower() == "application/ld+json":
            self._ld, self._buf = True, []
        if tag in SKIP:
            self.depth += 1
        if tag == "h1":
            self.h1 += 1

    def handle_endtag(self, tag):
        if tag == "script" and self._ld:
            self.ld.append("".join(self._buf))
            self._ld = False
        if tag in SKIP and self.depth:
            self.depth -= 1

    def handle_data(self, data):
        if self._ld:
            self._buf.append(data)
        elif not self.depth:
            self.words += len(WORD.findall(data))


def ld_types(blobs):
    types = set()

    def walk(x):
        if isinstance(x, dict):
            t = x.get("@type")
            for v in (t if isinstance(t, list) else [t]):
                if isinstance(v, str):
                    types.add(v.split("/")[-1])
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    for b in blobs:
        try:
            walk(json.loads(b))
        except Exception:  # noqa: BLE001
            pass
    return sorted(types)


def fetch(dom):
    cmd = [CHROME, "--headless=new", "--disable-gpu", "--no-first-run", "--dump-dom",
           "--virtual-time-budget=10000", "--timeout=40000", f"--user-data-dir=/tmp/b045-chrome-{os.getpid()}-{dom}",
           f"https://{dom}/"]
    try:
        p = subprocess.run(cmd, capture_output=True, timeout=75)
        html = p.stdout.decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)[:200]}
    finally:
        subprocess.run(["rm", "-rf", f"/tmp/b045-chrome-{os.getpid()}-{dom}"])
    if len(html) < 500:
        return {"ok": False, "error": "empty"}
    pg = Page()
    pg.feed(html)
    if pg.words < 150 and BOT_CHECK.search(html):
        return {"ok": False, "error": "bot-check", "words": pg.words}
    t = ld_types(pg.ld)
    return {"ok": pg.words >= 30, "words": pg.words, "h1": pg.h1, "ld_types": t,
            "schema_any": bool(t), "schema_business": bool(BUSINESS & set(t)), "schema_faq": "FAQPage" in t,
            "schema_rating": "AggregateRating" in t or "Review" in t}


def med(xs):
    return round(statistics.median(xs)) if xs else None


def summarize(rows, day):
    out = {"date": day, "groups": {}}
    for g in ("named", "not_named"):
        ok = [r for r in rows if r["group"] == g and r["ok"]]
        w = sorted(r["words"] for r in ok)
        q = statistics.quantiles(w, n=4) if len(w) >= 4 else [None] * 3
        out["groups"][g] = {
            "sites": sum(1 for r in rows if r["group"] == g), "measured": len(ok),
            "words_median": med(w), "words_mean": round(statistics.mean(w)) if w else None,
            "words_p25": round(q[0]) if q[0] else None, "words_p75": round(q[2]) if q[2] else None,
            "words_bands": {
                "under_500": sum(x < 500 for x in w), "500_999": sum(500 <= x < 1000 for x in w),
                "1000_1999": sum(1000 <= x < 2000 for x in w), "2000_plus": sum(x >= 2000 for x in w)},
            "schema_any": sum(r["schema_any"] for r in ok), "schema_business": sum(r["schema_business"] for r in ok),
            "schema_faq": sum(r["schema_faq"] for r in ok), "schema_rating": sum(r["schema_rating"] for r in ok),
            "one_h1": sum(r["h1"] == 1 for r in ok),
            "bot_check": sum(1 for r in rows if r["group"] == g and r.get("error") == "bot-check"),
        }
    n, nn = out["groups"]["named"], out["groups"]["not_named"]
    out["median_ratio"] = round(n["words_median"] / nn["words_median"], 2) if nn["words_median"] else None
    out["mean_ratio"] = round(n["words_mean"] / nn["words_mean"], 2) if nn["words_mean"] else None
    # Mann-Whitney U for words (normal approximation) and a two-proportion z for each markup flag.
    a = [r["words"] for r in rows if r["ok"] and r["group"] == "named"]
    b = [r["words"] for r in rows if r["ok"] and r["group"] == "not_named"]
    u = sum(1 if x > y else 0.5 if x == y else 0 for x in a for y in b)
    n1, n2 = len(a), len(b)
    out["words_mw_z"] = round((u - n1 * n2 / 2) / ((n1 * n2 * (n1 + n2 + 1) / 12) ** 0.5), 2)
    out["prop_z"] = {}
    for k in ("schema_any", "schema_business", "schema_faq", "schema_rating", "one_h1"):
        x1, x2 = n[k], nn[k]
        pp = (x1 + x2) / (n1 + n2)
        se = (pp * (1 - pp) * (1 / n1 + 1 / n2)) ** 0.5
        out["prop_z"][k] = round((x1 / n1 - x2 / n2) / se, 2) if se else None
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    out_dir, runs = args[0], args[1:]
    os.makedirs(out_dir, exist_ok=True)
    js = os.path.join(out_dir, "sites.json")
    if "--reuse" in sys.argv:
        rows = json.load(open(js))
    else:
        groups = aa.sample(runs)
        doms = sorted(groups)
        with ThreadPoolExecutor(WORKERS) as ex:
            res = list(ex.map(fetch, doms))
        rows = [{"domain": d, "group": groups[d], **r} for d, r in zip(doms, res)]
        json.dump(rows, open(js, "w"), indent=1)
    day = date.today().isoformat()
    cols = ["words", "h1", "schema_any", "schema_business", "schema_faq", "schema_rating"]
    with open(os.path.join(out_dir, "sites.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "site", "group", "measured"] + cols + ["schema_types"])
        for i, r in enumerate(sorted(rows, key=lambda r: (r["group"], hashlib.sha1(r["domain"].encode()).hexdigest())), 1):
            w.writerow([day, f"site-{i:03d}", r["group"], r["ok"]] + [r.get(c, "") for c in cols]
                       + ["; ".join(r.get("ld_types", []))])
    s = summarize(rows, day)
    json.dump(s, open(os.path.join(out_dir, "summary.json"), "w"), indent=1)
    print(json.dumps(s, indent=1))


if __name__ == "__main__":
    main()
