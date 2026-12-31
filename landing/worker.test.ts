import { describe, expect, it } from "vitest";
import worker, { cacheControl, movedPath, noTransform, secure } from "./worker.js";
import { foldedMetros } from "./section8-folded.js";
import fmrData from "./src/data/fmr-fy2027.json";
import { cuts } from "./src/data/payment-standard-cuts.ts";

describe("cacheControl", () => {
  it("caches fonts for a year and images for 30 days", () => {
    expect(cacheControl("/fonts/CalSansVF.woff2")).toContain("immutable");
    expect(cacheControl("/img/hero-art-960.webp")).toBe("public, max-age=2592000");
    expect(cacheControl("/og/hero-art.jpg")).toBe("public, max-age=2592000");
    expect(cacheControl("/wordmark.svg")).toBe("public, max-age=2592000");
  });
  it("caches hashed figure files for a year, unhashed for a day", () => {
    expect(cacheControl("/mechanism/live.js", "?v=e48a0f7cdb")).toContain("immutable");
    expect(cacheControl("/mechanism/live.js")).toBe("public, max-age=86400");
  });
  it("leaves pages and text files to the default", () => {
    expect(cacheControl("/")).toBeNull();
    expect(cacheControl("/guides")).toBeNull();
    expect(cacheControl("/llms.txt")).toBeNull();
  });
});

describe("movedPath", () => {
  it("sends old Section 8 URLs to /guides/section-8-rent-limits", () => {
    expect(movedPath("/section-8")).toBe("/guides/section-8-rent-limits");
    expect(movedPath("/section-8/chicago-fair-market-rent-2027")).toBe(
      "/guides/section-8-rent-limits/chicago-fair-market-rent-2027",
    );
    expect(movedPath("/section-8/chicago-fair-market-rent-2027.md")).toBe(
      "/guides/section-8-rent-limits/chicago-fair-market-rent-2027.md",
    );
    expect(movedPath("/guides")).toBeNull();
    expect(movedPath("/section-80")).toBeNull();
  });
  it("sends folded metro pages to their row in the hub table, in one hop", () => {
    expect(movedPath("/guides/section-8-rent-limits/boston-fair-market-rent-2027")).toBe(
      "/guides/section-8-rent-limits#boston",
    );
    expect(movedPath("/guides/section-8-rent-limits/boston-fair-market-rent-2027/")).toBe(
      "/guides/section-8-rent-limits#boston",
    );
    expect(movedPath("/section-8/boston-fair-market-rent-2027")).toBe(
      "/guides/section-8-rent-limits#boston",
    );
    expect(movedPath("/guides/section-8-rent-limits/boston-fair-market-rent-2027.md")).toBe(
      "/guides/section-8-rent-limits.md",
    );
    expect(movedPath("/guides/section-8-rent-limits/chicago-fair-market-rent-2027")).toBeNull();
    expect(movedPath("/guides/section-8-rent-limits/payment-standard-cuts-2026")).toBeNull();
    expect(movedPath("/guides/section-8-rent-limits")).toBeNull();
  });
  it("folds exactly the metros with no local payment standard data", () => {
    const local = new Set(cuts.map((c) => c.metroSlug).filter(Boolean));
    const expected = fmrData.metros.map((m) => m.slug).filter((s) => !local.has(s));
    expect([...foldedMetros].sort()).toEqual(expected.sort());
  });
});

describe("noTransform", () => {
  it("adds no-transform once", () => {
    expect(noTransform(null)).toBe("no-transform");
    expect(noTransform("public, max-age=0, must-revalidate")).toBe(
      "public, max-age=0, must-revalidate, no-transform",
    );
    expect(noTransform("public, no-transform")).toBe("public, no-transform");
  });
});

describe("Vary: Accept and CRO routing", () => {
  it("adds Vary: Accept on HTML and Markdown responses, not on binary assets", () => {
    const html = secure(
      new Response("<h1>Hi</h1>", { headers: { "content-type": "text/html; charset=utf-8" } }),
      "/",
    );
    expect(html.headers.get("vary")).toBe("Accept");

    const htmlWithVary = secure(
      new Response("<h1>Hi</h1>", {
        headers: { "content-type": "text/html; charset=utf-8", vary: "Accept-Encoding" },
      }),
      "/guides",
    );
    expect(htmlWithVary.headers.get("vary")).toBe("Accept-Encoding, Accept");

    const img = secure(
      new Response("png", { headers: { "content-type": "image/webp" } }),
      "/img/a.webp",
    );
    expect(img.headers.get("vary")).toBeNull();
  });

  it("serves HTML with Vary: Accept and routes /_t and /_r directly to CRO handlers", async () => {
    let assetFetches = 0;
    const aePoints: unknown[] = [];
    const env = {
      CITATA_STAGE: "prod",
      CRO_TIER: "0",
      CRO_EVENTS: {
        writeDataPoint(p: unknown) {
          aePoints.push(p);
        },
      },
      ASSETS: {
        async fetch() {
          assetFetches += 1;
          return new Response("<!doctype html><html><body>ok</body></html>", {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        },
      },
    };

    const htmlRes = await worker.fetch(new Request("https://citata.ai/property-management"), env);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("vary")).toBe("Accept");
    expect(htmlRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(assetFetches).toBe(1);

    // /_t does not hit ASSETS
    const tRes = await worker.fetch(
      new Request("https://citata.ai/_t", {
        method: "POST",
        headers: {
          origin: "https://citata.ai",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          "cf-connecting-ip": "198.51.100.5",
        },
        body: JSON.stringify({ path: "/", sid: "w1", events: [{ t: "pv" }] }),
      }),
      env,
    );
    expect(tRes.status).toBe(204);
    expect(assetFetches).toBe(1);
    expect(aePoints).toHaveLength(1);

    // /_r without consent is rejected with 403 and does not hit ASSETS
    const rRes = await worker.fetch(
      new Request("https://citata.ai/_r", {
        method: "POST",
        headers: {
          origin: "https://citata.ai",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({ reason: "rage_click", events: [] }),
      }),
      env,
    );
    expect(rRes.status).toBe(403);
    expect(assetFetches).toBe(1);
  });

  it("adds X-Robots-Tag: noindex on stage CRO endpoints and HTML", async () => {
    const env = {
      CITATA_STAGE: "stage",
      CRO_TIER: "0",
      ASSETS: {
        async fetch() {
          return new Response("<html></html>", {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        },
      },
    };
    const stageHtml = await worker.fetch(new Request("https://stage.citata.ai/"), env);
    expect(stageHtml.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(stageHtml.headers.get("vary")).toBe("Accept");

    const stageT = await worker.fetch(
      new Request("https://stage.citata.ai/_t", {
        method: "POST",
        headers: {
          origin: "https://stage.citata.ai",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          "cf-connecting-ip": "198.51.100.6",
        },
        body: JSON.stringify({ path: "/", sid: "s-stage", events: [{ t: "pv" }] }),
      }),
      env,
    );
    expect(stageT.status).toBe(204);
    expect(stageT.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});
