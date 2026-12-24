import { afterEach, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createContext, runInContext, runInNewContext } from "node:vm";
import { buildSite, createStaticHandler, resolveRequestPath } from "../src/build.ts";
import { applyTheme, buildVCard, parseTheme, readTheme, slugify, slugifyUncached, themeInitializationScript } from "../src/lib/core.ts";
import { DATA, getAllSearchItems } from "../src/lib/corpus.ts";
import { createFavoritesStore } from "../src/lib/favorites.ts";
import { byOpenFirst, compileSchedules, computeBoundaries, msUntilNextBoundary, resolveAllSchedules, resolveSchedule } from "../src/lib/restaurant-hours.ts";
import { buildSerializedIndex, SearchEngine } from "../src/lib/search.ts";

function mockThemeBrowser(preference: string | null = null, dark = false) {
  const tokens = new Set(["font-serif", "font-sans"]);
  const writes: string[] = [];
  const target = {
    localStorage: { getItem: () => preference },
    matchMedia: () => ({ matches: dark }),
    document: {
      documentElement: {
        classList: {
          replace(prev: string, next: string) {
            if (!tokens.has(prev)) return false;
            tokens.delete(prev);
            tokens.add(next);
            writes.push(next);
            return true;
          },
          add(tok: string) { writes.push(tok); tokens.add(tok); },
          contains: (tok: string) => tokens.has(tok),
        },
        style: { colorScheme: "" },
      },
    },
  };
  return { target, tokens, writes };
}

describe("theme", () => {
  test("parses supported preferences and handles blocked storage", () => {
    for (const v of [null, "system", "broken", "__proto__", "Dark", ""]) expect(parseTheme(v)).toBe("system");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(readTheme(undefined)).toBe("system");
    const b = mockThemeBrowser("dark");
    expect(readTheme(b.target as unknown as Window)).toBe("dark");
    Object.defineProperty(b.target, "localStorage", { get() { throw new Error("denied"); } });
    expect(readTheme(b.target as unknown as Window)).toBe("system");
  });

  test("pre-paint script matches applyTheme for all combinations and denied storage", () => {
    for (const pref of [null, "system", "light", "dark", "corrupt"]) {
      for (const dark of [false, true]) {
        const a = mockThemeBrowser(pref, dark);
        const m = mockThemeBrowser(pref, dark);
        runInNewContext(themeInitializationScript, a.target);
        applyTheme(m.target as unknown as Window, parseTheme(pref), dark);
        expect([...a.tokens]).toEqual([...m.tokens]);
        expect(a.target.document.documentElement.style.colorScheme).toBe(m.target.document.documentElement.style.colorScheme);
      }
    }
    const denied = mockThemeBrowser(null, true);
    Object.defineProperty(denied.target, "localStorage", { get() { throw new Error("denied"); } });
    runInNewContext(themeInitializationScript, denied.target);
    expect(denied.tokens.has("dark")).toBe(true);
    expect(denied.target.document.documentElement.style.colorScheme).toBe("dark");
  });
});

