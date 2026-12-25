// "Fix this" guard. The model rewrites a whole part, but a correction may change only the sentences the consistency
// check flagged (site/org/plancheck.js checkSections: each finding quotes the sentence it concerns). Everything else
// is the member's text and is kept character for character, whitespace included.
//
//   1. Sentence map of the original text: sentences may wrap across single line breaks; a blank line, a list item, a
//      heading or a line after a closing full stop or colon starts a new one. List markers and indentation are not
//      part of a sentence.
//   2. Each finding's quote is located in the original text (whitespace-tolerant; a quote joined from several
//      sentences or clipped with "…" is located piece by piece). The sentences it touches are the finding's span.
//      Overlapping spans of several findings merge.
//   3. Word-level difference between the original and the model's text (Myers). A change that lies inside a span is
//      applied; a change outside every span is undone; a change that crosses the edge of a span is not applied.
//   4. A finding whose quote cannot be located is not sent to the model at all (fixableFindings).
//
// The caller runs the consistency check again on the protected text and keeps the original as the text Undo restores.

const TOKEN = /\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu;
const MAX_EDIT = 4000;   // edit distance (tokens) beyond which the rewrite is not compared: nothing is applied

const tokens = (s) => { const out = []; for (const m of String(s).matchAll(TOKEN)) out.push({ t: m[0], at: m.index }); return out; };

