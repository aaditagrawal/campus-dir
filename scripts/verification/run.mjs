import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { getAllSearchItems } from "../../src/lib/search.ts";
import {
  searchDirectory,
  loadFuzzyEngine,
  isFuzzyEngineReady,
} from "../../src/lib/search-index.ts";
import { msUntilNextBoundary, resolveAll } from "../../src/lib/restaurant-hours.ts";

// Check every model even if one fails. A skipped export can otherwise exit 0.
function check(file) {
  const run = spawnSync("tla", [file, "-noTE", "-deadlock", "-continue"], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  if (run.error) throw run.error;
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  if (run.status !== 0 || /tla-ts (calls no|checks \d+ of)/.test(run.stderr + run.stdout)) {
    process.exitCode = run.status || 1;
  }
}

check("scripts/verification/theme.tla.ts");
check("scripts/verification/random.tla.ts");

async function model(name, source) {
  const dir = await mkdtemp(join(tmpdir(), "campus-tla-"));
  try {
    const file = join(dir, `${name}.tla.ts`);
    await writeFile(file, source);
    check(file);
  } finally {
    await rm(dir, { recursive: true });
  }
}

// The checker cannot use host localStorage. Supply lexical browser bindings and
// make the store's exports internal so only the bounded actions below can run.
const store = (await readFile("src/lib/favorites-store.ts", "utf8")).replaceAll(/^export /gm, "");
function browser(initial) {
  return `
function item(id: string) { return { id, type: "restaurant", name: id, href: "/restaurants" }; }
let disk = JSON.stringify(${JSON.stringify(initial)}.map(item));
let denied = false;
const localStorage = {
  getItem() { if (denied) throw new Error("Storage denied"); return disk; },
  setItem(key, value) { if (denied) throw new Error("Storage denied"); disk = value; }
};
const window = { addEventListener() {}, setTimeout: () => 1 };
const globalThis = { window };
const document = { addEventListener() {} };
const console = { error() {} };
${store}
function names(items) { return items.map(entry => entry.name).join(""); }
let visible = "";
subscribeToCollection(() => { visible = names(getFavorites()); });
visible = names(getFavorites());
`;
}

function checkOrder(initial) {
  return model(
    `order-${initial || "empty"}`,
    `${browser([...initial])}
let expected = "${initial}";
let path = "";
export function toggle(id: "a" | "b") {
  if (path.length >= 4) return;
  expected = expected.includes(id) ? expected.replace(id, "") : expected + id;
  toggleFavorite(item(id));
  path += id;
}
export function flush() {
  if (path.length >= 5) return;
  flushPersist();
  path += "!";
}
export function retainsSaveOrder() {
  return visible === expected && (!path.endsWith("!") || names(JSON.parse(disk)) === expected);
}`,
  );
}
await checkOrder("");
await checkOrder("ab");

await model(
  "notify",
  `${browser(["a"])}
let saved = false;
let renamed = false;
let delivered = false;
let flushed = false;
export function saveB() {
  if (saved) return;
  toggleFavorite(item("b"));
  saved = true;
}
export function renameAInOtherTab() {
  if (renamed || flushed) return;
  disk = JSON.stringify([{ ...item("a"), name: "updated" }]);
  renamed = true;
}
export function deliverStorageEvent() {
  if (!renamed || delivered) return;
  mergeRemote();
  delivered = true;
}
export function flush() {
  if (!saved || flushed) return;
  flushPersist();
  flushed = true;
}
export function collectionSeesMergedNames() {
  const expected = (renamed && (delivered || flushed) ? "updated" : "a") + (saved ? "b" : "");
  return visible === expected && (!flushed || names(JSON.parse(disk)) === expected);
}`,
);

await model(
  "denied",
  `${browser(["a"])}
let step = 0;
export function saveB() {
  if (step !== 0) return;
  toggleFavorite(item("b"));
  step = 1;
}
export function flushWithStorageBlocked() {
  if (step !== 1) return;
  denied = true;
  flushPersist();
  denied = false;
  step = 2;
}
export function retryOnNextEdit() {
  if (step !== 2) return;
  toggleFavorite(item("c"));
  flushPersist();
  step = 3;
}
export function keepsKnownItems() {
  return visible === (step === 0 ? "a" : step === 3 ? "abc" : "ab") &&
    names(JSON.parse(disk)) === (step === 3 ? "abc" : "a");
}`,
);

// Minimal ESTree and scope fields read by the two rules' shared classifier.
await model(
  "reflect",
  `
import { isGlobalReflectMethodCall } from ${JSON.stringify(resolve("tools/oxlint/anti-slop/shared/reflect-method.ts"))};
let name = "set";
let style = "dot";
let globalRef = true;
export function call(method: "get" | "apply" | "set", access: "dot" | "literal" | "template" | "dynamic", global: boolean) {
  name = method;
  style = access;
  globalRef = global;
}
function reports(rule: string) {
  const scope = { set: new Map([["Reflect", { defs: [{}] }]]), upper: null };
  const source = { isGlobalReference: () => globalRef, getScope: () => scope };
  const property = style === "dot" ? { type: "Identifier", name }
    : style === "literal" ? { type: "Literal", value: name }
    : style === "template" ? { type: "TemplateLiteral", expressions: [], quasis: [{ value: { cooked: name } }] }
    : { type: "TemplateLiteral", expressions: [{ type: "Identifier", name: "suffix" }],
        quasis: [{ value: { cooked: name } }, { value: { cooked: "" } }] };
  const callee = { object: { type: "Identifier", name: "Reflect" }, computed: style !== "dot", property };
  return isGlobalReflectMethodCall(source, callee, rule);
}
export function exactlyGet() { return reports("get") === (name === "get" && globalRef && style !== "dynamic"); }
export function exactlyApply() { return reports("apply") === (name === "apply" && globalRef && style !== "dynamic"); }
`,
);

// Bun loads the JSON, path aliases and MiniSearch. Check finite observations,
// not the internals of the search engine, Date or Intl, in these two models.
const directory = new Set(getAllSearchItems().map((entry) => entry.href));
const queries = [
  "",
  "  ",
  "a",
  "hostel",
  "Manipal SF",
  "+91 70906 41985",
  "restrant",
  "a ".repeat(31),
];
function searchRows() {
  return queries.map((query) => {
    const hits = searchDirectory(query);
    return [hits.length, hits.every((hit) => directory.has(hit.href))];
  });
}
const cold = searchRows();
await loadFuzzyEngine();
if (!isFuzzyEngineReady()) throw new Error("Missing warm search observations");
await model(
  "search",
  `
const rows = ${JSON.stringify([cold, searchRows()])};
let engine = 0;
let query = 0;
export function load() { engine = 1; }
export function type(index: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) { query = index; }
export function boundedDirectoryResults() {
  return rows[engine][query][1] && rows[engine][query][0] <= (query < 2 ? 0 : 10);
}`,
);

// Scan backwards into the previous week to include Saturday-to-Sunday changes.
const days = Array.from({ length: 7 }, () => [Infinity, -Infinity]);
const sunday = Date.parse("2024-01-07T00:00:00+05:30");
let nextChange = Infinity;
let later = "";
for (let minute = 20159; minute >= 0; minute--) {
  const now = new Date(sunday + minute * 60000);
  const current = JSON.stringify(resolveAll(now));
  if (current !== later) nextChange = minute + 1;
  later = current;
  if (minute >= 10080) continue;
  const day = days[Math.floor(minute / 1440)];
  const sleep = msUntilNextBoundary(now);
  day[0] = Math.min(day[0], sleep);
  day[1] = Math.max(day[1], sleep - (nextChange - minute) * 60000);
}
await model(
  "hours",
  `
const bounds = ${JSON.stringify(days)};
let day = 0;
export function tomorrow() { day = (day + 1) % 7; }
export function wakesBeforeOrAtChange() { return bounds[day][0] > 0 && bounds[day][1] <= 0; }
`,
);
