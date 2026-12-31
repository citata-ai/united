/**
 * First-party OSS CRO Layer 1 + consented friction-only MIT rrweb ingestion.
 * Pure Cloudflare Worker module (no external runtime dependencies, testable in Node/Vitest).
 *
 * Endpoints:
 *   POST /_t  Cookieless behavioral telemetry -> Analytics Engine (citata_cro_events) + D1 (citata_cro_ledger)
 *   POST /_r  Consented friction-only rrweb replay -> R2 (citata-cro-replays, prefix replays/, 30-day expiry)
 *
 * Tier 0 guardrail (active for the first 60 days while <400 monthly visits):
 *   No A/B traffic splits, no ab_* cookies; every event is pinned to exp_id="tier0", variant="control".
 */
import { classify } from "./ai-traffic.js";

export const CONSENT_COOKIE_NAME = "citata_cro_consent";
export const CONSENT_HEADER_NAME = "x-cro-consent";

export const TELEMETRY_MAX_BYTES = 16 * 1024;
export const TELEMETRY_MAX_EVENTS = 30;
export const TELEMETRY_RATE_LIMIT = 120;
export const TELEMETRY_RATE_WINDOW_MS = 60_000;

export const REPLAY_MAX_BYTES = 256 * 1024;
export const REPLAY_MAX_EVENTS = 500;
export const REPLAY_IP_RATE_LIMIT = 4;
export const REPLAY_IP_RATE_WINDOW_MS = 10 * 60_000;
export const REPLAY_SESSION_LIMIT = 2;
export const REPLAY_SESSION_WINDOW_MS = 30 * 60_000;

export const TIER0_POLICY = Object.freeze({
  tier: 0,
  expId: "tier0",
  variant: "control",
  minMonthlyVisitsForSplit: 400,
  minDaysBeforeSplit: 60,
});

const ALLOWED_EVENTS = new Set([
  "pv",
  "click",
  "cta_click",
  "rage",
  "dead",
  "scroll",
  "form_start",
  "form_field_blur",
  "form_submit",
  "cwv",
]);

const CONVERSION_EVENTS = new Set(["cta_click", "form_start", "form_submit"]);
const ALLOWED_CWV = new Set(["LCP", "CLS", "INP"]);
const ALLOWED_DEVICES = new Set(["desktop", "tablet", "mobile"]);
const ALLOWED_FRICTION_REASONS = new Set(["rage_click", "dead_click", "js_error"]);

const MAX_RATE_KEYS = 2048;
const MAX_SANITIZE_DEPTH = 40;
const ISOLATE_SALT = randomHex(8);

/**
 * @typedef {{ writeDataPoint(p: { blobs?: string[], doubles?: number[], indexes?: string[] }): void }} AnalyticsEngine
 * @typedef {{ prepare(sql: string): { bind(...args: unknown[]): { run(): Promise<unknown> } } }} D1Database
 * @typedef {{ put(key: string, value: string | ArrayBuffer | ReadableStream, options?: Record<string, unknown>): Promise<unknown> }} R2Bucket
 * @typedef {{
 *   CRO_EVENTS?: AnalyticsEngine,
 *   CRO_LEDGER?: D1Database,
 *   CRO_REPLAYS?: R2Bucket,
 *   CITATA_STAGE?: string,
 *   CRO_TIER?: string,
 * }} CroEnv
 * @typedef {{ waitUntil?(p: Promise<unknown>): void }} ExecCtx
 * @typedef {{ check(key: string, limit: number, windowMs: number, now?: number): { allowed: boolean, remaining: number, retryAfterSec: number } }} RateLimiter
 */

/** @returns {RateLimiter} */
export function createRateLimiter() {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const buckets = new Map();
  return {
    check(key, limit, windowMs, now = Date.now()) {
      const existing = buckets.get(key);
      if (!existing || now >= existing.resetAt) {
        if (buckets.size >= MAX_RATE_KEYS) {
          // Evict oldest key first to keep memory strictly bounded per isolate.
          const firstKey = buckets.keys().next().value;
          if (firstKey !== undefined) buckets.delete(firstKey);
        }
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSec: 0 };
      }
      if (existing.count >= limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        };
      }
      existing.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, limit - existing.count),
        retryAfterSec: 0,
      };
    },
  };
}

