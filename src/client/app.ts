import { applyTheme, parseTheme, type FavoriteItem } from "../lib/core.ts";
import { favoritesStore } from "../lib/favorites.ts";

const THEME_KEY = "theme", DISMISS_KEY = "pwa-install-dismissed-at", DONE_KEY = "pwa-installed", DISMISS_MS = 14 * 86_400_000;
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
declare global { interface Window { __pwaInstallPrompt?: InstallEvent | null; __favStore?: typeof favoritesStore; } }
window.__favStore = favoritesStore;

const constrained = () => {
  const n = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }).connection;
  return Boolean(n && (n.saveData || /^(slow-2g|2g|3g)$/.test(n.effectiveType || "") || (n.downlink && n.downlink < 0.8)));
};

/** Run once the page is actually shown; Chrome may prerender it before the visitor clicks. */
const whenShown = (fn: () => void) => {
  if ((document as Document & { prerendering?: boolean }).prerendering) document.addEventListener("prerenderingchange", fn, { once: true });
  else fn();
};

let deferredInstall: InstallEvent | null = window.__pwaInstallPrompt ?? null;
let themePref = (() => { try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return "system" as const; } })();
let themeUnsaved = false;

const mediaDark = matchMedia("(prefers-color-scheme: dark)");
const syncTheme = () => { applyTheme(window, themePref, mediaDark.matches); document.documentElement.classList.toggle("brand-fonts", !constrained()); };
syncTheme();
mediaDark.addEventListener?.("change", syncTheme);

addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = window.__pwaInstallPrompt = e as InstallEvent; });
addEventListener("appinstalled", () => {
  try { localStorage.setItem(DONE_KEY, "1"); } catch {}
  const b = document.querySelector<HTMLElement>("[data-pwa-banner]");
  if (b) b.hidden = true;
});

const readFav = (el: Element): FavoriteItem | null => {
  try { const it = JSON.parse(el.getAttribute("data-favorite") || ""); return it?.id && it.type && it.name && it.href ? it : null; } catch { return null; }
};

function paintFavorites(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-favorite]")) {
    const it = readFav(btn), on = Boolean(it && favoritesStore.has(it.id)), lbl = on ? "Remove from favorites" : "Add to favorites";
    btn.setAttribute("aria-pressed", String(on)); btn.setAttribute("aria-label", lbl); btn.title = lbl;
  }
  const tile = document.querySelector("[data-favorites-label]");
  if (tile) tile.textContent = favoritesStore.size() > 0 ? "Your saved items" : "Save your contacts";
}

