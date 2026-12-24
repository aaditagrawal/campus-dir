import { buildVCard, esc, linkify, slugify, telDigits, telHref, themeInitializationScript, type FavoriteItem, type ResourceSection } from "./lib/core.ts";
import { spriteFor, useIcon, type IconName } from "./lib/icons.ts";
import { DATA, type EmergencyEntry, type Hostel, type Listing } from "./lib/corpus.ts";
import { compileSchedules } from "./lib/restaurant-hours.ts";

export type Assets = { css: string; appJs: string; pageJs: Record<string, string>; searchIndex: string };

const PRIMARY_NAV = [
  ["/academics/", "Academics"],
  ["/restaurants/", "Restaurants"],
  ["/hostels/", "Hostels"],
  ["/travel/", "Travel"],
  ["/emergency/", "Emergency"],
] as const;

const MORE_NAV: readonly [string, string, IconName][] = [
  ["/campus-life/", "Campus Life", "users"],
  ["/services/", "Services", "wrench"],
  ["/tools/", "Tools", "settings"],
  ["/grievance/", "Grievance Redressal", "messageSquareWarning"],
  ["/favorites/", "Favorites", "star"],
];

const MOBILE_NAV: readonly [string, string, IconName, boolean?][] = [
  ["/academics/", "Academics", "graduationCap"],
  ["/campus-life/", "Campus Life", "users"],
  ["/restaurants/", "Restaurants", "utensils"],
  ["/hostels/", "Hostels", "building2"],
  ["/travel/", "Travel", "bus"],
  ["/services/", "Services", "wrench"],
  ["/tools/", "Tools", "settings"],
  ["/grievance/", "Grievance", "messageSquareWarning"],
  ["/favorites/", "Favorites", "star"],
  ["/emergency/", "Emergency", "shieldAlert", true],
];

const AUTO_PHONES_ATTR = esc(JSON.stringify(DATA.travel.autos.map((a) => a.phones ?? [])));

const BOOT_INLINE = `${themeInitializationScript};(()=>{var n=navigator.connection,c=n&&(n.saveData||/^(slow-2g|2g|3g)$/.test(n.effectiveType||"")||(n.downlink&&n.downlink<0.8));if(!c){document.documentElement.classList.add("brand-fonts");["sans","serif"].forEach(f=>{var l=document.createElement("link");l.rel="preload";l.as="font";l.type="font/woff2";l.crossOrigin="";l.href="/fonts/instrument-"+f+"-latin.woff2";document.head.append(l)})}})()`;

// Chrome prerenders the page behind a link on hover or press, so the switch is instant. Other browsers ignore this.
const SPECULATION = `<script type="speculationrules">${JSON.stringify({ prerender: [{ where: { href_matches: "/*" }, eagerness: "moderate" }] })}</script>`;

let usedIcons = new Set<IconName>();
const icon = (name: IconName, cls = "ic16", attrs = "") => {
  usedIcons.add(name);
  return useIcon(name, cls, attrs);
};

const starBtn = (item: FavoriteItem, extraCls = "") =>
  `<button type="button" class="star-btn${extraCls ? " " + extraCls : ""}" data-favorite="${esc(JSON.stringify(item))}" aria-pressed="false" aria-label="Add to favorites" title="Add to favorites">${icon("star", "ic14")}</button>`;

const vcardBtn = (name: string, vcard: string, label: string, cls = "btn btn-p btn-sm", ariaLabel?: string) =>
  `<button type="button" class="${cls}" data-vcard-name="${esc(name)}" data-vcard="${esc(vcard)}"${ariaLabel ? ` aria-label="${esc(ariaLabel)}" title="${esc(ariaLabel)}"` : ""}>${label}</button>`;

const themeIcons = () => icon("sun", "ic18", 'data-icon="sun"') + icon("moon", "ic18", 'data-icon="moon"');

