import { buildSite } from "../src/build.ts";
import { DATA, getAllSearchItems } from "../src/lib/corpus.ts";
import { byOpenFirst, compileSchedules, resolveAllSchedules } from "../src/lib/restaurant-hours.ts";
import { buildSerializedIndex, SearchEngine, type SearchItem } from "../src/lib/search.ts";

function makeRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

function bench(label: string, iters: number, fn: () => void): number {
  for (let i = 0; i < Math.min(500, iters); i++) fn();
  const t0 = performance.now();
  for (let i = 0; i < iters; i++) fn();
  const ms = performance.now() - t0;
  console.log(`  ${label.padEnd(34)} ${ms.toFixed(2).padStart(7)}ms  (${((iters / ms) * 1000 / 1e3).toFixed(1)}K ops/s)`);
  return ms;
}

const buildRes = await buildSite();
console.log(`build: ${buildRes.ms.toFixed(1)}ms (${buildRes.files} assets)`);

const items = getAllSearchItems();
const serialized = buildSerializedIndex(items);
const engine = new SearchEngine(serialized);

type Probe = { query: string; target: SearchItem };
const nameProbes: Probe[] = [];
for (const it of items) {
  const t = it.title.trim();
  if (t.length < 3) continue;
  nameProbes.push({ query: t, target: it });
  for (let l = 3; l < t.length; l++) nameProbes.push({ query: t.slice(0, l), target: it });
  nameProbes.push({ query: t.toLowerCase(), target: it });
}

const phoneProbes: Probe[] = [];
for (const it of items) {
  for (const p of it.phones ?? []) {
    const d = p.replace(/\D/g, "");
    if (d.length < 10) continue;
    for (const l of [4, 6, 10]) phoneProbes.push({ query: d.slice(-10).slice(0, l), target: it });
  }
}

const rng = makeRandom(0x7900);
const typoProbes: Probe[] = [];
for (const it of items) {
  const t = it.title.trim();
  if (t.length < 6) continue;
  const drop = Math.floor(rng() * (t.length - 2)) + 1;
  typoProbes.push({ query: t.slice(0, drop) + t.slice(drop + 1), target: it });
  const at = Math.floor(rng() * (t.length - 2)) + 1;
  typoProbes.push({ query: t.slice(0, at) + t[at + 1] + t[at] + t.slice(at + 2), target: it });
}

const groupedProbes: Probe[] = [];
for (const it of items) {
  for (const p of it.phones ?? []) {
    if (!/\d\s+\d/.test(p)) continue;
    groupedProbes.push({ query: p, target: it });
    groupedProbes.push({ query: p.replace(/^\+\d+\s*/, ""), target: it });
  }
}

const dashProbes: Probe[] = [];
for (const it of items) {
  for (const m of (it.subtitle ?? "").matchAll(/([A-Za-z0-9]+)[–-]([A-Za-z0-9]+)/g)) {
    dashProbes.push({ query: m[1], target: it });
    dashProbes.push({ query: m[2], target: it });
  }
}

function recall(label: string, set: Probe[]) {
  let top10 = 0, first = 0, empty = 0;
  for (const p of set) {
    const hits = engine.search(p.query);
    if (!hits.length) empty++;
    const i = hits.findIndex((h) => h.href === p.target.href && h.title === p.target.title);
    if (i >= 0) top10++;
    if (i === 0) first++;
  }
  const pct = (n: number) => `${((n / set.length) * 100).toFixed(1)}%`;
  console.log(`  ${label.padEnd(28)} top10: ${pct(top10).padStart(6)}  1st: ${pct(first).padStart(6)}  empty: ${pct(empty).padStart(6)}`);
}

console.log(`\nsearch recall (corpus: ${items.length} entries)`);
recall(`names (${nameProbes.length})`, nameProbes);
recall(`phones (${phoneProbes.length})`, phoneProbes);
recall(`typos (${typoProbes.length})`, typoProbes);
recall(`grouped phones (${groupedProbes.length})`, groupedProbes);
recall(`en-dash ranges (${dashProbes.length})`, dashProbes);

console.log("\nthroughput");
let c = 0;
bench("search keystrokes (3K)", 3_000, () => { engine.search(nameProbes[c++ % nameProbes.length].query); });
const shorts = ["t", "bl", "ma", "ho", "ca", "s", "re", "wa"];
c = 0;
bench("search short queries (3K)", 3_000, () => { engine.search(shorts[c++ & 7]); });
c = 0;
bench("search typos (380)", 380, () => { engine.search(typoProbes[c++ % typoProbes.length].query); });
bench("suggestions (200K)", 200_000, () => { engine.sampleSuggestions(8); });
const schedules = compileSchedules(DATA.restaurants);
const idxs = schedules.map((_, i) => i);
const now = new Date("2026-10-04T14:00:00Z");
bench("restaurant resolveAll (100K)", 100_000, () => { resolveAllSchedules(schedules, now); });
const st = resolveAllSchedules(schedules, now);
bench("restaurant byOpenFirst (200K)", 200_000, () => { byOpenFirst(idxs, st, (i) => i); });