describe("favorites store", () => {
  const key = "mit-directory-favorites";
  const item = (id: string) => ({ id, type: "restaurant" as const, name: id, href: "/restaurants/" });
  const orig = Object.getOwnPropertyDescriptors(globalThis);

  afterEach(() => {
    for (const k of ["localStorage", "window", "document"]) {
      if (orig[k]) Object.defineProperty(globalThis, k, orig[k]);
      else delete (globalThis as Record<string, unknown>)[k];
    }
  });

  function setupTab(initial: string[]) {
    const disk = new Map([[key, JSON.stringify(initial.map(item))]]);
    let writes = 0;
    const events = new Map<string, (e?: unknown) => void>();
    Object.assign(globalThis, {
      localStorage: {
        getItem: (k: string) => disk.get(k) ?? null,
        setItem: (k: string, v: string) => { writes++; disk.set(k, v); },
      },
      window: {
        addEventListener: (ev: string, fn: (e?: unknown) => void) => events.set(ev, fn),
        setTimeout: () => 1,
      },
      document: { addEventListener() {} },
    });
    const store = createFavoritesStore();
    return {
      store,
      disk,
      writes: () => writes,
      names: () => store.getAll().map((x) => x.name),
      saved: () => (JSON.parse(disk.get(key) || "[]") as { name: string }[]).map((x) => x.name),
      flush: () => store.flush(),
      merge: () => events.get("storage")?.({ key }),
    };
  }

  test("preserves insertion order, re-appends re-saved items, and coalesces burst writes", () => {
    const t = setupTab([]);
    for (const id of ["a", "a", "b", "a"]) t.store.toggle(item(id));
    expect(t.names()).toEqual(["b", "a"]);
    expect(t.writes()).toBe(0);
    t.flush();
    expect(t.writes()).toBe(1);
    expect(t.saved()).toEqual(["b", "a"]);
  });

  test("cross-tab merge keeps unwritten edits and adopts remote updates", () => {
    const t = setupTab(["a"]);
    t.store.toggle(item("b"));
    t.disk.set(key, JSON.stringify([{ ...item("a"), name: "updated" }]));
    t.flush();
    expect(t.saved()).toEqual(["updated", "b"]);
    expect(t.names()).toEqual(["updated", "b"]);
  });

  test("blocked storage keeps in-memory state and retries on next edit", () => {
    const t = setupTab(["a"]);
    t.store.toggle(item("b"));
    const good = globalThis.localStorage;
    const deny = () => { throw new Error("denied"); };
    globalThis.localStorage = { getItem: deny, setItem: deny } as unknown as Storage;
    t.flush();
    expect(t.names()).toEqual(["a", "b"]);
    expect(t.saved()).toEqual(["a"]);
    globalThis.localStorage = good;
    t.store.toggle(item("c"));
    t.flush();
    expect(t.saved()).toEqual(["a", "b", "c"]);
  });
});

describe("restaurant hours", () => {
  const schedules = compileSchedules(DATA.restaurants);
  const boundaries = computeBoundaries(schedules);

  test("handles overnight windows and IST instants", () => {
    const w = [22 * 60, 2 * 60, "10:00 PM–2:00 AM"] as const;
    const s = { byDay: [[], [w], [], [], [], [], []], first: w[2] };
    expect(resolveSchedule(s, 1, 60)?.open).toBe(false);
    expect(resolveSchedule(s, 1, 23 * 60)?.open).toBe(true);
    expect(resolveSchedule(s, 2, 60)?.open).toBe(true);
    expect(resolveSchedule(s, 2, 2 * 60)?.open).toBe(false);

    const instant = new Date("2026-10-04T20:00:00Z"); // Monday 01:30 IST
    expect(resolveAllSchedules(schedules, instant)).toEqual(schedules.map((sc) => resolveSchedule(sc, 1, 90)));
  });

  test("boundary wakeup never sleeps past any status transition across the entire week", () => {
    const sunday = Date.parse("2024-01-07T00:00:00+05:30");
    let nextChange = Infinity;
    let later = "";
    for (let m = 20159; m >= 0; m--) {
      const now = new Date(sunday + m * 60_000);
      const cur = JSON.stringify(resolveAllSchedules(schedules, now));
      if (cur !== later) nextChange = m + 1;
      later = cur;
      if (m >= 10080) continue;
      const sleep = msUntilNextBoundary(boundaries, now);
      expect(sleep).toBeGreaterThan(0);
      expect(sleep).toBeLessThanOrEqual((nextChange - m) * 60_000);
    }
    const idxs = schedules.map((_, i) => i);
    const openSorted = byOpenFirst(idxs, resolveAllSchedules(schedules, new Date("2026-10-04T14:00:00Z")), (i) => i);
    expect(openSorted.length).toBe(schedules.length);
  });
});

