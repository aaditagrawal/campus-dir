import { afterEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeRandom } from "../perf/harness.ts";

const item = (id) => ({ id, type: "restaurant", name: id, href: "/restaurants" });
const key = "mit-directory-favorites";
const originals = Object.getOwnPropertyDescriptors(globalThis);
afterEach(() => {
  for (const property of ["localStorage", "window", "document"]) {
    if (originals[property]) Object.defineProperty(globalThis, property, originals[property]);
    else delete globalThis[property];
  }
});

let instance = 0;
async function tab(initial) {
  const disk = new Map([[key, JSON.stringify(initial.map(item))]]);
  const events = new Map();
  const browser = {
    localStorage: { getItem: (k) => disk.get(k), setItem: (k, value) => disk.set(k, value) },
    window: {
      addEventListener: (event, handler) => events.set(event, handler),
      setTimeout: () => 1,
    },
    document: { addEventListener() {} },
  };
  Object.assign(globalThis, browser);
  const store = await import(`../../src/lib/favorites-store.ts?tab=${instance++}`);
  let visible;
  const update = () => {
    visible = store.getFavorites().map((entry) => entry.name);
  };
  store.subscribeToCollection(update);
  update();
  return {
    store,
    disk,
    flush: () => events.get("pagehide")(),
    merge: () => events.get("storage")({ key }),
    visible: () => visible,
    saved: () => JSON.parse(disk.get(key)).map((entry) => entry.name),
  };
}

test.each([
  ["", "aaba"],
  ["ab", "aa"],
])("saving again appends after flush: %s → %s", async (start, path) => {
  const t = await tab([...start]);
  for (const id of path) t.store.toggleFavorite(item(id));
  expect(t.visible()).toEqual(["b", "a"]);
  t.flush();
  expect(t.saved()).toEqual(["b", "a"]);
  t.merge();
  expect(t.visible()).toEqual(["b", "a"]);
});

test("a remote snapshot cannot move a re-saved item back to its old position", async () => {
  const t = await tab(["a", "b"]);
  t.store.removeFavorite("a");
  t.store.toggleFavorite(item("a"));
  t.disk.set(key, JSON.stringify([item("a"), item("b"), item("c")]));
  t.merge();
  expect(t.visible()).toEqual(["b", "c", "a"]);
  t.flush();
  expect(t.saved()).toEqual(["b", "c", "a"]);
});

test("a flush publishes a remote name change before the delayed storage event", async () => {
  const t = await tab(["a"]);
  t.store.toggleFavorite(item("b"));
  t.disk.set(key, JSON.stringify([{ ...item("a"), name: "updated" }]));
  t.flush();
  expect(t.saved()).toEqual(["updated", "b"]);
  expect(t.visible()).toEqual(t.saved());
});

test("blocked storage preserves the last good snapshot and the pending edit", async () => {
  const t = await tab(["a"]);
  t.store.toggleFavorite(item("b"));
  const storage = globalThis.localStorage;
  const denied = () => {
    throw new Error("Storage denied");
  };
  globalThis.localStorage = { getItem: denied, setItem: denied };
  t.flush();
  expect(t.visible()).toEqual(["a", "b"]);
  expect(t.saved()).toEqual(["a"]);
  globalThis.localStorage = storage;
  t.store.toggleFavorite(item("c"));
  t.flush();
  expect(t.saved()).toEqual(["a", "b", "c"]);
});

test("xorshift32 uses a logical right shift even when the first mix sets every bit", () => {
  const next = makeRandom(0xfc001fff);
  expect([next(), next(), next()].map((n) => n * 2 ** 32)).toEqual([
    1015808, 4059101415, 862035377,
  ]);
});

test("Oxlint recognizes static global Reflect templates and leaves shadowed and dynamic calls alone", () => {
  const directory = mkdtempSync(join(tmpdir(), "campus-lint-"));
  try {
    const file = join(directory, "calls.ts");
    writeFileSync(
      file,
      [
        'Reflect[`get`]({}, "x");',
        "Reflect[`apply`](f, null, []);",
        'Reflect[`get${suffix}`]({}, "x");',
        "function local(Reflect) { Reflect[`apply`](f, null, []); }",
      ].join("\n"),
    );
    const run = spawnSync(
      "node_modules/.bin/oxlint",
      ["-c", ".oxlintrc.json", "--no-ignore", "--format=json", file],
      { encoding: "utf8" },
    );
    expect(run.signal).toBeNull();
    const { diagnostics } = JSON.parse(run.stdout);
    expect(
      diagnostics
        .filter((d) => d.code.startsWith("anti-slop(no-reflect-"))
        .map((d) => [d.labels[0].span.line, d.code])
        .sort(),
    ).toEqual([
      [1, "anti-slop(no-reflect-get)"],
      [2, "anti-slop(no-reflect-apply)"],
    ]);
  } finally {
    rmSync(directory, { recursive: true });
  }
});
