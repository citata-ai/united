// Quality gate for library articles (src/content/library, docs/content-library.md).
// Drafts too: a bad draft fails here, not on the day it goes live.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const lib = join(import.meta.dirname, "src/content/library");
const files = existsSync(lib) ? readdirSync(lib).filter((f) => f.endsWith(".md")) : [];
const keys = [
  "title",
  "description",
  "headline",
  "dek",
  "published",
  "updated",
  "answer",
  "visible",
  "cluster",
  "kind",
];

describe.skipIf(files.length === 0)("library articles", () => {
  it.each(files)("%s", (f) => {
    expect(f, "slug: lowercase kebab-case").toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\.md$/);
    const [, fm = "", ...rest] = readFileSync(join(lib, f), "utf8").split(/^---$/m);
    const body = rest.join("---");
    for (const k of keys) expect(fm, `frontmatter key ${k}`).toMatch(new RegExp(`^${k}:`, "m"));
    const data = parse(fm) as Record<string, unknown>;
    expect(typeof data.visible, "visible is true or false").toBe("boolean");
    // Same types as the schema in src/content.config.ts: a wrong type breaks the whole build.
    for (const k of [
      "title",
      "description",
      "headline",
      "dek",
      "published",
      "updated",
      "answer",
      "cluster",
      "kind",
    ])
      expect(typeof data[k], `${k} is a quoted string`).toBe("string");
    if (data.priority !== undefined)
      expect(typeof data.priority, "priority is a number").toBe("number");
    if (data.inspired_by !== undefined)
      expect(typeof data.inspired_by, "inspired_by is a string").toBe("string");
    for (const x of (data.faq ?? []) as { q: unknown; a: unknown }[])
      expect([typeof x.q, typeof x.a], "faq q and a are strings").toEqual(["string", "string"]);
    for (const x of (data.sources ?? []) as { label: unknown; url: unknown }[])
      expect([typeof x.label, typeof x.url], "sources label and url are strings").toEqual([
        "string",
        "string",
      ]);
    expect(String(data.title).length, "title 30–80 chars").toBeGreaterThanOrEqual(30);
    expect(fm, "no layout key: the /guides/[slug] route renders it").not.toMatch(/^layout:/m);
    expect(fm, "at least 1 source").toMatch(/^sources:\s*\n\s+- label:/m);
    expect((fm.match(/^\s+- q:/gm) ?? []).length, "3+ FAQ items").toBeGreaterThanOrEqual(3);
    const words = body.split(/\s+/).filter(Boolean).length;
    expect(words, "body 600+ words (no thin pages)").toBeGreaterThanOrEqual(600);
    expect(body, "no H1 in body: the layout prints the headline").not.toMatch(/^# /m);
  });
});

// Two articles with the same headline answer the same question: Google "scaled content abuse"
// risk (docs/growth-loop.md). Merge them, keep the live one. Tick 2026-12-14, B044.
describe.skipIf(files.length === 0)("library headlines", () => {
  it("no two articles share a headline", () => {
    const norm = (h: string) =>
      [
        ...new Set(
          h
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(
              (w) => w && !["a", "an", "the", "of", "to", "and", "for", "in", "your"].includes(w),
            ),
        ),
      ]
        .sort()
        .join(" ");
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const f of files) {
      const fm = readFileSync(join(lib, f), "utf8").split(/^---$/m)[1] ?? "";
      const key = norm(String((parse(fm) as { headline?: string }).headline ?? ""));
      const other = seen.get(key);
      if (other) dupes.push(`${other} = ${f}`);
      else seen.set(key, f);
    }
    expect(dupes).toEqual([]);
  });
});
