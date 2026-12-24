export type SearchItem = { title: string; subtitle?: string; section: string; href: string; phones?: string[]; address?: string; notes?: string };
export type SerializedSearchIndex = { items: [string, string, string, string][]; tokens: string[]; postings: number[][]; compactTitles: string[] };

const MAX_RESULTS = 10, MAX_TERMS = 30, MAX_SCORE_PER_TERM = 62.5, CONFIDENCE_FLOOR = 0.45;
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

export function tokenize(text: string, into: string[] = []): string[] {
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c >= 65 && c <= 90) c += 32;
    const ok = (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || (c > 127 && LETTER_OR_NUMBER.test(String.fromCharCode(c)));
    if (ok) cur += String.fromCharCode(c);
    else if (cur) { into.push(cur); cur = ""; }
  }
  if (cur) into.push(cur);
  return into;
}

export function compactText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c >= 65 && c <= 90) c += 32;
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) out += String.fromCharCode(c);
  }
  return out;
}

const isDigits = (s: string) => {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) < 48 || s.charCodeAt(i) > 57) return false;
  return s.length > 0;
};

function fuseNumeric(terms: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < terms.length; i++) {
    if (!isDigits(terms[i])) { out.push(terms[i]); continue; }
    let run = terms[i];
    while (i + 1 < terms.length && isDigits(terms[i + 1])) run += terms[++i];
    out.push(run);
  }
  return out;
}

function charMask(s: string): number {
  let m = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 97 && c <= 122) m |= 1 << (c - 97);
    else if (c >= 48 && c <= 57) m |= 1 << (26 + ((c - 48) % 6));
  }
  return m;
}

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

const dPrev2 = new Uint8Array(64), dPrev = new Uint8Array(64), dCurr = new Uint8Array(64);
function damerauBounded(a: string, b: string, maxDist: number): number {
  const al = a.length, bl = b.length;
  if (Math.abs(al - bl) > maxDist || bl >= 64) return maxDist + 1;
  for (let j = 0; j <= bl; j++) dPrev[j] = j;
  for (let i = 1; i <= al; i++) {
    dCurr[0] = i;
    let rowMin = i;
    const ac = a.charCodeAt(i - 1), acPrev = i > 1 ? a.charCodeAt(i - 2) : 0;
    for (let j = 1; j <= bl; j++) {
      const bc = b.charCodeAt(j - 1);
      let v = Math.min(dPrev[j] + 1, dCurr[j - 1] + 1, dPrev[j - 1] + (ac === bc ? 0 : 1));
      if (i > 1 && j > 1 && ac === b.charCodeAt(j - 2) && acPrev === bc) v = Math.min(v, dPrev2[j - 2] + 1);
      dCurr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= bl; j++) { dPrev2[j] = dPrev[j]; dPrev[j] = dCurr[j]; }
  }
  return dPrev[bl];
}

export function buildSerializedIndex(items: readonly SearchItem[]): SerializedSearchIndex {
  const collected = new Map<string, Map<number, number>>();
  const scratch: string[] = [];
  const add = (tok: string, idx: number, w: number) => {
    let m = collected.get(tok);
    if (!m) { m = new Map(); collected.set(tok, m); }
    if ((m.get(idx) ?? 0) < w) m.set(idx, w);
  };
  const addField = (text: string | undefined, idx: number, w: number) => {
    if (!text) return;
    scratch.length = 0;
    tokenize(text, scratch);
    for (let p = 0; p < scratch.length; p++) add(scratch[p], idx, p === 0 ? Math.round(w * 1.25) : w);
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    addField(it.title, i, 50);
    addField(it.subtitle, i, 15);
    addField(it.section, i, 10);
    addField(it.notes, i, 10);
    for (const phone of it.phones ?? []) {
      const d = phone.replace(/\D/g, "");
      if (!d) continue;
      add(d, i, 15);
      if (d.length > 10) add(d.slice(-10), i, 15);
    }
  }
  const tokens = [...collected.keys()].sort();
  return {
    items: items.map((it) => [it.title, it.subtitle ?? "", it.section, it.href]),
    tokens,
    postings: tokens.map((t) => { const f: number[] = []; for (const [idx, w] of collected.get(t)!) f.push(idx, w); return f; }),
    compactTitles: items.map((it) => compactText(it.title)),
  };
}

