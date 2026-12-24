export {};
const list = document.getElementById("hostel-list");
const btn = document.getElementById("sort-btn");

if (list && btn) {
  const cards = [...list.querySelectorAll<HTMLElement>("[data-idx]")];
  let mode: null | "asc" | "desc" = null;

  btn.addEventListener("click", () => {
    mode = mode === null ? "asc" : mode === "asc" ? "desc" : null;
    const sorted = mode === null
      ? cards.slice().sort((a, b) => Number(a.dataset.idx) - Number(b.dataset.idx))
      : cards.slice().sort((a, b) => {
          const na = Number(a.dataset.num), nb = Number(b.dataset.num);
          if (na !== nb) return mode === "asc" ? na - nb : nb - na;
          const ba = a.dataset.block || "", bb = b.dataset.block || "";
          return mode === "asc" ? ba.localeCompare(bb) : bb.localeCompare(ba);
        });
    const frag = document.createDocumentFragment();
    for (const c of sorted) frag.appendChild(c);
    list.appendChild(frag);
    const ic = mode === "asc" ? "arrowUp" : mode === "desc" ? "arrowDown" : "arrowUpDown";
    const lbl = mode === "asc" ? "1→9" : mode === "desc" ? "9→1" : "Sort";
    btn.innerHTML = `<svg class="i ic14" aria-hidden="true"><use href="#i-${ic}"/></svg><span>${lbl}</span>`;
  });
}
