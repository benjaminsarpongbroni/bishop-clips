// Lets the page use every processor core on hosts such as GitHub Pages, and saves the app for next time.
if (typeof window === "undefined") {
  addEventListener("install", () => skipWaiting());
  addEventListener("activate", e => e.waitUntil(clients.claim()));
  addEventListener("fetch", e => {
    const r = e.request; if (r.cache === "only-if-cached" && r.mode !== "same-origin" || new URL(r.url).origin !== location.origin) return;
    e.respondWith(fetch(r).then(x => { if (!x.status) return x; const h = new Headers(x.headers); h.set("Cross-Origin-Embedder-Policy", "require-corp"); h.set("Cross-Origin-Opener-Policy", "same-origin"); return new Response([204, 304].includes(x.status) ? null : x.body, { status: x.status, statusText: x.statusText, headers: h }); }));
  });
} else if (!crossOriginIsolated && isSecureContext && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("coi.js").then(async () => { await navigator.serviceWorker.ready; let k; try { k = sessionStorage.coi; sessionStorage.coi = 1; } catch { k = 1; } if (!k) location.reload(); }).catch(() => {});
}