// Sentence ranges [start, end) of the text.
export function sentenceRanges(text) {
  const t = String(text || ""), out = [];
  const lines = []; { let at = 0; for (const l of t.split("\n")) { lines.push({ at, l }); at += l.length + 1; } }
  const ITEM = /^(\s*)(?:(?:[-*•]|\d{1,3}[.)])\s+|#{1,6}\s+)?/;
  let cur = null;   // { s, e } of the sentence being built across lines
  const close = () => { if (cur && cur.e > cur.s) out.push(cur); cur = null; };
  for (let i = 0; i < lines.length; i++) {
    const { at, l } = lines[i];
    if (!l.trim()) { close(); continue; }
    const lead = (l.match(ITEM) || [""])[0], item = lead.trim().length > 0, head = /^\s*#/.test(l);
    const prev = i > 0 ? lines[i - 1].l.trimEnd() : "";
    if (item || head || !cur || /[.!?:;]["”')\]]?$/.test(prev)) close();
    const body = l.slice(lead.length), end = at + lead.length + body.trimEnd().length;
    // sentence ends inside the line: ". Next" (capital, digit, quote or bracket after the stop)
    let s = cur ? cur.s : at + lead.length, from = at + lead.length;
    const re = /[.!?]["”')\]]?\s+(?=[A-Z„"(\d\u0106\u010C\u0160\u017D\u0110])/g; re.lastIndex = 0;
    const seg = t.slice(from, end);
    for (const m of seg.matchAll(re)) { const stop = from + m.index + m[0].trimEnd().length; out.push({ s, e: stop }); s = from + m.index + m[0].length; cur = null; }
    cur = { s, e: end };
    if (head) close();
  }
  close();
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Pieces of a quote: clipped quotes lose their "…", joined quotes split where a sentence or list line ended.
function quotePieces(q) {
  const s = String(q || "").replace(/…\s*$/, "").trim();
  if (!s) return [];
  return s.split(/(?<=[.!?:;)])\s+(?=[A-Z„"(\d\u0106\u010C\u0160\u017D\u0110])/).map((p) => p.trim()).filter((p) => p.length >= 12 || s.length < 12);
}
// Where the quote's pieces are in the text: [start, end) of each occurrence of each piece.
export function locateQuote(text, quote) {
  const out = [];
  for (const p of quotePieces(quote)) {
    const words = p.split(/\s+/).filter(Boolean).map(esc);
    if (!words.length) continue;
    // the checker removed list markers at the start of lines; between words of the text a line may start with one
    const re = new RegExp(words.join("(?:\\s+(?:[-*•]\\s+)?)"), "gu");
    for (const m of String(text).matchAll(re)) out.push({ s: m.index, e: m.index + m[0].length });
  }
  return out;
}
// The spans a correction may change: the sentences the located quotes touch, merged.
export function spansFor(text, quotes) {
  const sents = sentenceRanges(text), raw = [];
  const missed = [];
  quotes.forEach((q, i) => {
    const hits = locateQuote(text, q);
    if (!hits.length) { missed.push(i); return; }
    for (const h of hits) {
      const touch = sents.filter((x) => x.s < h.e && h.s < x.e);
      if (touch.length) for (const x of touch) raw.push({ s: Math.min(x.s, h.s), e: Math.max(x.e, h.e) });
      else raw.push(h);
    }
  });
  raw.sort((a, b) => a.s - b.s);
  const spans = [];
  for (const r of raw) { const l = spans[spans.length - 1]; if (l && r.s <= l.e) l.e = Math.max(l.e, r.e); else spans.push({ ...r }); }
  return { spans, missed };
}

// Myers difference of two token lists: the edit script as runs of equal / changed tokens.
function diff(a, b) {
  const n = a.length, m = b.length, max = n + m, off = max + 1;
  const v = new Int32Array(2 * max + 3); const trace = [];
  let found = -1;
  for (let d = 0; d <= Math.min(max, MAX_EDIT); d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x].t === b[y].t) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { found = d; break; }
    }
    if (found >= 0) break;
  }
  if (found < 0) return null;
  // back-track to pairs of equal tokens
  const eq = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const vv = trace[d], k = x - y;
    const prevK = k === -d || (k !== d && vv[off + k - 1] < vv[off + k + 1]) ? k + 1 : k - 1;
    const px = vv[off + prevK], py = px - prevK;
    while (x > px && y > py) { eq.push([x - 1, y - 1]); x--; y--; }
    x = px; y = py;
  }
  while (x > 0 && y > 0) { eq.push([x - 1, y - 1]); x--; y--; }
  return eq.reverse();
}

// The model's text, with only the changes inside the spans. Returns the protected text and what was done.
export function protectCorrection(before, after, quotes) {
  const A = tokens(before), B = tokens(after);
  const { spans, missed } = spansFor(before, quotes);
  const res = { text: before, applied: 0, reverted: 0, crossing: 0, spans, missed, compared: true };
  if (before === after) return res;
  const eq = diff(A, B);
  if (!eq) { res.compared = false; return res; }
  // changed regions between consecutive equal tokens: before chars [s, e) -> after chars [bs, be)
  const hunks = [];
  let pa = 0, pb = 0;
  const posA = (i) => (i < A.length ? A[i].at : before.length), posB = (i) => (i < B.length ? B[i].at : after.length);
  for (const [i, j] of [...eq, [A.length, B.length]]) {
    if (i > pa || j > pb) hunks.push({ s: posA(pa), e: posA(i), bs: posB(pb), be: posB(j) });
    pa = i + 1; pb = j + 1;
  }
  // changes separated only by whitespace are one change: judged, applied or undone together, so a change that runs
  // across the edge of a flagged sentence is never applied in half (a full stop deleted inside, the rest kept outside)
  const groups = [];
  for (const h of hunks) {
    const g = groups[groups.length - 1];
    if (g && !before.slice(g.e, h.s).trim() && !after.slice(g.be, h.bs).trim()) { g.e = h.e; g.be = h.be; } else groups.push({ ...h });
  }
  let out = "", at = 0;
  for (const h of groups) {
    const inside = spans.some((x) => (h.s < h.e ? x.s <= h.s && h.e <= x.e : x.s <= h.s && h.s <= x.e));
    const over = spans.filter((x) => h.s < x.e && x.s < h.e);
    out += before.slice(at, h.s);
    if (inside) { out += after.slice(h.bs, h.be); res.applied++; }
    else if (over.length === 1 && !before.slice(h.s, Math.max(h.s, over[0].s)).trim() && !before.slice(Math.min(h.e, over[0].e), h.e).trim()) {
      // the change leaves its sentence only by whitespace (a trailing space dropped with the last word changed): the
      // correction is applied and the whitespace around the sentence stays as it was
      const S = over[0], pre = h.s < S.s ? before.slice(h.s, S.s) : "", post = h.e > S.e ? before.slice(S.e, h.e) : "";
      let rep = after.slice(h.bs, h.be);
      if (post) rep = rep.replace(/\s+$/, "") + post;
      if (pre) rep = pre + rep.replace(/^\s+/, "");
      out += rep; res.applied++;
    } else { out += before.slice(h.s, h.e); if (over.length) res.crossing++; else res.reverted++; }
    at = h.e;
  }
  out += before.slice(at);
  res.text = out;
  return res;
}

// The findings of a part whose quote can be located in its text: only these are sent to the model.
export const fixableFindings = (text, findings) => findings.filter((f) => f.quote && locateQuote(text, f.quote).length);
