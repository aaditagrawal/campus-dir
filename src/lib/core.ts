export type Theme = "system" | "light" | "dark";
export type FavoriteType = "restaurant" | "hostel" | "emergency" | "service" | "travel" | "academic" | "campus-life" | "tool" | "grievance";
export type FavoriteItem = { id: string; type: FavoriteType; name: string; href: string; phones?: string[]; subtitle?: string };
export type ResourceItem = { name: string; description: string; url: string; altUrl?: string; source?: string; checkedOn?: string; campus?: string; appliesTo?: string; steps?: string[]; keywords?: string[] };
export type ResourceSection = { section: string; items: ResourceItem[] };

const isWs = (c: number) =>
  c === 32 || (c < 128 ? c >= 9 && c <= 13 : c === 160 || c === 5760 || (c >= 8192 && c <= 8202) || c === 8232 || c === 8233 || c === 8239 || c === 8287 || c === 12288 || c === 65279);

function buildSlug(input: string, fold: boolean): string {
  let out = "", saw = false, sep = false, dash = false;
  for (let i = 0; i < input.length; i++) {
    let c = input.charCodeAt(i);
    if (fold && c >= 65 && c <= 90) c += 32;
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) {
      if (sep) { if (saw || dash) out += "-"; sep = dash = false; }
      out += String.fromCharCode(c);
      saw = true;
    } else if (c === 45) sep = dash = true;
    else if (isWs(c)) sep = true;
  }
  return sep && dash ? out + "-" : out;
}

const slugCache = new Map<string, string>();
export function slugifyUncached(input: string): string {
  for (let i = 0; i < input.length; i++) {
    if (input.charCodeAt(i) > 127) return buildSlug(input.toLowerCase().normalize("NFKD"), false);
  }
  return buildSlug(input, true);
}
export function slugify(input: string): string {
  let v = slugCache.get(input);
  if (v !== undefined) return v;
  v = slugifyUncached(input);
  if (slugCache.size >= 2048) slugCache.clear();
  slugCache.set(input, v);
  return v;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;"));
export const telHref = (phone: string) => phone.replace(/\s+/g, "");
export const telDigits = (phone: string) => phone.replace(/[^\d+]/g, "");
export const linkify = (text: string) => esc(text).replace(/(https?:\/\/[^\s<]+)/g, '<a class="note-link" href="$1" target="_blank" rel="noopener noreferrer">$1</a>');

export function buildVCard(v: { name: string; phones?: string[]; email?: string; emails?: string[]; address?: string; org?: string; title?: string }): string {
  const emails = [...new Set([...(v.email ? [v.email] : []), ...(v.emails ?? [])].filter(Boolean))];
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${v.name}`,
    v.org && `ORG:${v.org}`,
    v.title && `TITLE:${v.title}`,
    ...(v.phones ?? []).map((p) => `TEL;TYPE=CELL:${p}`),
    ...emails.map((e) => `EMAIL;TYPE=INTERNET:${e}`),
    v.address && `ADR;TYPE=WORK:;;${v.address}`,
    "END:VCARD",
  ].filter(Boolean).join("\n");
}

export const parseTheme = (v: string | null): Theme => (v === "light" || v === "dark" ? v : "system");
export function readTheme(win: Window | undefined): Theme {
  try { return parseTheme(win?.localStorage.getItem("theme") ?? null); } catch { return "system"; }
}
export function applyTheme(win: Window, theme: Theme, systemDark: boolean): void {
  const r = theme === "system" ? (systemDark ? "dark" : "light") : theme;
  const root = win.document.documentElement;
  let changed = root.classList.replace(r === "dark" ? "light" : "dark", r);
  if (!changed && !root.classList.contains(r)) { root.classList.add(r); changed = true; }
  if (changed || root.style.colorScheme !== r) root.style.colorScheme = r;
}

export const themeInitializationScript = `(()=>{let t;try{t=localStorage.getItem("theme")}catch{}const r=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light",e=document.documentElement;let c=e.classList.replace(r==="dark"?"light":"dark",r);if(!c&&!e.classList.contains(r)){e.classList.add(r);c=true}if(c||e.style.colorScheme!==r)e.style.colorScheme=r})()`;
