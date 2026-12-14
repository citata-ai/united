import { describe, expect, it } from "vitest";
import { relatedLibraryArticles, type LibraryArticleLink } from "./src/data/library-navigation.ts";

const article = (id: string, cluster = "rent", visible = true, published = "2026-10-20") => ({
  id,
  data: { cluster, visible, published, headline: id },
});

describe("published library navigation", () => {
  it("keeps every article linked by its topic peers, including a newly published article", () => {
    const entries: LibraryArticleLink[] = [
      article("a"),
      article("b"),
      article("c"),
      article("d"),
      article("new", "rent", true, "2026-12-14"),
      article("draft", "rent", false),
      article("other", "tax"),
    ];
    const incoming = new Map<string, number>();
    for (const entry of entries.filter((entry) => entry.data.visible)) {
      const links = relatedLibraryArticles(entries, entry.id);
      expect(new Set(links.map((link) => link.id)).size).toBe(links.length);
      for (const link of links) {
        expect(link.data.visible).toBe(true);
        expect(link.data.cluster).toBe(entry.data.cluster);
        expect(link.id).not.toBe(entry.id);
        incoming.set(link.id, (incoming.get(link.id) ?? 0) + 1);
      }
    }
    for (const id of ["a", "b", "c", "d", "new"]) {
      expect(incoming.get(id)).toBeGreaterThanOrEqual(2);
    }
    expect(relatedLibraryArticles(entries, "a").map((entry) => entry.id)).toContain("new");
    expect(relatedLibraryArticles(entries, "draft")).toEqual([]);
    expect(relatedLibraryArticles(entries, "missing")).toEqual([]);
    expect(relatedLibraryArticles(entries, "other")).toEqual([]);
  });

  it("shows one link for a two-article topic and none for an empty library", () => {
    const entries = [article("a"), article("b")];
    expect(relatedLibraryArticles(entries, "a").map((entry) => entry.id)).toEqual(["b"]);
    expect(relatedLibraryArticles([], "a")).toEqual([]);
  });
});