describe("search engine", () => {
  const items = getAllSearchItems();
  const engine = new SearchEngine(buildSerializedIndex(items));

  test("finds exact names, phones, grouped phones, en-dash ranges, and typos", () => {
    expect(items.length).toBeGreaterThan(180);
    expect(engine.search("").length).toBe(0);
    expect(engine.search("   ").length).toBe(0);
    expect(engine.search("Taco House")[0]?.title).toBe("Taco House");
    expect(engine.search("7795815315")[0]?.title).toBe("Taco House");
    expect(engine.search("+91 7795815315")[0]?.title).toBe("Taco House");
    expect(engine.search("Manipal SF").some((r) => r.title === "Manipal OSF")).toBe(true);
    expect(engine.search("restrant").some((r) => r.title === "Restaurants")).toBe(true);
    expect(engine.search("LibraryPortal").some((r) => r.title === "Library Portal")).toBe(true);
    expect(engine.search("a ".repeat(31)).length).toBeLessThanOrEqual(10);
  });

  test("samples uniform non-page suggestions", () => {
    const s = engine.sampleSuggestions(8);
    expect(s.length).toBe(8);
    expect(s.every((x) => x.section !== "Pages")).toBe(true);
  });
});

describe("core helpers & static build", () => {
  test("slugify and vCard work across edge cases", () => {
    expect(slugify("Cabs & Taxis")).toBe("cabs-taxis");
    expect(slugify("  MIT Map – Nakshatra  ")).toBe("mit-map-nakshatra");
    expect(slugifyUncached("Café - Café")).toBe("cafe-cafe");
    const vcf = buildVCard({ name: "Taco House", phones: ["+91 7795815315"], org: "Taco House" });
    expect(vcf).toContain("BEGIN:VCARD\nVERSION:3.0\nFN:Taco House");
    expect(vcf).toContain("TEL;TYPE=CELL:+91 7795815315");
    expect(vcf).toContain("END:VCARD");
  });

  test("buildSite outputs every route, manifest, search index, and directory data", async () => {
    const res = await buildSite();
    expect(res.ms).toBeLessThan(1000);
    const out = path.join(process.cwd(), "out");
    for (const rel of [
      "index.html",
      "academics/index.html",
      "campus-life/index.html",
      "emergency/index.html",
      "favorites/index.html",
      "grievance/index.html",
      "hostels/index.html",
      "restaurants/index.html",
      "search/index.html",
      "services/index.html",
      "tools/index.html",
      "tools/mail-to-warden/index.html",
      "travel/index.html",
      "travel/auto/index.html",
      "404.html",
      "manifest.webmanifest",
      "sw.js",
    ]) {
      const text = await readFile(path.join(out, rel), "utf8");
      expect(text.length).toBeGreaterThan(100);
    }

    const home = await readFile(path.join(out, "index.html"), "utf8");
    expect(home).toContain("MIT Manipal Directory");
    expect(home).toContain("Quick actions");
    expect(home).toContain("data-random-tel");

    const hostelsHtml = await readFile(path.join(out, "hostels/index.html"), "utf8");
    for (const h of DATA.hostels) expect(hostelsHtml).toContain(h.block);

    // Every hostel vCard download button (icon-only) must have an accessible aria-label.
    const vcardButtons = hostelsHtml.match(/<button[^>]*data-vcard=[^>]*>/g) ?? [];
    expect(vcardButtons.length).toBeGreaterThan(0);
    for (const btn of vcardButtons) {
      expect(btn).toMatch(/aria-label="Download [^"]+"/);
    }

    const restHtml = await readFile(path.join(out, "restaurants/index.html"), "utf8");
    for (const r of DATA.restaurants) expect(restHtml).toContain(r.name.replace(/&/g, "&amp;"));

    const manifest = JSON.parse(await readFile(path.join(out, "manifest.webmanifest"), "utf8"));
    expect(manifest.short_name).toBe("Campus Directory");
    expect(manifest.icons.length).toBe(6);

    // Malformed percent-encoded URLs must return HTTP 400 rather than throwing.
    expect(resolveRequestPath("http://localhost:3000/%zz")).toBeNull();
    const handler = createStaticHandler(out);
    const badRes = await handler(new Request("http://localhost:3000/%zz"));
    expect(badRes.status).toBe(400);
    const okRes = await handler(new Request("http://localhost:3000/hostels/"));
    expect(okRes.status).toBe(200);
  });
});

