import { esc } from "../lib/core.ts";

type Hostel = { block: string; email: string; wardens: { name: string; designation: string; email: string }[] };
type CompactHostel = [string, string, [string, string, string][]];

const FIELDS = [
  "studentName", "registrationNumber", "semester", "branch", "block", "roomNumber",
  "contactNumber", "startDate", "endDate", "placeOfVisit", "address", "purpose",
  "customPurpose", "parentName", "parentContact",
] as const;
type FormData = Record<(typeof FIELDS)[number], string> & { selectedWardens: string[] };

const PURPOSES = new Map<string, string>([
  ["Health issues - Medical appointment/treatment", "Need to visit the hospital for a medical appointment and follow-up treatment."],
  ["Festival - Religious/cultural celebration", "Going home to celebrate the upcoming festival with family."],
  ["Visiting home - Family time/personal work", "Visiting home to spend time with family and attend to personal matters."],
  ["Family event - Wedding/function/occasion", "Attending a family wedding and related ceremonies."],
  ["Emergency - Urgent family matter", "Urgent family emergency requires immediate presence at home."],
  ["Academic purpose - Conference/competition/exam", "Participating in an academic conference relevant to my field of study."],
]);

const HOSTELS = new Map<string, Hostel>(
  (JSON.parse(document.getElementById("w-data")?.textContent || "[]") as CompactHostel[]).map(([block, email, ws]) => [
    block, { block, email, wardens: ws.map(([name, designation, we]) => ({ name, designation, email: we })) },
  ]),
);
const DATE_FMT = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric" });
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const val = (id: string) => $<HTMLInputElement>(id)?.value ?? "";
const durText = (s: string, e: string) => {
  if (!s || !e) return "";
  const a = new Date(s), b = new Date(e);
  return `${Math.ceil(Math.abs(b.getTime() - a.getTime()) / 86_400_000) + 1} day(s) from ${DATE_FMT.format(a)} to ${DATE_FMT.format(b)}`;
};
const isFormData = (v: unknown): v is FormData => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return FIELDS.every((k) => typeof o[k] === "string") && Array.isArray(o.selectedWardens) && o.selectedWardens.every((w) => typeof w === "string");
};

let selectedWardens = new Set<string>(), isShared = false, shareUrl = "";
let preview: { subject: string; body: string } | null = null;

function renderWardens(block: string): void {
  const box = $("warden-box"), list = $("warden-list"), cc = $("cc-hint"), h = HOSTELS.get(block);
  if (!box || !list || !cc) return;
  box.hidden = !h;
  if (!h) { list.innerHTML = ""; return; }
  list.innerHTML = h.wardens.map((w, i) => `<div class="w-item"><input id="w-${i}" type="checkbox" data-warden="${esc(w.name)}"${selectedWardens.has(w.name) ? " checked" : ""}><div><label for="w-${i}">${esc(w.name)}</label>${w.designation ? `<p class="sm muted">${esc(w.designation)}</p>` : ""}</div></div>`).join("");
  cc.textContent = `CC will be sent to: ${h.email}`;
}

function syncDerived(): void {
  const sd = val("startDate"), ed = val("endDate"), endEl = $<HTMLInputElement>("endDate"), dur = $("dur-box");
  if (endEl) { if (sd) endEl.min = sd; else endEl.removeAttribute("min"); }
  if (dur) { const t = durText(sd, ed); dur.hidden = !t; if (t) dur.textContent = `Duration: ${t}`; }
  const p = val("purpose"), pp = $("purpose-preview"), cp = $("custom-purpose-box");
  if (pp) { const t = p && p !== "custom" ? PURPOSES.get(p) ?? "" : ""; pp.hidden = !t; pp.textContent = t; }
  if (cp) cp.hidden = p !== "custom";
}

const clearPreview = () => {
  preview = null; shareUrl = "";
  for (const id of ["preview-card", "btn-send", "btn-share"]) { const el = $(id); if (el) el.hidden = true; }
};

