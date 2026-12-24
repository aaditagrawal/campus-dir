import { esc } from "../lib/core.ts";
import { SearchEngine, type SearchItem, type SerializedSearchIndex } from "../lib/search.ts";

const overlay = document.querySelector<HTMLElement>(".s-overlay");
const input = document.getElementById("s-input") as HTMLInputElement | null;
const list = document.getElementById("s-list");
const closeBtn = document.getElementById("s-close");

function closeSearch(): void {
  const ref = document.referrer;
  if (history.length > 1 && ref) {
    try {
      if (new URL(ref).origin === location.origin) { history.back(); return; }
    } catch {}
  }
  location.assign("/");
}

if (overlay && input && list) {
  let engine: SearchEngine | null = null;
  let results: SearchItem[] = [];
  let selected = 0;

  const paint = () => {
    if (!results.length) {
      list.innerHTML = '<li class="sm muted" style="padding:0.75rem 1rem">No results</li>';
      return;
    }
    list.innerHTML = results.map((r, i) =>
      `<li><button type="button" class="s-item${i === selected ? " sel" : ""}" data-i="${i}"><div class="sm"><span style="font-weight:500">${esc(r.title)}</span>${r.subtitle ? `<span class="muted"> • ${esc(r.subtitle)}</span>` : ""}</div><div class="xs muted" style="margin-top:0.125rem">${esc(r.section)}</div></button></li>`,
    ).join("");
  };

  const setSelected = (next: number) => {
    if (!results.length) return;
    const prevBtn = list.querySelector<HTMLElement>(`.s-item[data-i="${selected}"]`);
    if (prevBtn) prevBtn.classList.remove("sel");
    selected = next;
    const nextBtn = list.querySelector<HTMLElement>(`.s-item[data-i="${selected}"]`);
    if (nextBtn) { nextBtn.classList.add("sel"); nextBtn.scrollIntoView({ block: "nearest" }); }
  };

  const run = () => {
    if (!engine) return;
    const q = input.value;
    results = q ? engine.search(q) : engine.sampleSuggestions(8);
    selected = 0;
    paint();
  };

  input.focus();
  input.addEventListener("input", run);
  input.addEventListener("keydown", (e) => {
    if (!results.length) return;
    if (e.key === "Enter") { e.preventDefault(); const r = results[selected]; if (r?.href) location.assign(r.href); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setSelected((selected + 1) % results.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((selected - 1 + results.length) % results.length); }
  });

  list.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLElement>(".s-item");
    if (!btn) return;
    const r = results[Number(btn.dataset.i)];
    if (r?.href) location.assign(r.href);
  });
  list.addEventListener("mousemove", (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLElement>(".s-item");
    if (!btn) return;
    const idx = Number(btn.dataset.i);
    if (idx !== selected) setSelected(idx);
  });

  closeBtn?.addEventListener("click", closeSearch);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSearch(); }
  }, true);

  const indexUrl = overlay.dataset.index;
  if (indexUrl) {
    fetch(indexUrl)
      .then((r) => r.json() as Promise<SerializedSearchIndex>)
      .then((data) => { engine = new SearchEngine(data); run(); })
      .catch(() => { results = []; paint(); });
  }
}
