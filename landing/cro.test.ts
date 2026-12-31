import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONSENT_COOKIE_NAME,
  CONSENT_HEADER_NAME,
  REPLAY_MAX_BYTES,
  TELEMETRY_MAX_BYTES,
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

function mockDeps() {
  const aePoints: Array<{ blobs?: string[]; doubles?: number[]; indexes?: string[] }> = [];
  const d1Calls: Array<{ sql: string; args: unknown[] }> = [];
  const r2Puts: Array<{ key: string; body: string; options?: Record<string, unknown> }> = [];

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
  overrides: { method?: string; headers?: Record<string, string> } = {},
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
  return new Request(R_URL, {
    method,
    headers,
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

describe("Tier 0 guardrails", () => {
  it("pins all events to tier0/control when CRO_TIER is 0 or unset", () => {
    expect(resolveExperimentState({ CRO_TIER: "0" }, "hero-v2", "b")).toEqual({
      tier: 0,
      expId: "tier0",
      variant: "control",
      splitAllowed: false,
    });
    expect(resolveExperimentState({}, "hero-v2", "b")).toEqual({
      tier: 0,
      expId: "tier0",
      variant: "control",
      splitAllowed: false,
    });
    expect(resolveExperimentState({ CRO_TIER: "invalid" }, "hero-v2", "b")).toEqual({
      tier: 0,
      expId: "tier0",
      variant: "control",
      splitAllowed: false,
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

  it("ships taste.toml, log.toml, and D1 migration aligned with Tier 0", () => {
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

  it("enforces 16 KB payload cap and rate limits", async () => {
    const { env } = mockDeps();
    const oversized = "x".repeat(TELEMETRY_MAX_BYTES + 1);
    const bigRes = await handleTelemetry(makeTelemetryRequest(oversized), T_URL, env, undefined, {
      telemetryLimiter: createRateLimiter(),
    });
    expect(bigRes.status).toBe(413);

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

    // Every point is pinned to Tier 0 (control / tier0) and linked to ChatGPT referral.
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

    const ragePoint = aePoints[2];
    expect(ragePoint?.doubles?.[7]).toBe(1);
    const deadPoint = aePoints[3];
    expect(deadPoint?.doubles?.[8]).toBe(1);
    const scrollPoint = aePoints[4];
    expect(scrollPoint?.doubles?.[6]).toBe(75);
    const cwvPoint = aePoints[5];
    expect(cwvPoint?.blobs?.[11]).toBe("LCP");
    expect(cwvPoint?.doubles?.[9]).toBe(1120);

    // D1 ledger gets 1 exposure (pv) and 1 conversion (cta_click), both hashed & attributed.
    expect(d1Calls).toHaveLength(2);
    expect(d1Calls[0]?.sql).toContain("INSERT OR IGNORE INTO exposures");
    expect(d1Calls[0]?.args[0]).toBe("tier0");
    expect(d1Calls[0]?.args[1]).toBe("control");
    expect(d1Calls[0]?.args[2]).not.toBe("session-abc-123"); // daily-hashed, never raw sid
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
            attributes: { type: "email", value: "owner@example.com" },
          },
          text: "Email owner@example.com or call 312-555-0199 or SSN 123-45-6789 card 4111-1111-1111-1111",
        },
        timestamp: 2,
      },
      { type: 3, data: { source: 5, text: "typed-secret-value" }, timestamp: 3 },
      {
        type: 3,
        data: { source: 2, attributes: [{ id: 9, attributes: { value: "mutated-secret" } }] },
        timestamp: 4,
      },
    ],
  };

  it("strictly requires both citata_cro_consent=1 cookie and X-CRO-Consent: 1 header", async () => {
    const { env, r2Puts } = mockDeps();

    // Missing cookie
    const noCookie = await handleReplay(
      makeReplayRequest(validReplayPayload, { headers: { cookie: "" } }),
      R_URL,
      env,
      undefined,
      { ipLimiter: createRateLimiter(), sessionLimiter: createRateLimiter() },
    );
    expect(noCookie.status).toBe(403);

    // Declined cookie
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

    // Cookie present, header missing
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

  it("rejects non-friction uploads, unmasked inputs, bots, and oversized payloads", async () => {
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
    expect(r2Puts).toHaveLength(0);
  });

  it("redacts PII, masks inputs, strips URL queries, and stores under replays/ prefix", async () => {
    const { env, r2Puts } = mockDeps();
    const now = Date.UTC(2026, 11, 31, 12, 30, 0);
    const res = await handleReplay(makeReplayRequest(validReplayPayload), R_URL, env, undefined, {
      ipLimiter: createRateLimiter(),
      sessionLimiter: createRateLimiter(),
      now,
    });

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

  it("enforces per-session and per-IP rate limits on /_r", async () => {
    const { env } = mockDeps();
    const ipLimiter = createRateLimiter();
    const sessionLimiter = createRateLimiter();
    const now = 1_700_000_000_000;

    // Max 2 uploads per session
    for (let i = 0; i < 2; i += 1) {
      const res = await handleReplay(makeReplayRequest(validReplayPayload), R_URL, env, undefined, {
        ipLimiter,
        sessionLimiter,
        now,
      });
      expect(res.status).toBe(202);
    }
    const thirdSameSession = await handleReplay(
      makeReplayRequest(validReplayPayload),
      R_URL,
      env,
      undefined,
      { ipLimiter, sessionLimiter, now },
    );
    expect(thirdSameSession.status).toBe(429);

    // Fresh IP limiter: 4 distinct sessions succeed, 5th from the same IP hits the 4-per-10min IP cap
    const freshIpLimiter = createRateLimiter();
    const freshSessionLimiter = createRateLimiter();
    for (let i = 0; i < 4; i += 1) {
      const res = await handleReplay(
        makeReplayRequest({ ...validReplayPayload, sid: `other-${i}` }),
        R_URL,
        env,
        undefined,
        { ipLimiter: freshIpLimiter, sessionLimiter: freshSessionLimiter, now },
      );
      expect(res.status).toBe(202);
    }
    const fifthSameIp = await handleReplay(
      makeReplayRequest({ ...validReplayPayload, sid: "other-4" }),
      R_URL,
      env,
      undefined,
      { ipLimiter: freshIpLimiter, sessionLimiter: freshSessionLimiter, now },
    );
    expect(fifthSameIp.status).toBe(429);
    expect(Number(fifthSameIp.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("scrubs PII helper cleanly", () => {
    expect(redactPiiText("Contact jane.doe@corp.io at (312) 555-0199")).toBe(
      "Contact [redacted-email] at [redacted-phone]",
    );
    expect(sanitizeReplayNode({ href: "https://citata.ai/about?email=a@b.com#top" })).toEqual({
      href: "https://citata.ai/about",
    });
  });
});
