#!/usr/bin/env python3
"""B054 / H03: Lighthouse "Agentic Browsing" check of property manager home pages.

Takes every company site that AI cited as a source in the H03 city index runs (cities.csv), and puts
it in one of two groups:
  named      the answer that cited the site also named that company
  not_named  the answer cited the site but did not name that company
Then it runs Lighthouse with --only-categories=agentic-browsing on each home page.

Output folder:
  sites.json   one row per domain (has the domain: gitignored, never commit, the repo is public)
  sites.csv    public download: row number, group and audit results; no domain, no company name, rows in hash order
  summary.json counts for the research page

Usage:
  python3 -I tools/ai-visibility/agentic_audit.py OUT_DIR RUN_DIR [RUN_DIR ...]
  Add --reuse to rebuild sites.csv and summary.json from sites.json without new Lighthouse runs.
Needs: npx, Chrome 150 or later. Stdlib only.
"""
import csv, hashlib, json, os, subprocess, sys, tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cities_analyze as ca  # noqa: E402

LIGHTHOUSE = "lighthouse@13.9.1"
WORKERS = 4
# Directories, lead-gen networks, media, travel: not a manager's own site. Checked by hand 2026-12-22.
EXCLUDE = {
    "bestpropertymanagementcompanies.com", "comparehoamanagers.com", "hireanypm.com", "multihousingnews.com",
    "propertymanagementfirms.com", "propertymanagementhelp.com", "thepropertymanagementdirectory.com",
    "propertyscout360.com", "usapropertymanager.com", "managemyproperty.com", "estate.me", "nomadlease.com",
    "straightupchicagoinvestor.com", "thefloridarealestatespecialist.com", "propertymanagementsearch.com",
    "rovetravel.com", "sacramentomover.net", "westcoasthomestays.com", "redawning.com", "findyourhomesandiego.com",
    "propertymanagementplatinum.com",
}
AUDITS = ["agent-accessibility-tree", "cumulative-layout-shift", "llms-txt",
          "webmcp-form-coverage", "webmcp-registered-tools", "webmcp-schema-validity", "ard-schema"]


def is_named(dom, companies):
    st = ca.stem(dom)
    for c in companies:
        cc = ca.compact(ca.norm(c))
        first = ca.compact(ca.norm(c).split(" ")[0]) if ca.norm(c) else ""
        if len(st) >= 4 and (st in cc or cc[:len(st)] == st or (len(first) >= 4 and st.startswith(first))):
            return True
    return False


def sample(run_dirs):
    named, cited = set(), set()
    for run in run_dirs:
        for r in csv.DictReader(open(os.path.join(run, "cities.csv"))):
            comps = [c.strip() for c in r["companies_in_order"].split(";") if c.strip()]
            for d in (x.strip() for x in r["source_domains"].split(";") if x.strip()):
                if d in EXCLUDE or ".management" in d or ca.source_type(d, comps) != "company":
                    continue
                (named if is_named(d, comps) else cited).add(d)
    return {d: "named" for d in named} | {d: "not_named" for d in cited - named}


def audit(dom):
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "lh.json")
        cmd = ["npx", "-y", LIGHTHOUSE, f"https://{dom}/", "--only-categories=agentic-browsing",
               "--output=json", f"--output-path={out}", "--quiet", "--max-wait-for-load=45000",
               "--chrome-flags=--headless=new"]
        try:
            subprocess.run(cmd, capture_output=True, timeout=180)
            d = json.load(open(out))
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "error": str(e)[:200]}
    if d.get("runtimeError"):
        return {"ok": False, "error": d["runtimeError"].get("code", "runtime")}
    res = {"ok": True, "version": d["lighthouseVersion"], "final_url": d.get("finalDisplayedUrl", "")}
    for a in AUDITS:
        au = d["audits"].get(a, {})
        mode, score = au.get("scoreDisplayMode"), au.get("score")
        res[a] = "na" if mode in ("notApplicable", "manual", "informative") or score is None else ("pass" if score >= 0.9 else "fail")
    res["cls"] = d["audits"].get("cumulative-layout-shift", {}).get("numericValue")
    det = d["audits"].get("agent-accessibility-tree", {}).get("details") or {}
    res["a11y_fails"] = sorted({i.get("description", "") for sec in det.get("items", []) if sec.get("title") == "Failed Audits"
                                for i in (sec.get("value") or {}).get("items", [])})
    return res


def summarize(rows, day):
    out = {"date": day, "lighthouse": LIGHTHOUSE.split("@")[1], "category": "agentic-browsing", "groups": {}}
    for g in ("named", "not_named"):
        ok = [r for r in rows if r["group"] == g and r["ok"]]
        s = {"sites": sum(1 for r in rows if r["group"] == g), "audited": len(ok), "audits": {}}
        for a in AUDITS:
            c = Counter(r[a] for r in ok)
            s["audits"][a] = {"pass": c["pass"], "fail": c["fail"], "na": c["na"]}
        core = ["agent-accessibility-tree", "cumulative-layout-shift", "llms-txt"]
        s["core_pass_dist"] = dict(sorted(Counter(sum(r[a] == "pass" for a in core) for r in ok).items()))
        s["all_core_pass"] = sum(all(r[a] == "pass" for a in core) for r in ok)
        # Lighthouse's own ratio: passed audits of the audits that apply. "perfect" = every audit that applies passes.
        s["perfect"] = sum(all(r[a] != "fail" for a in AUDITS) for r in ok)
        s["ratio_dist"] = dict(sorted(Counter(f"{sum(r[a] == 'pass' for a in AUDITS)}/{sum(r[a] != 'na' for a in AUDITS)}" for r in ok).items()))
        s["has_llms_txt"] = sum(r["llms-txt"] != "na" for r in ok)
        s["a11y_fail_reasons"] = dict(Counter(x for r in ok for x in r.get("a11y_fails", [])).most_common())
        s["any_webmcp"] = sum(any(r[a] != "na" for a in AUDITS if a.startswith("webmcp")) for r in ok)
        out["groups"][g] = s
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    out_dir, runs = args[0], args[1:]
    os.makedirs(out_dir, exist_ok=True)
    js = os.path.join(out_dir, "sites.json")
    if "--reuse" in sys.argv:
        rows = json.load(open(js))
    else:
        groups = sample(runs)
        doms = sorted(groups)
        with ThreadPoolExecutor(WORKERS) as ex:
            res = list(ex.map(audit, doms))
        rows = [{"domain": d, "group": groups[d], **r} for d, r in zip(doms, res)]
        json.dump(rows, open(js, "w"), indent=1)
    day = date.today().isoformat()
    with open(os.path.join(out_dir, "sites.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "site", "group", "audited"] + AUDITS + ["cls"])
        for i, r in enumerate(sorted(rows, key=lambda r: (r["group"], hashlib.sha1(r["domain"].encode()).hexdigest())), 1):
            w.writerow([day, f"site-{i:03d}", r["group"], r["ok"]] + [r.get(a, "") for a in AUDITS]
                       + [round(r["cls"], 3) if r.get("cls") is not None else ""])
    json.dump(summarize(rows, day), open(os.path.join(out_dir, "summary.json"), "w"), indent=1)
    print(json.dumps(summarize(rows, day), indent=1))


if __name__ == "__main__":
    main()
