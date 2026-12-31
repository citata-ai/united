/**
 * Consented friction-only MIT rrweb recorder.
 * Lazy-loaded ONLY after explicit user opt-in (citata_cro_consent=1).
 * Keeps a rolling 2-segment buffer in RAM and uploads to POST /_r ONLY on friction
 * (rage_click, dead_click, js_error) with maskAllInputs: true and client-side PII redaction.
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

const CONSENT_COOKIE = "citata_cro_consent";
const MAX_UPLOADS_PER_SESSION = 2;
const MAX_PAYLOAD_BYTES = 220 * 1024;
const MAX_EVENTS_PER_UPLOAD = 450;

const hasConsent = (): boolean => {
  for (const part of document.cookie.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === CONSENT_COOKIE) {
      return part.slice(idx + 1).trim() === "1";
    }
  }
  return false;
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

if (hasConsent()) {
  // Rolling 2-segment ring buffer (~30-60s max in RAM).
  let segments: Array<Array<unknown>> = [[]];
  let uploads = 0;
  let lastUploadAt = 0;

  const stop = record({
    emit(event, isCheckout) {
      if (isCheckout) {
        segments.push([]);
        if (segments.length > 2) segments.shift();
      }
      const current = segments[segments.length - 1];
      if (current) {
        current.push(event);
        if (current.length > MAX_EVENTS_PER_UPLOAD) current.shift();
      }
    },
    checkoutEveryNms: 30_000,
    maskAllInputs: true,
    blockClass: "cro-block",
    ignoreClass: "cro-ignore",
    maskTextClass: "cro-mask",
    maskTextFn: redactPii,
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

  const onFriction = (event: Event) => {
    if (!hasConsent() || uploads >= MAX_UPLOADS_PER_SESSION) return;
    const now = Date.now();
    if (now - lastUploadAt < 10_000) return;

    const detail =
      event instanceof CustomEvent ? (event.detail as FrictionDetail | undefined) : undefined;
    const reason = detail?.reason;
    if (reason !== "rage_click" && reason !== "dead_click" && reason !== "js_error") return;

    const allEvents = segments.flat().slice(-MAX_EVENTS_PER_UPLOAD);
    if (allEvents.length === 0) return;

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
      events: allEvents,
    };

    let body = JSON.stringify(basePayload);
    if (body.length > MAX_PAYLOAD_BYTES) {
      // Keep the most recent checkout segment only if the two-segment payload exceeds the cap.
      const latest = (segments[segments.length - 1] ?? []).slice(-MAX_EVENTS_PER_UPLOAD);
      body = JSON.stringify({ ...basePayload, events: latest });
      if (body.length > MAX_PAYLOAD_BYTES) return;
    }

    uploads += 1;
    lastUploadAt = now;

    fetch("/_r", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CRO-Consent": "1",
      },
      body,
      keepalive: true,
    }).catch(() => {});
  };

  addEventListener("cro:friction", onFriction);
  addEventListener("citata:consent-change", (event) => {
    const consent =
      event instanceof CustomEvent
        ? (event.detail as ConsentDetail | undefined)?.consent
        : undefined;
    if (consent !== "1") {
      stop?.();
      segments = [[]];
      removeEventListener("cro:friction", onFriction);
    }
  });
}