function shell(title: string, desc: string, renderBody: () => string, assets: Assets, extraScript?: string, extraHead = "", extraIcons: IconName[] = []): string {
  usedIcons = new Set<IconName>(extraIcons);
  const body = renderBody();
  const header = `<header class="hdr"><div class="hdr-panel" data-mobile-panel><div class="hdr-bar"><a href="/" class="brand">MIT Manipal<span class="brand-sfx"> Directory</span></a><nav class="d-nav" aria-label="Main">${PRIMARY_NAV.map(([h, l]) => `<a href="${h}" class="nav-link">${l}</a>`).join("")}<details class="more-wrap" data-more><summary class="more-btn">More${icon("chevronDown", "ic14", "data-chevron")}</summary><div class="dropdown">${MORE_NAV.map(([h, l, ic]) => `<a href="${h}" class="drop-link">${icon(ic, "ic16 muted")}${l}</a>`).join("")}</div></details></nav><div class="hdr-acts"><a href="/search/" aria-label="Open search" class="ic-btn">${icon("search", "ic18")}</a><button type="button" data-theme-toggle aria-label="Toggle theme" class="ic-btn d-only">${themeIcons()}</button><details data-mobile-nav class="m-only"><summary aria-controls="mobile-menu" aria-label="Toggle navigation menu" class="ic-btn">${icon("menu", "ic18", 'data-icon="menu"')}${icon("x", "ic18", 'data-icon="close"')}</summary></details></div></div><nav id="mobile-menu" data-mobile-menu aria-label="Main" class="mob-menu">${MOBILE_NAV.map(([h, l, ic, em]) => `<a href="${h}" class="mob-link${em ? " rose" : ""}">${icon(ic, `ic16 ${em ? "rose" : "muted"}`)}${l}</a>`).join("")}<button type="button" data-theme-toggle class="mob-link mob-theme">${themeIcons()}Theme</button></nav></div></header>`;

  const pwa = `<div data-pwa-banner hidden role="dialog" aria-label="Install Campus Directory" class="pwa"><button type="button" data-pwa-dismiss aria-label="Dismiss install prompt" class="pwa-x">${icon("x", "ic16")}</button><p style="font-weight:500;padding-right:1.5rem">Install Campus Directory</p><p class="sm muted" style="margin-top:0.25rem">Add it to your device. It opens full screen and works offline.</p><div data-pwa-mode="native" hidden class="acts" style="margin-top:0.75rem"><button type="button" data-pwa-install class="btn btn-p btn-sm grow">${icon("download", "ic16")} Install app</button><button type="button" data-pwa-dismiss class="btn btn-g btn-sm">Not now</button></div><div data-pwa-mode="ios" hidden class="pwa-inst"><p class="pwa-step"><span class="pwa-num">1</span>Tap the ${icon("share", "ic16")} Share button in Safari</p><p class="pwa-step"><span class="pwa-num">2</span>Choose ${icon("squarePlus", "ic16")}<strong>Add to Home Screen</strong></p><button type="button" data-pwa-dismiss class="btn btn-s btn-sm btn-full">Got it</button></div><div data-pwa-mode="safari" hidden class="pwa-inst"><p class="pwa-step"><span class="pwa-num">1</span>Open the <strong>File</strong> menu in Safari</p><p class="pwa-step"><span class="pwa-num">2</span>Choose <strong>Add to Dock…</strong></p><button type="button" data-pwa-dismiss class="btn btn-s btn-sm btn-full">Got it</button></div></div>`;

  const footer = `<footer class="ftr"><p>Found something wrong or missing? Help improve this directory by contributing at <a href="https://github.com/aaditagrawal/campus-dir" target="_blank" rel="noopener noreferrer">GitHub</a></p></footer>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="application-name" content="Campus Directory"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Campus Directory"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a"><meta name="description" content="${esc(desc)}"><title>${esc(title)}</title><link rel="icon" href="/icons/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="mask-icon" href="/icons/icon-monochrome.svg" color="#0a0a0a"><script>${BOOT_INLINE}</script><link rel="stylesheet" href="${assets.css}">${extraHead}<script src="${assets.appJs}" defer></script>${extraScript ? `<script src="${extraScript}" defer></script>` : ""}</head><body>${spriteFor(usedIcons)}${header}${body}${pwa}${footer}${SPECULATION}</body></html>`;
}

function renderHome(): string {
  const tiles: readonly [string, IconName, string, string, boolean?][] = [
    ["/academics/", "graduationCap", "Academics", "Systems & portals"],
    ["/campus-life/", "users", "Campus Life", "Health & support contacts"],
    ["/restaurants/", "utensils", "Restaurants", "Menus & delivery"],
    ["/hostels/", "building", "Hostels", "Wardens & contacts"],
    [`/travel/#${slugify("Cabs & Taxis")}`, "car", "Travel", "Autos, cabs & taxis"],
    ["/services/", "wrench", "Services", "Laundry & xerox"],
    ["/tools/", "settings", "Tools", "Maps & resources"],
    ["/grievance/", "messageSquareWarning", "Grievance Redressal", "Complaints & contacts"],
    ["/favorites/", "star", "Favorites", '<span data-favorites-label>Save your contacts</span>'],
    ["/emergency/", "siren", "Emergency", "Clinic, ambulance & security", true],
  ];
  const qaBody = (ic: IconName, t: string, d: string) =>
    `<span class="qa-ic">${icon(ic, "ic16")}</span><span class="qa-copy"><span class="qa-t">${t}</span><span class="qa-d">${d}</span></span>${icon("chevronRight", "ic16 qa-ch")}`;

  return `<main class="home"><section class="hero"><h1>MIT Manipal Directory</h1><p>Restaurants, hostels, travel, and emergency contacts - in one place.</p><div class="search-wrap"><a href="/search/" class="search-launch" aria-label="Open search">${icon("search", "ic16 muted")}<span>Search anything…</span><kbd class="kbd" data-search-shortcut>Ctrl+K</kbd></a></div></section><section class="quick-sec" aria-label="Quick actions"><h2 class="sec-lbl">Quick actions</h2><div class="quick-list"><button type="button" class="qa" data-random-tel="${AUTO_PHONES_ATTR}" aria-label="Call a random auto from the directory">${qaBody("shuffle", "Call a random auto", "Opens your dialer with a stand or driver number")}</button><a href="/travel/auto/" class="qa">${qaBody("car", "Get a taxi or auto", "Gate stands, cabs & airport rates")}</a><a href="/tools/mail-to-warden/" class="qa">${qaBody("mail", "Mail to warden", "Generate leave request emails")}</a></div></section><section class="browse-sec" aria-label="Browse"><h2 class="sec-lbl">Browse</h2><div class="browse-grid">${tiles.map(([h, ic, t, d, em]) => `<a href="${h}" class="tile${em ? " tile-emg" : ""}"><span class="tile-ic">${icon(ic, "ic20")}</span><span class="tile-t">${t}</span><span class="tile-d">${d}</span></a>`).join("")}</div></section></main>`;
}

