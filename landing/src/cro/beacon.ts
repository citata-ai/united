/**
 * First-party cookieless CRO Layer 1 beacon (~2.2 KB gzip).
 * Zero dependencies, zero cookies, zero PII.
 * Lazy-loads /cro/replay.js ONLY when citata_cro_consent=1 cookie is explicitly set,
 * and syncs consent grant/revoke across tabs via BroadcastChannel + visibility/focus checks.
 */
export {};

interface CroApi {
  getConsent: () => "1" | "0" | "";
  setConsent: (choice: "1" | "0") => void;
  flush: () => void;
  sid: string;
  ref: string;
  utm: string;
}

declare global {
  interface Window {
    __citataCro?: CroApi;
  }
}

(() => {
  if (typeof window === "undefined" || !location.protocol.startsWith("http")) return;

  const d = document;
  const on = (t: EventTarget, e: string, fn: EventListener, o?: AddEventListenerOptions) =>
    t.addEventListener(e, fn, o);
  const elOf = (e: Event) => (e.target instanceof Element ? e.target : null);
  const getConsent = (): "1" | "0" | "" => {
    const m = /(?:^|;\s*)citata_cro_consent=([01])(?:;|$)/.exec(d.cookie);
    return m?.[1] === "1" ? "1" : m?.[1] === "0" ? "0" : "";
  };
  const st = (k: string, v?: string): string => {
    if (getConsent() === "0") return "";
    try {
      return v !== undefined
        ? (v && sessionStorage.setItem(k, v), v)
        : (sessionStorage.getItem(k) ?? "");
    } catch {
      return "";
    }
  };
  const uid = () =>
    [...crypto.getRandomValues(new Uint8Array(8))]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("");

  const sid = st("_cs") || st("_cs", uid()) || uid();
  const ref =
    st("_cr") || st("_cr", d.referrer && !d.referrer.startsWith(location.origin) ? d.referrer : "");
  const utm = st("_cu") || st("_cu", new URLSearchParams(location.search).get("utm_source") ?? "");
  const docH = () =>
    Math.max(d.documentElement.scrollHeight, d.body?.scrollHeight ?? 0, innerHeight);
  const selOf = (el: Element | null): string => {
    if (!el) return "";
    const cro = el.closest("[data-cro]");
    if (cro) return (cro.getAttribute("data-cro") ?? "").slice(0, 120);
    const t = el.tagName.toLowerCase();
    if (el.id) return `${t}#${el.id}`.slice(0, 120);
    const p = el.parentElement;
    return `${p ? p.tagName.toLowerCase() + (p.id ? `#${p.id}` : "") : ""}>${t}`.slice(0, 120);
  };

  const q: Record<string, unknown>[] = [];
  let replayLoaded = false;
  let lastConsent = getConsent();
  const bc =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("citata_cro_consent") : null;

  const friction = (reason: "rage_click" | "dead_click" | "js_error", sel = "") =>
    dispatchEvent(
      new CustomEvent("cro:friction", {
        detail: { reason, sel, path: location.pathname, sid, ref, utm },
      }),
    );

  const flush = () => {
    if (!q.length) return;
    const body = JSON.stringify({
      sid,
      path: location.pathname,
      ref,
      utm_source: utm,
      vw: innerWidth,
      vh: innerHeight,
      doc_h: docH(),
      device_class: innerWidth < 768 ? "mobile" : innerWidth < 1024 ? "tablet" : "desktop",
      events: q.splice(0, 30),
    });
    if (navigator.sendBeacon?.("/_t", new Blob([body], { type: "application/json" }))) return;
    fetch("/_t", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  };

  const push = (ev: Record<string, unknown>) => {
    if (q.push(ev) >= 15) flush();
  };

  const loadReplay = () => {
    if (replayLoaded || getConsent() !== "1") return;
    replayLoaded = true;
    const s = d.createElement("script");
    s.type = "module";
    s.src = "/cro/replay.js";
    s.async = true;
    d.head.appendChild(s);
  };

  const clearSessionStore = () => {
    try {
      for (const k of ["_cs", "_cr", "_cu"]) sessionStorage.removeItem(k);
    } catch {}
  };

  const syncConsentFromEnv = (next = getConsent()) => {
    if (next === lastConsent) return;
    lastConsent = next;
    if (next === "0") clearSessionStore();
    else if (next === "1") loadReplay();
    dispatchEvent(new CustomEvent("citata:consent-change", { detail: { consent: next } }));
  };

  const setConsent = (choice: "1" | "0") => {
    d.cookie = `citata_cro_consent=${choice}; Max-Age=15552000; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    lastConsent = choice;
    if (choice === "0") clearSessionStore();
    else loadReplay();
    bc?.postMessage(choice);
    dispatchEvent(new CustomEvent("citata:consent-change", { detail: { consent: choice } }));
  };

  if (bc) {
    bc.onmessage = (e) => {
      if (e.data === "1" || e.data === "0") syncConsentFromEnv(e.data);
    };
  }
  on(window, "focus", () => syncConsentFromEnv());
  on(d, "visibilitychange", () => {
    if (d.visibilityState === "visible") syncConsentFromEnv();
  });

  window.__citataCro = { getConsent, setConsent, flush, sid, ref, utm };
  push({ t: "pv" });

  // Click, rage, dead click, and CTA tracking.
  const clicks: Array<[number, number, number]> = [];
  let deadN = 0;

  on(
    d,
    "click",
    (e) => {
      const m = e as MouseEvent;
      const el = elOf(e);
      if (!el || el.closest("[data-cro-consent]")) return;
      const now = Date.now();
      const sel = selOf(el);
      const pt = {
        sel,
        x_pct: +(m.clientX / Math.max(1, innerWidth)).toFixed(4),
        y_px: Math.round(m.pageY),
        y_pct: +(m.pageY / Math.max(1, docH())).toFixed(4),
      };

      clicks.push([m.clientX, m.clientY, now]);
      while (clicks.length && now - (clicks[0]?.[2] ?? 0) > 800) clicks.shift();
      if (clicks.filter((c) => Math.hypot(c[0] - m.clientX, c[1] - m.clientY) <= 30).length >= 3) {
        push({ t: "rage", ...pt, is_rage: 1 });
        friction("rage_click", sel);
        return;
      }

      const ctl = el.closest("a,button");
      const href = ctl?.getAttribute("href") ?? "";
      const ctlSel = ctl?.getAttribute("data-cro") ?? "";
      if (ctl && (ctlSel.startsWith("cta-") || href.startsWith("mailto:"))) {
        push({ t: "cta_click", ...pt, sel: ctlSel || sel, goal: ctlSel || "mailto_audit" });
        return;
      }

      if (
        !el.closest(
          'a,button,input,select,textarea,label,summary,details,[role="button"],[tabindex]',
        )
      ) {
        deadN += 1;
        push({ t: "dead", ...pt, is_dead: 1 });
        if (deadN >= 2) friction("dead_click", sel);
        return;
      }

      push({ t: "click", ...pt });
      if (!href.startsWith("mailto:") && !href.startsWith("http")) {
        let ok = false;
        const mark = () => {
          ok = true;
        };
        const obs = new MutationObserver(mark);
        obs.observe(d.body, { childList: true, attributes: true, subtree: true });
        for (const ev of ["focusin", "hashchange", "pagehide"])
          on(window, ev, mark, { once: true });
        setTimeout(() => {
          obs.disconnect();
          if (!ok) {
            deadN += 1;
            push({ t: "dead", ...pt, is_dead: 1 });
            if (deadN >= 2) friction("dead_click", sel);
          }
        }, 500);
      }
    },
    { capture: true, passive: true },
  );

  // Scroll buckets (25/50/75/90/100%).
  let maxS = 0;
  let lastB = 0;
  let raf = false;
  on(
    window,
    "scroll",
    () => {
      if (raf) return;
      raf = true;
      requestAnimationFrame(() => {
        raf = false;
        maxS = Math.max(
          maxS,
          Math.min(100, Math.round(((scrollY + innerHeight) / Math.max(1, docH())) * 100)),
        );
        for (const b of [25, 50, 75, 90, 100]) {
          if (maxS >= b && b > lastB) push({ t: "scroll", scroll_pct: (lastB = b) });
        }
      });
    },
    { passive: true },
  );

  // Form identifiers only (never field values).
  const started = new WeakSet<Element>();
  on(
    d,
    "focusin",
    (e) => {
      const el = elOf(e);
      if (!el?.matches("input,textarea,select")) return;
      const root = el.closest("form,[data-cro]") ?? el;
      if (started.has(root)) return;
      started.add(root);
      const sel = selOf(root);
      push({ t: "form_start", sel, goal: `form_start:${sel}` });
    },
    { passive: true },
  );
  on(
    d,
    "focusout",
    (e) => {
      const el = elOf(e);
      if (el?.matches("input,textarea,select")) {
        push({
          t: "form_field_blur",
          sel: (
            el.getAttribute("data-cro") ||
            el.getAttribute("name") ||
            el.tagName.toLowerCase()
          ).slice(0, 80),
        });
      }
    },
    { passive: true },
  );
  on(
    d,
    "submit",
    (e) => {
      const form = elOf(e);
      if (!form) return;
      const sel = selOf(form);
      push({ t: "form_submit", sel, goal: `form_submit:${sel || "form"}` });
      flush();
    },
    { passive: true },
  );

  // Standard Web Vitals: LCP, CLS (1s gap / 5s max session windows), INP (per-interactionId p98).
  let lcp = 0;
  let clsMax = 0;
  let clsWin = 0;
  let clsStart = 0;
  let clsLast = 0;
  let clsObserved = false;
  const interactions = new Map<number, number>();
  let ended = false;

  if (typeof PerformanceObserver !== "undefined") {
    const obs = (
      type: string,
      cb: (list: PerformanceObserverEntryList) => void,
      extra?: object,
    ) => {
      try {
        new PerformanceObserver(cb).observe({ type, buffered: true, ...extra });
        if (type === "layout-shift") clsObserved = true;
      } catch {}
    };
    obs("largest-contentful-paint", (l) => {
      const last = l.getEntries().at(-1);
      if (last) lcp = Math.round(last.startTime);
    });
    obs("layout-shift", (l) => {
      for (const e of l.getEntries()) {
        if (
          "hadRecentInput" in e &&
          "value" in e &&
          !e.hadRecentInput &&
          typeof e.value === "number"
        ) {
          const ts = e.startTime;
          if (clsWin && ts - clsLast < 1000 && ts - clsStart < 5000) {
            clsWin += e.value;
          } else {
            clsWin = e.value;
            clsStart = ts;
          }
          clsLast = ts;
          if (clsWin > clsMax) clsMax = clsWin;
        }
      }
    });
    obs(
      "event",
      (l) => {
        for (const e of l.getEntries()) {
          if ("interactionId" in e && typeof e.interactionId === "number" && e.interactionId > 0) {
            const prev = interactions.get(e.interactionId) ?? 0;
            if (e.duration > prev) interactions.set(e.interactionId, Math.round(e.duration));
          }
        }
      },
      { durationThreshold: 40 },
    );
  }

  const computeInp = () => {
    if (!interactions.size) return 0;
    const sorted = [...interactions.values()].sort((a, b) => b - a);
    const totalCount =
      "interactionCount" in performance && typeof performance.interactionCount === "number"
        ? Math.max(interactions.size, performance.interactionCount)
        : interactions.size;
    const idx = Math.min(sorted.length - 1, Math.floor(totalCount / 50));
    return sorted[idx] ?? 0;
  };

  const end = () => {
    if (!ended) {
      ended = true;
      if (lcp) push({ t: "cwv", cwv: "LCP", val: lcp });
      if (clsObserved && lcp) push({ t: "cwv", cwv: "CLS", val: +clsMax.toFixed(4) });
      const inp = computeInp();
      if (inp) push({ t: "cwv", cwv: "INP", val: inp });
      if (maxS > lastB) push({ t: "scroll", scroll_pct: maxS });
    }
    flush();
  };

  for (const ev of ["error", "unhandledrejection"]) on(window, ev, () => friction("js_error"));
  on(d, "visibilitychange", () => d.visibilityState === "hidden" && end());
  on(window, "pagehide", end);
  setInterval(flush, 8000);

  if (getConsent() === "1") {
    if ("requestIdleCallback" in window) requestIdleCallback(loadReplay, { timeout: 3000 });
    else setTimeout(loadReplay, 1500);
  }
})();
