import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  CONSENT_COOKIE_NAME,
  CONSENT_HEADER_NAME,
  REPLAY_MAX_BYTES,
  REPLAY_MAX_UNCOMPRESSED_BYTES,
  RRWEB_EVENT_INCREMENTAL,
  RRWEB_SOURCE_INPUT,
  RRWEB_SOURCE_MUTATION,
  TELEMETRY_MAX_BYTES,
  TIER0_POLICY,
  appendVary,
  canStartSplitTest,
  createRateLimiter,
  handleReplay,
  handleTelemetry,
  hasReplayConsent,
  redactPiiText,
  resolveExperimentState,
  sanitizeReplayNode,
} from "./cro.js";

const ORIGIN = "https://citata.ai";
const T_URL = new URL(`${ORIGIN}/_t`);
const R_URL = new URL(`${ORIGIN}/_r`);

function mockDeps(opts: { withD1RateLimit?: boolean } = {}) {
  const aePoints: Array<{ blobs?: string[]; doubles?: number[]; indexes?: string[] }> = [];
  const d1Calls: Array<{ sql: string; args: unknown[] }> = [];
  const r2Puts: Array<{ key: string; body: string; options?: Record<string, unknown> }> = [];
  const d1RateBuckets = new Map<string, { count: number; resetAt: number }>();

  const env = {
    CITATA_STAGE: "prod",
    CRO_TIER: "0",
    CRO_EVENTS: {
      writeDataPoint(p: { blobs?: string[]; doubles?: number[]; indexes?: string[] }) {
        aePoints.push(p);
      },
    },
    CRO_LEDGER: {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() {
                d1Calls.push({ sql, args });
                return { success: true };
              },
              ...(opts.withD1RateLimit
                ? {
                    async first() {
                      d1Calls.push({ sql, args });
                      if (!sql.includes("cro_rate_limits")) return null;
                      const key = String(args[0] ?? "");
                      const resetAt = Number(args[1] ?? 0);
                      const now = Number(args[2] ?? 0);
                      const existing = d1RateBuckets.get(key);
                      if (!existing || existing.resetAt <= now) {
                        const row = { count: 1, resetAt };
                        d1RateBuckets.set(key, row);
                        return { count: row.count, reset_at: row.resetAt };
                      }
                      existing.count += 1;
                      return { count: existing.count, reset_at: existing.resetAt };
                    },
                  }
                : {}),
            };
          },
        };
      },
    },
    CRO_REPLAYS: {
      async put(
        key: string,
        value: string | ArrayBuffer | ReadableStream,
        options?: Record<string, unknown>,
      ) {
        r2Puts.push({ key, body: typeof value === "string" ? value : "", options });
        return { key };
      },
    },
  };

  return { env, aePoints, d1Calls, r2Puts };
}

