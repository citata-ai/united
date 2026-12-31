/**
 * citata-landing: serve the static site; send www.citata.ai to citata.ai (301);
 * record AI traffic (AI crawlers and AI referrals) to Analytics Engine and logs;
 * ingest first-party CRO Layer 1 telemetry (POST /_t) and consented friction-only
 * rrweb replays (POST /_r).
 * On stage (CITATA_STAGE != "prod", e.g. stage.citata.ai) and on *.workers.dev add a noindex
 * header and do not record prod AI traffic. Deployed by Alchemy (alchemy.run.ts); wrangler.jsonc
 * is the old interim path.
 */
import { classify, isTracked } from "./ai-traffic.js";
import { appendVary, handleReplay, handleTelemetry, redactPath } from "./cro.js";
import { foldedMetros } from "./section8-folded.js";

/**
 * @typedef {{ writeDataPoint(p: { blobs?: string[], doubles?: number[], indexes?: string[] }): void }} AnalyticsEngine
 * @typedef {{ prepare(sql: string): { bind(...args: unknown[]): { run(): Promise<unknown>, first?(): Promise<Record<string, unknown> | null> } } }} D1Database
 * @typedef {{ put(key: string, value: string | ArrayBuffer | ReadableStream, options?: Record<string, unknown>): Promise<unknown> }} R2Bucket
 * @typedef {{ limit(options: { key: string }): Promise<{ success: boolean }> }} CfRateLimit
 * @typedef {{
 *   ASSETS: { fetch: typeof fetch },
 *   AI_TRAFFIC?: AnalyticsEngine,
 *   CRO_EVENTS?: AnalyticsEngine,
 *   CRO_LEDGER?: D1Database,
 *   CRO_REPLAYS?: R2Bucket,
 *   CRO_TELEMETRY_LIMIT?: CfRateLimit,
 *   CRO_REPLAY_LIMIT?: CfRateLimit,
 *   CITATA_STAGE?: string,
 *   CRO_TIER?: string,
 *   CRO_MONTHLY_VISITS?: string,
 * }} Env
 * @typedef {{ waitUntil?(p: Promise<unknown>): void }} ExecCtx
 */

export default {
  /** @param {Request} request @param {Env} env @param {ExecCtx} [ctx] */
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === "www.citata.ai") {
      url.hostname = "citata.ai";
      return Response.redirect(url.toString(), 301);
    }
    const isStageOrPreview =
      url.hostname.endsWith(".workers.dev") ||
      Boolean(env.CITATA_STAGE && env.CITATA_STAGE !== "prod");

    if (url.pathname === "/_t") {
      const res = await handleTelemetry(request, url, env, ctx);
      if (isStageOrPreview) res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    if (url.pathname === "/_r") {
      const res = await handleReplay(request, url, env, ctx);
      if (isStageOrPreview) res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }

    const moved = movedPath(url.pathname);
    if (moved) {
      // moved can hold a #fragment (a row of the hub table), so build the URL from it.
      const to = new URL(moved, url);
      to.search = url.search;
      return Response.redirect(to.toString(), 301);
    }
    const response = wantsMarkdown(request, url)
      ? await markdown(request, url, env)
      : await env.ASSETS.fetch(request);
    if (isStageOrPreview) {
      // Stage and preview hosts: keep them out of search indexes.
      const staged = secure(response, url.pathname, url.search);
      staged.headers.set("X-Robots-Tag", "noindex, nofollow");
      // no-transform stops Cloudflare from injecting the Web Analytics beacon, so stage is not counted.
      staged.headers.set("Cache-Control", noTransform(staged.headers.get("Cache-Control")));
      return staged;
    }
    if (isTracked(url.pathname)) record(request, url, response.status, env);
    return secure(response, url.pathname, url.search);
  },
};

/**
 * Old URLs that moved. Returns the new path (it can end in a #fragment) or null.
 * 2026-10-19: Section 8 pages went under /guides.
 * 2026-12-21 (B056): most metro pages folded into the hub table, one row each (section8-folded.js).
 * @param {string} path
 */
