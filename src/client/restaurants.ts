import { byOpenFirst, computeBoundaries, msUntilNextBoundary, resolveAllSchedules, type CompactSchedule, type OpenStatus } from "../lib/restaurant-hours.ts";

const list = document.getElementById("rest-list");
const sortBtn = document.getElementById("sort-btn");
const dataEl = document.getElementById("r-data");

if (list && sortBtn && dataEl) {
  const schedules: CompactSchedule[] = JSON.parse(dataEl.textContent || "[]");
  const boundaries = computeBoundaries(schedules);
  const cards = new Map<number, HTMLElement>();
  const origOrder: number[] = [];
  const names = new Map<number, string>();
  for (const el of list.querySelectorAll<HTMLElement>("[data-idx]")) {
    const idx = Number(el.dataset.idx);
    cards.set(idx, el); origOrder.push(idx); names.set(idx, el.dataset.name || "");
  }
  const collator = new Intl.Collator(undefined, { sensitivity: "variant" });
  const ascOrder = origOrder.slice().sort((a, b) => collator.compare(names.get(a)!, names.get(b)!));
  const descOrder = ascOrder.slice().reverse();

  let mode: null | "alpha-asc" | "alpha-desc" | "open-now" = null;
  let statuses: OpenStatus[] = [];
  let timer: number | null = null;

  const paintStatuses = () => {
    statuses = resolveAllSchedules(schedules, new Date());
    for (let i = 0; i < statuses.length; i++) {
      const card = cards.get(i), st = statuses[i];
      if (!card) continue;
      const badge = card.querySelector<HTMLElement>("[data-status]");
      const hours = card.querySelector<HTMLElement>("[data-hours]");
      const range = card.querySelector<HTMLElement>("[data-range]");
      if (badge) { badge.hidden = !st; if (st) { badge.textContent = st.open ? "Open" : "Closed"; badge.className = `badge ${st.open ? "b-open" : "b-closed"}`; } }
      if (hours && range) { hours.hidden = !st; if (st) range.textContent = st.range; }
    }
    if (mode === "open-now") reorder();
  };

  const reorder = () => {
    const order = mode === "alpha-asc" ? ascOrder : mode === "alpha-desc" ? descOrder : mode === "open-now" ? byOpenFirst(ascOrder, statuses, (i) => i) : origOrder;
    const frag = document.createDocumentFragment();
    for (const i of order) { const el = cards.get(i); if (el) frag.appendChild(el); }
    list.appendChild(frag);
    const ic = mode === "alpha-asc" ? "arrowUp" : mode === "alpha-desc" ? "arrowDown" : mode === "open-now" ? "clock" : "arrowUpDown";
    const lbl = mode === "alpha-asc" ? "A-Z" : mode === "alpha-desc" ? "Z-A" : mode === "open-now" ? "Open" : "Sort";
    sortBtn.innerHTML = `<svg class="i ic14" aria-hidden="true"><use href="#i-${ic}"/></svg><span>${lbl}</span>`;
  };

  const arm = () => {
    if (timer !== null) clearTimeout(timer);
    timer = window.setTimeout(() => { paintStatuses(); arm(); }, msUntilNextBoundary(boundaries, new Date()) + 50);
  };

  paintStatuses();
  arm();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { paintStatuses(); arm(); } });
  sortBtn.addEventListener("click", () => {
    mode = mode === null ? "alpha-asc" : mode === "alpha-asc" ? "alpha-desc" : mode === "alpha-desc" ? "open-now" : null;
    reorder();
  });
}