function renderResources(title: string, subtitle: string, sections: readonly ResourceSection[], type: "academic" | "campus-life"): string {
  const route = type === "academic" ? "/academics/" : "/campus-life/";
  return `<main class="page page-grid"><div><h1 class="h1">${title}</h1><p class="muted">${subtitle}</p></div>${sections.map((sec) => `<section id="${slugify(sec.section)}" class="sec-c"><h2 class="h2">${esc(sec.section)}</h2><div class="cols2">${sec.items.map((it) => {
    const slug = slugify(it.name);
    return `<div id="${slug}" class="card card-h card-brk scroll-t"><div class="card-hd"><div class="row"><h3 class="card-t"><a href="${esc(it.url)}" target="_blank" rel="noreferrer" class="u-link" style="overflow-wrap:anywhere">${esc(it.name)}</a></h3>${starBtn({ id: `${type}-${slug}`, type, name: it.name, href: `${route}#${slug}`, subtitle: sec.section })}</div></div><div class="card-bd sm muted"><p>${esc(it.description)}</p>${it.steps ? `<ol class="steps">${it.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}${it.appliesTo ? `<p>${esc(it.appliesTo)}</p>` : ""}${it.altUrl ? `<a href="${esc(it.altUrl)}" target="_blank" rel="noreferrer" class="u-link url">Alternate: ${esc(it.altUrl)}</a>` : ""}<span class="url">${esc(it.url)}</span>${it.source ? `<div class="meta"><a href="${esc(it.source)}" target="_blank" rel="noreferrer" class="u-link">Official source for ${esc(it.name)}</a>${it.campus ? `<span>${esc(it.campus)}</span>` : ""}${it.checkedOn ? `<span>Source checked <time datetime="${esc(it.checkedOn)}">${esc(it.checkedOn)}</time></span>` : ""}</div>` : ""}</div></div>`;
  }).join("")}</div></section>`).join("")}</main>`;
}

function renderEmergency(): string {
  const sections: readonly [string, EmergencyEntry[], string, string?, string?][] = [
    ["Emergency Contacts", DATA.emergencies, "emergency-", undefined, "Emergency"],
    ["In Manipal", [
      { name: "Student Health Clinic", phones: ["0820-2922057"] },
      { name: "KMC Ambulance", phones: ["0820-2922761"] },
      { name: "KMC Emergency", phones: ["0820-2922761", "0820-2922246", "0820-2923154", "0820-2922352", "0820-2922721"] },
      { name: "Fire", phones: ["0820-2922607"] },
      { name: "MAHE Control Room (All Emergency)", phones: ["0820-2922515"] },
      { name: "Police Station", phones: ["0820-2570328", "0820-2526444"] },
      { name: "SP Udupi", phones: ["94808 05401"] },
      { name: "Anti-Ragging", phones: ["1800 425 6090"] },
      { name: "Campus Patrol", phones: ["99456 70913", "96321 01004"] },
    ], "emergency-manipal-", "Manipal Helpline", "Helpline"],
    ["Suicide Prevention Helplines in India", [
      { name: "Aasra 24x7 Helpline", phones: ["91-22-27546669"] },
      { name: "Spandana (24-hour)", phones: ["65000111", "65000222"] },
    ], "emergency-suicide-", "Suicide Prevention", "Helpline"],
    ["Helplines Across India", [
      { name: "Police Control Room", phones: ["100"] },
      { name: "Fire", phones: ["101"] },
      { name: "Ambulance", phones: ["102"] },
      { name: "Women’s Helpline", phones: ["181"] },
      { name: "Women in Distress", phones: ["1091"] },
      { name: "Child in Distress", phones: ["1098"] },
      { name: "AIDS Helpline", phones: ["1097"] },
      { name: "Alcohol and Drug Helpline (9:30 am to 6 pm)", phones: ["1800-11-0031"] },
      { name: "All-in-one Emergency Number", phones: ["112"] },
    ], "emergency-india-", "India Helpline", "Helpline"],
  ];

  return `<main class="page"><div class="page-hd"><h1 class="h1 h1-b">Emergency Services</h1><p class="muted">Health and safety contacts. In emergencies, call the ambulance first.</p></div>${sections.map(([title, list, prefix, sub, org], i) => `<section id="${slugify(title)}" class="sec${i < sections.length - 1 ? " mb2" : ""}"><h2 class="h2 h2-b">${esc(title)}</h2><div class="grid2">${list.map((e) => {
    const slug = slugify(e.name);
    const vcf = buildVCard({ name: e.name, phones: e.phones, address: e.address, org });
    return `<div id="${slug}" class="card card-h card-full scroll-t"><div class="card-hd"><div class="row"><div class="card-t">${esc(e.name)}</div>${starBtn({ id: `${prefix}${slug}`, type: "emergency", name: e.name, href: `/emergency/#${slug}`, phones: e.phones, subtitle: sub ?? e.address })}</div></div><div class="card-bd"><div class="phones">${e.phones.map((p) => `<a href="tel:${telHref(p)}" class="u-link">${esc(p)}</a>`).join("")}</div>${e.address ? `<div class="sm muted">${esc(e.address)}</div>` : ""}${e.notes ? `<div class="sm muted pre-line">${esc(e.notes)}</div>` : ""}</div><div class="card-ft"><a href="tel:${telHref(e.phones[0] ?? "")}" class="btn btn-s btn-sm btn-full">${icon("phone", "ic16")}Call Now</a>${vcardBtn(e.name, vcf, "Download contact", "btn btn-p btn-sm btn-full")}</div></div>`;
  }).join("")}</div>${i === sections.length - 1 ? '<p class="xs muted" style="margin-top:1rem">Source: <a href="https://ssc.manipal.edu/resources.aspx" target="_blank" rel="noreferrer" class="u-link">Student Support Centre resources</a></p>' : ""}</section>`).join("")}</main>`;
}