const defaultTelemetryLimiter = createRateLimiter();
const defaultReplayIpLimiter = createRateLimiter();
const defaultReplaySessionLimiter = createRateLimiter();

/**
 * Resolve active traffic tier. Defaults strictly to Tier 0.
 * @param {CroEnv | undefined} env
 */
export function resolveTier(env) {
  const raw = env?.CRO_TIER;
  if (raw === undefined || raw === null || raw === "") return 0;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 2) return 0;
  return parsed;
}

/**
 * Tier 0 guardrail: forces control variant and blocks any A/B split.
 * @param {CroEnv | undefined} env
 * @param {string | undefined} requestedExpId
 * @param {string | undefined} requestedVariant
 */
export function resolveExperimentState(env, requestedExpId, requestedVariant) {
  const tier = resolveTier(env);
  if (tier === 0) {
    return {
      tier: 0,
      expId: TIER0_POLICY.expId,
      variant: TIER0_POLICY.variant,
      splitAllowed: false,
    };
  }
  const expId = cleanSlug(requestedExpId, 48) || TIER0_POLICY.expId;
  const variant = cleanSlug(requestedVariant, 32) || TIER0_POLICY.variant;
  return { tier, expId, variant, splitAllowed: true };
}

/**
 * Programmatic guardrail before any Tier 1/2 split test may be enabled.
 * @param {{ tier: number, monthlyVisits: number, daysSinceLaunch: number }} input
 */
export function canStartSplitTest({ tier, monthlyVisits, daysSinceLaunch }) {
  if (tier <= 0) return { allowed: false, reason: "tier0_active" };
  if (daysSinceLaunch < TIER0_POLICY.minDaysBeforeSplit) {
    return { allowed: false, reason: "min_60_days_not_met" };
  }
  if (monthlyVisits < TIER0_POLICY.minMonthlyVisitsForSplit) {
    return { allowed: false, reason: "min_400_monthly_visits_not_met" };
  }
  return { allowed: true, reason: "ok" };
}

/**
 * Append a token to the Vary header without duplicating existing tokens.
 * @param {Headers} headers
 * @param {string} token
 */
export function appendVary(headers, token) {
  const current = headers.get("vary");
  if (!current) {
    headers.set("Vary", token);
    return;
  }
  const existing = current
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const lower = new Set(existing.map((part) => part.toLowerCase()));
  if (!lower.has(token.toLowerCase())) {
    existing.push(token);
  }
  headers.set("Vary", existing.join(", "));
}

/**
 * Check strict cookie consent (`citata_cro_consent=1`) + explicit header (`X-CRO-Consent: 1`).
 * @param {Request} request
 */
export function hasReplayConsent(request) {
  const headerVal = (request.headers.get(CONSENT_HEADER_NAME) ?? "").trim();
  if (headerVal !== "1") return false;
  const cookieHeader = request.headers.get("cookie") ?? "";
  if (!cookieHeader) return false;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name === CONSENT_COOKIE_NAME) return val === "1";
  }
  return false;
}

/**
 * Enforce strict same-origin POST (no cross-origin CORS, blocks CSRF/forged beacons).
 * @param {Request} request
 * @param {URL} url
 * @returns {{ ok: true } | { ok: false, status: number, error: string, allow?: string }}
 */
export function validateSameOriginPost(request, url) {
  if (request.method !== "POST") {
    return { ok: false, status: 405, error: "method_not_allowed", allow: "POST" };
  }
  const origin = request.headers.get("origin");
  if (!origin || origin !== url.origin) {
    return { ok: false, status: 403, error: "origin_forbidden" };
  }
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite.toLowerCase() !== "same-origin") {
    return { ok: false, status: 403, error: "cross_site_forbidden" };
  }
  return { ok: true };
}

/**
 * Read request body as UTF-8 string with a strict byte ceiling (handles chunked bodies too).
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<{ ok: true, text: string, bytes: number } | { ok: false, status: number, error: string }>}
 */
