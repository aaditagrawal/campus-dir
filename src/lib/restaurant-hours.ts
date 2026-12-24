export const DAY_MIN = 1440;
export const WEEK_MIN = DAY_MIN * 7;
export const MIN_MS = 60_000;

export type WindowTuple = readonly [number, number, string];
export type CompactSchedule = { byDay: readonly (readonly WindowTuple[])[]; first: string | null };
export type OpenStatus = { open: boolean; range: string } | null;

export type RawRestaurant = {
  name: string;
  phones: string[];
  address?: string;
  deliveryFee?: string;
  packagingFee?: string;
  menuUrl?: string;
  hours?: { day: number; open: string; close: string }[];
};

const parseClock = (v: string): number => {
  if (v.length === 5 && v.charCodeAt(2) === 58) {
    const h = (v.charCodeAt(0) - 48) * 10 + (v.charCodeAt(1) - 48);
    const m = (v.charCodeAt(3) - 48) * 10 + (v.charCodeAt(4) - 48);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
  }
  const [h, m] = v.split(":");
  return Number(h) * 60 + Number(m);
};

const fmt12 = (t: number): string => {
  const m = t % 60, h = (t - m) / 60;
  return `${h % 12 || 12}:${m < 10 ? "0" + m : m} ${h >= 12 ? "PM" : "AM"}`;
};

const EMPTY: readonly WindowTuple[] = Object.freeze([]);

export function compileSchedules(raw: readonly RawRestaurant[]): CompactSchedule[] {
  return raw.map((r) => {
    const byDay: WindowTuple[][] = [[], [], [], [], [], [], []];
    let first: string | null = null;
    for (const h of r.hours ?? []) {
      if (h.day < 0 || h.day > 6) continue;
      const open = parseClock(h.open), close = parseClock(h.close);
      const label = `${fmt12(open)}–${fmt12(close)}`;
      byDay[h.day].push([open, close, label]);
      if (!first) first = label;
    }
    return { byDay: byDay.map((d) => (d.length ? d : EMPTY)), first };
  });
}

export function resolveSchedule(s: CompactSchedule, day: number, min: number): OpenStatus {
  const today = s.byDay[day];
  for (const [o, c, l] of today) {
    if (c < o ? min >= o : min >= o && min < c) return { open: true, range: l };
  }
  for (const [o, c, l] of s.byDay[(day + 6) % 7]) {
    if (c < o && min < c) return { open: true, range: l };
  }
  const fb = today[0]?.[2] ?? s.first;
  return fb ? { open: false, range: fb } : null;
}

export function resolveAllSchedules(schedules: readonly CompactSchedule[], now: Date): OpenStatus[] {
  const ist = new Date(now.getTime() + 330 * MIN_MS);
  const day = ist.getUTCDay(), min = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return schedules.map((s) => resolveSchedule(s, day, min));
}

export function computeBoundaries(schedules: readonly CompactSchedule[]): number[] {
  const set = new Set<number>();
  for (const s of schedules) {
    for (let d = 0; d < 7; d++) {
      for (const [o, c] of s.byDay[d]) {
        const base = d * DAY_MIN;
        set.add((base + o) % WEEK_MIN);
        set.add((base + c + (c < o ? DAY_MIN : 0)) % WEEK_MIN);
      }
    }
  }
  return [...set].sort((a, b) => a - b);
}

export function msUntilNextBoundary(boundaries: readonly number[], now: Date): number {
  if (!boundaries.length) return WEEK_MIN * MIN_MS;
  const ist = new Date(now.getTime() + 330 * MIN_MS);
  const ms = ((ist.getUTCDay() * 24 + ist.getUTCHours()) * 60 + ist.getUTCMinutes()) * MIN_MS + ist.getUTCSeconds() * 1000 + ist.getUTCMilliseconds();
  const min = Math.floor(ms / MIN_MS);
  let lo = 0, hi = boundaries.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (boundaries[mid] <= min) lo = mid + 1;
    else hi = mid;
  }
  return (lo < boundaries.length ? boundaries[lo] : boundaries[0] + WEEK_MIN) * MIN_MS - ms;
}

export function byOpenFirst<T>(ascOrder: readonly T[], statuses: readonly OpenStatus[], getIdx: (x: T) => number): T[] {
  const open: T[] = [], closed: T[] = [];
  for (const x of ascOrder) (statuses[getIdx(x)]?.open ? open : closed).push(x);
  return open.concat(closed);
}