export class SearchEngine {
  readonly items: SearchItem[];
  private readonly tokens: string[];
  private readonly postings: number[][];
  private readonly masks: Uint32Array;
  private readonly compactTitles: string[];
  private readonly compactMasks: Uint32Array;
  private readonly nonPages: SearchItem[];
  private readonly scores: Float32Array;
  private readonly cov: Int32Array;
  private readonly seen: Int32Array;
  private readonly touched: Int32Array;
  private readonly tBest: Float32Array;
  private readonly tSeen: Int32Array;
  private readonly tTouched: Int32Array;
  private readonly exactIdx = new Int32Array(MAX_RESULTS);
  private readonly exactScore = new Float32Array(MAX_RESULTS);
  private readonly fuzzyIdx = new Int32Array(MAX_RESULTS);
  private readonly fuzzyScore = new Float32Array(MAX_RESULTS);
  private gen = 1;
  private tGen = 1;

  constructor(data: SerializedSearchIndex) {
    this.items = data.items.map(([title, subtitle, section, href]) => (subtitle ? { title, subtitle, section, href } : { title, section, href }));
    this.tokens = data.tokens;
    this.postings = data.postings;
    this.compactTitles = data.compactTitles;
    this.masks = Uint32Array.from(data.tokens, charMask);
    this.compactMasks = Uint32Array.from(data.compactTitles, charMask);
    this.nonPages = this.items.filter((it) => it.section !== "Pages");
    const n = this.items.length;
    this.scores = new Float32Array(n);
    this.cov = new Int32Array(n);
    this.seen = new Int32Array(n);
    this.touched = new Int32Array(n);
    this.tBest = new Float32Array(n);
    this.tSeen = new Int32Array(n);
    this.tTouched = new Int32Array(n);
  }

