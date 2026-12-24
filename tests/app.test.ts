import { afterEach, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { runInNewContext } from "node:vm";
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