function generatePreview(d: FormData): void {
  const subject = `${d.studentName}, ${d.registrationNumber} and ${d.block} ${d.roomNumber}`;
  const pText = d.purpose === "custom" ? d.customPurpose : PURPOSES.get(d.purpose) || d.purpose;
  const body = `1. Student name: ${d.studentName || "[NOT FILLED]"}
2. Registration Number: ${d.registrationNumber || "[NOT FILLED]"}
3. Semester & Branch: ${d.semester ? d.semester + " Semester, " : "[NOT FILLED] "}${d.branch || "[NOT FILLED]"}
4. Block and Room Number: ${d.block || "[NOT FILLED]"}${d.roomNumber ? " - Room " + d.roomNumber : " [NOT FILLED]"}
5. Contact number of Student: ${d.contactNumber || "[NOT FILLED]"}
6. Duration of leave and dates: ${durText(d.startDate, d.endDate) || "[NOT FILLED]"}
7. Place of visit, address in detail and purpose: ${d.placeOfVisit || "[NOT FILLED]"}
${d.address || "[NOT FILLED]"}
Purpose: ${pText || "[NOT FILLED]"}
8. Parents name & contact details: ${d.parentName || "[NOT FILLED]"} - ${d.parentContact || "[NOT FILLED]"}
9. Parent's undertaking for the student's leave: ${d.parentName ? `I, ${d.parentName}, hereby undertake full responsibility for my ward ${d.studentName || "[STUDENT NAME NOT FILLED]"}'s leave during the period mentioned above and ensure that they will maintain discipline and adhere to all rules and regulations.` : "[NOT FILLED - Parent name required]"}`;

  preview = { subject, body };
  const h = HOSTELS.get(d.block), wSet = new Set(d.selectedWardens);
  const picked = h ? h.wardens.filter((w) => wSet.has(w.name)) : [];
  const checks: [unknown, string][] = [
    [d.studentName, "Student Name"], [d.registrationNumber, "Registration Number"], [d.semester, "Semester"],
    [d.branch, "Branch"], [d.block, "Block"], [d.roomNumber, "Room Number"], [d.contactNumber, "Contact Number"],
    [d.startDate && d.endDate, "Leave Dates"], [d.placeOfVisit, "Place of Visit"], [d.address, "Address"],
    [d.purpose && (d.purpose !== "custom" || d.customPurpose), "Purpose"], [d.parentName, "Parent Name"],
    [d.parentContact, "Parent Contact"], [d.selectedWardens.length, "Warden Selection"],
  ];
  const missing = checks.filter(([ok]) => !ok).map(([, l]) => l);
  const mb = $("missing-box"), ml = $("missing-list");
  if (mb && ml) { mb.hidden = !missing.length; ml.textContent = missing.join(", "); }

  const hasRec = Boolean(h && picked.length);
  const tb = $("to-box"), tv = $("to-val"), cb = $("cc-box"), cv = $("cc-val");
  if (tb && tv && cb && cv) {
    tb.hidden = cb.hidden = !hasRec;
    if (hasRec && h) { tv.textContent = picked.map((w) => `${w.name} <${w.email}>`).join(", "); cv.textContent = `${h.block} <${h.email}>`; }
  }
  const sv = $("sub-val"), bv = $("body-val");
  if (sv) sv.textContent = subject;
  if (bv) bv.textContent = body;

  shareUrl = hasRec ? `${location.origin}${location.pathname}?data=${encodeURIComponent(JSON.stringify(d))}` : "";
  const showShare = Boolean(shareUrl && !isShared);
  const sc = $("share-card"), su = $<HTMLInputElement>("share-url"), bsh = $("btn-share"), bs = $("btn-send"), pc = $("preview-card");
  if (sc) sc.hidden = !showShare;
  if (su) su.value = shareUrl;
  if (bsh) bsh.hidden = !showShare;
  if (bs) { bs.hidden = false; bs.textContent = isShared ? "Send Email to Warden" : "Send Mail"; }
  if (pc) pc.hidden = false;
}

const copyShare = (btn: HTMLElement, ok: string, idle: string) => {
  if (shareUrl) navigator.clipboard?.writeText(shareUrl).then(() => { btn.textContent = ok; setTimeout(() => { btn.textContent = idle; }, 2000); }).catch(() => {});
};

for (const k of FIELDS) {
  $(k)?.addEventListener(/^(block|semester|purpose|startDate|endDate)$/.test(k) ? "change" : "input", () => {
    if (k === "block") { selectedWardens.clear(); renderWardens(val("block")); }
    syncDerived(); clearPreview();
  });
}
$("warden-list")?.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement, n = el.dataset.warden;
  if (!n) return;
  if (el.checked) selectedWardens.add(n); else selectedWardens.delete(n);
  clearPreview();
});
$("btn-preview")?.addEventListener("click", () => {
  const data = Object.fromEntries(FIELDS.map((k) => [k, val(k)])) as unknown as FormData;
  data.selectedWardens = [...selectedWardens];
  generatePreview(data);
});
$("btn-send")?.addEventListener("click", () => {
  const h = HOSTELS.get(val("block"));
  if (!preview || !h) return;
  const to = h.wardens.filter((w) => selectedWardens.has(w.name)).map((w) => w.email).filter(Boolean).join(",");
  if (to) window.open(`mailto:${to}?cc=${h.email}&subject=${encodeURIComponent(preview.subject)}&body=${encodeURIComponent(preview.body)}`);
});
$("btn-share")?.addEventListener("click", (e) => copyShare(e.currentTarget as HTMLElement, "Link Copied!", "Share with Parent"));
$("btn-copy-link")?.addEventListener("click", (e) => copyShare(e.currentTarget as HTMLElement, "Copied!", "Copy"));
$("share-url")?.addEventListener("click", (e) => (e.currentTarget as HTMLInputElement).select());

const rawParam = new URLSearchParams(location.search).get("data");
if (rawParam) {
  try {
    const parsed = JSON.parse(rawParam);
    if (isFormData(parsed)) {
      for (const k of FIELDS) { const el = $<HTMLInputElement>(k); if (el) el.value = parsed[k]; }
      selectedWardens = new Set(parsed.selectedWardens);
      isShared = true;
      const n = $("shared-notice"); if (n) n.hidden = false;
      renderWardens(parsed.block); syncDerived(); generatePreview(parsed);
    }
  } catch {}
}
