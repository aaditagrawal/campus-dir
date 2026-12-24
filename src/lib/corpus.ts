import restaurants from "../data/restaurants.json";
import services from "../data/services.json";
import travel from "../data/travel.json";
import emergencies from "../data/emergency.json";
import hostels from "../data/hostels.json";
import academics from "../data/academics.json";
import campusLife from "../data/campus-life.json";
import tools from "../data/tools.json";
import grievance from "../data/grievance.json";
import { slugify, type ResourceSection } from "./core.ts";
import type { RawRestaurant } from "./restaurant-hours.ts";
import type { SearchItem } from "./search.ts";

export type EmergencyEntry = { name: string; phones: string[]; address?: string; notes?: string; accent?: string };
export type Listing = { name: string; phones: string[]; notes?: string };
export type Warden = { name: string; designation?: string; officePhone?: string | null; mobiles?: string[]; email?: string };
export type Hostel = { block: string; campus?: string; address?: string; receptionPhone?: string; email?: string; wardens: Warden[] };
export type GrievanceContact = { name?: string; role?: string; email: string; emails?: string[]; phones?: string[]; notes?: string };
export type GrievanceData = { categories: { title: string; description: string; contacts: GrievanceContact[] }[]; studentCouncil: { name: string; description?: string; contacts: GrievanceContact[] } };
export type ToolsData = { web_resources: { name: string; url: string; description: string }[]; internal_tools: { name: string; url: string; description: string }[] };

export const DATA = {
  restaurants: restaurants as RawRestaurant[],
  services: services as { laundry: Listing[]; xerox: Listing[] },
  travel: travel as { autos: Listing[]; cabs: Listing[] },
  emergencies: emergencies as EmergencyEntry[],
  hostels: hostels as Hostel[],
  academics: academics as ResourceSection[],
  campusLife: campusLife as ResourceSection[],
  tools: tools as ToolsData,
  grievance: grievance as GrievanceData,
};

let cached: SearchItem[] | null = null;
export function getAllSearchItems(): SearchItem[] {
  if (cached) return cached;
  const items: SearchItem[] = [];
  for (const [title, href] of [
    ["Home", "/"], ["Tools", "/tools/"], ["Academics", "/academics/"], ["Campus Life", "/campus-life/"],
    ["Restaurants", "/restaurants/"], ["Hostels", "/hostels/"], ["Travel", "/travel/"],
    ["Emergency", "/emergency/"], ["Services", "/services/"], ["Grievance Redressal", "/grievance/"],
  ] as const) items.push({ title, section: "Pages", href });

  for (const t of [...DATA.tools.web_resources, ...DATA.tools.internal_tools]) {
    items.push({ title: t.name, subtitle: t.description, section: "Tools", href: t.url });
  }
  for (const r of DATA.restaurants) {
    const sub = [r.deliveryFee && `Delivery ${r.deliveryFee}`, r.packagingFee && `Packaging ${r.packagingFee}`].filter(Boolean).join(" • ");
    items.push({ title: r.name, section: "Restaurants", href: `/restaurants/#${slugify(r.name)}`, phones: r.phones, address: r.address, subtitle: sub || undefined });
  }
  for (const [section, route, groups] of [
    ["Services", "/services/", [["Laundry Services", DATA.services.laundry], ["Xerox & Printing", DATA.services.xerox]]],
    ["Travel", "/travel/", [["Autos", DATA.travel.autos], ["Cabs & Taxis", DATA.travel.cabs]]],
  ] as const) {
    for (const [sub, list] of groups) {
      for (const x of list) items.push({ title: x.name, section, subtitle: sub, href: `${route}#${slugify(x.name)}`, phones: x.phones, notes: x.notes });
    }
  }
  for (const e of DATA.emergencies) {
    items.push({ title: e.name, section: "Emergency", href: `/emergency/#${slugify(e.name)}`, phones: e.phones, address: e.address, notes: e.notes });
  }
  for (const h of DATA.hostels) {
    const slug = slugify(h.block);
    items.push({ title: h.block, section: "Hostels", href: `/hostels/#${slug}`, address: [h.campus, h.address].filter(Boolean).join(", ") || undefined, phones: h.receptionPhone ? [h.receptionPhone] : undefined, subtitle: h.campus });
    if (h.receptionPhone) items.push({ title: `Reception (${h.block})`, section: "Hostels", href: `/hostels/#${slug}-reception`, phones: [h.receptionPhone], subtitle: h.campus, notes: h.email });
    for (const w of h.wardens) {
      items.push({ title: w.name, section: "Hostels", subtitle: `${h.block}${w.designation ? ` • ${w.designation}` : ""}`, href: `/hostels/#${slug}`, phones: [...(w.mobiles ?? []), ...(w.officePhone ? [w.officePhone] : [])], notes: w.email });
    }
  }
  for (const [sections, label, route] of [[DATA.academics, "Academics", "/academics/"], [DATA.campusLife, "Campus Life", "/campus-life/"]] as const) {
    for (const sec of sections) {
      items.push({ title: sec.section, section: label, href: `${route}#${slugify(sec.section)}` });
      for (const it of sec.items) {
        items.push({ title: it.name, section: label, subtitle: sec.section, href: `${route}#${slugify(it.name)}`, notes: [it.description, it.appliesTo, ...(it.steps ?? []), ...(it.keywords ?? [])].filter(Boolean).join(" ") });
      }
    }
  }
  for (const cat of DATA.grievance.categories) {
    for (const c of cat.contacts) {
      items.push({ title: c.name || c.role || cat.title, section: "Grievance Redressal", subtitle: cat.title, href: `/grievance/#${slugify(cat.title)}`, phones: c.phones, notes: [[c.email, ...(c.emails ?? [])].filter(Boolean).join(", "), c.notes].filter(Boolean).join(" · ") });
    }
  }
  const sc = DATA.grievance.studentCouncil;
  items.push({ title: sc.name, section: "Grievance Redressal", subtitle: "Student Council", href: `/grievance/#${slugify("Student Council")}` });
  for (const c of sc.contacts) {
    items.push({ title: c.role || "Student Council", section: "Grievance Redressal", subtitle: sc.name, href: `/grievance/#${slugify("Student Council")}`, notes: c.email });
  }
  return (cached = items);
}