function renderGrievance(): string {
  const { categories, studentCouncil } = DATA.grievance;
  return `<main class="page"><div class="page-hd"><h1 class="h1 h1-b">Grievance Redressal</h1><p class="muted">Got a complaint? Reach out to the right authority. CC the Student Council in all your emails.<br><span class="xs">This information is for MIT Manipal only.</span></p></div><section id="${slugify("Grievance Categories")}" class="sec mb2"><h2 class="h2 h2-b">Who to Contact</h2><div class="grid2">${categories.map((cat) => {
    const slug = slugify(cat.title);
    const vcf = cat.contacts.map((c) => buildVCard({ name: c.name || c.role || cat.title, emails: [...new Set([c.email, ...(c.emails ?? [])].filter(Boolean))], phones: c.phones, org: "MIT Manipal", title: c.role })).join("\n");
    return `<div id="${slug}" class="card card-h card-full scroll-t"><div class="card-hd"><div class="row"><div class="card-t">${esc(cat.title)}</div>${starBtn({ id: `grievance-${slug}`, type: "grievance", name: cat.title, href: `/grievance/#${slug}`, subtitle: cat.contacts.map((c) => c.name || c.role).join(", ") })}</div><p class="sm muted">${esc(cat.description)}</p></div><div class="card-bd"><div class="c-list">${cat.contacts.map((c) => {
      const emails = [...new Set([c.email, ...(c.emails ?? [])].filter(Boolean))];
      return `<div class="c-item"><div class="grow"><div class="sm trunc" style="font-weight:500">${esc(c.name || c.role || c.email)}</div>${c.name && c.role ? `<div class="xs muted trunc">${esc(c.role)}</div>` : ""}</div><div style="display:flex;flex-direction:column;gap:0.25rem">${emails.map((em) => `<a href="mailto:${esc(em)}" class="c-link trunc">${icon("mail", "ic14")}${esc(em)}</a>`).join("")}${(c.phones ?? []).map((p) => `<a href="tel:${telDigits(p)}" class="c-link">${icon("phone", "ic14")}${esc(p)}</a>`).join("")}</div>${c.notes ? `<p class="xs muted">${esc(c.notes)}</p>` : ""}</div>`;
    }).join("")}</div><div class="acts">${vcardBtn(cat.title, vcf, `Download contact${cat.contacts.length > 1 ? "s" : ""}`)}</div></div></div>`;
  }).join("")}</div></section><section id="${slugify("Student Council")}" class="sec"><h2 class="h2 h2-b">Student Council</h2><div class="grid2">${studentCouncil.contacts.map((c) => {
    const label = c.role || c.name || "Student Council";
    const slug = slugify(c.role || c.email);
    const vcf = buildVCard({ name: label, email: c.email, org: "MIT Student Council" });
    return `<div id="${slug}" class="card card-h card-full scroll-t"><div class="card-hd"><div class="row"><div class="card-t">${esc(label)}</div>${starBtn({ id: `grievance-sc-${slugify(c.email)}`, type: "grievance", name: label, href: `/grievance/#${slug}` })}</div></div><div class="card-bd"><a href="mailto:${esc(c.email)}" class="sm u-link trunc" style="display:inline-flex;align-items:center;gap:0.375rem">${icon("mail", "ic14")}${esc(c.email)}</a><div class="acts">${vcardBtn(label, vcf, "Download contact")}</div></div></div>`;
  }).join("")}</div></section></main>`;
}

function renderServices(): string {
  const sec = (title: string, items: Listing[]) => `<div id="${slugify(title)}" class="sec-c"><h2 class="h2">${esc(title)}</h2><div class="grid2">${items.map((it) => {
    const slug = slugify(it.name);
    const vcf = buildVCard({ name: it.name, phones: it.phones, org: "General Services" });
    return `<div id="${slug}" class="card scroll-t"><div class="card-hd"><div class="row"><div class="card-t">${esc(it.name)}</div>${starBtn({ id: `service-${slugify(title)}-${slug}`, type: "service", name: it.name, href: `/services/#${slug}`, phones: it.phones, subtitle: title })}</div></div><div class="card-bd sm"><div class="phones">${it.phones.map((p) => `<a href="tel:${esc(p)}" class="u-link">${esc(p)}</a>`).join("")}</div>${it.notes ? `<div class="muted">${esc(it.notes)}</div>` : ""}<div>${vcardBtn(it.name, vcf, "Download contact", "btn btn-s")}</div></div></div>`;
  }).join("")}</div></div>`;

  const webCard = (t: string, d: string, u: string) =>
    `<div class="card card-h card-brk"><div class="card-hd"><div class="card-t">${t}</div></div><div class="card-bd sm muted">${d}<br><a href="${u}" target="_blank" rel="noreferrer" class="xs hover-u">${u}</a></div></div>`;

  return `<main class="page page-grid"><div><h1 class="h1">Services</h1><p class="muted">Various student-centric services on campus.</p></div><div id="${slugify("Web Resources")}" class="sec-c"><h2 class="h2">Web Resources</h2><div class="cols2">${webCard("MIT Map – Nakshatra", "Interactive campus map", "https://mit.nakshatramaps.com/")}${webCard("Indian Kitchen – Weekly Menu", "Current week's mess menu", "https://fc2.coolstuff.work")}</div></div>${sec("Laundry Services", DATA.services.laundry)}${sec("Xerox & Printing", DATA.services.xerox)}</main>`;
}

