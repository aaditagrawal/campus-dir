import type { FavoriteItem, FavoriteType } from "./core.ts";

const STORAGE_KEY = "mit-directory-favorites";
const VALID = new Set<string>(["restaurant", "hostel", "emergency", "service", "travel", "academic", "campus-life", "tool", "grievance"]);

function decodeStorage(raw: string | null): FavoriteItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: FavoriteItem[] = [];
    for (const x of parsed) {
      if (!x || typeof x !== "object" || Array.isArray(x)) continue;
      const r = x as Record<string, unknown>;
      if (typeof r.id !== "string" || !r.id || typeof r.name !== "string" || typeof r.href !== "string" || typeof r.type !== "string" || !VALID.has(r.type)) continue;
      const item: FavoriteItem = { id: r.id, type: r.type as FavoriteType, name: r.name, href: r.href };
      if (typeof r.subtitle === "string") item.subtitle = r.subtitle;
      if (Array.isArray(r.phones)) {
        const phones = r.phones.filter((p): p is string => typeof p === "string");
        if (phones.length) item.phones = phones;
      }
      out.push(item);
    }
    return out;
  } catch { return []; }
}

export function createFavoritesStore() {
  const entries = new Map<string, FavoriteItem>();
  const pending = new Map<string, FavoriteItem | null>();
  const listeners = new Set<() => void>();
  let pendingClear = false, lastStored: string | null = null, hydrated = false, timer: number | null = null, stale = true;
  let cache: readonly FavoriteItem[] = [];

  const notify = () => { for (const fn of listeners) fn(); };

  function rebuild(): "merged" | "unchanged" | "unavailable" {
    if (pendingClear) return "unchanged";
    let stored: string | null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { return "unavailable"; }
    if (stored === lastStored) return "unchanged";
    entries.clear();
    for (const it of decodeStorage(stored)) if (!pending.has(it.id)) entries.set(it.id, it);
    for (const [id, it] of pending) if (it !== null) entries.set(id, it);
    lastStored = stored;
    stale = true;
    return "merged";
  }

  function flush(): void {
    timer = null;
    if (!pending.size && !pendingClear) return;
    const res = rebuild();
    if (res === "unavailable") return;
    try {
      const json = JSON.stringify(getAll());
      localStorage.setItem(STORAGE_KEY, json);
      lastStored = json;
      pending.clear();
      pendingClear = false;
    } catch {}
    if (res === "merged") notify();
  }

  function schedule(): void {
    if (timer !== null || typeof window === "undefined") return;
    timer = typeof requestIdleCallback === "function" ? requestIdleCallback(flush, { timeout: 500 }) : window.setTimeout(flush, 150);
  }

  function hydrate(): void {
    if (hydrated || typeof window === "undefined") return;
    hydrated = true;
    rebuild();
    window.addEventListener("storage", (e) => {
      if (e.key !== null && e.key !== STORAGE_KEY) return;
      const res = rebuild();
      if (pending.size || pendingClear) schedule();
      if (res === "merged") notify();
    });
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  }

  function getAll(): readonly FavoriteItem[] {
    hydrate();
    if (stale) { cache = [...entries.values()]; stale = false; }
    return cache;
  }

  return {
    getAll,
    has: (id: string) => (hydrate(), entries.has(id)),
    size: () => (hydrate(), entries.size),
    toggle(item: FavoriteItem) {
      hydrate();
      const removed = entries.delete(item.id);
      if (!removed) { entries.set(item.id, item); pending.delete(item.id); }
      pending.set(item.id, removed ? null : item);
      stale = true; schedule(); notify();
    },
    remove(id: string) {
      hydrate();
      if (!entries.delete(id)) return;
      pending.set(id, null);
      stale = true; schedule(); notify();
    },
    clearAll() {
      hydrate();
      if (!entries.size) return;
      entries.clear(); pending.clear(); pendingClear = true;
      stale = true; schedule(); notify();
    },
    subscribe(fn: () => void) { hydrate(); listeners.add(fn); return () => { listeners.delete(fn); }; },
    flush,
    /** Re-read storage: prerendered and bfcached pages can miss changes made by the page in front. */
    refresh() { hydrate(); if (rebuild() === "merged") notify(); },
  };
}

export const favoritesStore = createFavoritesStore();
