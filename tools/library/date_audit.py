#!/usr/bin/env python3
"""Date honesty audit of the content library (backlog B061, docs/geo-loop.md "Date rule").

For each commit that moved the `updated:` date of a library page, count the other
lines the commit changed in that page. A first publish (visible false -> true, or a
new file) is not a re-date. A re-date with fewer than MIN_LINES other changed lines
is "trivial": Google rater guidelines 9.4 (2026-12-10) rate fake fresh dates Low.

Run from the repo root:
  python3 tools/library/date_audit.py            # summary
  python3 tools/library/date_audit.py --csv out  # also write a CSV of every re-date
Exit code 1 when a live page shows a trivial re-date as its current `updated` date.
"""
import csv, re, subprocess, sys

LIB = "landing/src/content/library"
MIN_LINES = 3  # other changed lines (added + removed) for a real change
META = re.compile(r'^[+-](updated|published|visible|priority):')


def git_log():
    out = subprocess.run(
        ["git", "log", "--no-merges", "--format=@@C %H %as %s", "-p", "--unified=0", "--", LIB],
        capture_output=True, text=True, check=True).stdout
    commit = None
    for line in out.splitlines():
        if line.startswith("@@C "):
            if commit:
                yield commit
            _, sha, day, *subj = line.split(" ")
            commit = {"sha": sha, "day": day, "subject": " ".join(subj), "files": {}}
        elif line.startswith("diff --git"):
            path = line.split(" b/")[-1]
            cur = commit["files"].setdefault(path, {"lines": [], "new": False})
        elif line.startswith("new file mode"):
            cur["new"] = True
        elif line[:1] in ("+", "-") and not line.startswith(("+++", "---")):
            cur["lines"].append(line)
    if commit:
        yield commit


def current(path):
    try:
        t = open(path).read().split("\n---")[0]
    except FileNotFoundError:
        return None
    vis = re.search(r"^visible:\s*true\s*$", t, re.M) is not None
    up = re.search(r'^updated:\s*"?([0-9-]+)', t, re.M)
    pub = re.search(r'^published:\s*"?([0-9-]+)', t, re.M)
    return {"visible": vis, "updated": up and up.group(1), "published": pub and pub.group(1)}


def main():
    rows = []
    for c in git_log():
        for path, f in c["files"].items():
            ls = f["lines"]
            new_up = [l for l in ls if l.startswith("+updated:")]
            if not new_up or f["new"]:
                continue
            if any(l.startswith("+visible:") and "true" in l for l in ls):
                continue  # first publish
            other = [l for l in ls if not META.match(l) and l.strip() not in ("+", "-")]
            date = re.search(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", new_up[0])
            rows.append({
                "slug": path.rsplit("/", 1)[-1][:-3], "commit": c["sha"][:9], "day": c["day"],
                "new_updated": date.group(0) if date else "", "other_lines": len(other),
                "verdict": "real" if len(other) >= MIN_LINES else "trivial",
                "subject": c["subject"][:100]})
    rows.sort(key=lambda r: (r["slug"], r["day"]))
    pages = {}
    for r in rows:
        pages.setdefault(r["slug"], []).append(r)
    bad = []
    for slug, rs in pages.items():
        cur = current(f"{LIB}/{slug}.md")
        if not cur or not cur["visible"]:
            continue
        last = [r for r in rs if r["new_updated"] == cur["updated"]]
        if last and all(r["verdict"] == "trivial" for r in last) and cur["updated"] != cur["published"]:
            bad.append((slug, cur["published"], cur["updated"]))
    if "--csv" in sys.argv:
        out = sys.argv[sys.argv.index("--csv") + 1]
        with open(out, "w", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0]) if rows else ["slug"])
            w.writeheader()
            w.writerows(rows)
    live = sum(1 for p in __import__("os").listdir(LIB) if (current(f"{LIB}/{p}") or {}).get("visible"))
    print(f"library pages live: {live}")
    print(f"re-date events: {len(rows)} on {len(pages)} pages "
          f"(real {sum(r['verdict'] == 'real' for r in rows)}, trivial {sum(r['verdict'] == 'trivial' for r in rows)})")
    print(f"live pages whose current updated date rests on a trivial change: {len(bad)}")
    for b in bad:
        print(f"  {b[0]}: published {b[1]}, updated {b[2]}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