function makeTelemetryRequest(
  body: unknown,
  overrides: { method?: string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({
    origin: ORIGIN,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "cf-connecting-ip": "203.0.113.10",
    "user-agent": "Mozilla/5.0 Chrome/141 Safari/537.36",
    ...overrides.headers,
  });
  const method = overrides.method ?? "POST";
  return new Request(T_URL, {
    method,
    headers,
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

function makeReplayRequest(
  body: unknown,
  overrides: {
    method?: string;
    headers?: Record<string, string>;
    rawBody?: Uint8Array<ArrayBuffer>;
  } = {},
) {
  const headers = new Headers({
    origin: ORIGIN,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    cookie: `${CONSENT_COOKIE_NAME}=1`,
    [CONSENT_HEADER_NAME]: "1",
    "cf-connecting-ip": "203.0.113.20",
    "user-agent": "Mozilla/5.0 Chrome/141 Safari/537.36",
    ...overrides.headers,
  });
  const method = overrides.method ?? "POST";
  const reqBody =
    method !== "POST"
      ? undefined
      : overrides.rawBody
        ? overrides.rawBody
        : typeof body === "string"
          ? body
          : JSON.stringify(body);
  return new Request(R_URL, {
    method,
    headers,
    body: reqBody,
  });
}

describe("Tier 0 guardrails", () => {
  it("pins all events to tier0/control when CRO_TIER is 0, unset, or 60d/400v gate fails", () => {
    const launchNow = TIER0_POLICY.launchDateUtcMs;
    const after60Days = launchNow + 61 * 86_400_000;

    expect(resolveExperimentState({ CRO_TIER: "0" }, "hero-v2", "b", after60Days)).toMatchObject({
      tier: 0,
      expId: "tier0",
      variant: "control",
      splitAllowed: false,
      blockReason: "tier0_active",
    });

    // Even if CRO_TIER is prematurely set to 1 before 60 days, runtime guardrail still blocks splits.
    expect(
      resolveExperimentState(
        { CRO_TIER: "1", CRO_MONTHLY_VISITS: "1000" },
        "hero-v2",
        "b",
        launchNow + 30 * 86_400_000,
      ),
    ).toMatchObject({
      tier: 0,
      expId: "tier0",
      variant: "control",
      splitAllowed: false,
      blockReason: "min_60_days_not_met",
    });

    // Even after 60 days, <400 monthly visits blocks splits.
    expect(
      resolveExperimentState(
        { CRO_TIER: "1", CRO_MONTHLY_VISITS: "250" },
        "hero-v2",
        "b",
        after60Days,
      ),
    ).toMatchObject({
      tier: 0,
      expId: "tier0",
      variant: "control",
      splitAllowed: false,
      blockReason: "min_400_monthly_visits_not_met",
    });

    // Only when tier >= 1 AND >= 60 days AND >= 400 monthly visits is splitting unlocked.
    expect(
      resolveExperimentState(
        { CRO_TIER: "1", CRO_MONTHLY_VISITS: "450" },
        "hero-v2",
        "b",
        after60Days,
      ),
    ).toMatchObject({
      tier: 1,
      expId: "hero-v2",
      variant: "b",
      splitAllowed: true,
      blockReason: "ok",
    });
  });

  it("blocks split tests for the first 60 days or under 400 monthly visits", () => {
    expect(canStartSplitTest({ tier: 0, monthlyVisits: 1000, daysSinceLaunch: 90 })).toEqual({
      allowed: false,
      reason: "tier0_active",
    });
    expect(canStartSplitTest({ tier: 1, monthlyVisits: 600, daysSinceLaunch: 45 })).toEqual({
      allowed: false,
      reason: "min_60_days_not_met",
    });
    expect(canStartSplitTest({ tier: 1, monthlyVisits: 399, daysSinceLaunch: 61 })).toEqual({
      allowed: false,
      reason: "min_400_monthly_visits_not_met",
    });
    expect(canStartSplitTest({ tier: 1, monthlyVisits: 400, daysSinceLaunch: 60 })).toEqual({
      allowed: true,
      reason: "ok",
    });
  });

  it("ships taste.toml, log.toml, and D1 migration aligned with Tier 0 and shared rate limits", () => {
    const taste = readFileSync(new URL("../docs/cro/taste.toml", import.meta.url), "utf8");
    const log = readFileSync(new URL("../docs/cro/log.toml", import.meta.url), "utf8");
    const migration = readFileSync(
      new URL("./migrations/0001_cro_ledger.sql", import.meta.url),
      "utf8",
    );
    expect(taste).toContain("active_tier = 0");
    expect(taste).toContain("allow_ab_splits = false");
    expect(taste).toContain("min_days_before_split = 60");
    expect(taste).toContain("min_monthly_visits_for_split = 400");
    expect(log).toContain("tier = 0");
    expect(log).toContain("active_splits = 0");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS exposures");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS conversions");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS cro_rate_limits");
  });
});

describe("appendVary", () => {
  it("sets and preserves Vary tokens without duplicating Accept", () => {
    const h = new Headers();
    appendVary(h, "Accept");
    expect(h.get("vary")).toBe("Accept");
    appendVary(h, "Accept");
    expect(h.get("vary")).toBe("Accept");
    const existing = new Headers({ Vary: "Accept-Encoding" });
    appendVary(existing, "Accept");
    expect(existing.get("vary")).toBe("Accept-Encoding, Accept");
    const lower = new Headers({ vary: "accept, accept-encoding" });
    appendVary(lower, "Accept");
    expect(lower.get("vary")).toBe("accept, accept-encoding");
  });
});

describe("POST /_t (CRO Layer 1 telemetry)", () => {
  it("rejects non-POST, missing/foreign Origin, cross-site Sec-Fetch-Site, and emits no wildcard CORS", async () => {
    const { env } = mockDeps();

    const getRes = await handleTelemetry(
      makeTelemetryRequest(null, { method: "GET" }),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: createRateLimiter() },
    );
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get("allow")).toBe("POST");
    expect(getRes.headers.get("access-control-allow-origin")).toBeNull();

    const noOrigin = new Request(T_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ events: [{ t: "pv" }] }),
    });
    const noOriginRes = await handleTelemetry(noOrigin, T_URL, env, undefined, {
      telemetryLimiter: createRateLimiter(),
    });
    expect(noOriginRes.status).toBe(403);

    const evilOriginRes = await handleTelemetry(
      makeTelemetryRequest(
        { events: [{ t: "pv" }] },
        { headers: { origin: "https://evil.example" } },
      ),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: createRateLimiter() },
    );
    expect(evilOriginRes.status).toBe(403);

    const crossSiteRes = await handleTelemetry(
      makeTelemetryRequest(
        { events: [{ t: "pv" }] },
        { headers: { "sec-fetch-site": "cross-site" } },
      ),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: createRateLimiter() },
    );
    expect(crossSiteRes.status).toBe(403);
  });

  it("enforces 16 KB payload cap, native Cloudflare RateLimit binding, and fallback rate limits", async () => {
    const { env } = mockDeps();
    const oversized = "x".repeat(TELEMETRY_MAX_BYTES + 1);
    const bigRes = await handleTelemetry(makeTelemetryRequest(oversized), T_URL, env, undefined, {
      telemetryLimiter: createRateLimiter(),
    });
    expect(bigRes.status).toBe(413);

    // Native CF RateLimit binding rejection
    const cfBlocked = await handleTelemetry(
      makeTelemetryRequest({ path: "/", sid: "s1", events: [{ t: "pv" }] }),
      T_URL,
      { ...env, CRO_TELEMETRY_LIMIT: { limit: async () => ({ success: false }) } },
    );
    expect(cfBlocked.status).toBe(429);

    // Fallback in-memory limiter
    const limiter = createRateLimiter();
    const now = 1_700_000_000_000;
    for (let i = 0; i < 120; i += 1) {
      const res = await handleTelemetry(
        makeTelemetryRequest({ path: "/", sid: "s1", events: [{ t: "pv" }] }),
        T_URL,
        env,
        undefined,
        { telemetryLimiter: limiter, now },
      );
      expect(res.status).toBe(204);
    }
    const blocked = await handleTelemetry(
      makeTelemetryRequest({ path: "/", sid: "s1", events: [{ t: "pv" }] }),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: limiter, now },
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("writes Analytics Engine points and D1 ledger rows with AI attribution and Tier 0 pinning", async () => {
    const { env, aePoints, d1Calls } = mockDeps();
    const res = await handleTelemetry(
      makeTelemetryRequest({
        sid: "session-abc-123",
        path: "/property-management?token=secret",
        ref: "https://chatgpt.com/c/12345",
        vw: 1440,
        doc_h: 4200,
        device_class: "desktop",
        exp_id: "forged-ab-test",
        variant: "variant-b",
        events: [
          { t: "pv" },
          {
            t: "cta_click",
            sel: "cta-pm-hero-audit",
            goal: "cta-pm-hero-audit",
            x_pct: 0.31,
            y_px: 480,
            y_pct: 0.114,
          },
          { t: "rage", sel: "home-pricing", x_pct: 0.5, y_px: 1200, y_pct: 0.28, is_rage: 1 },
          { t: "dead", sel: "img", x_pct: 0.7, y_px: 900, y_pct: 0.21, is_dead: 1 },
          { t: "scroll", scroll_pct: 75 },
          { t: "cwv", cwv: "LCP", val: 1120 },
        ],
      }),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: createRateLimiter(), now: Date.UTC(2026, 11, 31, 12, 0, 0) },
    );

    expect(res.status).toBe(204);
    expect(aePoints).toHaveLength(6);

    const ctaPoint = aePoints[1];
    expect(ctaPoint?.indexes).toEqual(["citata:control:cta_click"]);
    expect(ctaPoint?.blobs).toEqual([
      "citata.ai",
      "cta_click",
      "/property-management",
      "control",
      "desktop",
      "cta-pm-hero-audit",
      "chatgpt.com",
      "chatgpt",
      "referer",
      "",
      "tier0",
      "",
    ]);
    expect(ctaPoint?.doubles).toEqual([1, 0.31, 480, 0.114, 1440, 4200, 0, 0, 0, 0]);

    expect(aePoints[2]?.doubles?.[7]).toBe(1);
    expect(aePoints[3]?.doubles?.[8]).toBe(1);
    expect(aePoints[4]?.doubles?.[6]).toBe(75);
    expect(aePoints[5]?.blobs?.[11]).toBe("LCP");
    expect(aePoints[5]?.doubles?.[9]).toBe(1120);

    expect(d1Calls).toHaveLength(2);
    expect(d1Calls[0]?.sql).toContain("INSERT OR IGNORE INTO exposures");
    expect(d1Calls[0]?.args[0]).toBe("tier0");
    expect(d1Calls[0]?.args[1]).toBe("control");
    expect(d1Calls[0]?.args[2]).not.toBe("session-abc-123");
    expect(d1Calls[0]?.args[5]).toBe("chatgpt");
    expect(d1Calls[1]?.sql).toContain("INSERT OR IGNORE INTO conversions");
    expect(d1Calls[1]?.args[3]).toBe("cta-pm-hero-audit");
    expect(d1Calls[1]?.args[6]).toBe("chatgpt");
  });

  it("drops AI bot traffic silently without writing to AE or D1", async () => {
    const { env, aePoints, d1Calls } = mockDeps();
    const res = await handleTelemetry(
      makeTelemetryRequest(
        { sid: "bot1", path: "/", events: [{ t: "pv" }] },
        { headers: { "user-agent": "GPTBot/1.2" } },
      ),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: createRateLimiter() },
    );
    expect(res.status).toBe(204);
    expect(aePoints).toHaveLength(0);
    expect(d1Calls).toHaveLength(0);
  });
});

