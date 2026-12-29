// Date rule (docs/geo-loop.md, backlog B061): a live library page shows a new `updated` date
// only for a real change, and says what changed. Google rater guidelines 9.4 (2026-12-10)
// rate fake fresh dates Low. The git-history audit is tools/library/date_audit.py.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lib = join(import.meta.dirname, "src/content/library");
const today = new Date().toLocaleDateString("sv-SE"); // local YYYY-MM-DD
const pages = readdirSync(lib)
  .filter((f) => f.endsWith(".md"))
  .map((f) => {
    const fm = readFileSync(join(lib, f), "utf8").split("\n---")[0];
    const get = (k: string) => fm.match(new RegExp(`^${k}:\\s*"?([0-9-]+)`, "m"))?.[1] ?? "";
    return {
      slug: f.replace(/\.md$/, ""),
      visible: /^visible:\s*true\s*$/m.test(fm),
      published: get("published"),
      updated: get("updated"),
      changes: [...fm.matchAll(/^\s+- date:\s*"?([0-9-]+)"?\s*$/gm)].map((m) => m[1]),
    };
  })
  .filter((p) => p.visible);

describe("library dates", () => {
  it.each(pages.map((p) => [p.slug, p] as const))(
    "%s: dates are in order and not in the future",
    (_, p) => {
      expect(p.updated >= p.published, "updated before published").toBe(true);
      expect(p.updated <= today, "updated is in the future").toBe(true);
    },
  );

  it.each(pages.filter((p) => p.updated !== p.published).map((p) => [p.slug, p] as const))(
    "%s: a moved updated date has a change note",
    (_, p) => {
      expect(p.changes, `add changes: - date: "${p.updated}" note: what changed`).toContain(
        p.updated,
      );
    },
  );
});