function renderTools(): string {
  const card = (t: { name: string; url: string; description: string }, internal = false) =>
    `<div class="card card-h card-rel"><div class="card-hd"><div class="row"><div class="card-t">${esc(t.name)}</div>${starBtn({ id: `tool-${internal ? "internal" : "web"}-${slugify(t.name)}`, type: "tool", name: t.name, href: t.url, subtitle: t.description }, "z2")}</div></div><a href="${esc(t.url)}"${internal ? "" : ' target="_blank" rel="noreferrer"'} class="overlay-link" aria-label="Open ${esc(t.name)}"></a><div class="card-bd sm muted">${esc(t.description)}${internal ? "" : `<br><span class="url">${esc(t.url)}</span>`}</div></div>`;

  return `<main class="page page-grid"><div><h1 class="h1">Tools</h1><p class="muted">Useful web resources and tools for MIT Manipal students.</p></div><div id="${slugify("Web Resources")}" class="sec-c"><h2 class="h2">Web Resources</h2><div class="grid2">${DATA.tools.web_resources.map((t) => card(t)).join("")}</div></div>${DATA.tools.internal_tools.length ? `<div id="${slugify("Internal Tools")}" class="sec-c"><h2 class="h2">Internal Tools</h2><div class="grid2">${DATA.tools.internal_tools.map((t) => card(t, true)).join("")}</div></div>` : ""}</main>`;
}

function renderTravelCard(it: Listing, secTitle: string, quickAuto = false): string {
  const slug = slugify(it.name);
  const vcf = buildVCard({ name: it.name, phones: it.phones, org: "Travel" });
  const actions = quickAuto
    ? `<a href="tel:${telHref(it.phones[0] ?? "")}" class="btn btn-p btn-call-lg">${icon("phone", "ic20")}Call now</a>`
    : `<div class="acts"><a href="tel:${telHref(it.phones[0] ?? "")}" class="btn btn-s btn-sm">${icon("phone", "ic16")}Call Now</a>${vcardBtn(it.name, vcf, "Download contact")}</div>`;
  return `<div id="${slug}" class="card card-h scroll-t"><div class="card-hd"><div class="row"><div class="card-t">${esc(it.name)}</div>${starBtn({ id: `travel-${slugify(secTitle)}-${slug}`, type: "travel", name: it.name, href: `/travel/#${slug}`, phones: it.phones, subtitle: secTitle })}</div></div><div class="card-bd"><div class="phones">${it.phones.map((p) => `<a href="tel:${telHref(p)}" class="u-link">${esc(p)}</a>`).join("")}</div>${it.notes ? `<div class="sm muted" style="line-height:1.625">${linkify(it.notes)}</div>` : ""}${actions}</div></div>`;
}

function renderTravel(): string {
  const rows = [["Small Car", "₹1700", "₹1800"], ["Ertiga", "₹2200", "₹2300"], ["Innova", "₹2800", "₹2900"], ["Innova Crista", "₹3000", "₹3100"]];
  return `<main class="page"><div class="page-hd"><h1 class="h1 h1-b">Travel</h1><p class="muted">Autos, cabs and taxi transport.</p></div><div class="stack"><div id="${slugify("Autos")}" class="sec"><h2 class="h2 h2-b">Autos</h2><div class="grid2">${DATA.travel.autos.map((a) => renderTravelCard(a, "Autos")).join("")}</div></div><div id="${slugify("Cabs & Taxis")}" class="sec"><h2 class="h2 h2-b">Cabs & Taxis</h2><div class="price-box"><h3>Udupi Manipal Taxi Union - Airport Prices (After Jan 2026)</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Vehicle</th><th>Airport Drop</th><th>Airport Pick Up</th></tr></thead><tbody>${rows.map(([v, d, p]) => `<tr><td>${v}</td><td>${d}</td><td>${p}</td></tr>`).join("")}</tbody></table></div></div><div class="grid2">${DATA.travel.cabs.map((c) => renderTravelCard(c, "Cabs & Taxis")).join("")}</div></div></div></main>`;
}

function renderTravelAuto(): string {
  return `<main class="page"><div class="page-hd"><a href="/travel/" class="sm muted hover-u">← Travel</a><h1 class="h1 h1-b" style="margin:1rem 0 0.5rem">Rapid-call an auto</h1><p class="muted">Gate stands and drivers - tap to dial. If one line is busy, try the next.</p><div style="margin-top:1.5rem"><button type="button" class="btn btn-o" data-random-tel="${AUTO_PHONES_ATTR}">${icon("shuffle", "ic16")}Call Random Auto</button></div></div><div class="grid2">${DATA.travel.autos.map((a) => renderTravelCard(a, "Autos", true)).join("")}</div></main>`;
}