export function movedPath(path) {
  const m = /^\/section-8(\/[^/]+)?(\.md|\.html)?\/?$/.exec(path);
  const hub = "/guides/section-8-rent-limits";
  const page = m
    ? { sub: m[1]?.slice(1) ?? null, md: m[2] === ".md" }
    : (() => {
        const g = /^\/guides\/section-8-rent-limits\/([^/]+?)(\.md|\.html)?\/?$/.exec(path);
        return g ? { sub: g[1] ?? null, md: g[2] === ".md" } : null;
      })();
  if (!page) return null;
  const folded = /^(.+)-fair-market-rent-2027$/.exec(page.sub ?? "");
  if (folded && foldedMetros.has(folded[1])) return page.md ? `${hub}.md` : `${hub}#${folded[1]}`;
  if (!m) return null;
  return `${hub}${page.sub ? `/${page.sub}` : ""}${page.md ? ".md" : ""}`;
}

/** Security headers on every response (HSTS, no framing, no MIME sniffing, strict referrer, Vary: Accept on HTML/Markdown). */
export function secure(/** @type {Response} */ response, /** @type {string} */ path, search = "") {
  const out = new Response(response.body, response);
  out.headers.set("Strict-Transport-Security", "max-age=31536000");
  out.headers.set("X-Frame-Options", "SAMEORIGIN");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  const contentType = (out.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("text/html") || contentType.includes("text/markdown")) {
    appendVary(out.headers, "Accept");
  }
  const cache = cacheControl(path, search);
  if (cache && response.ok) out.headers.set("Cache-Control", cache);
  return out;
}

/**
 * Long browser cache for static files. Fonts never change name; images and figure JS
 * may be replaced under the same name, so they get 30 days and 1 day. Figure files with a content
 * hash (`?v=`) never change under that URL, so they get a year.
 * @param {string} path
 * @param {string} [search]
 */
export function cacheControl(path, search = "") {
  if (path.startsWith("/mechanism/") && /[?&]v=[0-9a-f]{6,}/.test(search))
    return "public, max-age=31536000, immutable";
  if (path.startsWith("/fonts/")) return "public, max-age=31536000, immutable";
  if (/^\/(img|og)\//.test(path) || /\.(svg|png|ico|webp|jpg)$/.test(path))
    return "public, max-age=2592000";
  if (path.startsWith("/mechanism/")) return "public, max-age=86400";
  return null;
}

/**
 * Add `no-transform` to a Cache-Control value. Cloudflare does not inject its Web Analytics
 * beacon into a response that has it.
 * @param {string | null} value
 */
export function noTransform(value) {
  if (!value) return "no-transform";
  return /\bno-transform\b/.test(value) ? value : `${value}, no-transform`;
}

/** An agent asks for Markdown: "Accept: text/markdown" on a page URL (no file extension). */
function wantsMarkdown(/** @type {Request} */ request, /** @type {URL} */ url) {
  return (
    (request.headers.get("accept") ?? "").includes("text/markdown") &&
    !/\.[a-z0-9]+$/i.test(url.pathname)
  );
}

/** Serve the .md copy that scripts/markdown.mjs wrote at build; fall back to HTML. */
async function markdown(
  /** @type {Request} */ request,
  /** @type {URL} */ url,
  /** @type {Env} */ env,
) {
  const path = url.pathname === "/" ? "/index.md" : `${url.pathname.replace(/\/$/, "")}.md`;
  const md = await env.ASSETS.fetch(new Request(new URL(path, url), { headers: request.headers }));
  if (!md.ok) return env.ASSETS.fetch(request);
  return new Response(md.body, {
    status: 200,
    headers: { "content-type": "text/markdown; charset=utf-8", vary: "accept" },
  });
}

/** @param {Request} request @param {URL} url @param {number} status @param {Env} env */
function record(request, url, status, env) {
  const hit = classify({
    url: request.url,
    userAgent: request.headers.get("user-agent"),
    referer: request.headers.get("referer"),
  });
  if (!hit) return;
  const country = /** @type {{ country?: string }} */ (request.cf ?? {}).country ?? "";
  const safePath = redactPath(url.pathname);
  // blob order is the query schema: blob1 kind, blob2 source, blob3 via, blob4 path, blob5 country, blob6 referer.
  env.AI_TRAFFIC?.writeDataPoint({
    indexes: [hit.kind],
    blobs: [hit.kind, hit.source, hit.via, safePath, country, request.headers.get("referer") ?? ""],
    doubles: [1, status],
  });
  console.log(JSON.stringify({ event: "ai_traffic", ...hit, path: safePath, status, country }));
}