  private lowerBound(prefix: string): number {
    let lo = 0, hi = this.tokens.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.tokens[mid] < prefix) lo = mid + 1; else hi = mid; }
    return lo;
  }

  private addPostings(post: number[], mult: number, tg: number, tLenHit: number): number {
    const { tBest, tSeen, tTouched } = this;
    for (let p = 0; p < post.length; p += 2) {
      const idx = post[p], gain = post[p + 1] * mult;
      if (tSeen[idx] !== tg) { tSeen[idx] = tg; tBest[idx] = gain; tTouched[tLenHit++] = idx; }
      else if (gain > tBest[idx]) tBest[idx] = gain;
    }
    return tLenHit;
  }

  private mergeTerm(tLenHit: number, bit: number, gen: number, touchedLen: number): number {
    const { scores, cov, seen, touched, tBest, tTouched } = this;
    for (let k = 0; k < tLenHit; k++) {
      const idx = tTouched[k];
      if (seen[idx] !== gen) { seen[idx] = gen; scores[idx] = tBest[idx]; cov[idx] = bit; touched[touchedLen++] = idx; }
      else { scores[idx] += tBest[idx]; cov[idx] |= bit; }
    }
    return touchedLen;
  }

  private topK(touchedLen: number, required: number, topIdx: Int32Array, topScore: Float32Array): number {
    let count = 0;
    const { scores, cov, touched } = this;
    for (let k = 0; k < touchedLen; k++) {
      const idx = touched[k];
      if (required && cov[idx] !== required) continue;
      const sc = scores[idx];
      if (count === MAX_RESULTS && sc <= topScore[MAX_RESULTS - 1]) continue;
      let at = count < MAX_RESULTS ? count++ : MAX_RESULTS - 1;
      while (at > 0 && topScore[at - 1] < sc) { topScore[at] = topScore[at - 1]; topIdx[at] = topIdx[at - 1]; at--; }
      topScore[at] = sc;
      topIdx[at] = idx;
    }
    return count;
  }

  private runExact(terms: string[], topIdx: Int32Array, topScore: Float32Array): number {
    const nTerms = Math.min(terms.length, MAX_TERMS);
    if (!nTerms) return 0;
    const gen = ++this.gen;
    let touchedLen = 0;
    for (let t = 0; t < nTerms; t++) {
      const term = terms[t], tg = ++this.tGen;
      let hits = 0;
      for (let i = this.lowerBound(term); i < this.tokens.length && this.tokens[i].startsWith(term); i++) {
        hits = this.addPostings(this.postings[i], term.length / this.tokens[i].length, tg, hits);
      }
      if (!hits) return 0;
      touchedLen = this.mergeTerm(hits, 1 << t, gen, touchedLen);
    }
    return this.topK(touchedLen, (1 << nTerms) - 1, topIdx, topScore);
  }

  private runFuzzy(terms: string[], compactQ: string, topIdx: Int32Array, topScore: Float32Array): number {
    const nTerms = Math.min(terms.length, MAX_TERMS);
    if (!nTerms) return 0;
    const gen = ++this.gen;
    let touchedLen = 0;
    for (let t = 0; t < nTerms; t++) {
      const term = terms[t], tLen = term.length, tg = ++this.tGen;
      const maxDist = tLen < 3 ? 0 : tLen < 6 ? 1 : 2;
      let hits = 0;
      if (maxDist === 0) {
        for (let i = this.lowerBound(term); i < this.tokens.length && this.tokens[i].startsWith(term); i++) {
          hits = this.addPostings(this.postings[i], (tLen / this.tokens[i].length) * 0.8, tg, hits);
        }
      } else {
        const tMask = charMask(term);
        for (let i = 0; i < this.tokens.length; i++) {
          const tok = this.tokens[i], kLen = tok.length;
          if (kLen + maxDist < tLen || popcount(tMask & ~this.masks[i]) > maxDist) continue;
          const dist = tok.startsWith(term) ? 0 : damerauBounded(term, kLen <= tLen + maxDist ? tok : tok.slice(0, tLen + maxDist), maxDist);
          if (dist <= maxDist) hits = this.addPostings(this.postings[i], (dist === 0 ? 0.9 : 0.65 / (1 + dist)) * (tLen / Math.max(tLen, kLen)), tg, hits);
        }
      }
      touchedLen = this.mergeTerm(hits, 1 << t, gen, touchedLen);
    }

    if (compactQ.length >= 4) {
      const cMax = compactQ.length < 7 ? 1 : 2, cMask = charMask(compactQ), allBits = (1 << nTerms) - 1;
      for (let i = 0; i < this.compactTitles.length; i++) {
        const ct = this.compactTitles[i];
        if (ct.length + cMax < compactQ.length || popcount(cMask & ~this.compactMasks[i]) > cMax) continue;
        const dist = ct.startsWith(compactQ) ? 0 : damerauBounded(compactQ, ct.length <= compactQ.length + cMax ? ct : ct.slice(0, compactQ.length + cMax), cMax);
        if (dist > cMax) continue;
        const bonus = (55 * nTerms) / (1 + dist);
        if (this.seen[i] !== gen) { this.seen[i] = gen; this.scores[i] = bonus; this.cov[i] = allBits; this.touched[touchedLen++] = i; }
        else { this.scores[i] = Math.max(this.scores[i], bonus); this.cov[i] = allBits; }
      }
    }

    const req = (1 << nTerms) - 1;
    let count = this.topK(touchedLen, req, topIdx, topScore);
    if (!count && nTerms > 1) count = this.topK(touchedLen, 0, topIdx, topScore);
    return count;
  }

  search(query: string): SearchItem[] {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const rawTerms = tokenize(trimmed, []);
    if (!rawTerms.length) return [];

    const fused = fuseNumeric(rawTerms);
    let used = fused;
    let exactCount = this.runExact(fused, this.exactIdx, this.exactScore);
    if (!exactCount && rawTerms.length > 1 && fused.length !== rawTerms.length) {
      used = rawTerms;
      exactCount = this.runExact(rawTerms, this.exactIdx, this.exactScore);
    }

    const maxPer = used.every((t) => isDigits(t) && t.length >= 4) ? 15 : MAX_SCORE_PER_TERM;
    const confidence = !exactCount ? 0 : this.exactScore[0] / (maxPer * (Math.min(used.length, MAX_TERMS) || 1));
    if (confidence >= CONFIDENCE_FLOOR) {
      const out: SearchItem[] = new Array(exactCount);
      for (let i = 0; i < exactCount; i++) out[i] = this.items[this.exactIdx[i]];
      return out;
    }

    const fuzzyCount = this.runFuzzy(used, compactText(trimmed), this.fuzzyIdx, this.fuzzyScore);
    const out: SearchItem[] = [], seenHref = new Set<string>();
    const push = (idxs: Int32Array, len: number) => {
      for (let i = 0; i < len && out.length < MAX_RESULTS; i++) {
        const it = this.items[idxs[i]];
        if (!seenHref.has(it.href)) { seenHref.add(it.href); out.push(it); }
      }
    };
    push(this.fuzzyIdx, fuzzyCount);
    push(this.exactIdx, exactCount);
    return out;
  }

  sampleSuggestions(count: number): SearchItem[] {
    const pool = this.nonPages;
    if (pool.length <= count) return pool.slice();
    const picked = pool.slice();
    for (let i = 0; i < count; i++) {
      const j = i + Math.floor(Math.random() * (picked.length - i));
      const tmp = picked[i]; picked[i] = picked[j]; picked[j] = tmp;
    }
    picked.length = count;
    return picked;
  }
}
