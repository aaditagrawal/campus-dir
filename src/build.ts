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
    Bun.build({ entrypoints: entries, outdir: ASSETS_DIR, target: "browser", minify: true, naming: "[name].[hash].[ext]" }),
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

if (import.meta.main) {
  const res = await buildSite();
  const serve = process.argv.includes("--dev") || process.argv.includes("--prod");
  if (!serve) {
    console.log(`Built ${res.files} assets in ${res.ms.toFixed(1)}ms`);
  } else {
    const port = Number(process.env.PORT ?? 3000);
    if (process.argv.includes("--dev")) {
      let t: ReturnType<typeof setTimeout> | null = null;
      const rebuild = () => { if (t) clearTimeout(t); t = setTimeout(() => buildSite().then((r) => console.log(`Rebuilt in ${r.ms.toFixed(1)}ms`)).catch(console.error), 30); };
      watch(path.join(ROOT, "src"), { recursive: true }, rebuild);
      watch(path.join(ROOT, "public"), { recursive: true }, rebuild);
    }
    Bun.serve({
      port,
      async fetch(req) {
        const clean = path.normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
        const tries = clean.endsWith("/") ? [path.join(OUT, clean, "index.html")] : [path.join(OUT, clean), path.join(OUT, clean, "index.html")];
        for (const fp of tries) {
          const f = Bun.file(fp);
          if (await f.exists()) return new Response(f, fp.endsWith(".webmanifest") ? { headers: { "Content-Type": "application/manifest+json" } } : undefined);
        }
        return new Response(Bun.file(path.join(OUT, "404.html")), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
      },
    });
    console.log(`Ready in ${res.ms.toFixed(1)}ms -> http://localhost:${port}`);
  }
}