function downloadVCard(name: string, body: string): void {
  const url = URL.createObjectURL(new Blob([body], { type: "text/vcard" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${(name || "contact").replace(/\s+/g, "_")}.vcf` });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

paintFavorites();
favoritesStore.subscribe(paintFavorites);

window.addEventListener("storage", (e) => {
  if (e.key === THEME_KEY || e.key === null) {
    try { themePref = parseTheme(localStorage.getItem(THEME_KEY)); } catch { themePref = "system"; }
    themeUnsaved = false; syncTheme();
  }
});
const resync = () => {
  if (!themeUnsaved) { try { themePref = parseTheme(localStorage.getItem(THEME_KEY)); } catch {} }
  favoritesStore.refresh(); paintFavorites(); syncTheme();
};
window.addEventListener("pageshow", (e) => { if (e.persisted) resync(); });
document.addEventListener("prerenderingchange", resync, { once: true });

const sc = document.querySelector("[data-search-shortcut]");
if (sc && navigator.platform.includes("Mac")) sc.textContent = "⌘K";

document.addEventListener("click", (e) => {
  const t = e.target as Element | null;
  if (!t?.closest) return;
  const fav = t.closest("[data-favorite]");
  if (fav) { e.preventDefault(); e.stopPropagation(); const it = readFav(fav); if (it) favoritesStore.toggle(it); return; }
  const vc = t.closest("[data-vcard]");
  if (vc) { e.preventDefault(); downloadVCard(vc.getAttribute("data-vcard-name") || "contact", vc.getAttribute("data-vcard") || ""); return; }
  if (t.closest("[data-theme-toggle]")) {
    themePref = document.documentElement.classList.contains("dark") ? "light" : "dark";
    try { localStorage.setItem(THEME_KEY, themePref); themeUnsaved = false; } catch { themeUnsaved = true; }
    syncTheme(); return;
  }
  const rnd = t.closest("[data-random-tel]");
  if (rnd) {
    try {
      const pools = (JSON.parse(rnd.getAttribute("data-random-tel") || "") as unknown[]).filter((p): p is string[] => Array.isArray(p) && p.length > 0);
      if (pools.length) {
        const phones = pools[Math.floor(Math.random() * pools.length)];
        const phone = phones[Math.floor(Math.random() * phones.length)];
        if (phone) location.href = `tel:${String(phone).replace(/\s+/g, "")}`;
      }
    } catch {}
    return;
  }
  const banner = document.querySelector<HTMLElement>("[data-pwa-banner]");
  if (!banner) return;
  if (t.closest("[data-pwa-dismiss]")) { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {} banner.hidden = true; return; }
  if (t.closest("[data-pwa-install]") && deferredInstall) {
    const p = deferredInstall; deferredInstall = null; p.prompt();
    p.userChoice.then((c) => { try { localStorage.setItem(c.outcome === "accepted" ? DONE_KEY : DISMISS_KEY, c.outcome === "accepted" ? "1" : String(Date.now())); } catch {} banner.hidden = true; });
  }
});

const closeOpenDetails = (pred: (d: Element, menu: Element | null) => boolean, refocus = false) => {
  for (const d of document.querySelectorAll("details[data-mobile-nav][open],details[data-more][open]")) {
    const menu = d.hasAttribute("data-mobile-nav") ? d.closest("[data-mobile-panel]")?.querySelector("[data-mobile-menu]") ?? null : null;
    if (pred(d, menu)) {
      const owns = refocus && (d.contains(document.activeElement) || Boolean(menu?.contains(document.activeElement)));
      d.removeAttribute("open");
      if (owns) d.querySelector("summary")?.focus();
    }
  }
};
document.addEventListener("pointerdown", (e) => closeOpenDetails((d, m) => !d.contains(e.target as Node) && !m?.contains(e.target as Node)));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeOpenDetails(() => true, true);
  if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K") && !location.pathname.startsWith("/search")) { e.preventDefault(); location.href = "/search/"; }
}, true);

// PWA install banner, manifest, SW, and analytics
whenShown(() => {
  const banner = document.querySelector<HTMLElement>("[data-pwa-banner]");
  let installed = false, dismissed = false;
  try { installed = localStorage.getItem(DONE_KEY) === "1"; } catch {}
  try { dismissed = Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < DISMISS_MS; } catch {}
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (banner && !standalone && !installed && !dismissed) {
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const safari = /safari/i.test(ua) && !/chrome|chromium|crios|android|edg/i.test(ua) && !ios;
    let t = 0;
    const show = (mode: string) => {
      if (t) clearTimeout(t);
      t = window.setTimeout(() => { for (const s of banner.querySelectorAll<HTMLElement>("[data-pwa-mode]")) s.hidden = s.dataset.pwaMode !== mode; banner.hidden = false; }, 2500);
    };
    addEventListener("beforeinstallprompt", () => show("native"));
    if (deferredInstall) show("native"); else if (ios) show("ios"); else if (safari) show("safari");
  }
  if (!constrained() && !document.querySelector('link[rel="manifest"]')) {
    document.head.appendChild(Object.assign(document.createElement("link"), { rel: "manifest", href: "/manifest.webmanifest" }));
  }
  const local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const idle = (fn: () => void, ms: number) => typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: ms }) : setTimeout(fn, ms);
  if (!local && "serviceWorker" in navigator) {
    const reg = () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); };
    if (!constrained()) {
      reg();
      // Check every linked page in the background so the next switch is served from cache.
      navigator.serviceWorker.ready.then((r) => idle(() => {
        const warm = new Set([...document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')].map((a) => a.pathname));
        // Safari does not tell the worker that a navigation is a reload, so recheck this page explicitly.
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        r.active?.postMessage({ warm: [location.pathname, ...warm], force: nav?.type === "reload" ? location.pathname : undefined });
      }, 1000)).catch(() => {});
    } else idle(reg, 2500);
  }
  if (!local && !constrained()) idle(() => { document.body.appendChild(Object.assign(document.createElement("script"), { src: "https://stat.sys256.com/script.js", defer: true })); }, 3000);
});