export async function readBodyCapped(request, maxBytes) {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsed = Number(declared);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, status: 400, error: "invalid_content_length" };
    }
    if (parsed > maxBytes) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
  }
  if (!request.body) {
    return { ok: false, status: 400, error: "empty_body" };
  }
  const reader = request.body.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: "payload_too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "body_read_failed" };
  }
  if (total === 0) {
    return { ok: false, status: 400, error: "empty_body" };
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(combined), bytes: total };
}

/**
 * Redact common PII patterns from arbitrary text strings.
 * @param {string} input
 */
export function redactPiiText(input) {
  return input
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[redacted-email]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[redacted-ssn]")
    .replace(/\b(?:\d[ -]?){13,19}\b/g, (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 13 && digits.length <= 19 ? "[redacted-card]" : match;
    })
    .replace(
      /(?<!\w)(?:\+?\d{1,3}[\s.-])?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}(?!\w)/g,
      "[redacted-phone]",
    );
}

/**
 * Strip query string and hash from a URL so tokens/emails in URLs are never persisted.
 * @param {string} raw
 */
export function stripUrlQuery(raw) {
  try {
    const parsed = new URL(raw);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return raw.split(/[?#]/)[0] ?? "";
  }
}

/**
 * Defense-in-depth server-side scrubber for rrweb events before R2 persistence.
 * Ensures input values are masked and emails/phones/SSNs/cards/URL queries are redacted.
 * @param {unknown} node
 * @param {number} [depth]
 * @returns {unknown}
 */
export function sanitizeReplayNode(node, depth = 0) {
  if (depth > MAX_SANITIZE_DEPTH) return null;
  if (typeof node === "string") return redactPiiText(node);
  if (node === null || typeof node !== "object") return node;
  if (Array.isArray(node)) {
    return node.map((item) => sanitizeReplayNode(item, depth + 1));
  }
  const obj = /** @type {Record<string, unknown>} */ (node);
  /** @type {Record<string, unknown>} */
  const out = {};
  const tagName = typeof obj.tagName === "string" ? obj.tagName.toLowerCase() : "";
  const isInputNode = tagName === "input" || tagName === "textarea" || tagName === "select";
  const isIncrementalInput =
    obj.type === 3 &&
    typeof obj.data === "object" &&
    obj.data !== null &&
    /** @type {Record<string, unknown>} */ (obj.data).source === 5;
  const isIncrementalMutation =
    obj.type === 3 &&
    typeof obj.data === "object" &&
    obj.data !== null &&
    /** @type {Record<string, unknown>} */ (obj.data).source === 2;

  for (const [key, value] of Object.entries(obj)) {
    if (key === "href" || key === "url") {
      out[key] = typeof value === "string" ? stripUrlQuery(value) : value;
      continue;
    }
    if (isInputNode && key === "attributes" && value && typeof value === "object") {
      const attrs = /** @type {Record<string, unknown>} */ (value);
      /** @type {Record<string, unknown>} */
      const nextAttrs = {};
      for (const [ak, av] of Object.entries(attrs)) {
        if (ak.toLowerCase() === "value") {
          nextAttrs[ak] = "***";
        } else {
          nextAttrs[ak] = sanitizeReplayNode(av, depth + 1);
        }
      }
      out[key] = nextAttrs;
      continue;
    }
    if (isIncrementalInput && key === "data" && value && typeof value === "object") {
      const data = /** @type {Record<string, unknown>} */ (value);
      const nextData = sanitizeReplayNode(data, depth + 1);
      if (nextData && typeof nextData === "object" && !Array.isArray(nextData)) {
        const nextObj = /** @type {Record<string, unknown>} */ (nextData);
        if ("text" in nextObj) nextObj.text = "***";
      }
      out[key] = nextData;
      continue;
    }
    if (isIncrementalMutation && key === "data" && value && typeof value === "object") {
      const data = /** @type {Record<string, unknown>} */ (value);
      const nextData = sanitizeReplayNode(data, depth + 1);
      if (nextData && typeof nextData === "object" && !Array.isArray(nextData)) {
        const nextObj = /** @type {Record<string, unknown>} */ (nextData);
        if (Array.isArray(nextObj.attributes)) {
          for (const item of nextObj.attributes) {
            if (item && typeof item === "object" && !Array.isArray(item)) {
              const attrs = /** @type {Record<string, unknown>} */ (item).attributes;
              if (attrs && typeof attrs === "object" && !Array.isArray(attrs)) {
                const attrMap = /** @type {Record<string, unknown>} */ (attrs);
                if ("value" in attrMap) attrMap.value = "***";
              }
            }
          }
        }
      }
      out[key] = nextData;
      continue;
    }
    out[key] = sanitizeReplayNode(value, depth + 1);
  }
  return out;
}

/**
 * Link behavioral telemetry with ai-traffic.js referral attribution.
 * @param {{ url: URL, path: string, ref?: string, utmSource?: string, userAgent?: string | null, requestReferer?: string | null }} input
 */
export function extractAiAttribution({ url, path, ref, utmSource, userAgent, requestReferer }) {
  const pageUrl = new URL(normalizePath(path), url.origin);
  if (utmSource) pageUrl.searchParams.set("utm_source", utmSource.slice(0, 64));
  const candidateReferer = cleanUrlString(ref) || cleanUrlString(requestReferer) || null;
  const hit = classify({
    url: pageUrl.toString(),
    userAgent: userAgent ?? null,
    referer: candidateReferer,
  });
  let refHost = "";
  if (candidateReferer) {
    try {
      refHost = new URL(candidateReferer).hostname.toLowerCase().slice(0, 80);
    } catch {
      refHost = "";
    }
  }
  return {
    isBot: hit?.kind === "bot",
    aiSource: hit?.kind === "referral" ? hit.source : "",
    aiVia: hit?.kind === "referral" ? hit.via : "",
    refHost,
  };
}

/**
 * Handle POST /_t (first-party cookieless CRO Layer 1 telemetry).
 * @param {Request} request
 * @param {URL} url
 * @param {CroEnv} env
 * @param {ExecCtx} [ctx]
 * @param {{ telemetryLimiter?: RateLimiter, now?: number }} [opts]
 */
export async function handleTelemetry(request, url, env, ctx, opts = {}) {
  const check = validateSameOriginPost(request, url);
  if (!check.ok) {
    return jsonResponse({ error: check.error }, check.status, check.allow);
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (
    contentType &&
    !contentType.startsWith("application/json") &&
    !contentType.startsWith("text/plain")
  ) {
    return jsonResponse({ error: "unsupported_media_type" }, 415);
  }

  const now = opts.now ?? Date.now();
  const limiter = opts.telemetryLimiter ?? defaultTelemetryLimiter;
  const ipKey = await hashKey(clientIp(request), ISOLATE_SALT);
  const limit = limiter.check(ipKey, TELEMETRY_RATE_LIMIT, TELEMETRY_RATE_WINDOW_MS, now);
  if (!limit.allowed) {
    return jsonResponse({ error: "rate_limited" }, 429, undefined, limit.retryAfterSec);
  }

  const bodyResult = await readBodyCapped(request, TELEMETRY_MAX_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status);
  }

  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(bodyResult.text);
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonResponse({ error: "invalid_payload" }, 400);
  }
  const batch = /** @type {Record<string, unknown>} */ (parsed);
  if (!Array.isArray(batch.events) || batch.events.length === 0) {
    return jsonResponse({ error: "events_required" }, 400);
  }
  if (batch.events.length > TELEMETRY_MAX_EVENTS) {
    return jsonResponse({ error: "too_many_events" }, 400);
  }

  const path = normalizePath(typeof batch.path === "string" ? batch.path : "/");
  const ref = typeof batch.ref === "string" ? batch.ref : "";
  const utmSource = typeof batch.utm_source === "string" ? batch.utm_source : "";
  const attribution = extractAiAttribution({
    url,
    path,
    ref,
    utmSource,
    userAgent: request.headers.get("user-agent"),
    requestReferer: request.headers.get("referer"),
  });
  if (attribution.isBot) {
    return emptyResponse(204);
  }

  const exp = resolveExperimentState(
    env,
    typeof batch.exp_id === "string" ? batch.exp_id : undefined,
    typeof batch.variant === "string" ? batch.variant : undefined,
  );
  const deviceClass = normalizeDevice(batch.device_class);
  const vw = clampNumber(batch.vw, 0, 10_000, 0);
  const docH = clampNumber(batch.doc_h, 0, 200_000, 0);
  const country = /** @type {{ country?: string }} */ (request.cf ?? {}).country ?? "";
  const sid = typeof batch.sid === "string" ? cleanSlug(batch.sid, 64) : "";
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const visitorHash = sid ? await hashKey(sid, dayKey) : "";

  /** @type {Promise<unknown>[]} */
  const ledgerWrites = [];
  let accepted = 0;

  for (const rawEv of batch.events) {
    if (!rawEv || typeof rawEv !== "object" || Array.isArray(rawEv)) continue;
    const ev = /** @type {Record<string, unknown>} */ (rawEv);
    const evType = typeof ev.t === "string" ? ev.t : "";
    if (!ALLOWED_EVENTS.has(evType)) continue;

    const selector = cleanSelector(typeof ev.sel === "string" ? ev.sel : "");
    const xPct = clampNumber(ev.x_pct, 0, 1, 0);
    const yPx = clampNumber(ev.y_px, 0, 200_000, 0);
    const yPct = clampNumber(ev.y_pct, 0, 1, 0);
    const scrollPct = clampNumber(ev.scroll_pct, 0, 100, 0);
    const isRage = ev.is_rage ? 1 : 0;
    const isDead = ev.is_dead ? 1 : 0;
    const cwvName =
      evType === "cwv" && typeof ev.cwv === "string" && ALLOWED_CWV.has(ev.cwv) ? ev.cwv : "";
    const cwvVal = cwvName ? clampNumber(ev.val, 0, 120_000, 0) : 0;
    const evVw = clampNumber(ev.vw, 0, 10_000, vw);
    const evDocH = clampNumber(ev.doc_h, 0, 200_000, docH);

    // Analytics Engine schema (citata_cro_events):
    // index1: citata:<variant>:<event_type>
    // blob1..12: site, event_type, path, variant, device_class, selector, ref_host,
    //            ai_source, ai_via, country, exp_id, cwv_name
    // double1..10: count(1), x_pct, y_px, y_pct, vw, doc_h, scroll_pct, is_rage, is_dead, cwv_val
    env.CRO_EVENTS?.writeDataPoint({
      indexes: [`citata:${exp.variant}:${evType}`.slice(0, 96)],
      blobs: [
        "citata.ai",
        evType,
        path,
        exp.variant,
        deviceClass,
        selector,
        attribution.refHost,
        attribution.aiSource,
        attribution.aiVia,
        country,
        exp.expId,
        cwvName,
      ],
      doubles: [1, xPct, yPx, yPct, evVw, evDocH, scrollPct, isRage, isDead, cwvVal],
    });
    accepted += 1;

    if (env.CRO_LEDGER && visitorHash) {
      if (evType === "pv") {
        ledgerWrites.push(
          env.CRO_LEDGER.prepare(
            "INSERT OR IGNORE INTO exposures (exp_id, variant, visitor_hash, path, device_class, ai_source, ai_via) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
            .bind(
              exp.expId,
              exp.variant,
              visitorHash,
              path,
              deviceClass,
              attribution.aiSource,
              attribution.aiVia,
            )
            .run()
            .catch((err) => {
              console.error(JSON.stringify({ event: "cro_ledger_exposure_err", err: String(err) }));
            }),
        );
      } else if (CONVERSION_EVENTS.has(evType)) {
        const goal = cleanSlug(typeof ev.goal === "string" ? ev.goal : evType, 48) || evType;
        ledgerWrites.push(
          env.CRO_LEDGER.prepare(
            "INSERT OR IGNORE INTO conversions (exp_id, variant, visitor_hash, goal, path, selector, ai_source, ai_via, value_num) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
            .bind(
              exp.expId,
              exp.variant,
              visitorHash,
              goal,
              path,
              selector,
              attribution.aiSource,
              attribution.aiVia,
              1,
            )
            .run()
            .catch((err) => {
              console.error(
                JSON.stringify({ event: "cro_ledger_conversion_err", err: String(err) }),
              );
            }),
        );
      }
    }
  }

  if (accepted === 0) {
    return jsonResponse({ error: "no_valid_events" }, 400);
  }

  if (ledgerWrites.length > 0) {
    const settled = Promise.all(ledgerWrites);
    if (ctx?.waitUntil) ctx.waitUntil(settled);
    else await settled;
  }

  return emptyResponse(204);
}

/**
 * Handle POST /_r (consented friction-only MIT rrweb replay upload -> R2).
 * @param {Request} request
 * @param {URL} url
 * @param {CroEnv} env
 * @param {ExecCtx} [_ctx]
 * @param {{ ipLimiter?: RateLimiter, sessionLimiter?: RateLimiter, now?: number }} [opts]
 */
export async function handleReplay(request, url, env, _ctx, opts = {}) {
  const check = validateSameOriginPost(request, url);
  if (!check.ok) {
    return jsonResponse({ error: check.error }, check.status, check.allow);
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    return jsonResponse({ error: "unsupported_media_type" }, 415);
  }

  // Strict cookie consent + explicit header gate. Never touch R2 without both.
  if (!hasReplayConsent(request)) {
    return jsonResponse({ error: "consent_required" }, 403);
  }

  // Reject AI crawlers / bots early before reading or storing anything.
  const uaCheck = classify({ url: request.url, userAgent: request.headers.get("user-agent") });
  if (uaCheck?.kind === "bot") {
    return jsonResponse({ error: "bot_forbidden" }, 403);
  }

  const now = opts.now ?? Date.now();
  const ipLimiter = opts.ipLimiter ?? defaultReplayIpLimiter;
  const sessionLimiter = opts.sessionLimiter ?? defaultReplaySessionLimiter;

  const ipKey = await hashKey(clientIp(request), ISOLATE_SALT);
  const ipQuota = ipLimiter.check(ipKey, REPLAY_IP_RATE_LIMIT, REPLAY_IP_RATE_WINDOW_MS, now);
  if (!ipQuota.allowed) {
    return jsonResponse({ error: "rate_limited" }, 429, undefined, ipQuota.retryAfterSec);
  }

  const bodyResult = await readBodyCapped(request, REPLAY_MAX_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status);
  }

  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(bodyResult.text);
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonResponse({ error: "invalid_payload" }, 400);
  }
  const payload = /** @type {Record<string, unknown>} */ (parsed);

  const reason = typeof payload.reason === "string" ? payload.reason : "";
  if (!ALLOWED_FRICTION_REASONS.has(reason)) {
    return jsonResponse({ error: "friction_reason_required" }, 400);
  }

  const meta =
    payload.meta && typeof payload.meta === "object" && !Array.isArray(payload.meta)
      ? /** @type {Record<string, unknown>} */ (payload.meta)
      : null;
  if (!meta || meta.maskAllInputs !== true) {
    return jsonResponse({ error: "mask_all_inputs_required" }, 400);
  }

  if (
    !Array.isArray(payload.events) ||
    payload.events.length === 0 ||
    payload.events.length > REPLAY_MAX_EVENTS
  ) {
    return jsonResponse({ error: "invalid_events" }, 400);
  }

  const sid = typeof payload.sid === "string" ? cleanSlug(payload.sid, 64) : "";
  if (!sid) {
    return jsonResponse({ error: "session_id_required" }, 400);
  }
  const sessionQuota = sessionLimiter.check(
    sid,
    REPLAY_SESSION_LIMIT,
    REPLAY_SESSION_WINDOW_MS,
    now,
  );
  if (!sessionQuota.allowed) {
    return jsonResponse(
      { error: "session_replay_limit" },
      429,
      undefined,
      sessionQuota.retryAfterSec,
    );
  }

  const path = normalizePath(typeof payload.path === "string" ? payload.path : "/");
  const ref = typeof payload.ref === "string" ? payload.ref : "";
  const utmSource = typeof payload.utm_source === "string" ? payload.utm_source : "";
  const attribution = extractAiAttribution({
    url,
    path,
    ref,
    utmSource,
    userAgent: request.headers.get("user-agent"),
    requestReferer: request.headers.get("referer"),
  });
  const exp = resolveExperimentState(
    env,
    typeof payload.exp_id === "string" ? payload.exp_id : undefined,
    typeof payload.variant === "string" ? payload.variant : undefined,
  );
  const deviceClass = normalizeDevice(payload.device_class);
  const day = new Date(now).toISOString().slice(0, 10);
  const pathSlug =
    path
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 64) || "home";
  const key = `replays/${day}/${pathSlug}/${now}-${randomHex(6)}.json`;

  const sanitizedEvents = sanitizeReplayNode(payload.events);
  const storedRecord = {
    version: 1,
    capturedAt: new Date(now).toISOString(),
    site: "citata.ai",
    path,
    reason,
    expId: exp.expId,
    variant: exp.variant,
    deviceClass,
    aiSource: attribution.aiSource,
    aiVia: attribution.aiVia,
    refHost: attribution.refHost,
    vw: clampNumber(payload.vw, 0, 10_000, 0),
    docH: clampNumber(payload.doc_h, 0, 200_000, 0),
    maskAllInputs: true,
    piiRedacted: true,
    events: sanitizedEvents,
  };

  if (!env.CRO_REPLAYS) {
    return jsonResponse({ error: "replay_storage_unavailable" }, 503);
  }

  await env.CRO_REPLAYS.put(key, JSON.stringify(storedRecord), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: {
      path,
      reason,
      variant: exp.variant,
      expId: exp.expId,
      aiSource: attribution.aiSource,
      deviceClass,
      consented: "true",
      maskAllInputs: "true",
    },
  });

  return emptyResponse(202);
}

