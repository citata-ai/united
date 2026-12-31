/**
 * First-party OSS CRO Layer 1 + consented friction-only MIT rrweb ingestion.
 * Pure Cloudflare Worker module (no external runtime dependencies, testable in Node/Vitest,
 * safe under workerd strict global-scope rules — no crypto calls at module import time).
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
export const REPLAY_MAX_UNCOMPRESSED_BYTES = 2 * 1024 * 1024;
export const REPLAY_MAX_EVENTS = 500;
export const REPLAY_IP_RATE_LIMIT = 4;
export const REPLAY_IP_RATE_WINDOW_MS = 10 * 60_000;
export const REPLAY_SESSION_LIMIT = 2;
export const REPLAY_SESSION_WINDOW_MS = 30 * 60_000;

export const TIER0_POLICY = Object.freeze({
  tier: 0,
  expId: "tier0",
  variant: "control",
  launchDateUtcMs: Date.UTC(2026, 11, 31, 0, 0, 0),
  minMonthlyVisitsForSplit: 400,
  minDaysBeforeSplit: 60,
});

// rrweb@2.4.2 IncrementalSource constants (verified against @rrweb/record/dist/record.cjs).
export const RRWEB_EVENT_INCREMENTAL = 3;
export const RRWEB_SOURCE_MUTATION = 0;
export const RRWEB_SOURCE_INPUT = 5;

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
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "data-base"]);
const MASKED_ATTRS = new Set(["value"]);

const MAX_RATE_KEYS = 2048;
const MAX_SANITIZE_DEPTH = 40;

// Lazily initialized inside request handlers (Cloudflare workerd forbids crypto.getRandomValues in global scope).
let isolateSalt = "";
function getIsolateSalt() {
  if (!isolateSalt) isolateSalt = randomHex(8);
  return isolateSalt;
}

/**
 * @typedef {{ writeDataPoint(p: { blobs?: string[], doubles?: number[], indexes?: string[] }): void }} AnalyticsEngine
 * @typedef {{ prepare(sql: string): { bind(...args: unknown[]): { run(): Promise<unknown>, first?(): Promise<Record<string, unknown> | null> } } }} D1Database
 * @typedef {{ put(key: string, value: string | ArrayBuffer | ReadableStream, options?: Record<string, unknown>): Promise<unknown> }} R2Bucket
 * @typedef {{ limit(options: { key: string }): Promise<{ success: boolean }> }} CfRateLimit
 * @typedef {{
 *   CRO_EVENTS?: AnalyticsEngine,
 *   CRO_LEDGER?: D1Database,
 *   CRO_REPLAYS?: R2Bucket,
 *   CRO_TELEMETRY_LIMIT?: CfRateLimit,
 *   CRO_REPLAY_LIMIT?: CfRateLimit,
 *   CITATA_STAGE?: string,
 *   CRO_TIER?: string,
 *   CRO_MONTHLY_VISITS?: string,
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
 * Atomic D1-backed rate limiter across all Worker isolates/POPs.
 * Falls back cleanly when D1 is absent or does not implement `.first()`.
 * @param {D1Database | undefined} db
 * @param {string} bucketKey
 * @param {number} limit
 * @param {number} windowMs
 * @param {number} now
 */