function renderRestaurants(): string {
  const schedules = compileSchedules(DATA.restaurants);
  return `<main class="page"><div class="page-bar"><div><h1 class="h1">Restaurants</h1><p class="sm muted">Call or save contacts</p></div><button type="button" id="sort-btn" class="btn btn-o btn-sm xs">${icon("arrowUpDown", "ic14")}<span>Sort</span></button></div><div id="rest-list" class="cols2-sm">${DATA.restaurants.map((r, index) => {
    const slug = slugify(r.name);
    const vcf = buildVCard({ name: r.name, org: r.name, phones: r.phones, address: r.address });
    return `<div id="${slug}" data-idx="${index}" data-name="${esc(r.name)}" class="card card-brk scroll-t" style="margin-bottom:0.75rem"><div class="card-hd" style="padding-bottom:0.25rem"><div class="row"><div class="grow"><div class="card-t">${esc(r.name)}</div></div><div class="status-row"><span class="badge" data-status hidden></span>${starBtn({ id: `restaurant-${slug}`, type: "restaurant", name: r.name, href: `/restaurants/#${slug}`, phones: r.phones, subtitle: r.address })}</div></div><div class="hours-row" data-hours hidden>${icon("clock", "ic12")}<span data-range></span></div></div><div class="card-bd"><div class="phones">${r.phones.map((p) => `<a href="tel:${telHref(p)}" class="muted hover-u">${esc(p)}</a>`).join("")}</div>${r.deliveryFee || r.packagingFee ? `<div class="xs muted">${[r.deliveryFee && `Delivery: ${esc(r.deliveryFee)}`, r.packagingFee && `Packaging: ${esc(r.packagingFee)}`].filter(Boolean).join(" · ")}</div>` : ""}<div class="acts"><a href="tel:${telHref(r.phones[0] ?? "")}" class="btn btn-s btn-sm">${icon("phone", "ic14")}Call</a>${vcardBtn(r.name, vcf, "Save Contact", "btn btn-o btn-sm")}${r.menuUrl ? `<a href="${esc(r.menuUrl)}" target="_blank" rel="noreferrer" class="btn btn-g btn-sm">${icon("externalLink", "ic14")}Menu</a>` : ""}</div></div></div>`;
  }).join("")}</div><script id="r-data" type="application/json">${JSON.stringify(schedules)}</script></main>`;
}

function renderHostels(): string {
  const blockPhones = (h: Hostel) => [...new Set([h.receptionPhone, ...h.wardens.flatMap((w) => [...(w.mobiles ?? []), w.officePhone])].filter(Boolean) as string[])];
  return `<main class="page"><div class="page-bar"><div><h1 class="h1">Hostels</h1><p class="sm muted">Wardens and block contacts</p></div><button type="button" id="sort-btn" class="btn btn-o btn-sm xs">${icon("arrowUpDown", "ic14")}<span>Sort</span></button></div><div id="hostel-list" class="grid2-md">${DATA.hostels.map((h, i) => {
    const slug = slugify(h.block);
    const addr = [h.campus, h.address].filter(Boolean).join(", ") || undefined;
    const m = /Block (\d+)/.exec(h.block);
    const num = m ? Number(m[1]) : 0;
    return `<div id="${slug}" data-idx="${i}" data-num="${num}" data-block="${esc(h.block)}" class="card scroll-t"><div class="card-hd"><div class="row"><div class="grow"><div class="card-t-serif">${esc(h.block)}</div>${h.campus ? `<p class="xs muted">${esc(h.campus)}</p>` : ""}</div>${starBtn({ id: `hostel-block-${slug}`, type: "hostel", name: h.block, href: `/hostels/#${slug}`, phones: blockPhones(h), subtitle: h.campus })}</div></div><div class="card-bd">${h.receptionPhone ? `<div id="${slug}-reception" class="h-row"><div class="row"><div class="grow sm" style="font-weight:500">Reception</div><div class="status-row"><a href="tel:${telHref(h.receptionPhone)}" class="btn btn-g btn-xs" aria-label="Call reception at ${esc(h.receptionPhone)}" title="Call reception">${icon("phone", "ic14")}</a>${vcardBtn(`${h.block}-reception`, buildVCard({ name: "Reception", title: "Hostel reception", phones: [h.receptionPhone], email: h.email, org: h.block, address: addr }), icon("download", "ic14"), "btn btn-g btn-xs", `Download ${h.block} reception contact`)}</div></div><div class="phones" style="margin-top:0.25rem;font-weight:500"><a href="tel:${telHref(h.receptionPhone)}" class="u-link">${esc(h.receptionPhone)}</a>${h.email ? `<a href="mailto:${esc(h.email)}" class="xs muted hover-u trunc" style="max-width:13.75rem;font-weight:400">${esc(h.email)}</a>` : ""}</div></div>` : ""}${h.wardens.map((w) => {
      const quick = w.mobiles?.[0] ?? w.officePhone;
      const vcf = buildVCard({ name: w.name, title: w.designation, phones: [...(w.mobiles ?? []), ...(w.officePhone ? [w.officePhone] : [])], email: w.email, org: h.block, address: addr });
      return `<div id="${slugify(`${h.block}-${w.name}`)}" class="h-row"><div class="row"><div class="grow"><div class="sm" style="font-weight:500">${esc(w.name)}</div>${w.designation ? `<div class="xs muted">${esc(w.designation)}</div>` : ""}</div><div class="status-row">${quick ? `<a href="tel:${telHref(quick)}" class="btn btn-g btn-xs" aria-label="Call ${esc(w.name)}" title="Quick call">${icon("phone", "ic14")}</a>` : ""}${vcardBtn(`${h.block}-${w.name}`, vcf, icon("download", "ic14"), "btn btn-g btn-xs", `Download ${w.name} contact`)}</div></div><div class="h-det">${(w.mobiles ?? []).map((mo) => `<a href="tel:${telHref(mo)}" class="hover-u">${esc(mo)}</a>`).join("")}${w.officePhone ? `<a href="tel:${telHref(w.officePhone)}" class="hover-u">Office: ${esc(w.officePhone)}</a>` : ""}${w.email ? `<a href="mailto:${esc(w.email)}" class="hover-u trunc" style="max-width:12.5rem">${esc(w.email)}</a>` : ""}</div></div>`;
    }).join("")}</div></div>`;
  }).join("")}</div></main>`;
}

