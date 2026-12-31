/**
 * Consented friction-only MIT rrweb recorder.
 * Lazy-loaded ONLY after explicit user opt-in (citata_cro_consent=1).
 *
 * Guarantees:
 * - Single start/stop controller: stops, wipes buffer, cancels pending captures, and aborts
 *   any in-flight /_r upload via AbortController immediately on revoke (including cross-tab),
 *   and cleanly restarts if consent is granted again in the same tab.
 * - Re-verifies consent after async gzip compression before invoking fetch().
 * - Defers snapshot capture by 80ms on friction so rrweb captures the triggering click, and
 *   keeps a Meta (4) + FullSnapshot (2) with prior interactions even right after a 30s checkout.
 * - Uses slimDOMOptions + inlineImages:false + inlineStylesheet:false + gzip compression
 *   so large pages like /guides fit cleanly inside the 256 KB wire cap (and never uses keepalive
 *   which Chromium rejects above 64 KiB).
 */
import { record } from "@rrweb/record";

interface FrictionDetail {
  reason?: string;
  path?: string;
  sid?: string;
  ref?: string;
  utm?: string;
}

interface ConsentDetail {
  consent?: string;
}

interface RrwebEventLike {
  type?: number;
}

const MAX_UPLOADS_PER_SESSION = 2;
const MAX_WIRE_BYTES = 240 * 1024;
const MAX_UNCOMPRESSED_BYTES = 1900 * 1024;
const MAX_EVENTS_PER_UPLOAD = 450;
const TRIGGER_SETTLE_MS = 80;

const encoder = new TextEncoder();

const hasConsent = (): boolean => {
  const m = /(?:^|;\s*)citata_cro_consent=([01])(?:;|$)/.exec(document.cookie);
  return m?.[1] === "1";
};

const redactPii = (text: string): string =>
  text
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

/**
 * Keep Meta (type 4) + FullSnapshot (type 2) plus incremental events.
 * Prefers the newest FullSnapshot that has incremental interactions after it; if a 30s checkout
 * just happened with no new incrementals yet, falls back to the earlier FullSnapshot in the
 * 2-segment window so preceding friction interactions are preserved.
 */
const compactEvents = (
  events: RrwebEventLike[],
  maxEvents: number,
  preferWithTail = true,
): RrwebEventLike[] => {
  if (events.length === 0) return [];
  const snapshots: number[] = [];
  for (let i = 0; i < events.length; i += 1) {
    if (events[i]?.type === 2) snapshots.push(i);
  }
  if (snapshots.length === 0) return [];

  let snapshotIdx = snapshots[snapshots.length - 1] ?? 0;
  if (preferWithTail) {
    for (let s = snapshots.length - 1; s >= 0; s -= 1) {
      const idx = snapshots[s] ?? 0;
      const hasIncremental = events.slice(idx + 1).some((ev) => ev.type === 3);
      if (hasIncremental) {
        snapshotIdx = idx;
        break;
      }
    }
  }

  const startIdx =
    snapshotIdx > 0 && events[snapshotIdx - 1]?.type === 4 ? snapshotIdx - 1 : snapshotIdx;
  const header = events.slice(startIdx, snapshotIdx + 1);
  const tail = events.slice(snapshotIdx + 1);
  const budget = Math.max(0, maxEvents - header.length);
  return [...header, ...(budget > 0 ? tail.slice(-budget) : [])];
};

