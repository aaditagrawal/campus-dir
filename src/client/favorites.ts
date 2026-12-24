import { buildVCard, esc, type FavoriteItem, type FavoriteType } from "../lib/core.ts";

const ic = (name: string, cls = "ic14") => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const SECTIONS: readonly [FavoriteType, string][] = [
  ["restaurant", "Restaurants"],
  ["hostel", "Hostels"],
  ["emergency", "Emergency Contacts"],
  ["service", "Services"],
  ["travel", "Travel"],
  ["academic", "Academic Resources"],
  ["campus-life", "Campus Life"],
  ["tool", "Tools"],
  ["grievance", "Grievance Redressal"],
];

const dirHref = (href: string): string => {
  if (/^https?:\/\//.test(href)) return href;
  const h = href.indexOf("#");
  const p = h === -1 ? href : href.slice(0, h);
  return `${p.endsWith("/") ? p : p + "/"}${h === -1 ? "" : href.slice(h)}`;
};

const root = document.getElementById("fav-root");
const store = window.__favStore;

if (root && store) {
  let copied: string | null = null;
  let copyTimer: number | null = null;

  const render = () => {
    const items = store.getAll();
    const header = `<div class="page-bar" style="margin-bottom:0"><div><h1 class="h1" style="margin-bottom:0.25rem">Your Favorites</h1><p class="muted">${items.length === 0 ? "No favorites yet. Start adding items from any page!" : `${items.length} item${items.length !== 1 ? "s" : ""} saved`}</p></div>${items.length ? `<button type="button" data-clear-all class="btn btn-o btn-sm btn-dest">${ic("trash2", "ic16")}Clear All</button>` : ""}</div>`;

    if (!items.length) {
      root.innerHTML = `${header}<div class="card empty-card">${ic("star", "ic48 empty-ic")}<h3 style="font-family:var(--sans);font-size:1.125rem;font-weight:500;margin-bottom:0.5rem">No favorites yet</h3><p class="sm muted" style="max-width:28rem;margin:0 auto 1.5rem">Browse through restaurants, hostels, emergency contacts, services, or travel options and click the star icon to add them to your favorites.</p><div class="acts" style="justify-content:center"><a href="/restaurants/" class="btn btn-o btn-sm">Browse Restaurants</a><a href="/emergency/" class="btn btn-o btn-sm">Emergency Contacts</a><a href="/hostels/" class="btn btn-o btn-sm">Hostels</a></div></div>`;
      return;
    }

    const grouped = new Map<FavoriteType, FavoriteItem[]>();
    for (const it of items) {
      const b = grouped.get(it.type);
      if (b) b.push(it);
      else grouped.set(it.type, [it]);
    }

    const body = SECTIONS.map(([type, label]) => {
      const list = grouped.get(type);
      if (!list) return "";
      return `<section><h2 class="h2" style="margin-bottom:1rem">${label}</h2><div class="grid2-md">${list.map((it) => {
        const ext = it.href.startsWith("http");
        const href = esc(ext ? it.href : dirHref(it.href));
        const extAttrs = ext ? ' target="_blank" rel="noreferrer"' : "";
        const phones = (it.phones ?? []).map((p) => `<div class="fav-ph">${ic("phone", "ic16 muted")}<a href="tel:${esc(p)}" class="hover-u">${esc(p)}</a><button type="button" data-copy-phone="${esc(p)}" class="btn btn-g btn-xs">${ic(copied === p ? "check" : "copy")}</button></div>`).join("");
        const vcfBtn = it.phones?.length
          ? `<button type="button" data-vcard-name="${esc(it.name)}" data-vcard="${esc(buildVCard({ name: it.name, phones: it.phones }))}" class="btn btn-o btn-sm" title="Download vCard">${ic("download")}</button>`
          : "";
        return `<div class="card"><div class="card-hd"><a href="${href}"${extAttrs} class="hover-u"><div class="card-t">${esc(it.name)}</div></a>${it.subtitle ? `<p class="sm muted">${esc(it.subtitle)}</p>` : ""}</div><div class="card-bd">${phones ? `<div style="display:flex;flex-direction:column;gap:0.5rem">${phones}</div>` : ""}<div class="fav-acts"><a href="${href}"${extAttrs} class="btn btn-o btn-sm grow">${ic("externalLink")}${ext ? "Open Link" : "View Details"}</a>${vcfBtn}<button type="button" data-remove-fav="${esc(it.id)}" class="btn btn-g btn-sm btn-dest" title="Remove from favorites">${ic("trash2")}</button></div></div></div>`;
      }).join("")}</div></section>`;
    }).join("");

    root.innerHTML = `${header}<div class="stack">${body}</div>`;
  };

  root.addEventListener("click", (e) => {
    const t = e.target as Element | null;
    if (!t?.closest) return;
    if (t.closest("[data-clear-all]")) {
      if (confirm("Are you sure you want to clear all favorites?")) store.clearAll();
      return;
    }
    const rm = t.closest<HTMLElement>("[data-remove-fav]");
    if (rm) {
      store.remove(rm.dataset.removeFav || "");
      return;
    }
    const cp = t.closest<HTMLElement>("[data-copy-phone]");
    if (cp) {
      const phone = cp.dataset.copyPhone || "";
      navigator.clipboard?.writeText(phone).then(() => {
        copied = phone;
        render();
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => { copied = null; render(); }, 2000);
      }).catch(() => {});
    }
  });

  render();
  store.subscribe(render);
}