describe("POST /_r (consented friction-only rrweb replay)", () => {
  const validReplayPayload = {
    sid: "replay-sess-1",
    path: "/guides",
    reason: "rage_click",
    ref: "https://www.perplexity.ai/search?q=pm",
    vw: 390,
    doc_h: 9200,
    device_class: "mobile",
    meta: { maskAllInputs: true, rrweb: true },
    events: [
      { type: 4, data: { href: "https://citata.ai/guides?email=owner@example.com" }, timestamp: 1 },
      {
        type: 2,
        data: {
          node: {
            tagName: "input",
            attributes: {
              type: "email",
              value: "owner@example.com",
              href: "https://chatgpt.com/?q=secret+city+Chicago",
            },
          },
          text: "Email owner@example.com or call 312-555-0199 or SSN 123-45-6789 card 4111-1111-1111-1111",
        },
        timestamp: 2,
      },
      {
        type: RRWEB_EVENT_INCREMENTAL,
        data: { source: RRWEB_SOURCE_INPUT, text: "typed-secret-value" },
        timestamp: 3,
      },
      {
        // Real rrweb 2.4.2 IncrementalSource.Mutation = 0
        type: RRWEB_EVENT_INCREMENTAL,
        data: {
          source: RRWEB_SOURCE_MUTATION,
          attributes: [
            {
              id: 9,
              attributes: {
                value: "mutated-secret",
                href: "https://chatgpt.com/?q=my+private+query",
              },
            },
          ],
        },
        timestamp: 4,
      },
    ],
  };

  it("matches rrweb@2.4.2 IncrementalSource constants (Mutation=0, Input=5)", () => {
    expect(RRWEB_EVENT_INCREMENTAL).toBe(3);
    expect(RRWEB_SOURCE_MUTATION).toBe(0);
    expect(RRWEB_SOURCE_INPUT).toBe(5);
  });

  it("strictly requires both citata_cro_consent=1 cookie and X-CRO-Consent: 1 header", async () => {
    const { env, r2Puts } = mockDeps();

    const noCookie = await handleReplay(
      makeReplayRequest(validReplayPayload, { headers: { cookie: "" } }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(noCookie.status).toBe(403);

    const declined = await handleReplay(
      makeReplayRequest(validReplayPayload, {
        headers: { cookie: `${CONSENT_COOKIE_NAME}=0` },
      }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(declined.status).toBe(403);

    const noHeader = await handleReplay(
      makeReplayRequest(validReplayPayload, {
        headers: { [CONSENT_HEADER_NAME]: "" },
      }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(noHeader.status).toBe(403);
    expect(r2Puts).toHaveLength(0);
    expect(hasReplayConsent(makeReplayRequest(validReplayPayload))).toBe(true);
  });

  it("rejects non-friction uploads, unmasked inputs, bots, oversized wire & gzip-bomb payloads", async () => {
    const { env, r2Puts } = mockDeps();

    const noFriction = await handleReplay(
      makeReplayRequest({ ...validReplayPayload, reason: "routine_pageview" }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(noFriction.status).toBe(400);

    const unmasked = await handleReplay(
      makeReplayRequest({ ...validReplayPayload, meta: { maskAllInputs: false } }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(unmasked.status).toBe(400);

    const botRes = await handleReplay(
      makeReplayRequest(validReplayPayload, { headers: { "user-agent": "ClaudeBot/1.0" } }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(botRes.status).toBe(403);

    const tooBig = await handleReplay(
      makeReplayRequest("a".repeat(REPLAY_MAX_BYTES + 1)),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(tooBig.status).toBe(413);

    // Gzip bomb: tiny compressed payload (< 5 KB) that inflates past 2 MiB ceiling
    const bomb = gzipSync(Buffer.from("x".repeat(REPLAY_MAX_UNCOMPRESSED_BYTES + 1024)));
    expect(bomb.byteLength).toBeLessThan(REPLAY_MAX_BYTES);
    const bombRes = await handleReplay(
      makeReplayRequest(null, {
        rawBody: Uint8Array.from(bomb),
        headers: { "content-encoding": "gzip" },
      }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(bombRes.status).toBe(413);
    expect(r2Puts).toHaveLength(0);
  });

  it("accepts gzip-compressed replays, masks Mutation=0 & Input=5, scrubs URL attrs & PII", async () => {
    const { env, r2Puts } = mockDeps();
    const now = Date.UTC(2026, 11, 31, 12, 30, 0);
    const gz = gzipSync(Buffer.from(JSON.stringify(validReplayPayload)));
    const res = await handleReplay(
      makeReplayRequest(null, {
        rawBody: Uint8Array.from(gz),
        headers: { "content-encoding": "gzip" },
      }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter(), now },
    );

    expect(res.status).toBe(202);
    expect(r2Puts).toHaveLength(1);
    const stored = r2Puts[0];
    expect(stored?.key).toMatch(/^replays\/2026-12-31\/guides\/\d+-[0-9a-f]{12}\.json$/);
    expect(stored?.body).not.toContain("owner@example.com");
    expect(stored?.body).not.toContain("312-555-0199");
    expect(stored?.body).not.toContain("123-45-6789");
    expect(stored?.body).not.toContain("4111-1111-1111-1111");
    expect(stored?.body).not.toContain("typed-secret-value");
    expect(stored?.body).not.toContain("mutated-secret");
    expect(stored?.body).not.toContain("my+private+query");
    expect(stored?.body).not.toContain("secret+city+Chicago");
    expect(stored?.body).toContain("[redacted-email]");
    expect(stored?.body).toContain("[redacted-phone]");
    expect(stored?.body).toContain("[redacted-ssn]");
    expect(stored?.body).toContain("[redacted-card]");

    const doc = JSON.parse(stored?.body ?? "{}") as {
      aiSource: string;
      variant: string;
      expId: string;
      events: Array<{ data: Record<string, unknown> }>;
    };
    expect(doc.aiSource).toBe("perplexity");
    expect(doc.variant).toBe("control");
    expect(doc.expId).toBe("tier0");
    expect(doc.events[0]?.data.href).toBe("https://citata.ai/guides");
  });

  it("enforces shared atomic D1 IP + session rate limits across requests", async () => {
    const { env } = mockDeps({ withD1RateLimit: true });
    const now = 1_700_000_000_000;

    // Max 2 uploads per session in D1 (even with brand new isolate limiters)
    for (let i = 0; i < 2; i += 1) {
      const res = await handleReplay(makeReplayRequest(validReplayPayload), R_URL, env, undefined, {
        ipLimiter: createRateLimiter(),
        sessionLimiter: createRateLimiter(),
        now,
      });
      expect(res.status).toBe(202);
    }
    const thirdSameSession = await handleReplay(
      makeReplayRequest(validReplayPayload),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter(), now },
    );
    expect(thirdSameSession.status).toBe(429);

    // Fresh D1 env: 4 distinct sessions succeed, 5th hits atomic D1 IP cap
    const { env: env2 } = mockDeps({ withD1RateLimit: true });
    for (let i = 0; i < 4; i += 1) {
      const res = await handleReplay(
        makeReplayRequest({ ...validReplayPayload, sid: `other-${i}` }),
        R_URL,
        env2,
        undefined,
        { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter(), now },
      );
      expect(res.status).toBe(202);
    }
    const fifthSameIp = await handleReplay(
      makeReplayRequest({ ...validReplayPayload, sid: "other-4" }),
      R_URL,
      env2,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter(), now },
    );
    expect(fifthSameIp.status).toBe(429);
    expect(Number(fifthSameIp.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("scrubs PII helper cleanly, including E.164 phones and malformed percent-encoded paths", () => {
    expect(redactPiiText("Contact jane.doe@corp.io at (312) 555-0199 or +13125550199")).toBe(
      "Contact [redacted-email] at [redacted-phone] or [redacted-phone]",
    );
    expect(sanitizeReplayNode({ href: "https://citata.ai/about?email=a@b.com#top" })).toEqual({
      href: "https://citata.ai/about",
    });
    expect(
      sanitizeReplayNode({ href: "https://citata.ai/support/test%40example.com/%?x=1" }),
    ).toEqual({
      href: "https://citata.ai/support/[redacted-email]/%",
    });
    expect(sanitizeReplayNode({ href: "https://citata.ai/%FF%2B13125550199" })).toEqual({
      href: "https://citata.ai/\uFFFD[redacted-phone]",
    });
  });

  it("redacts PII in path across AE, D1, and R2 and fails closed (503) when D1 rate limit errors or returns null", async () => {
    const { env, aePoints, d1Calls, r2Puts } = mockDeps();
    const tRes = await handleTelemetry(
      makeTelemetryRequest({
        sid: "pii-path-1",
        path: "/support/test%40example.com/%/+13125550199",
        events: [{ t: "pv" }],
      }),
      T_URL,
      env,
      undefined,
      { telemetryLimiter: createRateLimiter() },
    );
    expect(tRes.status).toBe(204);
    expect(aePoints[0]?.blobs?.[2]).toBe("/support/[redacted-email]/%/[redacted-phone]");
    expect(d1Calls[0]?.args[3]).toBe("/support/[redacted-email]/%/[redacted-phone]");

    const rRes = await handleReplay(
      makeReplayRequest({
        ...validReplayPayload,
        path: "/support/test@example.com/+13125550199",
      }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(rRes.status).toBe(202);
    expect(r2Puts[0]?.key).not.toContain("test@example.com");
    expect(r2Puts[0]?.key).not.toContain("13125550199");
    expect(r2Puts[0]?.body).not.toContain("test@example.com");
    expect(r2Puts[0]?.body).not.toContain("+13125550199");
    expect(r2Puts[0]?.body).toContain("/support/[redacted-email]/[redacted-phone]");

    // D1 bound and returning null/malformed row -> fail closed with 503
    const nullRowD1Env = {
      ...env,
      CRO_LEDGER: {
        prepare() {
          return {
            bind() {
              return {
                async run() {
                  return { success: true };
                },
                async first() {
                  return null;
                },
              };
            },
          };
        },
      },
    };
    const nullRes = await handleReplay(
      makeReplayRequest(validReplayPayload),
      R_URL,
      nullRowD1Env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(nullRes.status).toBe(503);

    // D1 bound and throwing -> fail closed with 503 instead of bypassing global rate limits
    const brokenD1Env = {
      ...env,
      CRO_LEDGER: {
        prepare() {
          return {
            bind() {
              return {
                async run() {
                  throw new Error("D1 unavailable");
                },
                async first() {
                  throw new Error("D1 unavailable");
                },
              };
            },
          };
        },
      },
    };
    const errRes = await handleReplay(
      makeReplayRequest(validReplayPayload),
      R_URL,
      brokenD1Env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(errRes.status).toBe(503);
  });
});
