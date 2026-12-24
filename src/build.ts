import { watch } from "node:fs";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAllSearchItems } from "./lib/corpus.ts";
import { buildSerializedIndex } from "./lib/search.ts";
import { MANIFEST, renderAllRoutes, type Assets } from "./pages.ts";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "out");
const ASSETS_DIR = path.join(OUT, "assets");
const hash = (d: string) => Bun.hash(d).toString(36).slice(0, 8);
const minCss = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{:;,}])\s*/g, "$1").replace(/;}/g, "}").trim();

export async function buildSite(): Promise<{ files: number; ms: number }> {
  const t0 = performance.now();
  await rm(OUT, { recursive: true, force: true });
  await mkdir(ASSETS_DIR, { recursive: true });

  const entries = ["app", "restaurants", "hostels", "favorites", "search", "warden"].map((n) => path.join(ROOT, `src/client/${n}.ts`));
  const [bundle, rawCss] = await Promise.all([
    Bun.build({ entrypoints: entries, outdir: ASSETS_DIR, target: "browser", format: "iife", minify: true, naming: "[name].[hash].[ext]" }),
    Bun.file(path.join(ROOT, "src/styles.css")).text(),
    cp(path.join(ROOT, "public"), OUT, { recursive: true }),
  ]);
  if (!bundle.success) throw new Error(bundle.logs.map((l) => l.message).join("\n"));

  const js: Record<string, string> = {};
  for (const o of bundle.outputs) { const f = path.basename(o.path); js[f.split(".")[0]] = `/assets/${f}`; }

  const css = minCss(rawCss), cssFile = `app.${hash(css)}.css`;
  const searchJson = JSON.stringify(buildSerializedIndex(getAllSearchItems())), searchFile = `search-index.${hash(searchJson)}.json`;
  const assets: Assets = { css: `/assets/${cssFile}`, appJs: js.app, pageJs: js, searchIndex: `/assets/${searchFile}` };
  const routes = renderAllRoutes(assets);

  await Promise.all([
    writeFile(path.join(ASSETS_DIR, cssFile), css),
    writeFile(path.join(ASSETS_DIR, searchFile), searchJson),
    writeFile(path.join(OUT, "manifest.webmanifest"), JSON.stringify(MANIFEST)),
    ...Object.entries(routes).map(([rel, html]) => {
      const dest = path.join(OUT, rel);
      return mkdir(path.dirname(dest), { recursive: true }).then(() => writeFile(dest, html));
    }),
  ]);
  return { files: Object.keys(routes).length + 3 + bundle.outputs.length, ms: performance.now() - t0 };
}

export function resolveRequestPath(reqUrl: string): string | null {
  try {
    return path.normalize(decodeURIComponent(new URL(reqUrl).pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
  } catch {
    return null;
  }
}

export function createStaticHandler(outDir = OUT) {
  return async function fetch(req: Request): Promise<Response> {
    const clean = resolveRequestPath(req.url);
    if (clean === null) return new Response("Bad Request", { status: 400 });
    const tries = clean.endsWith("/") ? [path.join(outDir, clean, "index.html")] : [path.join(outDir, clean), path.join(outDir, clean, "index.html")];
    for (const fp of tries) {
      const f = Bun.file(fp);
      if (await f.exists()) return new Response(f, fp.endsWith(".webmanifest") ? { headers: { "Content-Type": "application/manifest+json" } } : undefined);
    }
    return new Response(Bun.file(path.join(outDir, "404.html")), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  };
}

if (import.meta.main) {
  const res = await buildSite();
  const serve = process.argv.includes("--dev") || process.argv.includes("--prod");
  if (!serve) {
    console.log(`Built ${res.files} assets in ${res.ms.toFixed(1)}ms`);
  } else {
    const port = Number(process.env.PORT ?? 3000);
    if (process.argv.includes("--dev")) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let building = false;
      let pending = false;

      const runRebuild = async () => {
        if (building) { pending = true; return; }
        building = true;
        try {
          // Spawn a fresh process so Bun reloads edited src/data/*.json, templates, and modules.
          const proc = Bun.spawn([process.execPath, path.join(ROOT, "src/build.ts")], {
            cwd: ROOT,
            stdout: "inherit",
            stderr: "inherit",
          });
          const code = await proc.exited;
          if (code !== 0) console.error(`Rebuild failed (exit ${code})`);
        } catch (err) {
          console.error(err);
        } finally {
          building = false;
          if (pending) { pending = false; void runRebuild(); }
        }
      };

      const scheduleRebuild = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { timer = null; void runRebuild(); }, 50);
      };
      watch(path.join(ROOT, "src"), { recursive: true }, scheduleRebuild);
      watch(path.join(ROOT, "public"), { recursive: true }, scheduleRebuild);
    }
    Bun.serve({
      port,
      fetch: createStaticHandler(OUT),
    });
    console.log(`Ready in ${res.ms.toFixed(1)}ms -> http://localhost:${port}`);
  }
}
