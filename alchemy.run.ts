/**
 * One Alchemy Stack for all citata Cloudflare resources.
 *
 *   citata-landing  Astro static site       citata.ai, www.citata.ai (prod)
 *   citata-web      Foldkit Website Worker  app.citata.ai (prod)
 *     └─ /api/*  ── service binding ─▶
 *   citata-api      Effect API Worker       no public route
 *
 * Stage "stage" puts the landing on stage.citata.ai (noindex). Other stages
 * (dev, pr-<n>) get suffixed names and no custom domains.
 *
 * CITATA_DEPLOY=landing deploys only the landing (what CI does today; the app
 * and API are not live yet). CI: .github/workflows/deploy.yml.
 */
import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { fileURLToPath } from "node:url";
import Api from "./backend/src/platform/cloudflare/worker.ts";
import { workerName } from "./backend/src/platform/cloudflare/name.ts";

const observability = {
  enabled: true,
  logs: { enabled: true, invocationLogs: true, headSamplingRate: 1, persist: true },
  traces: { enabled: true, headSamplingRate: 1, persist: true },
};

export const Web = Cloudflare.Website.Foldkit(
  "Web",
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    return {
      name: workerName("citata-web", stage),
      rootDir: "frontend",
      main: "worker/edge.ts",
      env: { API: Api },
      // Static assets answer first; only `/api/*` runs the edge Worker.
      assets: { runWorkerFirst: ["/api/*"] },
      ...(stage === "prod" ? { domain: "app.citata.ai" } : {}),
      compatibility: { date: "2026-10-04" },
      observability,
    };
  }),
);

export const Landing = Cloudflare.Website.StaticSite(
  "Landing",
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const safeStage = stage.replace(/[^a-zA-Z0-9_]/g, "_");
    // AI crawlers and AI referrals (landing/ai-traffic.js). Query: docs/ai-traffic.md.
    const AI_TRAFFIC = yield* Cloudflare.AnalyticsEngine.Dataset("AiTraffic", {
      dataset: "citata_ai_traffic",
    });
    // First-party CRO Layer 1 telemetry (landing/cro.js). Tier 0 enforced (no A/B splits).
    const CRO_EVENTS = yield* Cloudflare.AnalyticsEngine.Dataset("CroEvents", {
      dataset: stage === "prod" ? "citata_cro_events" : `citata_cro_events_${safeStage}`,
    });
    // Unsampled CRO exposure/conversion ledger (schema ready for Tier 1/2; Tier 0 now).
    const CRO_LEDGER = yield* Cloudflare.D1.Database("CroLedger", {
      name: stage === "prod" ? "citata_cro_ledger" : `citata_cro_ledger_${safeStage}`,
      migrations: fileURLToPath(new URL("./landing/migrations", import.meta.url)),
    });
    // Consented friction-only MIT rrweb replays (POST /_r), private, 30-day expiry.
    const CRO_REPLAYS = yield* Cloudflare.R2.Bucket("CroReplays", {
      name: workerName("citata-cro-replays", stage),
      publicAccess: false,
      forceDestroy: stage !== "prod",
      lifecycleRules: [
        {
          id: "expire-cro-replays-30d",
          enabled: true,
          prefix: "replays/",
          deleteObjectsTransition: {
            condition: { type: "Age", maxAge: 60 * 60 * 24 * 30 },
          },
        },
      ],
    });
    // Edge rate-limit bindings for CRO ingestion (shared per POP, zero backing resource).
    const CRO_TELEMETRY_LIMIT = Cloudflare.Workers.RateLimit("CRO_TELEMETRY_LIMIT", {
      namespaceId: 2101,
      simple: { limit: 120, period: 60 },
    });
    const CRO_REPLAY_LIMIT = Cloudflare.Workers.RateLimit("CRO_REPLAY_LIMIT", {
      namespaceId: 2102,
      simple: { limit: 4, period: 60 },
    });
    const domain =
      stage === "prod"
        ? { name: "citata.ai", redirects: ["www.citata.ai"] }
        : stage === "stage"
          ? "stage.citata.ai"
          : undefined;
    return {
      name: workerName("citata-landing", stage),
      cwd: "landing",
      command: "bun run build",
      outdir: "dist",
      dev: { command: "bun run dev" },
      // www redirect, AI-traffic & CRO records, Markdown answers, security and cache headers.
      main: fileURLToPath(new URL("./landing/worker.js", import.meta.url)),
      env: {
        AI_TRAFFIC,
        CRO_EVENTS,
        CRO_LEDGER,
        CRO_REPLAYS,
        CRO_TELEMETRY_LIMIT,
        CRO_REPLAY_LIMIT,
        CITATA_STAGE: stage,
        CRO_TIER: "0",
      },
      assets: {
        htmlHandling: "auto-trailing-slash" as const,
        notFoundHandling: "404-page" as const,
        // Prod: run Worker only on HTML/AI routes, /mechanism/* (?v= immutable cache), and CRO ingestion
        // (/_t, /_r: "/*" covers them; Cloudflare rejects a rule that another rule makes redundant);
        // static assets stay fast at the edge. Non-prod stages keep runWorkerFirst: true so every asset gets X-Robots-Tag: noindex.
        runWorkerFirst:
          stage === "prod"
            ? [
                "/*",
                "!/_astro/*",
                "!/fonts/*",
                "!/img/*",
                "!/og/*",
                "!/cro/*",
                "!/data/*",
                "!/favicon.ico",
                "!/favicon.svg",
                "!/apple-touch-icon.png",
                "!/icon.svg",
                "!/wordmark.svg",
                "!/wordmark-dark.svg",
                "!/wordmark-on-minium.svg",
              ]
            : true,
      },
      ...(process.env.ATTACH_DOMAIN === "1" && domain ? { domain } : {}),
      compatibility: { date: "2026-10-04" },
      observability,
    };
  }),
);

const state = Layer.unwrap(
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie);
    return dev ? Alchemy.localState() : Cloudflare.state();
  }),
);

export default Alchemy.Stack(
  "citata",
  { providers: Cloudflare.providers(), state },
  Effect.gen(function* () {
    const landing = yield* Landing;
    if (process.env.CITATA_DEPLOY === "landing") return { landing: landing.url };
    yield* Api;
    const web = yield* Web;
    return { web: web.url, landing: landing.url };
  }),
);