describe("page switching", () => {
  const PAGE = '<!DOCTYPE html><script src="/assets/app.abc.js"></script>';

  async function loadWorker() {
    const listeners: Record<string, (e: unknown) => void> = {};
    const stores = new Map<string, Map<string, Response>>();
    const calls: string[] = [], modes: string[] = [];
    const state = { assetGate: undefined as Promise<void> | undefined, offline: false, full: false, now: 1_000_000, body: PAGE };
    const keyOf = (r: Request | string) => new URL(typeof r === "string" ? r : r.url, "https://site.test").href;
    const fetchMock = async (r: Request | string, init?: RequestInit) => {
      const url = keyOf(r);
      calls.push(new URL(url).pathname);
      modes.push(init?.cache ?? (typeof r === "string" ? "default" : r.cache));
      if (state.offline) throw new TypeError("offline");
      if (url.includes("/assets/")) await state.assetGate;
      if (url.includes("missing")) return new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
      return new Response(url.includes("/assets/") ? "js" : state.body, { headers: { "content-type": url.includes("/assets/") ? "text/javascript" : "text/html" } });
    };
    const caches = {
      keys: async () => [...stores.keys()],
      delete: async (n: string) => stores.delete(n),
      open: async (n: string) => {
        const m = stores.get(n) ?? new Map<string, Response>();
        stores.set(n, m);
        return {
          match: async (r: Request | string | { url: string }) => m.get(keyOf(r as Request))?.clone(),
          keys: async () => [...m.keys()].map((url) => ({ url })),
          put: async (r: Request | string, res: Response) => { if (state.full) throw new DOMException("full", "QuotaExceededError"); m.set(keyOf(r), res); },
          add: async (r: string) => { m.set(keyOf(r), await fetchMock(r)); },
        };
      },
    };
    const self = { location: { origin: "https://site.test" }, addEventListener: (t: string, fn: (e: unknown) => void) => { listeners[t] = fn; }, skipWaiting() {}, clients: { claim() {} } };
    const source = await readFile(path.join(process.cwd(), "public/sw.js"), "utf8");
    const boot = () => runInNewContext(source, { self, caches, fetch: fetchMock, URL, Response, Headers, Map, Set, Promise, setTimeout, Date: { now: () => state.now } });
    boot();
    const settle = () => Bun.sleep(5);
    return {
      calls, modes, state, stores, settle, restart: boot,
      lifecycle: async (type: "install" | "activate") => { let p: Promise<unknown> = Promise.resolve(); listeners[type]({ waitUntil: (x: Promise<unknown>) => { p = x; } }); await p; },
      send: async (data: unknown) => { let p: Promise<unknown> = Promise.resolve(); listeners.message({ data, waitUntil: (x: Promise<unknown>) => { p = x; } }); await p; },
      navigate: async (url: string, cache = "default") => {
        let p: Promise<Response> | undefined;
        listeners.fetch({ request: { method: "GET", mode: "navigate", cache, url: `https://site.test${url}` }, respondWith: (x: Promise<Response>) => { p = x; } });
        const res = await p!;
        await settle();
        return res.text();
      },
    };
  }

  test("warmed pages and their assets are served without the network, even after the worker restarts", async () => {
    const w = await loadWorker();
    await w.send({ warm: ["/hostels/", "/hostels", "/travel/"] });
    expect(w.calls.filter((c) => c === "/hostels/")).toHaveLength(1);
    expect(w.stores.get("assets-v3")?.has("https://site.test/assets/app.abc.js")).toBe(true);
    w.calls.length = 0;
    expect(await w.navigate("/hostels/")).toBe(PAGE);
    w.restart();
    expect(await w.navigate("/travel/")).toBe(PAGE);
    expect(w.calls).toEqual([]);
  });

  test("goes back to the network once a copy is over ten minutes old, on reload, and falls back offline", async () => {
    const w = await loadWorker();
    await w.send({ warm: ["/emergency/"] });
    w.state.body = "new number";
    expect(await w.navigate("/emergency/")).toBe(PAGE);
    expect(await w.navigate("/emergency/", "no-cache")).toBe("new number");
    w.state.body = "newer number";
    w.state.now += 10 * 60_000 + 1;
    expect(await w.navigate("/emergency/")).toBe("newer number");
    w.state.now += 60 * 60_000;
    w.state.offline = true;
    expect(await w.navigate("/emergency/")).toBe("newer number");
  });

  test("never stores error pages or query strings", async () => {
    const w = await loadWorker();
    await w.navigate("/missing/");
    await w.navigate("/tools/mail-to-warden/?data=private");
    expect([...(w.stores.get("pages-v4")?.keys() ?? [])]).toEqual(["https://site.test/tools/mail-to-warden/"]);
  });

  test("an upgrade keeps saved offline pages, and a failed install leaves the old worker alone", async () => {
    const w = await loadWorker();
    w.stores.set("pages-v3", new Map([["https://site.test/emergency/?utm=x", new Response("saved", { headers: { "content-type": "text/html" } })]]));
    w.state.offline = true;
    await expect(w.lifecycle("install")).rejects.toThrow("offline fallback");
    w.state.offline = false;
    await w.lifecycle("install");
    await w.lifecycle("activate");
    expect(w.stores.has("pages-v3")).toBe(false);
    w.state.offline = true;
    expect(await w.navigate("/emergency/")).toBe("saved");
    w.state.offline = false;
    expect(await w.navigate("/emergency/")).toBe(PAGE);
  });

  test("pages that cannot be copied during an upgrade stay available offline", async () => {
    const w = await loadWorker();
    w.stores.set("pages-v3", new Map([["https://site.test/emergency", new Response("saved", { headers: { "content-type": "text/html" } })]]));
    await w.lifecycle("install");
    w.state.full = true;
    await w.lifecycle("activate");
    expect(w.stores.has("pages-v3")).toBe(true);
    w.state.offline = true;
    expect(await w.navigate("/emergency/")).toBe("saved");
  });

  test("a slow background check cannot bring back an older page", async () => {
    const w = await loadWorker();
    let release = () => {};
    w.state.assetGate = new Promise<void>((r) => { release = r; });
    const slow = w.send({ warm: ["/emergency/"] });
    await w.settle();
    w.state.body = "new number";
    w.state.now += 1000;
    expect(await w.navigate("/emergency/", "no-cache")).toBe("new number");
    release();
    await slow;
    expect(await w.navigate("/emergency/")).toBe("new number");
  });

  test("history navigations recheck old copies, and a forced recheck ignores the trailing slash", async () => {
    const w = await loadWorker();
    await w.send({ warm: ["/hostels/"] });
    w.state.now += 11 * 60_000;
    await w.navigate("/hostels/", "force-cache");
    expect(w.modes.at(-1)).toBe("no-cache");
    w.calls.length = 0;
    await w.send({ warm: ["/hostels"], force: "/hostels" });
    expect(w.calls).toEqual(["/hostels/"]);
  });

  test("page scripts do not leak globals into each other", async () => {
    // One shared context, like one page: duplicate top-level let/const throw, and leaked vars show up as keys.
    const context = createContext({ document: { getElementById: () => null, querySelector: () => null }, window: {} });
    await buildSite();
    for (const f of new Bun.Glob("out/assets/{hostels,restaurants,search,favorites}.*.js").scanSync(".")) {
      runInContext(await Bun.file(f).text(), context);
    }
    expect(Object.keys(context).sort()).toEqual(["document", "window"]);
  });

  test("favorites refresh picks up changes made while the page was hidden", () => {
    const g = globalThis as Record<string, unknown>;
    const saved = { window: g.window, document: g.document, localStorage: g.localStorage };
    let raw: string | null = null;
    Object.assign(g, { window: { addEventListener() {} }, document: { addEventListener() {} }, localStorage: { getItem: () => raw, setItem() {} } });
    try {
      const store = createFavoritesStore();
      let notified = 0;
      store.subscribe(() => { notified++; });
      expect(store.size()).toBe(0);
      raw = JSON.stringify([{ id: "a", type: "hostel", name: "A", href: "/hostels/#a" }]);
      store.refresh();
      expect(store.has("a")).toBe(true);
      expect(notified).toBe(1);
    } finally {
      Object.assign(g, saved);
    }
  });
});