export async function checkD1RateLimit(db, bucketKey, limit, windowMs, now) {
  if (!db) return null;
  const resetAt = now + windowMs;
  const stmt = db
    .prepare(
      "INSERT INTO cro_rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?) " +
        "ON CONFLICT(bucket_key) DO UPDATE SET " +
        "count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END, " +
        "reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END " +
        "RETURNING count, reset_at",
    )
    .bind(bucketKey, resetAt, now, now, resetAt);
  if (typeof stmt.first !== "function") return null;
  const row = await stmt.first();
  if (!row || typeof row.count !== "number" || typeof row.reset_at !== "number") {
    throw new Error("d1_rate_limit_malformed_row");
  }
  if (row.count > limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((row.reset_at - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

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
 * Tier 0 guardrail enforced in runtime code:
 * Blocks any A/B split when CRO_TIER === 0 OR when the 60-day / 400-visit gate is not satisfied.
 * @param {CroEnv | undefined} env
 * @param {string | undefined} requestedExpId
 * @param {string | undefined} requestedVariant
 * @param {number} [now]
 */
export function resolveExperimentState(env, requestedExpId, requestedVariant, now = Date.now()) {
  const tier = resolveTier(env);
  const daysSinceLaunch = Math.floor((now - TIER0_POLICY.launchDateUtcMs) / 86_400_000);
  const monthlyVisits = Number(env?.CRO_MONTHLY_VISITS ?? 0);
  const gate = canStartSplitTest({
    tier,
    monthlyVisits: Number.isFinite(monthlyVisits) ? monthlyVisits : 0,
    daysSinceLaunch,
  });
  if (!gate.allowed) {
    return {
      tier: 0,
      expId: TIER0_POLICY.expId,
      variant: TIER0_POLICY.variant,
      splitAllowed: false,
      blockReason: gate.reason,
    };
  }
  const expId = cleanSlug(requestedExpId, 48) || TIER0_POLICY.expId;
  const variant = cleanSlug(requestedVariant, 32) || TIER0_POLICY.variant;
  return { tier, expId, variant, splitAllowed: true, blockReason: "ok" };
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
 * Read a ReadableStream into bytes with a strict ceiling (handles chunked and compressed streams).
 * @param {ReadableStream<Uint8Array>} stream
 * @param {number} maxBytes
 * @returns {Promise<{ ok: true, bytes: Uint8Array } | { ok: false, status: number, error: string }>}
 */
async function readStreamCapped(stream, maxBytes) {
  const reader = stream.getReader();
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
  return { ok: true, bytes: combined };
}

/**
 * Read request body as UTF-8 string with strict wire and (optional gzip) decompressed ceilings.
 * @param {Request} request
 * @param {number} maxWireBytes
 * @param {{ allowGzip?: boolean, maxUncompressedBytes?: number }} [opts]
 * @returns {Promise<{ ok: true, text: string, bytes: number } | { ok: false, status: number, error: string }>}
 */
export async function readBodyCapped(request, maxWireBytes, opts = {}) {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsed = Number(declared);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, status: 400, error: "invalid_content_length" };
    }
    if (parsed > maxWireBytes) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
  }
  if (!request.body) {
    return { ok: false, status: 400, error: "empty_body" };
  }

  const encoding = (request.headers.get("content-encoding") ?? "").trim().toLowerCase();
  if (encoding && encoding !== "identity") {
    if (!opts.allowGzip || encoding !== "gzip") {
      return { ok: false, status: 415, error: "unsupported_content_encoding" };
    }
  }

  const rawResult = await readStreamCapped(request.body, maxWireBytes);
  if (!rawResult.ok) return rawResult;

  if (encoding === "gzip") {
    if (typeof DecompressionStream === "undefined") {
      return { ok: false, status: 415, error: "gzip_unsupported" };
    }
    const maxUncompressed = opts.maxUncompressedBytes ?? maxWireBytes;
    const gunzipped = new Blob([rawResult.bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    const decompressed = await readStreamCapped(gunzipped, maxUncompressed);
    if (!decompressed.ok) {
      return decompressed.status === 413
        ? { ok: false, status: 413, error: "decompressed_payload_too_large" }
        : { ok: false, status: 400, error: "invalid_gzip" };
    }
    return {
      ok: true,
      text: new TextDecoder().decode(decompressed.bytes),
      bytes: rawResult.bytes.byteLength,
    };
  }

  return {
    ok: true,
    text: new TextDecoder().decode(rawResult.bytes),
    bytes: rawResult.bytes.byteLength,
  };
}

/**
 * Redact common PII patterns from arbitrary text strings (emails, SSNs, cards, US/intl & E.164 phones).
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
    .replace(/(?<!\w)\+\d{7,15}(?!\w)/g, "[redacted-phone]")
    .replace(
      /(?<!\w)(?:\+?\d{1,3}[\s.-])?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}(?!\w)/g,
      "[redacted-phone]",
    );
}

/**
 * Strip query string and hash from a URL and redact any PII embedded in its path.
 * @param {string} raw
 */
export function stripUrlQuery(raw) {
  try {
    const parsed = new URL(raw);
    return `${parsed.origin}${redactPath(parsed.pathname)}`;
  } catch {
    return redactPath(raw.split(/[?#]/)[0] ?? "");
  }
}

/**
 * Safely decode valid percent-encoded runs (even when malformed % exists elsewhere in the path)
 * and redact PII (emails, phones, SSNs, cards) in URL path segments.
 * @param {string} pathname
 */
export function redactPath(pathname) {
  const decoded = pathname.replace(/(?:%[0-9a-fA-F]{2})+/g, (seq) => {
    const bytes = new Uint8Array(seq.length / 3);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Number.parseInt(seq.slice(i * 3 + 1, i * 3 + 3), 16);
    }
    return new TextDecoder("utf-8").decode(bytes);
  });
  return redactPiiText(decoded);
}

/**
 * Sanitize an HTML attributes map (snapshot node or rrweb Mutation attribute update).
 * @param {Record<string, unknown>} attrs
 * @param {boolean} maskValue
 * @param {number} depth
 */
function sanitizeAttributes(attrs, maskValue, depth) {
  /** @type {Record<string, unknown>} */
  const next = {};
  for (const [ak, av] of Object.entries(attrs)) {
    const lower = ak.toLowerCase();
    if (maskValue && MASKED_ATTRS.has(lower)) {
      next[ak] = "***";
    } else if (URL_ATTRS.has(lower) && typeof av === "string") {
      next[ak] = stripUrlQuery(av);
    } else {
      next[ak] = sanitizeReplayNode(av, depth + 1);
    }
  }
  return next;
}

/**
 * Defense-in-depth server-side scrubber for rrweb@2.4.2 events before R2 persistence.
 * Ensures input values (FullSnapshot, IncrementalSource.Input=5, IncrementalSource.Mutation=0)
 * are masked and emails/phones/SSNs/cards/URL query strings are redacted.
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
  const dataObj =
    typeof obj.data === "object" && obj.data !== null && !Array.isArray(obj.data)
      ? /** @type {Record<string, unknown>} */ (obj.data)
      : null;
  const isIncrementalInput =
    obj.type === RRWEB_EVENT_INCREMENTAL && dataObj?.source === RRWEB_SOURCE_INPUT;
  const isIncrementalMutation =
    obj.type === RRWEB_EVENT_INCREMENTAL && dataObj?.source === RRWEB_SOURCE_MUTATION;

  for (const [key, value] of Object.entries(obj)) {
    if (key === "href" || key === "url") {
      out[key] = typeof value === "string" ? stripUrlQuery(value) : value;
      continue;
    }
    if (key === "attributes" && value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = sanitizeAttributes(
        /** @type {Record<string, unknown>} */ (value),
        isInputNode,
        depth,
      );
      continue;
    }
    if (isIncrementalInput && key === "data" && dataObj) {
      const nextData = sanitizeReplayNode(dataObj, depth + 1);
      if (nextData && typeof nextData === "object" && !Array.isArray(nextData)) {
        const nextObj = /** @type {Record<string, unknown>} */ (nextData);
        if ("text" in nextObj) nextObj.text = "***";
      }
      out[key] = nextData;
      continue;
    }
    if (isIncrementalMutation && key === "data" && dataObj) {
      const nextData = sanitizeReplayNode(dataObj, depth + 1);
      if (nextData && typeof nextData === "object" && !Array.isArray(nextData)) {
        const nextObj = /** @type {Record<string, unknown>} */ (nextData);
        if (Array.isArray(nextObj.attributes)) {
          for (const item of nextObj.attributes) {
            if (item && typeof item === "object" && !Array.isArray(item)) {
              const itemObj = /** @type {Record<string, unknown>} */ (item);
              if (
                itemObj.attributes &&
                typeof itemObj.attributes === "object" &&
                !Array.isArray(itemObj.attributes)
              ) {
                itemObj.attributes = sanitizeAttributes(
                  /** @type {Record<string, unknown>} */ (itemObj.attributes),
                  true,
                  depth + 1,
                );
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
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const ipHash = await hashKey(
    clientIp(request),
    env.CRO_TELEMETRY_LIMIT ? dayKey : getIsolateSalt(),
  );

  if (env.CRO_TELEMETRY_LIMIT) {
    const cfQuota = await env.CRO_TELEMETRY_LIMIT.limit({ key: `t:${ipHash}` });
    if (!cfQuota.success) {
      return jsonResponse({ error: "rate_limited" }, 429, undefined, 60);
    }
  } else {
    const limiter = opts.telemetryLimiter ?? defaultTelemetryLimiter;
    const limit = limiter.check(ipHash, TELEMETRY_RATE_LIMIT, TELEMETRY_RATE_WINDOW_MS, now);
    if (!limit.allowed) {
      return jsonResponse({ error: "rate_limited" }, 429, undefined, limit.retryAfterSec);
    }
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
    now,
  );
  const deviceClass = normalizeDevice(batch.device_class);
  const vw = clampNumber(batch.vw, 0, 10_000, 0);
  const docH = clampNumber(batch.doc_h, 0, 200_000, 0);
  const country = /** @type {{ country?: string }} */ (request.cf ?? {}).country ?? "";
  const sid = typeof batch.sid === "string" ? cleanSlug(batch.sid, 64) : "";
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
 * Supports gzip-compressed JSON bodies with strict wire (256 KB) and decompressed (2 MiB) caps,
 * plus shared edge RateLimit + atomic D1 IP/session rate limiting.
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
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const ipHash = await hashKey(clientIp(request), dayKey);

  // Layer 1 shared POP burst guard (native CF RateLimit binding).
  if (env.CRO_REPLAY_LIMIT) {
    const cfQuota = await env.CRO_REPLAY_LIMIT.limit({ key: `r:${ipHash}` });
    if (!cfQuota.success) {
      return jsonResponse({ error: "rate_limited" }, 429, undefined, 60);
    }
  }

  // Layer 2 global atomic IP rate limit (D1). Fail closed (503) if D1 is bound and fails.
  let d1IpQuota = null;
  try {
    d1IpQuota = await checkD1RateLimit(
      env.CRO_LEDGER,
      `r:ip:${ipHash}`,
      REPLAY_IP_RATE_LIMIT,
      REPLAY_IP_RATE_WINDOW_MS,
      now,
    );
  } catch (err) {
    console.error(JSON.stringify({ event: "cro_replay_ip_ratelimit_err", err: String(err) }));
    return jsonResponse({ error: "rate_limit_unavailable" }, 503);
  }
  if (d1IpQuota) {
    if (!d1IpQuota.allowed) {
      return jsonResponse({ error: "rate_limited" }, 429, undefined, d1IpQuota.retryAfterSec);
    }
  } else {
    const ipLimiter = opts.ipLimiter ?? defaultReplayIpLimiter;
    const ipQuota = ipLimiter.check(ipHash, REPLAY_IP_RATE_LIMIT, REPLAY_IP_RATE_WINDOW_MS, now);
    if (!ipQuota.allowed) {
      return jsonResponse({ error: "rate_limited" }, 429, undefined, ipQuota.retryAfterSec);
    }
  }

  const bodyResult = await readBodyCapped(request, REPLAY_MAX_BYTES, {
    allowGzip: true,
    maxUncompressedBytes: REPLAY_MAX_UNCOMPRESSED_BYTES,
  });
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
  const sidHash = await hashKey(sid, dayKey);
  let d1SessionQuota = null;
  try {
    d1SessionQuota = await checkD1RateLimit(
      env.CRO_LEDGER,
      `r:sid:${sidHash}`,
      REPLAY_SESSION_LIMIT,
      REPLAY_SESSION_WINDOW_MS,
      now,
    );
  } catch (err) {
    console.error(JSON.stringify({ event: "cro_replay_sid_ratelimit_err", err: String(err) }));
    return jsonResponse({ error: "rate_limit_unavailable" }, 503);
  }
  if (d1SessionQuota) {
    if (!d1SessionQuota.allowed) {
      return jsonResponse(
        { error: "session_replay_limit" },
        429,
        undefined,
        d1SessionQuota.retryAfterSec,
      );
    }
  } else {
    const sessionLimiter = opts.sessionLimiter ?? defaultReplaySessionLimiter;
    const sessionQuota = sessionLimiter.check(
      sidHash,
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
    now,
  );
  const deviceClass = normalizeDevice(payload.device_class);
  const pathSlug =
    path
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 64) || "home";
  const key = `replays/${dayKey}/${pathSlug}/${now}-${randomHex(6)}.json`;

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
  const clean = redactPath(raw.split(/[?#]/)[0] ?? "/");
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