const gzipBytes = async (raw: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> => {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
};

// Rolling 2-segment buffer (~30-60s max in RAM), managed by one start/stop controller.
let segments: Array<Array<RrwebEventLike>> = [];
let stopRecording: (() => void) | undefined;
let active = false;
let uploads = 0;
let lastUploadAt = 0;
const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
const inFlight = new Set<AbortController>();

const onFriction = (event: Event) => {
  if (!active || !hasConsent() || uploads >= MAX_UPLOADS_PER_SESSION) return;
  const now = Date.now();
  if (now - lastUploadAt < 10_000) return;

  const detail =
    event instanceof CustomEvent ? (event.detail as FrictionDetail | undefined) : undefined;
  const reason = detail?.reason;
  if (reason !== "rage_click" && reason !== "dead_click" && reason !== "js_error") return;

  uploads += 1;
  lastUploadAt = now;

  // Defer 80ms so rrweb's bubble-phase listener captures the triggering click before snapshotting.
  const timer = setTimeout(() => {
    pendingTimers.delete(timer);
    if (!active || !hasConsent()) return;

    const candidateEvents = compactEvents(segments.flat(), MAX_EVENTS_PER_UPLOAD, true);
    if (candidateEvents.length === 0) return;

    const cro = window.__citataCro;
    const basePayload = {
      sid: detail?.sid || cro?.sid || "",
      path: detail?.path || location.pathname,
      reason,
      ref: detail?.ref || cro?.ref || "",
      utm_source: detail?.utm || cro?.utm || "",
      vw: innerWidth,
      doc_h: Math.max(document.documentElement.scrollHeight, innerHeight),
      device_class: innerWidth < 768 ? "mobile" : innerWidth < 1024 ? "tablet" : "desktop",
      meta: { maskAllInputs: true, rrweb: true },
    };

    const controller = new AbortController();
    inFlight.add(controller);

    void (async () => {
      try {
        const latestOnly = compactEvents(
          segments[segments.length - 1] ?? [],
          MAX_EVENTS_PER_UPLOAD,
          false,
        );
        const snapshotOnly = compactEvents(latestOnly, 2, false);
        const attempts = [candidateEvents, latestOnly, snapshotOnly];

        for (const evs of attempts) {
          if (!active || !hasConsent() || controller.signal.aborted) return;
          if (evs.length === 0) continue;

          const rawBytes = new Uint8Array(
            encoder.encode(JSON.stringify({ ...basePayload, events: evs })),
          );
          if (rawBytes.byteLength > MAX_UNCOMPRESSED_BYTES) continue;

          const compressed = await gzipBytes(rawBytes);
          // Re-verify consent AFTER async gzip before transmitting any bytes.
          if (!active || !hasConsent() || controller.signal.aborted) return;

          const wireBody: Uint8Array<ArrayBuffer> = compressed ?? rawBytes;
          if (wireBody.byteLength > MAX_WIRE_BYTES) continue;

          const headers: Record<string, string> = {
            "Content-Type": "application/json",
            "X-CRO-Consent": "1",
          };
          if (compressed) headers["Content-Encoding"] = "gzip";

          // Do NOT set keepalive: Chromium rejects keepalive bodies above 64 KiB.
          await fetch("/_r", {
            method: "POST",
            credentials: "same-origin",
            headers,
            body: wireBody,
            signal: controller.signal,
          }).catch(() => {});
          return;
        }
      } finally {
        inFlight.delete(controller);
      }
    })();
  }, TRIGGER_SETTLE_MS);
  pendingTimers.add(timer);
};

const start = () => {
  if (active || !hasConsent()) return;
  active = true;
  segments = [[]];
  stopRecording = record({
    emit(event, isCheckout) {
      if (!active) return;
      const ev = event as RrwebEventLike;
      // rrweb@2.4.2 fires isCheckout=true on both Meta (4) and FullSnapshot (2);
      // open a new rolling segment once per checkout on Meta (4) only.
      if (isCheckout && ev.type === 4) {
        const cur = segments[segments.length - 1];
        if (cur && cur.length > 0) {
          segments.push([]);
          if (segments.length > 2) segments.shift();
        }
      }
      const current = segments[segments.length - 1];
      if (!current) return;
      current.push(ev);
      if (current.length > MAX_EVENTS_PER_UPLOAD) {
        segments[segments.length - 1] = compactEvents(current, MAX_EVENTS_PER_UPLOAD, false);
      }
    },
    checkoutEveryNms: 30_000,
    maskAllInputs: true,
    blockClass: "cro-block",
    ignoreClass: "cro-ignore",
    maskTextClass: "cro-mask",
    maskTextFn: redactPii,
    inlineImages: false,
    inlineStylesheet: false,
    slimDOMOptions: {
      script: true,
      comment: true,
      headFavicon: true,
      headWhitespace: true,
      headMetaDescKeywords: true,
      headMetaSocial: true,
      headMetaRobots: true,
      headMetaHttpEquiv: true,
      headMetaAuthorship: true,
      headMetaVerification: true,
    },
    sampling: {
      mousemove: false,
      mouseInteraction: {
        MouseUp: false,
        MouseDown: false,
        Click: true,
        ContextMenu: false,
        DblClick: true,
        Focus: true,
        Blur: true,
        TouchStart: true,
        TouchEnd: false,
      },
      scroll: 250,
      input: "last",
    },
  });
  addEventListener("cro:friction", onFriction);
};

const stop = () => {
  if (!active) return;
  active = false;
  for (const t of pendingTimers) clearTimeout(t);
  pendingTimers.clear();
  for (const ac of inFlight) ac.abort();
  inFlight.clear();
  stopRecording?.();
  stopRecording = undefined;
  segments = [];
  removeEventListener("cro:friction", onFriction);
};

const syncReplay = (explicit?: string) => {
  const consented = explicit !== undefined ? explicit === "1" : hasConsent();
  if (consented) start();
  else stop();
};

addEventListener("citata:consent-change", (event) => {
  const consent =
    event instanceof CustomEvent ? (event.detail as ConsentDetail | undefined)?.consent : undefined;
  syncReplay(consent);
});

syncReplay();
