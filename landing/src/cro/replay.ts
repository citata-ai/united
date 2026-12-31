/**
 * Consented friction-only MIT rrweb recorder.
 * Lazy-loaded ONLY after explicit user opt-in (citata_cro_consent=1).
 *
 * Guarantees:
 * - Single start/stop controller: stops + wipes buffer immediately on revoke (including cross-tab)
 *   and cleanly restarts if consent is granted again in the same tab.
 * - Preserves Meta (type 4) + FullSnapshot (type 2) so uploaded replays are always playable.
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
    .replace(
      /(?<!\w)(?:\+?\d{1,3}[\s.-])?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}(?!\w)/g,
      "[redacted-phone]",
    );

/** Keep Meta (type 4) + FullSnapshot (type 2) prefix, plus the newest incremental tail. */
const compactEvents = (events: RrwebEventLike[], maxEvents: number): RrwebEventLike[] => {
  if (events.length === 0) return [];
  let snapshotIdx = -1;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i]?.type === 2) {
      snapshotIdx = i;
      break;
    }
  }
  if (snapshotIdx === -1) return [];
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

const onFriction = (event: Event) => {
  if (!active || !hasConsent() || uploads >= MAX_UPLOADS_PER_SESSION) return;
  const now = Date.now();
  if (now - lastUploadAt < 10_000) return;

  const detail =
    event instanceof CustomEvent ? (event.detail as FrictionDetail | undefined) : undefined;
  const reason = detail?.reason;
  if (reason !== "rage_click" && reason !== "dead_click" && reason !== "js_error") return;

  const candidateEvents = compactEvents(segments.flat(), MAX_EVENTS_PER_UPLOAD);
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

  uploads += 1;
  lastUploadAt = now;

  void (async () => {
    const latestOnly = compactEvents(segments[segments.length - 1] ?? [], MAX_EVENTS_PER_UPLOAD);
    const snapshotOnly = compactEvents(latestOnly, 2);
    const attempts = [candidateEvents, latestOnly, snapshotOnly];

    for (const evs of attempts) {
      if (evs.length === 0) continue;
      const rawBytes = new Uint8Array(
        encoder.encode(JSON.stringify({ ...basePayload, events: evs })),
      );
      if (rawBytes.byteLength > MAX_UNCOMPRESSED_BYTES) continue;

      const compressed = await gzipBytes(rawBytes);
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
      }).catch(() => {});
      return;
    }
  })();
};

const start = () => {
  if (active || !hasConsent()) return;
  active = true;
  segments = [[]];
  stopRecording = record({
    emit(event, isCheckout) {
      if (!active) return;
      if (isCheckout) {
        segments.push([]);
        if (segments.length > 2) segments.shift();
      }
      const current = segments[segments.length - 1];
      if (!current) return;
      current.push(event as RrwebEventLike);
      if (current.length > MAX_EVENTS_PER_UPLOAD) {
        const compacted = compactEvents(current, MAX_EVENTS_PER_UPLOAD);
        segments[segments.length - 1] = compacted;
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