/** @param {string} raw */
function normalizePath(raw) {
  const clean = raw.split(/[?#]/)[0] ?? "/";
  const prefixed = clean.startsWith("/") ? clean : `/${clean}`;
  return prefixed.replace(/\/{2,}/g, "/").slice(0, 160);
}

/** @param {unknown} raw */
function normalizeDevice(raw) {
  return typeof raw === "string" && ALLOWED_DEVICES.has(raw) ? raw : "desktop";
}

/** @param {string | undefined} raw @param {number} maxLen */
function cleanSlug(raw, maxLen) {
  if (!raw) return "";
  return raw.replace(/[^a-zA-Z0-9._:-]/g, "").slice(0, maxLen);
}

/** @param {string} raw */
function cleanSelector(raw) {
  if (!raw) return "";
  return redactPiiText(raw)
    .replace(/[\r\n\t]/g, " ")
    .trim()
    .slice(0, 120);
}

/** @param {string | null | undefined} raw */
function cleanUrlString(raw) {
  if (!raw) return "";
  return raw.slice(0, 512);
}

/** @param {unknown} value @param {number} min @param {number} max @param {number} fallback */
function clampNumber(value, min, max, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** @param {Request} request */
function clientIp(request) {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/** @param {string} value @param {string} salt */
async function hashKey(value, salt) {
  const data = new TextEncoder().encode(`${salt}:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 16; i += 1) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return hex;
}

/** @param {number} byteLen */
function randomHex(byteLen) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

/** @param {number} status */
function emptyResponse(status) {
  return new Response(null, {
    status,
    headers: securityHeaders(),
  });
}

/**
 * @param {Record<string, unknown>} body
 * @param {number} status
 * @param {string} [allow]
 * @param {number} [retryAfterSec]
 */
function jsonResponse(body, status, allow, retryAfterSec) {
  const headers = securityHeaders();
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (allow) headers.set("Allow", allow);
  if (retryAfterSec) headers.set("Retry-After", String(retryAfterSec));
  return new Response(JSON.stringify(body), { status, headers });
}

function securityHeaders() {
  return new Headers({
    "Cache-Control": "no-store",
    "Strict-Transport-Security": "max-age=31536000",
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
}