function renderFavorites(): string {
  return `<main class="page stack" id="fav-root"><div class="muted" style="text-align:center">Loading favorites...</div></main>`;
}

function renderSearch(indexUrl: string): string {
  return `<div class="s-overlay" role="dialog" aria-label="Search directory" aria-modal="true" data-index="${esc(indexUrl)}"><div class="s-dialog"><div class="s-bar">${icon("search", "ic16 muted")}<input id="s-input" class="s-input" placeholder="Search anything…" aria-label="Search" autofocus><div class="status-row" style="gap:0.5rem"><kbd class="kbd sm-esc">Esc</kbd><button type="button" id="s-close" class="btn btn-g btn-xs" aria-label="Close search">${icon("x", "ic16")}</button></div></div><ul id="s-list" class="s-list"></ul></div></div>`;
}

function renderMailToWarden(): string {
  const blocks = DATA.hostels.map((h) => `<option value="${esc(h.block)}">${esc(h.block)}</option>`).join("");
  const sems = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => `<option value="${s}">${s}</option>`).join("");
  const purposes = [
    "Health issues - Medical appointment/treatment",
    "Festival - Religious/cultural celebration",
    "Visiting home - Family time/personal work",
    "Family event - Wedding/function/occasion",
    "Emergency - Urgent family matter",
    "Academic purpose - Conference/competition/exam",
  ].map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");

  const compactHostels = DATA.hostels.map((h) => [h.block, h.email ?? "", h.wardens.map((w) => [w.name, w.designation ?? "", w.email ?? ""])]);
  return `<main class="page page-narrow"><div id="shared-notice" class="notice-box mb2" hidden><h2 class="h2 h2-b" style="margin-bottom:0.5rem">Parent/Guardian: Leave Request Ready to Send</h2><p class="sm muted">Your ward has prepared a leave request for hostel warden approval. Please review all the details below, make any necessary corrections, scroll down to preview the email, and click "Send Email to Warden" to send it from your email account.</p></div><div class="page-hd"><h1 class="h1">Generate Mail to Warden</h1><p class="muted">Generate a formal leave request email for your hostel warden.</p></div><div class="stack"><div class="card"><div class="card-hd"><div class="card-t">Student Information</div></div><div class="card-bd"><div class="f-grid2"><div><label class="lbl" for="studentName">Student Name</label><input id="studentName" class="ctrl" placeholder="Enter your full name"></div><div><label class="lbl" for="registrationNumber">Registration Number</label><input id="registrationNumber" class="ctrl" placeholder="e.g., 211234567"></div></div><div class="f-grid3"><div><label class="lbl" for="semester">Semester</label><select id="semester" class="ctrl"><option value="">Select Semester</option>${sems}</select></div><div><label class="lbl" for="branch">Branch</label><input id="branch" class="ctrl" placeholder="e.g., CSE, ECE, Mechanical"></div><div><label class="lbl" for="contactNumber">Contact Number</label><input id="contactNumber" class="ctrl" placeholder="Your mobile number"></div></div></div></div><div class="card"><div class="card-hd"><div class="card-t">Hostel Information</div></div><div class="card-bd"><div class="f-grid2"><div><label class="lbl" for="block">Block</label><select id="block" class="ctrl"><option value="">Select Block</option>${blocks}</select></div><div><label class="lbl" for="roomNumber">Room Number</label><input id="roomNumber" class="ctrl" placeholder="e.g., A-101, 204"></div></div><div id="warden-box" hidden><label class="lbl">Select Warden(s)</label><div id="warden-list" class="w-list"></div><p id="cc-hint" class="sm muted" style="margin-top:0.75rem"></p></div></div></div><div class="card"><div class="card-hd"><div class="card-t">Leave Details</div></div><div class="card-bd"><div class="f-grid2"><div><label class="lbl" for="startDate">Start Date</label><input id="startDate" type="date" class="ctrl ctrl-tall"></div><div><label class="lbl" for="endDate">End Date</label><input id="endDate" type="date" class="ctrl ctrl-tall"></div></div><div id="dur-box" class="inset sm" hidden></div><div><label class="lbl" for="placeOfVisit">Place of Visit</label><input id="placeOfVisit" class="ctrl" placeholder="e.g., Bangalore, Mumbai, Delhi"></div><div><label class="lbl" for="address">Detailed Address</label><textarea id="address" class="ctrl" placeholder="Enter the complete address where you will be staying"></textarea></div><div><label class="lbl" for="purpose">Purpose</label><select id="purpose" class="ctrl"><option value="">Select Purpose</option>${purposes}<option value="custom">Custom Purpose</option></select><div id="purpose-preview" class="inset sm" style="margin-top:0.5rem" hidden></div></div><div id="custom-purpose-box" hidden><label class="lbl" for="customPurpose">Custom Purpose</label><textarea id="customPurpose" class="ctrl" placeholder="Enter custom purpose details"></textarea></div></div></div><div class="card"><div class="card-hd"><div class="card-t">Parent Information</div></div><div class="card-bd"><div class="f-grid2"><div><label class="lbl" for="parentName">Parent Name</label><input id="parentName" class="ctrl" placeholder="Father's or Mother's name"></div><div><label class="lbl" for="parentContact">Parent Contact</label><input id="parentContact" class="ctrl" placeholder="Parent's mobile number"></div></div></div></div><div class="acts" style="justify-content:center;gap:1rem"><button type="button" id="btn-preview" class="btn btn-o btn-lg">Preview Mail</button><button type="button" id="btn-send" class="btn btn-p btn-lg" hidden>Send Mail</button><button type="button" id="btn-share" class="btn btn-s btn-lg" hidden>Share with Parent</button></div><div id="preview-card" class="card" hidden><div class="card-hd"><div class="card-t">Mail Preview</div></div><div class="card-bd"><div id="missing-box" role="alert" class="alert-box sm" hidden><p style="font-weight:500;margin-bottom:0.25rem">Please fill in the following required fields:</p><p id="missing-list"></p></div><div id="to-box" hidden><label class="lbl">To</label><div id="to-val" class="inset sm"></div></div><div id="cc-box" hidden><label class="lbl">CC</label><div id="cc-val" class="inset sm"></div></div><div><label class="lbl">Subject</label><div id="sub-val" class="inset"></div></div><div><label class="lbl">Body</label><pre id="body-val" class="inset preview-pre"></pre></div><div id="share-card" hidden><label class="lbl">Shareable Link for Parents</label><div class="share-box"><p class="sm" style="font-weight:500;margin-bottom:0.25rem">Share this link with your parents via WhatsApp, SMS, or email</p><p class="xs muted">When they click this link, they'll see this page with all the information pre-filled. They can review everything and click "Send Mail" to send the leave request from their email.</p><div class="share-row"><input id="share-url" class="ctrl share-in" readonly><button type="button" id="btn-copy-link" class="btn btn-p btn-sm">Copy</button></div></div></div></div></div></div><script id="w-data" type="application/json">${JSON.stringify(compactHostels)}</script></main>`;
}

function renderNotFound(): string {
  return `<main class="page" style="text-align:center;padding-block:6rem"><h1 class="h1 h1-b">404</h1><p class="muted" style="margin:0.75rem 0 1.5rem">This page could not be found.</p><a href="/" class="btn btn-o">Back to directory</a></main>`;
}

const DEFAULT_TITLE = "MIT Manipal Campus Directory";
const DEFAULT_DESC = "A glassy, organized directory for restaurants, hostels, travel, and emergency services at MIT Manipal.";

export function renderAllRoutes(assets: Assets): Record<string, string> {
  const notFound = shell("404 | MIT Manipal Campus Directory", DEFAULT_DESC, renderNotFound, assets);
  return {
    "index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderHome, assets),
    "academics/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, () => renderResources("Academics", "Academic systems, library access, scholarships, and study abroad.", DATA.academics, "academic"), assets),
    "campus-life/index.html": shell("Campus Life | MIT Manipal Directory", "Book counselling, find routine medical care, contact peer support, or reach the hostel office and student welfare committees.", () => renderResources("Campus Life", "Appointments, peer support, and campus service contacts.", DATA.campusLife, "campus-life"), assets),
    "emergency/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderEmergency, assets),
    "grievance/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderGrievance, assets),
    "services/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderServices, assets),
    "tools/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderTools, assets),
    "travel/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderTravel, assets),
    "travel/auto/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderTravelAuto, assets),
    "restaurants/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderRestaurants, assets, assets.pageJs.restaurants, "", ["arrowUp", "arrowDown"]),
    "hostels/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderHostels, assets, assets.pageJs.hostels, "", ["arrowUp", "arrowDown"]),
    "favorites/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderFavorites, assets, assets.pageJs.favorites, "", ["star", "phone", "copy", "check", "download", "externalLink", "trash2"]),
    "search/index.html": shell("Search | MIT Manipal Campus Directory", "Search restaurants, hostels, wardens, travel, and emergency contacts.", () => renderSearch(assets.searchIndex), assets, assets.pageJs.search, `<link rel="preload" href="${assets.searchIndex}" as="fetch" crossorigin>`),
    "tools/mail-to-warden/index.html": shell(DEFAULT_TITLE, DEFAULT_DESC, renderMailToWarden, assets, assets.pageJs.warden),
    "404.html": notFound,
    "404/index.html": notFound,
    "_not-found/index.html": notFound,
  };
}

export const MANIFEST = {
  name: "MIT Manipal Campus Directory",
  short_name: "Campus Directory",
  description: DEFAULT_DESC,
  id: "/",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait-primary",
  background_color: "#0a0a0a",
  theme_color: "#0a0a0a",
  categories: ["food", "navigation", "utilities"],
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    { src: "/icons/icon-monochrome-192.png", sizes: "192x192", type: "image/png", purpose: "monochrome" },
    { src: "/icons/icon-monochrome-512.png", sizes: "512x512", type: "image/png", purpose: "monochrome" },
  ],
  shortcuts: [
    { name: "Restaurants", url: "/restaurants/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    { name: "Emergency", url: "/emergency/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    { name: "Travel", url: "/travel/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
  ],
};
