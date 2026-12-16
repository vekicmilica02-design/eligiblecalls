// Whose identity a document states (remediation 6, A5-1; rewritten in remediation 7, 5 December 2026, A6-1).
//
// The model names a legal name, a registration number, a seat and a country, each with a quote. A quote can be correct
// and still be about another organisation: an entry of a member list, a founder, a partner, the other side of a contract.
// The quote is therefore located in the source text, and identity is accepted only on positive evidence there.
//
// Positive evidence (the rule; see "positive subject evidence" below): a document-type title at the start of part 1 that
// names the organisation, or an own-legal-name field in a non-relational block. Nothing else counts: being first in the
// document, standing in its opening, next to a registration number, in a paragraph without a known relation word, being
// the only organisation named, or being quoted by the model.
// The model's quote must be that evidence: every place the quote occurs is an evidence occurrence of the name. A number
// is owned, and a seat or a country attached, only where it stands with the evidence (the title line, the label block,
// or a sentence of the declaration paragraph after the title that names the subject and nothing relational).
// Relation and layout context (relation words before or after the name, headings, line, bullet and numbered lists,
// tables, enumerations, compounds and prefixes, in Serbian Latin and Cyrillic, English and German) is a second protection:
// a quote in such context is dropped, and such context around an occurrence keeps it from being evidence.
// Anything that cannot be located in the source text is not accepted (fail closed).

import { fold, coreName as coreName0, wordForm, FORM_LONGEST, RELATION_STEMS, LABEL_WORDS, SEAT_WORDS, legalForms as legalForms0, profileIdentity, words as foldWords, COURT_CODES } from "./identity.js";
import { placeCandidates } from "./places.js";
// Words broken at a line end ("radio-\nnice"): joined before a text is read or matched (also src/org/extract.js).
export const joinBreaks = (s) => String(s || "").replace(/(\p{L})[-\u00ad\u2010\u2011]\s*\n\s*(\p{Ll})/gu, "$1$2");
// Remediation 8 (performance): the legal forms and the core of a name, kept in bounded caches (the same names and
// occurrences repeat throughout a document). The results are read only (a Set and a string).
const memo = (f) => { const c = new Map(); return (x) => { let r = c.get(x); if (r === undefined) { if (c.size >= 5000) c.clear(); r = f(x); c.set(x, r); } return r; }; };
const legalForms = memo(legalForms0), coreName = memo(coreName0);

const OPENING_CHARS = 400;
// Month names written with a capital after an ordinal day (German, English, Croatian and Serbian in Latin and Cyrillic,
// folded as tokens are): "3. März", "15. Januar".
const MONTH_WORDS = new Set(["januar", "jaenner", "jaanner", "februar", "marz", "maerz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember",
  "january", "february", "march", "may", "june", "july", "october", "december", "januara", "februara", "marta", "aprila", "maja", "juna", "jula", "avgusta", "septembra", "oktobra", "novembra", "decembra",
  "sijecnja", "veljace", "ozujka", "travnja", "svibnja", "lipnja", "srpnja", "kolovoza", "rujna", "listopada", "studenoga", "prosinca"]);
const ABBREV = new Set(["br", "reg", "ul", "mat", "st", "nr", "no", "dr", "gr", "tzv", "npr", "itd", "sl", "str", "cl", "tel", "fax", "sv", "prof", "mr", "inz", "dipl", "ca", "bzw", "evtl", "vgl", "abs", "art", "nos", "sr", "rs", "jr", "inc", "ltd", "corp", "co", "eg", "ev", "gmbh"]);
const NAME_LABELS = [["naziv"], ["puni", "naziv"], ["skraceni", "naziv"], ["poslovno", "ime"], ["ime"], ["legal", "name"], ["registered", "name"], ["full", "name"], ["name"], ["organisation", "name"], ["organization", "name"],
  ["name", "of", "the", "organisation"], ["name", "of", "the", "organization"], ["bezeichnung"], ["name", "des", "vereins"], ["firma"], ["firmenname"], ["naziv", "udruzenja"], ["naziv", "organizacije"], ["naziv", "pravnog", "lica"],
  ["naziv", "fondacije"], ["naziv", "ustanove"], ["naziv", "drustva"], ["naziv", "preduzeca"], ["poslovno", "ime", "drustva"]];
const NAME_LABEL_TAIL = new Set(["je", "glasi", "is", "lautet", "ist"]);
const REG_LABEL_WORDS = new Set(["mb", "m", "b", "mbr", "maticni", "mat", "br", "broj", "reg", "registarski", "registracioni", "registration", "number", "no", "nr", "nummer", "vr", "hra", "hrb", "gnr", "pr",
  "handelsregister", "vereinsregister", "registernummer", "company", "apr", "identifikacioni", "pib", "p", "i", "poreski", "je", "is", "under", "pod", "brojem", "upisan", "upisano", "upisana", "registar", "registru", "register",
  "amtsgericht", "registergericht", "eingetragen", "im", "unter", "organizacije", "udruzenja", "gradjana", "pravnog", "lica", "drustva", "privrednog", "preduzeca", "ustanove", "fondacije", "zaduzbine", "zadruge", "preduzetnika"]);
const CONNECT = new Set(["i", "and", "und", "te", "kao", "as", "well", "sowie", "or", "ili", "oder"]);
const FORM_START = new Set(FORM_LONGEST.map((q) => q[0]));
// Remediation 8 (performance): the legal-form sequences by their first word, longest first, so a token is checked
// against the few forms that start with its word instead of all of them.
const FORM_BY_FIRST = new Map();
for (const q of FORM_LONGEST) { if (!FORM_BY_FIRST.has(q[0])) FORM_BY_FIRST.set(q[0], []); FORM_BY_FIRST.get(q[0]).push(q); }
const formsFrom = (toks, i) => (toks[i] && FORM_BY_FIRST.get(toks[i].w)) || [];
// and by the first character of their last word (a form before a name may be declined: "Udruženja Zeleni Most"; every
// declined form keeps the first character, see sameStem)
const FORM_BY_LAST_CHAR = new Map();
for (const q of FORM_LONGEST) { const c = q[q.length - 1].charAt(0); if (!FORM_BY_LAST_CHAR.has(c)) FORM_BY_LAST_CHAR.set(c, []); FORM_BY_LAST_CHAR.get(c).push(q); }
const FIELD_LABELS = { name: null, place: [["sediste"], ["sedistem"], ["adresa"], ["adresa", "sedista"], ["address"], ["seat"], ["registered", "office"], ["sitz"], ["anschrift"], ["mesto"], ["grad"], ["city"], ["ort"], ["drzava"], ["country"], ["land"], ["staat"]] };

// ---------- tokens ----------
// Words (letters, folded to Latin lower case without diacritics) and numbers (digit groups written "28.123.456",
// "28 123 456" or "28-123-456" are one number). Each token records what separates it from the token before it.
const TOKEN = /\d+(?:(?:[.\-/]|\s(?=\d{3}(?!\d)))\d+)*|[\p{L}\p{M}]+/gu;
// Remediation 8 (performance): the last two token lists are kept by their text; one part is read by the subject check,
// the fact attribution and the own-sentence record in turn, each on the same text. Token lists are never changed after
// they are made (the caches that hang on them are keyed by the list).
const TOK_CACHE = [];
export function tokenize(text) {
  const src0 = String(text || "");
  for (const c of TOK_CACHE) if (c.src === src0) return c.toks;
  const toks = tokenize0(src0);
  TOK_CACHE.unshift({ src: src0, toks }); if (TOK_CACHE.length > 2) TOK_CACHE.pop();
  return toks;
}
function tokenize0(text) {
  const src = String(text || ""), out = [];
  let prevEnd = 0;
  for (const m of src.matchAll(TOKEN)) {
    const raw = m[0], num = /^\d/.test(raw);
    const w = num ? "#" + raw.replace(/\D/g, "") : fold(raw).replace(/[^a-z0-9]/g, "");
    if (!w) continue;
    const gap = src.slice(prevEnd, m.index);
    out.push({ w, raw, num, start: m.index, end: m.index + raw.length, cap: /^\p{Lu}/u.test(raw), gap });
    prevEnd = m.index + raw.length;
  }
  // Boundaries in each gap.
  for (let i = 0; i < out.length; i++) {
    const t = out[i], g = t.gap, prev = out[i - 1];
    t.para = /\n\s*\n/.test(g);
    t.line = t.para || /\n/.test(g) || i === 0;
    t.semi = /;/.test(g);
    t.colon = /:/.test(g);
    t.comma = /,/.test(g);
    t.bullet = (i === 0 || /\n/.test(g)) && /^[ \t]*[-*•·▪–—►]+[ \t]*$/.test(g.slice(g.lastIndexOf("\n") + 1)) && /[-*•·▪–—►]/.test(g);
    // A period, exclamation or question mark ends a sentence unless it closes an abbreviation, a single letter
    // ("d.o.o.") or a number inside a sentence, and the next word starts with a capital (or a new line follows).
    const stop = /[.!?]/.test(g.replace(/\.{3,}|…/g, ""));
    // a single letter is an abbreviation when it is lower case ("d.o.o.") or part of a dotted sequence ("e.V.", "A.D.")
    const dotted = prev && /\.\s*$/.test(prev.gap) && prev.gap.trim() !== "";
    const abbrev = prev && !prev.num && (ABBREV.has(prev.w) || (prev.w.length === 1 && (!/^\p{Lu}$/u.test(prev.raw) || dotted || (out[i - 2] && out[i - 2].w.length === 1))));
    t.sent = i === 0 || t.line || (stop && !abbrev && (t.cap || t.num) && !(prev && prev.num && t.num));
    // Remediation 8: a full stop that ends a sentence whatever the next word looks like (own-sentence records split
    // sentences here too, so a passage that ends at a full stop ends a recorded sentence).
    // Remediation 12 (review F-09): a full stop after a number is an ordinal or a date when the next word is written in
    // lower case or is a month name ("2014. godine", "15. maja", "2014. године", "3. März", "U 2. kvartalu"): no break.
    // A capitalised next word that is not a month still ends the sentence ("founded in 2014. It has …").
    const ordinal = !!(prev && prev.num && /^\s*\.\s*$/.test(g) && !/\n/.test(g) && (!t.cap || MONTH_WORDS.has(t.w)));
    if (ordinal) t.sent = i === 0 || t.line;
    t.brk = i > 0 && stop && !abbrev && !ordinal;
    // A number marker at the start of a line ("1.", "2)", "a)") starts a list item; the marker itself is not a word of it.
    if (t.line && i + 1 < out.length && ((t.num && t.w.length <= 3) || (!t.num && t.w.length === 1)) && /^[.)][ \t]/.test(out[i + 1].gap)) { t.marker = true; out[i + 1].item = true; }
  }
  for (const t of out) if (t.bullet) t.item = true;
  // Lines (index of the first token of each line), and table lines: a "|" or a tab between cells.
  let line = -1;
  for (let i = 0; i < out.length; i++) { if (out[i].line) line = i; out[i].ls = line; }
  const tableLine = new Set();
  for (let i = 0; i < out.length; i++) if (/[|\t]/.test(out[i].gap.slice(out[i].gap.lastIndexOf("\n") + 1)) || (out[i + 1] && !out[i + 1].line && /[|\t]/.test(out[i + 1].gap))) tableLine.add(out[i].ls);
  for (const t of out) t.table = tableLine.has(t.ls);
  return out;
}

// ---------- matching ----------
// A word of a name in the text: the same word, or the word with a Serbian case ending ("Zelenog Mosta" for "Zeleni Most");
// never another word that only shares a prefix ("Mostovi" is not "Most").
// Remediation 8 (performance): results are kept in a bounded cache (a document repeats the same few words).
const STEM_CACHE = new Map();
const sameStem = (a, b) => {
  if (a === b) return true;
  if (a.charAt(0) !== b.charAt(0) || a.charAt(0) === "#" ) return false;   // every stem variant keeps the first character
  const k = a + "\u0001" + b;
  let r = STEM_CACHE.get(k);
  if (r === undefined) { if (STEM_CACHE.size >= 20000) STEM_CACHE.clear(); r = wordForm(a, b); STEM_CACHE.set(k, r); }
  return r;
};
// Where a sequence of words occurs in the tokens (exact words for quotes; declined forms allowed for names).
// Remediation 8 (performance): candidate start positions come from an index of the tokens, built once per token list:
// by word for exact matching, by first character for declined forms (every stem variant keeps the word's first
// character, src/org/identity.js stemVariants), so a search does not walk every token.
const SEQ_INDEX = new WeakMap();
function seqIndex(toks) {
  let ix = SEQ_INDEX.get(toks);
  if (ix) return ix;
  ix = { word: new Map(), first: new Map() };
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i].w;
    if (!ix.word.has(w)) ix.word.set(w, []); ix.word.get(w).push(i);
    const c = w.charAt(0);
    if (!ix.first.has(c)) ix.first.set(c, []); ix.first.get(c).push(i);
  }
  SEQ_INDEX.set(toks, ix);
  return ix;
}
function findSeq(toks, seq, loose = false) {
  const out = [];
  if (!seq.length) return out;
  const ix = seqIndex(toks);
  const cand = (loose ? ix.first.get(seq[0].charAt(0)) : ix.word.get(seq[0])) || [];
  for (const i of cand) {
    if (i + seq.length > toks.length) break;
    let ok = true;
    for (let k = 0; k < seq.length && ok; k++) ok = loose ? sameStem(seq[k], toks[i + k].w) : toks[i + k].w === seq[k];
    if (ok) out.push(i);
  }
  return out;
}
// Remediation 9 (performance): short texts (quotes, names) are tokenised without the cache, so they never push the
// token list of the part being read out of it (that cost one extra tokenisation of the whole part per request).
const quoteWords = (q) => tokenize0(String(q || "")).map((t) => t.w);
// The occurrences of a quote in the source: [{s, e}] token ranges. A quote with "..." is located by its longest piece.
export function locateQuote(toks, quote) {
  const pieces = String(quote || "").split(/\.{3,}|…|\[\s*\.*\s*\]/).map(quoteWords).filter((p) => p.length);
  if (!pieces.length) return [];
  const piece = pieces.sort((a, b) => b.length - a.length)[0];
  return findSeq(toks, piece).map((s) => ({ s, e: s + piece.length }));
}

// ---------- context ----------
const startsOrg = (toks, i) => {
  const t = toks[i];
  if (!t || t.num) return false;
  const seq = formsFrom(toks, i).find((q) => q.every((x, k) => toks[i + k] && toks[i + k].w === x));
  const nameWord = (x) => !!x && !x.num && !REG_LABEL_WORDS.has(x.w) && !SEAT_WORDS.has(x.w) && !FORM_START.has(x.w) && (x.cap || /[„"«“]\s*$/.test(x.gap));
  // Remediation 8: the name starts in the same sentence and line as its legal form ("…je dobrovoljno udruženje. Nešto" is
  // no organisation named "Nešto").
  const nx = seq && toks[i + seq.length];
  if (seq && nameWord(nx) && !nx.sent && !nx.line) return seq.length;
  return 0;
};
const segStart = (toks, i, kinds) => { let j = i; while (j > 0 && !kinds.some((k) => toks[j][k])) j--; return j; };
// Relation concepts (remediation 7, A6-1). They are an additional protection: positive subject evidence (below) is the
// rule. Every stem matches at the start of a word; the stems in INSIDE also match inside a word, so compounds and
// prefixed forms are found ("Projektpartner", "suosnivač", "Mitbegründer", "subgrantee").
const MORE_STEMS = [
  // Serbian (Latin; Cyrillic is folded to Latin first)
  "pristup", "pridruz", "podrsk", "podrz", "pokrovitelj", "sufinans", "kofinans", "narucil", "izvodjac", "izvodjač", "dobavljac", "kupac", "kupca", "kupcu", "klijent",
  "podnosil", "podnosioc", "suprijavil", "suprijavioc", "prijavil", "prijavioc", "koordinator", "ucesni", "ucesnic", "primal", "promenil", "promenj", "nekadasnj", "bivs", "pripoj", "spoj", "povezan", "udruzen u", "clanic", "clanstv", "clanov", "clanica", "mrezi", "mreze", "mreza",
  // English
  "member", "membership", "partner", "founder", "founding", "co founder", "beneficiar", "subgrant", "grantee", "recipient", "awardee", "customer", "client", "contracting", "contractor", "subcontract", "supplier", "vendor",
  "supported", "support of", "support from", "with support", "joined", "affiliat", "associated with", "formerly", "previously", "renamed", "changed its name", "known as", "applicant", "co applicant", "participant", "participating", "on behalf",
  // German
  "mitglied", "grunder", "grundungsmitglied", "begunstig", "zuwendungsempf", "auftraggeber", "auftragnehmer", "kunde ", "kunden", "lieferant", "unterstutz", "unterstuetz", "gefordert", "teilnehm", "beigetreten", "beitritt",
  "angeschlossen", "umbenannt", "antragsteller", "mitantragsteller", "konsorti", "verbund"];
const INSIDE = ["partner", "osniv", "grunder", "grundung", "mitglied", "member", "founder", "beneficiar", "grantee", "sponsor", "konsorti", "consorti", "applicant", "antragsteller", "teilnehm", "participant", "begunstig",
  "zuwendungsempf", "clanic", "clanstv", "suosniv", "kooperation", "pridruz"];
const STEMS = [...new Set([...RELATION_STEMS, ...MORE_STEMS])];
// ws: folded words. An article heading ("Član 3", "Article 3", "Artikel 3") is not a relation.
const hasRelation = (ws) => {
  const w = ws.filter((x, i) => !(["clan", "clanak", "article", "artikel", "art"].includes(x) && /^#/.test(ws[i + 1] || "")));
  const j = " " + w.join(" ") + " ";
  if (STEMS.some((st) => j.includes(" " + st))) return true;
  return w.some((x) => x.length > 5 && INSIDE.some((st) => x.includes(st)));
};
export { hasRelation };
function labelAt(toks, b, s, labels = NAME_LABELS) {
  // the words between the segment start and the value, minus a trailing verb, form a field label
  const ws = toks.slice(b, s).map((t) => t.w);
  while (ws.length && NAME_LABEL_TAIL.has(ws[ws.length - 1])) ws.pop();
  // one label, or bilingual labels one after another ("Naziv / Firma:", "Sedište / Sitz:")
  const ok = new Array(ws.length + 1).fill(false); ok[0] = true;
  for (let i = 0; i < ws.length; i++) if (ok[i]) for (const l of labels) if (l.every((x, k) => ws[i + k] === x)) ok[i + l.length] = true;
  return ws.length > 0 && ok[ws.length];
}
// A plain line list (remediation 7): the mention's line and the line before or after it each name an organisation or
// carry a registration-like number, with no sentence running across them.
function lineOf(toks, i) { const a = toks[i].ls; let b = a + 1; while (b < toks.length && !toks[b].line) b++; return [a, b]; }
// A line that opens with a document-type title (TITLES, below) is a heading, never a list entry.
const titleLineAt = (toks, a) => TITLES.some((ti) => ti.every((x, k) => toks[a + k] && toks[a + k].w === x));
// Remediation 12 final (F-03, independent audit FA-02): a registration-like number. Two kinds count:
//   - a number right after a registry or tax label (MB, PIB, OIB, JIB, EMBS, KRS, KBO, SIREN, SIRET, KvK, IVA, VAT,
//     "matični broj", "registration number", ...; also "MB-28999999" and "MB:28999999"): 7 to 14 digits, separators
//     allowed (KBO 0123.456.789, SIREN 123 456 789), so another organisation's identifier from any country is a claim;
//   - without a label: a plain group of 8 digits (MB) or 9 digits (PIB) that is not joined to letters or to what follows
//     by "-" or "/" (project codes "...-YOU-000123456"), or 3 to 6 digits after a German court register code (HRB 12345).
// Amounts ("500.000", "1250000000"), dates ("15.03.2014"), telephone numbers ("021/123-456") and postal codes have no
// such label and are not. One rule for every place that asks (entryLine, competingClaims, number fields, anchorConflict).
const REG_LABEL1 = new Set(["mb", "mbr", "pib", "oib", "jib", "embs", "krs", "kbo", "siren", "siret", "kvk", "iva", "vat", "nip", "regon", "ico", "dic", "uid", "cui", "eik", "bulstat", "ondernemingsnummer", "handelsregisternummer", "steuernummer", "regnr", "tva", "nif", "btw", "cvr", "idnr"]);
const REG_LABEL2 = new Set(["maticni broj", "maticna stevilka", "registarski broj", "registracijski broj", "poreski broj", "porezni broj", "poreski identifikacioni", "identifikacioni broj", "identifikacijski broj", "registration number", "company number", "tax number", "vat number", "reg nr", "reg no", "reg br", "mat br", "oib broj", "pib broj", "company no", "siren no", "siret no"]);
function regLabelBefore(toks, k) {
  const t = toks[k], p1 = toks[k - 1];
  if (!p1 || p1.num || !/^[\s:.#°-]{0,3}$/.test(t.gap || "")) return false;
  // a short label counts with two or more capitals only ("MB", "VAT", "KvK"; not the first name "Iva"); a longer one in any case
  if (REG_LABEL1.has(p1.w)) return p1.w.length > 5 || (p1.raw.match(/\p{Lu}/gu) || []).length >= 2;
  const p2 = toks[k - 2];
  return !!p2 && !p2.num && /^[\s.]{1,2}$/.test(p1.gap || "") && REG_LABEL2.has(p2.w + " " + p1.w);
}
export function regNum(toks, k) {
  const t = toks[k];
  if (!t || !t.num) return false;
  const digits = t.w.length - 1;
  if (regLabelBefore(toks, k)) return digits >= 7 && digits <= 14;   // re-audit RA-02: no year ("MB 2024") or small amount ("VAT 100.000")
  if (/\D/.test(t.raw)) return false;
  const prev = toks[k - 1];
  if (prev && !prev.num && prev.end === t.start - 1 && /^[-/]$/.test(t.gap)) return false;   // part of a code
  const next = toks[k + 1];
  if (next && next.start === t.end + 1 && /^[-/]/.test(next.gap || "")) return false;
  if (digits === 8 || digits === 9) return true;
  return !!prev && COURT_CODES.includes(prev.w) && digits >= 3 && digits <= 6;
}
function entryLine(toks, a, b) { if (titleLineAt(toks, a)) return false; for (let i = a; i < b; i++) if (startsOrg(toks, i) || regNum(toks, i)) return true; return false; }
function lineList(toks, s) {
  const [a, b] = lineOf(toks, s);
  if (!entryLine(toks, a, b)) return false;
  if (a > 0) { const [pa, pb] = lineOf(toks, a - 1); if (!toks[a].para && entryLine(toks, pa, pb)) return true; }
  if (b < toks.length && !toks[b].para) { const [na, nb] = lineOf(toks, b); if (entryLine(toks, na, nb)) return true; }
  return false;
}
// The context of a mention that starts at token s (the start of the name, its legal form included) and ends before e.
export function contextOf(toks, s, e, { part = 1, labels = NAME_LABELS } = {}) {
  // Sentence of the mention (from the last sentence or line boundary) and its item (a semicolon or a list marker starts
  // an item).
  const sent = segStart(toks, s, ["sent"]);
  const item = segStart(toks, s, ["sent", "semi", "item"]);
  const lead = toks.slice(item, s);
  let header = item > sent ? toks.slice(sent, item) : [];
  let headerColon = false;
  // A list header: the line or sentence before this one when it ends with a colon.
  const firstGapLine = (t) => (t.gap.includes("\n") ? t.gap.slice(0, t.gap.indexOf("\n")) : "");
  for (const at of [item, sent]) {
    if (at > 0 && toks[at].line && /:\s*$/.test(firstGapLine(toks[at]))) {
      const hs = segStart(toks, at - 1, ["sent", "line"]);
      header = toks.slice(hs, at).concat(header); headerColon = true; break;
    }
  }
  const label = labelAt(toks, item, s, labels);
  let list = !!(toks[item].semi || toks[item].item || headerColon || toks[s].table || lineList(toks, s));
  // A colon inside the lead, or right before the mention, that does not close a field label: a list header in the
  // sentence ("Članice mreže su: X").
  if (!label && (lead.some((t, k) => k > 0 && t.colon) || (s > item && toks[s].colon))) list = true;
  // After the mention, in the same sentence: a semicolon makes it a list item.
  let k = e;
  while (k < toks.length && !toks[k].sent) { if (toks[k].semi) { if (!label) list = true; break; } k++; }
  const sentEnd = k;
  if (label) list = false;   // a field of a block; its block is checked below
  // Another organisation earlier in the same sentence, or an enumeration of organisations after it.
  const orgsBefore = [];
  for (let i = sent; i < s; i++) if (startsOrg(toks, i)) orgsBefore.push(i);
  let enumeration = false;
  for (let i = e; i < sentEnd; i++) {
    if (!startsOrg(toks, i)) continue;
    const between = toks.slice(e, i);
    if (between.every((t) => t.num || t.cap || CONNECT.has(t.w) || REG_LABEL_WORDS.has(t.w) || SEAT_WORDS.has(t.w) || t.w.length <= 2)) enumeration = true;
    break;
  }
  const relation = hasRelation(lead.slice(-16).map((t) => t.w)) || hasRelation(header.slice(-16).map((t) => t.w));
  // A label's block: the earlier lines of its paragraph must not name a relation ("Podaci o partneru:").
  let block = false;
  if (label) {
    const ps = segStart(toks, item, ["para"]);
    block = !hasRelation(toks.slice(ps, item).map((t) => t.w));
  }
  const secondary = orgsBefore.length > 0;
  const plain = !relation && !list && !enumeration && !secondary && (!label || block);
  // The opening declaration: the first organisation the document names (no organisation named before it). Descriptive
  // only (remediation 7): no position establishes identity; subjectEvidence below does.
  if (toks.firstOrg === undefined) { toks.firstOrg = toks.length; for (let i = 0; i < toks.length; i++) if (startsOrg(toks, i)) { toks.firstOrg = i; break; } }
  const opening = plain && part === 1 && toks[s].start < OPENING_CHARS && s <= toks.firstOrg;
  const position = plain && label ? "label" : opening ? "opening" : plain ? "body" : relation || (label && !block) ? "relation" : "list";
  return { position, plain, relation: relation || (label && !block), list, enumeration, secondary, orgsBefore, label: label && block, sent, item, sentEnd };
}

// Remediation 8: two tokens are written right next to each other (only spaces or a hyphen between them, on the same line
// and in the same sentence), so a capitalised word there continues a name.
const glued = (toks, k) => !!toks[k] && !toks[k].line && !toks[k].sent && /^[ \t\u00a0-]*$/.test(toks[k].gap);
// Short words that never belong to a name: prepositions and articles ("Udruženje Zeleni Most iz Kraljeva", all-caps titles).
const FUNC_WORDS = new Set(["iz", "u", "za", "sa", "na", "od", "do", "po", "pri", "i", "a", "ili", "of", "the", "for", "and", "in", "on", "at", "by", "von", "der", "des", "die", "das", "und", "fur", "im", "am", "zu", "de", "la", "le", "du"]);
// A word that can be part of an organisation's name: capitalised, not a number, a register label, a seat word, a legal form
// or a function word.
const nameWordAt = (t) => !!t && !t.num && t.cap && !REG_LABEL_WORDS.has(t.w) && !SEAT_WORDS.has(t.w) && !FUNC_WORDS.has(t.w) && !FORM_START.has(t.w);
const formAt = (toks, i) => { const q = formsFrom(toks, i).find((x) => x.every((y, k) => toks[i + k] && toks[i + k].w === y && (k === 0 || !toks[i + k].line))); return q ? q.length : 0; };
// Occurrences of a name in the tokens, with its legal form in front when there is one: [{s, core, e}].
// Remediation 8 (A7-3): the occurrence must be the whole name. A capitalised word written right after the name ("Udruženje
// Zeleni Most Plus", "Zeleni Most Kraljevo") or right before a name written without its legal form or before a lower-case
// legal form ("Regionalno udruženje Zeleni Most", "Novi Zeleni Most") continues it: that is another name, not an
// occurrence. A capitalised legal form starts a name ("Partner Udruženje Zeleni Most"); title words and connectors never
// belong to the name ("Statut Udruženja Zeleni Most").
function nameOccurrences(toks, name) {
  const core = coreName(name).split(" ").filter(Boolean);
  if (!core.length) return [];
  const out = [];
  for (const i of findSeq(toks, core, true)) {
    if (!toks[i].cap) continue;   // a name is written with a capital ("mladih" is not "Mladi")
    let s = i;
    // a legal form in front of the name or after it, on the same line and in the same sentence (remediation 7)
    for (const q of (i > 0 && FORM_BY_LAST_CHAR.get(toks[i - 1].w.charAt(0))) || []) if (i - q.length >= 0 && q.every((x, k) => sameStem(x, toks[i - q.length + k].w) || toks[i - q.length + k].w === x) && !toks.slice(i - q.length + 1, i + 1).some((y) => y.line || y.sent)) { s = i - q.length; break; }
    let e = i + core.length;
    const coreEnd = e;
    for (let g = 0; g < 2; g++) { const q = formsFrom(toks, e).find((x) => x.every((y, k) => toks[e + k] && toks[e + k].w === y && !toks[e + k].line && !toks[e + k].sent)); if (!q) break; e += q.length; }
    if (e === coreEnd && glued(toks, coreEnd) && nameWordAt(toks[coreEnd])) continue;               // the name goes on
    if (s > 0 && glued(toks, s) && nameWordAt(toks[s - 1]) && !TITLE_WORDS.has(toks[s - 1].w) && (s === i || !toks[s].cap)) continue;   // it started earlier
    out.push({ s, core: i, e });
  }
  return out;
}

// ---------- positive subject evidence (remediation 7, A6-1) ----------
// An automatic match needs positive evidence, in the source text, that the organisation is the document's own legal
// subject. Two forms count, nothing else:
//   - title: a document-type title at the start of part 1 whose subject is the organisation ("Statut Udruženja Zeleni
//     Most", "Rešenje o upisu Udruženja Zeleni Most", "Articles of Association of Green Bridge Association", "Satzung des
//     Vereins Grüne Brücke"); the title line names no relation and no second organisation, and nothing relational stands
//     above it;
//   - label: an own-legal-name field ("Naziv pravnog lica:", "Poslovno ime:", "Puno poslovno ime:", "Legal name:",
//     "Firma:", "Name des Vereins:" …) at the start of a line, in a block (its paragraph and the short headings above it)
//     that names no relation; the document labels no other organisation's name. A generic name field ("Naziv:", "Name:")
//     counts only when the title names the same organisation.
// Being first in the document, in its opening, next to a registration number, in a paragraph without a known relation
// word, the only organisation named, or quoted by the model is not evidence.
// The model's quote must be the evidence itself: every place the quote occurs in the source must be a title or label
// occurrence of the name (3.4). A registration number, a seat or a country belongs to the subject only when it stands in
// the title line, in the label block, or, in part 1, in a sentence of the first paragraph after the title that names the
// subject and nothing relational (3.5).
const TITLES = [["statut"], ["statuta"], ["osnivacki", "akt"], ["resenje", "o", "upisu"], ["resenje", "o", "registraciji"], ["izvod", "iz", "registra"], ["potvrda", "o", "registraciji"], ["odluka", "o", "osnivanju"],
  ["godisnji", "izvestaj"], ["izvestaj", "o", "radu"], ["finansijski", "izvestaj"], ["pravilnik"], ["poslovnik"],
  ["articles", "of", "association"], ["memorandum", "of", "association"], ["statute"], ["statutes"], ["constitution"], ["bylaws"], ["by", "laws"], ["certificate", "of", "registration"], ["certificate", "of", "incorporation"],
  ["extract", "from", "the", "register"], ["annual", "report"],
  ["satzung"], ["gesellschaftsvertrag"], ["handelsregisterauszug"], ["vereinsregisterauszug"], ["registerauszug"], ["jahresbericht"], ["geschaftsordnung"]];
// (German genitives of a legal form, "Satzung des Vereins X", connect the title to the name like the Serbian "Statut Udruženja X")
const TITLE_CONNECT = new Set(["o", "upisu", "u", "registar", "registru", "iz", "za", "of", "the", "for", "des", "der", "die", "von", "fur", "zum", "zur", "godinu", "year", "jahr", "vereins", "vereines"]);
const STRICT_LABELS = [["naziv", "pravnog", "lica"], ["poslovno", "ime"], ["puno", "poslovno", "ime"], ["skraceno", "poslovno", "ime"], ["pun", "naziv"], ["puni", "naziv"], ["naziv", "udruzenja"], ["naziv", "fondacije"],
  ["naziv", "zaduzbine"], ["naziv", "ustanove"], ["naziv", "drustva"], ["naziv", "preduzeca"], ["poslovno", "ime", "drustva"],
  ["legal", "name"], ["registered", "name"], ["full", "legal", "name"], ["name", "of", "the", "legal", "entity"], ["firma"], ["firmenname"], ["name", "des", "vereins"], ["name", "der", "gesellschaft"]];
const GENERIC_LABELS = [["naziv"], ["ime"], ["name"], ["bezeichnung"], ["skraceni", "naziv"]];
const OPEN_CHARS = 600;
// Words of titles and title connectors: never part of an organisation's name (nameOccurrences).
const TITLE_WORDS = new Set([...TITLES.flat(), ...TITLE_CONNECT]);
// Remediation 8 (A7-1): the only headings that may stand above an own-legal-name field, apart from a document-type
// title: headings of a data sheet about the organisation itself. A closed list of what is accepted, not a list of what is
// refused: any other heading (a role, a party, a section of somebody else's form, an unknown word) means the field may be
// another party's, and the source is decided by a member.
const OWN_HEADINGS = new Set(["osnovni podaci", "osnovni podaci o organizaciji", "opsti podaci", "opsti podaci o organizaciji", "podaci o organizaciji", "podaci o pravnom licu",
  "identifikacioni podaci", "o nama", "pravne informacije", "basic data", "basic information", "general information", "organisation details", "organization details",
  "legal entity details", "about us", "legal information", "legal notice", "stammdaten", "allgemeine angaben", "angaben zur organisation", "uber uns", "impressum"]);

// ---------- organisation mentions (remediation 8) ----------
// Every organisation the tokens name: [{s, e, ours, key}] sorted by s. ours: one of the given names (each a whole-name
// occurrence, with a legal form that does not contradict the name's). Other organisations: a legal form followed by a
// name ("Udruženje Plavi Talas", "Udruženja Plavi Talas"), a name followed by a legal form ("Agencija Sever d.o.o.",
// "Green Bridge Association"), and later bare repeats of such a name ("Plavi Talas"). Bounded: one pass over the tokens
// per name, and names of at most 8 words.
const MENTIONS = new WeakMap();
// Legal forms written after the name ("Agencija Sever d.o.o.", "Siemens Energy AG", "Green Bridge Association"); the
// Serbian and German forms written before it ("Udruženje …", "Fondacija …", "Verein …") never close a name.
const TRAILING_FORMS = new Set(["d o o", "doo", "a d", "ad", "d d", "gmbh", "ggmbh", "gesmbh", "ag", "e v", "ev", "ltd", "limited", "llc", "inc", "incorporated", "corp", "corporation", "plc",
  "association", "foundation", "kg", "ohg", "kgaa", "bv", "b v", "nv", "n v", "srl", "s r l", "sarl", "s a r l", "spa", "s p a", "sa", "s a", "llp"]);
const TRAILING_OK = (toks, i, n) => TRAILING_FORMS.has(toks.slice(i, i + n).map((t) => t.w).join(" ")) && (n > 1 || toks[i].w.length > 2 || /^\p{Lu}+$/u.test(toks[i].raw));
const formsAgree = (a, b) => !a.size || !b.size || [...a].some((x) => b.has(x));
const MAX_OTHER_NAMES = 48;
// An abbreviation written in capitals, 3 to 8 characters, starting with a letter.
const ABBREV_DEF = /^[A-ZČĆŠŽĐ][A-ZČĆŠŽĐ0-9]{2,7}$/;
// Every letter of the abbreviation in the name, in order, the first being the name's first letter ("nshc" in
// "novosadskihumanitarnicentar", "bos" in "beogradskaotvorenaskola").
function lettersInOrder(abbr, name) {
  if (!abbr || !name || abbr[0] !== name[0]) return false;
  let j = 0;
  for (const ch of abbr) { j = name.indexOf(ch, j); if (j < 0) return false; j++; }
  return true;
}
export function orgMentions(toks, ours = []) {
  const key = ours.join("\u0001");
  let per = MENTIONS.get(toks);
  if (per && per.has(key)) return per.get(key);
  const out = [], taken = new Uint8Array(toks.length);
  const add = (s, e, own, k) => { for (let i = s; i < e; i++) taken[i] = 1; out.push({ s, e, ours: own, key: k }); };
  const raw = (s, e) => toks.slice(s, e).map((t) => t.raw).join(" ");
  // the longest names first: a name that contains another takes its words ("Udruženje građana Mladi za Novi Sad" before
  // "Udruženje Mladi")
  for (const n of [...ours].sort((a, b) => coreName(b).length - coreName(a).length)) {
    const nf = legalForms(n);
    // the whole name word for word (with its form and function words: "Udruženje građana Mladi za Novi Sad"), on the
    // same full-token boundaries as a core occurrence (A7-3)
    const full = tokenize0(n).map((t) => t.w);
    if (full.length >= 3) for (const i of findSeq(toks, full, true)) {
      const e = i + full.length;
      if (!toks[i].cap || toks.slice(i + 1, e).some((t) => t.line || t.sent) || toks.slice(i, e).some((_, k) => taken[i + k])) continue;
      if (glued(toks, e) && nameWordAt(toks[e])) continue;
      if (i > 0 && glued(toks, i) && nameWordAt(toks[i - 1]) && !TITLE_WORDS.has(toks[i - 1].w)) continue;
      add(i, e, true, coreName(n));
    }
    for (const o of nameOccurrences(toks, n)) { if (taken[o.core]) continue; add(o.s, o.e, formsAgree(legalForms(raw(o.s, o.e)), nf), coreName(n)); }
  }
  // An abbreviation the text itself defines for the organisation (onboarding, December 2026): written in brackets right
  // after one of the organisation's own name occurrences, on the same line ("Novosadski humanitarni centar (NSHC)",
  // "Beogradska otvorena škola (BOŠ)"), with its letters, in order, in that name. In this text the abbreviation then
  // names the organisation, so a sentence it opens ("NSHC pruža usluge …") is not taken for another organisation's. An
  // abbreviation in brackets after another organisation's name, or not drawn from the name, defines nothing.
  const defined = new Set();
  for (const m of out) {
    if (!m.ours) continue;
    const t = toks[m.e], nx = toks[m.e + 1];
    if (!t || t.line || t.sent || taken[m.e] || !/\(\s*$/.test(t.gap) || !ABBREV_DEF.test(t.raw || "") || !nx || !/^\s*\)/.test(nx.gap)) continue;
    if (lettersInOrder(t.w, toks.slice(m.s, m.e).map((x) => x.w).join(""))) defined.add(t.w);
  }
  for (const a of defined) for (let i = 0; i < toks.length; i++) if (!taken[i] && toks[i].w === a && ABBREV_DEF.test(toks[i].raw || "")) add(i, i + 1, true, a);
  for (let i = 0; i < toks.length; i++) {
    if (taken[i]) continue;
    const n = startsOrg(toks, i);
    if (n) {
      const c0 = i + n; let e = c0;
      while (e < toks.length && e - c0 < 8 && (e === c0 || glued(toks, e)) && nameWordAt(toks[e]) && !taken[e]) e++;
      if (e === c0) {
        // Remediation 9: the name after the form is already a mention (the organisation's own, "Udruženje „Zeleni
        // Most“"): the form belongs to that mention; it is not another organisation with an empty name
        const m = taken[c0] ? out.find((x) => x.s === c0) : null;
        if (m) {
          for (let k = i; k < c0; k++) taken[k] = 1;
          m.s = i;
          // a form that disagrees with the organisation's own ("Fondacija „Zeleni Most“" for an association) is another one
          const lf = legalForms(raw(i, c0));
          if (m.ours && lf.size && ours.some((x) => legalForms(x).size) && !ours.some((x) => legalForms(x).size && formsAgree(lf, legalForms(x)))) m.ours = false;
        }
        i = c0 - 1; continue;
      }
      const f = glued(toks, e) ? formAt(toks, e) : 0;
      add(i, e + f, false, toks.slice(c0, e).map((t) => t.w).join(" "));
      i = e + f - 1; continue;
    }
    const f = formAt(toks, i);
    if (f && i > 0 && TRAILING_OK(toks, i, f) && glued(toks, i) && nameWordAt(toks[i - 1]) && !taken[i - 1]) {
      let s0 = i - 1;
      while (s0 > 0 && i - s0 < 6 && glued(toks, s0) && nameWordAt(toks[s0 - 1]) && !taken[s0 - 1]) s0--;
      add(s0, i + f, false, toks.slice(s0, i).map((t) => t.w).join(" "));
      i = i + f - 1;
    }
  }
  // bare repeats of another organisation's name (two words or more, or one long word), capitalised as a name.
  // Remediation 8 (performance, bounded work): a part naming more than MAX_OTHER_NAMES other organisations is marked
  // crowded instead; attributeSentences then releases nothing from it as the organisation's own (fail closed).
  const otherKeys = [...new Set(out.filter((m) => !m.ours).map((m) => m.key))];
  if (otherKeys.length > MAX_OTHER_NAMES) { out.crowded = true; otherKeys.length = 0; }
  for (const k of otherKeys) {
    const seq = k.split(" ").filter(Boolean);
    if (!seq.length || (seq.length === 1 && seq[0].length < 5)) continue;
    for (const i of findSeq(toks, seq, true)) if (!taken[i] && toks[i].cap && !toks.slice(i, i + seq.length).some((t, j) => taken[i + j])) add(i, i + seq.length, false, k);
  }
  out.sort((a, b) => a.s - b.s);
  if (otherKeys.length === 0 && out.crowded !== true) out.crowded = false;
  if (!per) { per = new Map(); MENTIONS.set(toks, per); }
  per.set(key, out);
  return out;
}
// Competing identity claims (remediation 8, A7-1): positions in which a source states another organisation's identity,
// whatever the heading above them says. A mention of another organisation counts when it is
//   - the value of a field: written after a colon that closes a short label at the start of its line ("Naziv: …",
//     "Zakupac: …", "Investitor: …", an unknown label too);
//   - named by a document-type title anywhere in the part ("Statut Udruženja Plavi Talas");
//   - followed in its sentence by a registration-like number ("Udruženje Plavi Talas, matični broj 28999999");
//   - alone on its line (a heading, a party line, an entry of a list of organisations).
export function competingClaims(toks, mentions) {
  const out = [];
  const lineEnd = (i) => { let k = i + 1; while (k < toks.length && !toks[k].line) k++; return k; };
  for (const m of mentions) {
    if (m.ours) continue;
    const ls = toks[m.s].ls;
    if (toks[m.s].colon && m.s - ls <= 8 && m.s > ls) { out.push({ ...m, how: "field" }); continue; }
    let j = m.s - 1, c = 0;
    while (j >= ls && c < 6 && (TITLE_CONNECT.has(toks[j].w) || (toks[j].num && toks[j].w.length <= 5))) { j--; c++; }
    if (j >= ls && TITLES.some((ti) => ti.every((x, k) => toks[j - ti.length + 1 + k] && toks[j - ti.length + 1 + k].w === x) && j - ti.length + 1 === ls)) { out.push({ ...m, how: "title" }); continue; }
    let k = m.e, num = false;
    while (k < toks.length && !toks[k].sent && k - m.e < 10) { if (regNum(toks, k)) { num = true; break; } k++; }
    if (num) { out.push({ ...m, how: "number" }); continue; }
    if (m.s === ls) { const le = lineEnd(m.s); if (toks.slice(m.e, le).every((t) => SEAT_WORDS.has(t.w) || t.cap || FUNC_WORDS.has(t.w)) && le - m.e <= 3) out.push({ ...m, how: "line" }); }
  }
  // Registration-number fields without a name ("Matični broj: 28999999"): a field whose label names a relation
  // ("Matični broj partnera: …"), or the same label with two different numbers in the part, is another identity claim.
  const byLabel = new Map();
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (!tk.colon || !regNum(toks, i)) continue;
    const ls = tk.ls;
    if (i - ls < 1 || i - ls > 5) continue;
    const words = toks.slice(ls, i).map((x) => x.w);
    if (words.some((w) => /\d/.test(w))) continue;
    if (hasRelation(words)) { out.push({ s: ls, e: i + 1, how: "number_field" }); continue; }
    const key = words.join(" ");
    if (!byLabel.has(key)) byLabel.set(key, new Set());
    byLabel.get(key).add(tk.w.replace(/\D/g, ""));
    if (byLabel.get(key).size === 2) out.push({ s: ls, e: i + 1, how: "number_field" });
  }
  return out;
}

// ---------- sentences and their organisation (remediation 8, A7-4) ----------
// Sentences: token ranges [a, b) between sentence boundaries (every line starts one, so table rows and list items are
// sentences of their own). Each sentence is attributed:
//   subject: it names only the subject (or the organisation's other names), or refers back to it with the organisation's
//     legal-form word ("Udruženje ima …", "Sedište udruženja je …"), or names no organisation in the organisation's
//     context; a sentence opened by one capitalised word that may name an organisation (weak) is ambiguous at best;
//   other: it names only other organisations;
//   mixed: it names the subject and another organisation;
//   ambiguous: it names no organisation and the last organisation named before it (in its paragraph, else in the paragraph
//     before) is another one ("Udruženje Plavi Talas ima partnere. Ono ima 77 volontera.").
// prevTail: the context the part starts in ("other" when the part before it ended with another organisation).
export function sentencesOf(toks) {
  const out = [];
  let a = 0;
  for (let i = 1; i <= toks.length; i++) if (i === toks.length || toks[i].sent) { if (i > a) out.push({ a, b: i }); a = i; }
  return out;
}
// Remediation 8 (A7-4): organisations named without a legal form, for the attribution of sentences only (never for
// subject evidence or the document's scope). A capitalised name that is not one of the organisation's names counts as
// another organisation when it
//   - opens the sentence with two or more capitalised words, or as an all-capital acronym, followed by a lower-case word
//     ("Plavi Talas ima 77 volontera", "Gradnja Sever ima 40 zaposlenih", "Blue Wave has 77 volunteers", "PTU ima …");
//   - follows a relation word in its sentence with two or more capitalised words, or as an acronym ("Partner Plavi Talas
//     …", "sa partnerom PTU …", "Projektpartner Blue Wave").
// A single capitalised word is never counted (German capitalises every noun). Legal-form words, register labels, articles
// and numbers end a name. Fail-safe direction: a place written this way ("Novi Sad je
// …") makes its sentence unclear, never the organisation's.
const ACRONYM = /^[A-ZČĆŠŽĐ]{2,6}$/;
const EXTRA_ARTICLES = new Set(["a", "an", "ein", "eine", "einer", "eines", "dem", "den"]);
const FACT_VERBS = new Set(["ima", "imaju", "je", "su", "broji", "zaposljava", "okuplja", "has", "have", "is", "are", "employs", "hat", "haben", "ist", "sind", "beschaftigt", "zahlt"]);
const PRONOUNS = new Set(["ono", "on", "ona", "oni", "one", "ovo", "to", "mi", "vi", "it", "they", "we", "this", "es", "sie", "er", "wir", "dies"]);
// the words a token list writes in lower case somewhere (common words), once per list
const LOWER = new WeakMap();
const lowerSeen = (toks) => { let x = LOWER.get(toks); if (!x) { x = new Set(); for (const t of toks) if (!t.cap && !t.num) x.add(t.w); LOWER.set(toks, x); } return x; };
export function looseOrgNames(toks, mentions) {
  const taken = new Uint8Array(toks.length);
  for (const m of mentions) for (let i = m.s; i < m.e; i++) taken[i] = 1;
  const word = (t, k) => t && !taken[k] && t.cap && !t.num && !FORM_START.has(t.w) && !REG_LABEL_WORDS.has(t.w) && !FUNC_WORDS.has(t.w) && !EXTRA_ARTICLES.has(t.w);
  const run = (i, b) => { let e = i; while (e < b && e - i < 6 && word(toks[e], e) && (e === i || glued(toks, e))) e++; return e; };
  const out = [];
  for (const s of sentencesOf(toks)) {
    // an article opening the sentence is skipped ("The Blue Wave has …"); German nouns are capitalised, so a single
    // capitalised word never counts ("Der Sitz der Gesellschaft …")
    const i = s.a + (toks[s.a] && (FUNC_WORDS.has(toks[s.a].w) || EXTRA_ARTICLES.has(toks[s.a].w)) && s.a + 1 < s.b ? 1 : 0);
    if (word(toks[i], i)) {
      const e = run(i, s.b);
      const acr = ACRONYM.test(toks[i].raw || "");
      if ((e - i >= 2 || (acr && e - i === 1)) && e < s.b && !toks[e].cap && !toks[e].num) out.push({ s: i, e, ours: false, key: toks.slice(i, e).map((t) => t.w).join(" "), loose: true });
      // weak: one capitalised word opening the sentence right before a verb of having or being ("Caritas ima 77
      // volontera", "Telenor je donirao …"), that is no common word of the part (never written in lower case in it),
      // no pronoun, label, seat or legal-form word
      else if (e - i === 1 && e < s.b && FACT_VERBS.has(toks[e].w) && !SEAT_WORDS.has(toks[i].w) && !LABEL_WORDS.has(toks[i].w) && !PRONOUNS.has(toks[i].w) && !lowerSeen(toks).has(toks[i].w)) out.push({ s: i, e: i + 1, ours: false, key: toks[i].w, loose: true, weak: true });
    }
    for (let k = s.a + 1; k < s.b; k++) {
      if (!word(toks[k], k) || !hasRelation([toks[k - 1].w]) || out.some((m) => k >= m.s && k < m.e)) continue;
      const e = run(k, s.b);
      if (e - k >= 2 || (e - k === 1 && ACRONYM.test(toks[k].raw || ""))) { out.push({ s: k, e, ours: false, key: toks.slice(k, e).map((t) => t.w).join(" "), loose: true }); k = e - 1; }
    }
  }
  return out;
}
// The abbreviations a text defines for the organisation (as orgMentions reads them: in brackets right after one of its own
// name occurrences, letters in order), as written ("NSHC"). A website reading records them so the page can offer them
// to a member as other names; they count on other pages only after a member saved them.
export function definedAbbreviations(text, names) {
  if (!names || !names.length) return [];
  const toks = tokenize(joinBreaks(String(text || "")));
  const ms = orgMentions(toks, names), out = new Set();
  for (const m of ms) if (m.ours && m.e - m.s === 1 && ABBREV_DEF.test(toks[m.s].raw || "") && toks[m.s - 1] && /\(\s*$/.test(toks[m.s].gap)) out.add(toks[m.s].raw);
  return [...out].slice(0, 3);
}
// The mentions used to attribute sentences: the organisation mentions and the loose names, in order.
// names: the organisation's names. The organisation's name in a grammatical case right after the capitalised word that
// opens the sentence ("Misija Novosadskog humanitarnog centra je …", "Cilj Udruženja Zeleni Most je …") is not counted
// as the organisation's own (the opening word may begin another organisation's name: "Prijatelji Novosadskog
// humanitarnog centra"), nor as another organisation's: the sentence is unclear (weak), so a member who decided the
// source is the organisation's own can still confirm a value it states, one at a time.
export function attributionMentions(toks, mentions, names = []) {
  const opened = declinedAfterOpener(toks, mentions, names);
  const base = opened.length ? [...mentions, ...opened].sort((a, b) => a.s - b.s) : mentions;
  const all = [...base, ...looseOrgNames(toks, base)].sort((a, b) => a.s - b.s);
  all.crowded = mentions.crowded;
  return all;
}

function declinedAfterOpener(toks, mentions, names) {
  if (!names || !names.length) return [];
  const taken = new Uint8Array(toks.length);
  for (const m of mentions) for (let i = m.s; i < m.e; i++) taken[i] = 1;
  const out = [];
  for (const n of names) {
    const core = coreName(n).split(" ").filter(Boolean);
    if (!core.length) continue;
    for (const i of findSeq(toks, core, true)) {
      const e = i + core.length, o = i - 1;
      if (o < 0 || !toks[i].cap || !toks[o].sent || !toks[o].cap || toks[o].num || !glued(toks, i)) continue;
      if (toks.slice(o, e).some((_, k) => taken[o + k]) || toks.slice(i + 1, e).some((t) => t.line || t.sent)) continue;
      if (core.every((w, k) => toks[i + k].w === w)) continue;   // the name as written (nominative): the existing rules apply
      // a capitalised word after the name ("Misija Novosadskog humanitarnog centra Igor 2020-11-07", a page heading
      // with its author; or "Prijatelji Novosadskog humanitarnog centra Novi Sad", another name): unclear all the same,
      // never the organisation's, and never read as another organisation's name either
      for (let k = o; k < e; k++) taken[k] = 1;
      out.push({ s: o, e, ours: false, key: core.join(" "), loose: true, weak: true, declined: true });
    }
  }
  return out;
}
// Bare legal-form words that refer back to the organisation ("Udruženje sarađuje sa …", "Sedište udruženja je …"):
// token indices of a legal form (any case, any declined form the form list holds), not followed by a name, whose form
// agrees with one of the organisation's names. They count as the organisation only in a sentence whose context is the
// organisation (attributeSentences); after another organisation they stay unclear.
// Remediation 9: the generic nouns an organisation of a legal-form class uses for itself ("Društvo ima 14 zaposlenih" in
// a company's statute, "die Gesellschaft", "the association"), with their declined forms. Closed lists; a word missing
// from them is no evidence (fail-safe).
const GENERIC_REFERENTS = {
  association: ["udruzenje", "udruzenja", "udruzenju", "udruzenjem", "udruga", "udruge", "udrugi", "udrugu", "udrugom", "organizacija", "organizacije", "organizaciji", "organizaciju", "organizacijom", "association", "verein", "vereins", "vereines"],
  llc: ["drustvo", "drustva", "drustvu", "drustvom", "preduzece", "preduzeca", "preduzecu", "preduzecem", "firma", "firme", "firmi", "firmu", "firmom", "kompanija", "kompanije", "kompaniji", "kompaniju", "kompanijom", "company", "gesellschaft", "unternehmen", "unternehmens"],
  foundation: ["fondacija", "fondacije", "fondaciji", "fondaciju", "fondacijom", "zaduzbina", "zaduzbine", "zaduzbini", "zaduzbinu", "zaduzbinom", "foundation", "stiftung"],
  institution: ["ustanova", "ustanove", "ustanovi", "ustanovu", "ustanovom", "institution", "einrichtung"],
  cooperative: ["zadruga", "zadruge", "zadruzi", "zadrugu", "zadrugom", "cooperative", "genossenschaft"],
};
GENERIC_REFERENTS.jsc = GENERIC_REFERENTS.llc;
// Remediation 9: a generic noun with a modifier in front ("druga organizacija", "novo udruženje", "jednim udruženjem",
// "partnerska organizacija", "this company") is not a reference back to the organisation: the modifier introduces or
// picks out an organisation. Matched by the start of the word before the noun (declined forms share it). Closed list;
// any modifier it misses leaves the noun counted as a reference only when nothing else breaks the antecedent.
const MODIFIER_STEMS = ["drug", "nek", "jedn", "nov", "ov", "on", "sv", "ist", "partnersk", "lokaln", "medjunarodn", "stran", "srodn", "prijateljsk", "sestrinsk", "krovn", "nacionaln", "regionaln", "evropsk", "privatn", "drzavn", "javn", "nevladin", "humanitarn", "sportsk", "omladinsk", "zensk", "studentsk", "neprofitn", "dobrotvorn", "versk", "clan", "mrez", "pojedin", "mnog", "razn", "takv", "slicn",
  "another", "other", "new", "local", "partner", "international", "foreign", "sister", "umbrella", "national", "regional", "european", "private", "public", "member", "several", "many", "some", "such",
  "ander", "neu", "lokal", "international", "dies", "jen", "jed", "ein", "einig", "mehrer", "viel", "solch", "partner", "mitglied"];
const MODIFIER_WORDS = new Set(["ta", "to", "taj", "toj", "tu", "tom", "te", "tim", "ti", "tih", "this", "that", "these", "those", "an", "each", "every", "any"]);
const MODIFIER_RE = new RegExp("^(?:" + MODIFIER_STEMS.join("|") + ")");
const modifierWord = (w) => MODIFIER_WORDS.has(w) || MODIFIER_RE.test(w);
// An adjective in front of the noun, recognised by agreement (Serbian adjectives take the noun's case and gender):
// "susedno udruženje", "susedna organizacija", "susednu organizaciju", "susednim udruženjem", "susednoj organizaciji",
// "susednog udruženja". Any word ending that way counts, known or not (fail-safe: a few adverbs count too).
const AGREE = [
  [["udruzenje", "preduzece", "drustvo"], /o$/],
  [["organizacija", "fondacija", "zaduzbina", "ustanova", "zadruga", "firma", "kompanija", "udruga"], /a$/],
  [["organizaciju", "fondaciju", "zaduzbinu", "ustanovu", "zadrugu", "firmu", "kompaniju", "udrugu"], /u$/],
  [["udruzenjem", "preduzecem", "drustvom", "organizacijom", "fondacijom", "zaduzbinom", "ustanovom", "zadrugom", "firmom", "kompanijom", "udrugom"], /(im|om|em)$/],
  [["udruzenju", "preduzecu", "drustvu", "organizaciji", "fondaciji", "zaduzbini", "ustanovi", "zadruzi", "firmi", "kompaniji", "udrugi"], /(om|em|oj)$/],
  [["udruzenja", "preduzeca", "drustva"], /(og|eg)$/],
];
const AGREE_BY = new Map(AGREE.flatMap(([ws, re]) => ws.map((w) => [w, re])));
// English and German nouns count as a reference back only right after the definite article ("the association", "der
// Verein", "die Gesellschaft") or at the start of a sentence; any other word in front may describe another organisation.
const EN_DE_REFS = new Set(["association", "verein", "vereins", "vereines", "company", "gesellschaft", "unternehmen", "unternehmens", "foundation", "stiftung", "institution", "einrichtung", "cooperative", "genossenschaft"]);
const DEF_ARTICLES = new Set(["the", "der", "die", "das", "des", "dem", "den"]);
function modified(toks, i) {
  if (i === 0 || toks[i].sent || toks[i].line) return false;   // the first word of a sentence: nothing in front
  const p = toks[i - 1].w, w = toks[i].w;
  if (EN_DE_REFS.has(w)) return !DEF_ARTICLES.has(p);
  if (modifierWord(p)) return true;
  const re = AGREE_BY.get(w);
  return !!(re && p.length >= 3 && !toks[i - 1].num && re.test(p));
}
// Remediation 10 (A8-1): a generic noun is a reference back to the organisation only when nothing qualifies it after it
// either. The noun phrase must end right after the noun (or after its legal form, "udruženje građana"): the sentence ends,
// a closing mark follows ("." ":" ";" ")" "»" "“"), or the next word is one that can only follow a complete subject: a
// second-position clitic or a verb of being or having ("je", "su", "se", "ima", "has", "is", "hat", "ist"), or a Serbian
// or Croatian present-tense verb by an ending no genitive, adjective or relative pronoun after the noun has ("sarađuje",
// "organizuju", "okupljaju", "sprovodi", "vodi"; never "-a", "-e", "-ih": "penzionera", "roditelja", "žene", "mladih",
// never an i-stem genitive "mogućnosti", "kćeri", and never "koji"); at most two adverbs from a short list may stand
// between ("trenutno ima", "currently has"). Anything else after the noun (a genitive "udruženje penzionera", a
// preposition "udruženje iz Čačka", a relative clause "udruženje koje …", a comma, an opening bracket, a word no rule
// knows) may describe another organisation: the noun is then no reference back and counts as an organisation brought in
// (introRefs). A word missing from these lists only ever makes a sentence unclear (fail-safe).
const REF_NEXT = new Set(["je", "su", "se", "ce", "bi", "sam", "smo", "ste", "ga", "mu", "joj", "im", "ih", "nije", "nisu", "jeste", "ima", "imaju", "nema", "nemaju", "imao", "imala", "imalo", "imali", "bio", "bila", "bilo", "bili", "postoji",
  "is", "are", "was", "were", "has", "have", "had", "will", "would", "can", "could", "does", "did", "may", "must", "shall", "should",
  "hat", "haben", "hatte", "hatten", "ist", "sind", "war", "waren", "wird", "werden", "kann", "muss", "verfugt"]);
const REF_ADVERBS = new Set(["trenutno", "trenutacno", "danas", "sada", "sad", "vec", "takodje", "takode", "jos", "aktivno", "redovno", "also", "currently", "now", "today", "already", "still", "auch", "derzeit", "jetzt", "heute", "bereits", "noch"]);
// Remediation 11 (A9-1): a word is a verb after the noun only when it is a known verb, never by its ending. Remediation 10
// read any word ending in "-i" or "-uje" as a present-tense verb, and many genitives end that way ("Udruženje majki",
// "žrtvi", "kćerki", "sestri", "ljubavi", "oluje"). VERB_FORMS: third-person singular present forms of the verbs an
// organisation's own text uses with itself as the subject (statutes, profiles, reports), folded. A verb missing from it
// makes the noun count as qualified (another organisation brought in): the sentence waits for the member (fail-safe).
// A form that is also a preposition or a noun case after a noun counts only through the clause check below ("radi":
// "Udruženje radi zaštite prirode ima …", "for the protection of nature", is no verb there); "izdaje" (genitive of
// "izdaja") is left out.
const VERB_FORMS = new Set(["ostvaruje", "saradjuje", "suradjuje", "sprovodi", "provodi", "organizuje", "organizira", "vodi", "pruza", "okuplja", "zastupa", "deluje", "djeluje", "posluje", "ucestvuje", "sudjeluje",
  "realizuje", "realizira", "podrzava", "podupire", "razvija", "promovise", "promovira", "zalaze", "obavlja", "vrsi", "broji", "zaposljava", "angazuje", "angazira", "koristi", "poseduje", "posjeduje", "raspolaze",
  "upravlja", "finansira", "financira", "prikuplja", "objavljuje", "stiti", "pomaze", "osniva", "donosi", "usvaja", "imenuje", "prima", "pokrece", "planira", "nudi", "stice", "predstavlja", "edukuje", "educira",
  "informise", "informira", "podstice", "potice", "obucava", "obezbedjuje", "osigurava", "unapredjuje", "doprinosi", "saziva", "izvodi", "priprema", "prati", "gradi", "odrzava", "ugovara", "prijavljuje", "dobija", "dobiva",
  "zagovara", "istrazuje", "mapira", "volontira", "brine", "neguje", "njeguje", "cuva", "inicira", "koordinira", "koordinise", "sufinansira", "obuhvata", "obuhvaca", "sadrzi", "cini", "zivi", "radi", "cisti", "sadi", "uredjuje", "sakuplja", "skuplja",
  "opisuje", "prikazuje", "sumira", "dokumentuje", "utvrdjuje", "propisuje", "definise", "odredjuje", "regulise", "daje", "iznosi", "navodi", "pokazuje", "potvrdjuje", "izvestava", "ukljucuje"]);
// verbs of the clause that compete with the word after the noun: when one stands later in the same sentence with no
// coordinating word before it ("Udruženje majki ima …", "Udruženje roditelja iz Čačka vodi …"), the word after the noun
// is not the clause's verb but part of the noun phrase
const FULL_VERBS = new Set(["ima", "imaju", "nema", "nemaju", "postoji", "postoje", "jeste", "nije", "nisu", "bio", "bila", "bilo", "bili"]);
const COORD = new Set(["i", "a", "te", "pa", "ali", "ili", "and", "und", "or", "oder", "but", "kao"]);
function singlePredicate(toks, j) {
  for (let k = j + 1; k < toks.length && !toks[k].sent && !toks[k].line; k++) {
    const w = toks[k].w;
    if (!(FULL_VERBS.has(w) || VERB_FORMS.has(w))) continue;
    const p = toks[k - 1].w;
    if (COORD.has(p) || REL_PRONOUNS.has(p)) continue;   // a second predicate of the same subject, or a relative clause
    return false;
  }
  return true;
}
const REL_PRONOUNS = new Set(["koji", "koja", "koje", "kojeg", "kojega", "kojem", "kojemu", "kojim", "kojih", "kojoj", "kojima", "ciji", "cija", "cije", "cijeg", "cijem", "cijim"]);
const REF_CLOSE = /[.!?:;)\]»“”"]/, REF_OPEN = /[,(\[„«–—-]/;
function clearAfter(toks, j) {
  for (let n = 0; n < 3; n++, j++) {
    const t = toks[j];
    if (!t || t.sent || t.line) return true;                     // the sentence (or line) ends with the noun
    if (REF_OPEN.test(t.gap)) return false;                      // an apposition, a bracket or a list after the noun
    if (REF_CLOSE.test(t.gap)) return true;                      // a closing mark: the noun phrase ended
    if (t.cap || t.num) return false;                            // a name or a number after the noun
    if (REF_NEXT.has(t.w)) return true;
    if (VERB_FORMS.has(t.w)) return singlePredicate(toks, j);
    if (!REF_ADVERBS.has(t.w)) return false;                     // any other word: may qualify the noun
  }
  return false;
}
// The noun at i (with its legal form when the form has several words) is qualified: a modifier before it or anything
// but a closed continuation after it.
function qualified(toks, i) {
  if (modified(toks, i)) return true;
  return !clearAfter(toks, i + Math.max(1, formAt(toks, i)));
}
// Remediation 10 (A8-8): the legal forms a bare (unnamed) reference may use: those of the languages whose modifier rules
// exist (Serbian, Croatian, English, German). A legal-form word of any other language ("asociación", "fondation",
// "vereniging") is no evidence on its own: its modifiers are not analysed. The generic nouns (GENERIC_REFERENTS) are in
// these languages only.
const SUPPORTED_BARE_FORMS = new Set(["udruzenje gradjana", "udruzenja gradjana", "udruzenju gradjana", "udruzenjem gradjana", "e v", "ev", "d o o", "doo", "drustvo sa ogranicenom odgovornoscu",
  "drustvo s ogranicenom odgovornoscu", "gmbh", "ggmbh", "gesmbh", "ltd", "limited", "llc", "a d", "akcionarsko drustvo", "ag", "aktiengesellschaft", "plc", "d d", "dionicko drustvo", "inc", "incorporated",
  "corp", "corporation", "kg", "ohg", "kgaa", "komanditno drustvo", "ortacko drustvo", "llp", "genossenschaft", "jp", "jkp", "javno preduzece", "javno komunalno preduzece", "preduzetnik"]);
// every generic noun of every class, and the plural forms (several organisations: never one antecedent)
const REF_CLASS = new Map();
for (const [c, l] of Object.entries(GENERIC_REFERENTS)) for (const w of l) if (!REF_CLASS.has(w)) REF_CLASS.set(w, c);
const PLURAL_REFS = new Set(["udruzenjima", "udrugama", "organizacijama", "fondacijama", "zaduzbinama", "drustvima", "preduzecima", "firmama", "kompanijama", "ustanovama", "zadrugama", "organisations", "organizations", "associations", "companies", "foundations", "institutions", "cooperatives", "vereine", "vereinen", "gesellschaften", "stiftungen", "einrichtungen", "genossenschaften"]);
for (const w of PLURAL_REFS) REF_CLASS.set(w, "plural");
const COPULA = new Set(["je", "jeste", "su", "bio", "bila", "bilo", "postaje", "is", "are", "was", "ist", "sind", "war"]);
// past participles and other verb forms by their ending (osnovao, osnovala, osnovalo, osnovali, dobilo, founded, gegründet)
const VERB_FORM = /(ao|io|eo|la|lo|li|le|ed|et)$/;
// Remediation 9: the token indices where a sentence brings in an organisation other than the subject without naming it:
// a generic noun of another legal-form class, a plural, or one with a modifier ("osnovalo je novo udruženje", "radi sa
// drugim udruženjima", "podrška jedne fondacije"). A predicate after a copula ("je dobrovoljno udruženje", "je nevladina
// organizacija") describes the subject and is not counted. attributeSentences treats such a sentence like one naming a
// party: never the organisation's alone, and the antecedent of the next sentence is broken.
// "društvo" with an adjective of society in front ("građansko društvo", "izgradnji humanog građanskog društva", "civilnog
// društva", "otvoreno društvo") is society, not a company: no organisation brought in. Closed list; any other adjective
// keeps the noun counted as another organisation.
const SOCIETY_FORMS = new Set(["drustvo", "drustva", "drustvu", "drustvom"]);
const SOCIETY_ADJ = /^(gradjansk|civiln|demokratsk|otvoren|inkluzivn|multikultur|savremen|ljudsk)/;
const societyNoun = (toks, i) => SOCIETY_FORMS.has(toks[i].w) && i > 0 && !toks[i].sent && !toks[i].line && SOCIETY_ADJ.test(toks[i - 1].w);
export function introRefs(toks, generic) {
  const out = new Set();
  for (let i = 0; i < toks.length; i++) {
    const c = REF_CLASS.get(toks[i].w);
    if (!c) continue;
    if (societyNoun(toks, i)) continue;
    // Remediation 10 (A8-1): the organisation's own generic noun is a reference back only when nothing qualifies it,
    // before or after (qualified); a qualified one brings in another organisation
    if (c !== "plural" && generic && generic.has(toks[i].w) && !qualified(toks, i)) continue;
    // a predicate: a copula earlier in the same sentence (at most 8 words back) with no verb form between it and the noun
    // ("je nevladino, nestranačko i neprofitno udruženje"; not "je osnovalo novo udruženje", "was founded by an association")
    let pred = false;
    for (let k = i - 1; k >= 0 && k >= i - 8; k--) {
      if (toks[k + 1].sent || toks[k + 1].line) break;
      if (COPULA.has(toks[k].w)) { pred = true; break; }
      if (VERB_FORM.test(toks[k].w) && toks[k].w.length >= 4) break;
    }
    if (!pred) out.add(i);
  }
  return out;
}
export function bareOwnForms(toks, ours = [], mentions = null) {
  const out = new Set();
  // the organisation's legal-form class: from its names, and from the text's own mentions of it with a legal form
  // ("Udruženje građana Mladi za Novi Sad" when the profile says "Mladi za Novi Sad")
  const own = mentions ? mentions.filter((m) => m.ours).map((m) => toks.slice(m.s, m.e).map((t) => t.raw).join(" ")) : [];
  const forms = [...ours, ...own].map((n) => legalForms(n)).filter((f) => f.size);
  if (!forms.length) return out;
  const generic = new Set(forms.flatMap((f) => [...f].flatMap((c) => GENERIC_REFERENTS[c] || [])));
  out.generic = generic;
  for (let i = 0; i < toks.length; i++) {
    // (only a candidate word is checked for a modifier: the check runs for a few tokens, not for every token)
    const g = generic.has(toks[i].w);
    let f = -1;
    if (!g) { f = formAt(toks, i); if (!f) continue; }
    if (modified(toks, i)) continue;   // "druga organizacija", "novo udruženje": not a reference back
    if (g && !startsOrg(toks, i) && !(toks[i + 1] && toks[i + 1].cap && !toks[i + 1].num && glued(toks, i + 1) && !toks[i + 1].sent)) {
      // Remediation 10 (A8-1): "Udruženje penzionera …", "Udruženje iz Čačka …", "Udruženje koje …": not a reference back
      if (clearAfter(toks, i + Math.max(1, formAt(toks, i)))) out.add(i);
      continue;
    }
    if (f < 0) f = formAt(toks, i);
    if (!f || startsOrg(toks, i)) continue;
    // Remediation 10 (A8-8): only a legal form of a supported language, and only with nothing qualifying it after it
    if (!SUPPORTED_BARE_FORMS.has(toks.slice(i, i + f).map((t) => t.w).join(" ")) || !clearAfter(toks, i + f)) continue;
    const lf = legalForms(toks.slice(i, i + f).map((t) => t.raw).join(" "));
    if (lf.size && forms.some((nf) => [...lf].some((x) => nf.has(x)))) out.add(i);
  }
  return out;
}
// (an index of the covered tokens, built once per mention list)
const COVER = new WeakMap();
const mentionAt = (mentions, k) => {
  let c = COVER.get(mentions);
  if (!c) { c = new Set(); for (const m of mentions) for (let i = m.s; i < m.e; i++) c.add(i); COVER.set(mentions, c); }
  return c.has(k);
};
// Remediation 8 (A7-4, positive evidence for sentences): a capitalised word inside a sentence (not its first word) that
// no detector explains may be an organisation's name ("U projektu učestvuje i Caritas, koji ima 77 volontera"). It is
// explained when it belongs to a mention, follows a place or time preposition or a seat word (a run of capitalised words
// after one: "u Novom Sadu"), or is a country, month, currency or programme word. The lists below only explain words:
// a word missing from them makes its sentence unclear, never the organisation's (fail-safe).
const PLACE_PREPS = new Set(["u", "na", "iz", "kod", "do", "od", "pored", "prema", "ka", "kroz", "preko", "oko", "blizu", "tokom", "posle", "pre", "nakon", "sa", "in", "at", "from", "near", "to", "into", "across", "since", "until", "during", "bei", "im", "aus", "nach", "an", "auf", "zu", "seit", "bis", "vom", "zum", "zur"]);
const EXPLAINED = new Set(["republika", "republike", "republici", "srbija", "srbije", "srbiji", "srbiju", "crna", "gora", "crne", "gore", "bosna", "hercegovina", "hrvatska", "hrvatske", "slovenija", "makedonija", "vojvodina", "vojvodine", "evropska", "evropske", "evropskoj", "unija", "unije", "uniji", "eu", "europe", "european", "union", "serbia", "montenegro", "croatia", "germany", "austria", "deutschland", "osterreich", "republic", "of",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "januar", "februar", "marz", "mai", "juni", "juli", "oktober", "dezember", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "eur", "rsd", "usd", "chf", "gbp", "nvo", "ngo", "erasmus", "horizon", "horizont", "interreg", "cerv", "life", "ipa", "creative", "kreativna", "evropa", "jean", "monnet", "esc", "covid"]);
// geographic nouns by their stem (a declined form adds at most three letters: "obala", "obalu", "obalom")
const GEO_STEMS = ["obal", "rek", "grad", "opstin", "okrug", "region", "planin", "jezer", "ulic", "naselj", "trg", "mest", "sel", "city", "river", "town", "municipal", "lake", "mount", "street", "stadt", "fluss", "gemeind", "strass"];
const geoNoun = (w) => GEO_STEMS.some((st) => w.startsWith(st) && w.length <= st.length + 3);
// A text that capitalises its nouns (German): most words after a German article are capitalised ("der Gesellschaft",
// "die Herstellung"). There a single capitalised word explains nothing either way; only a run of two or more
// capitalised words (a name) is unexplained.
const DE_ARTICLES = new Set(["der", "die", "das", "den", "dem", "des", "ein", "eine", "einer", "eines", "einem", "einen"]);
const NOUN_CAPS = new WeakMap();
function capitalisesNouns(toks) {
  let x = NOUN_CAPS.get(toks);
  if (x === undefined) {
    let art = 0, cap = 0;
    for (let k = 1; k < toks.length; k++) if (DE_ARTICLES.has(toks[k - 1].w) && !toks[k].num) { art++; if (toks[k].cap) cap++; }
    x = art >= 2 && cap / art >= 0.5;
    NOUN_CAPS.set(toks, x);
  }
  return x;
}
// Remediation 11 (A9-2, A9-5): the number of words of a known place starting at k (src/org/places.js, or one of the
// organisation's own places from its profile, anchors.places), in any Serbian case ("u Kraljevu", "u Novom Sadu", "iz
// Čačka"); 0 when none. The words must stand together on one line.
function placeLen(toks, k, b, anchors) {
  let best = 0;
  const cands = anchors && anchors.places ? [...placeCandidates(toks[k].w), ...anchors.places] : placeCandidates(toks[k].w);
  for (const ws of cands) {
    if (ws.length <= best || k + ws.length > b) continue;
    let ok = true;
    for (let i = 0; i < ws.length && ok; i++) ok = (i === 0 || glued(toks, k + i)) && !toks[k + i].num && wordForm(ws[i], toks[k + i].w);
    if (ok) best = ws.length;
  }
  return best;
}
// a street in an address value: a run of capitalised words followed by a house number ("Kralja Petra 12", "Bulevar
// oslobođenja 5"), or the word "bb"
// after an address label only ("Adresa: Kralja Petra 12", "Sedište: Bulevar oslobođenja 5"): at most three words, the
// first capitalised, none of them a verb
const ADDRESS_LABELS = new Set(["adresa", "adresi", "adresom", "address", "ulica", "ulici", "ul", "sediste", "sedistem", "sjediste", "sitz", "anschrift"]);
function streetLen(toks, k, b) {
  let j = k;
  while (j < b && j - k < 3 && !toks[j].num && (j === k || glued(toks, j)) && !REF_NEXT.has(toks[j].w) && !FULL_VERBS.has(toks[j].w) && !VERB_FORMS.has(toks[j].w)) j++;
  return j < b && j > k && glued(toks, j) && (toks[j].num || toks[j].w === "bb") ? j - k + 1 : 0;
}
function verbBefore(toks, a, k) {
  for (let j = a; j < k; j++) if (REF_NEXT.has(toks[j].w) || FULL_VERBS.has(toks[j].w) || VERB_FORMS.has(toks[j].w)) return true;
  return false;
}
function unexplainedIn(toks, mentions, a, b, anchors = null) {
  const nouns = capitalisesNouns(toks);
  let placeRun = false, lastPlace = -9;
  for (let k = a + 1; k < b; k++) {
    const t = toks[k], p = toks[k - 1];
    if (!t.cap || t.num) { if (!CONNECT.has(t.w)) placeRun = false; continue; }
    if (mentionAt(mentions, k)) { placeRun = false; continue; }
    // after a geographic noun ("obale Zapadne Morave", "grad Kraljevo", "ulica Kralja Petra") the run is that place
    if (geoNoun(p.w) || (placeRun && p.cap && glued(toks, k))) { placeRun = true; lastPlace = k; continue; }
    // Remediation 11 (A9-2, A9-5): after a place or time preposition or a seat word, or as the next place of a list
    // ("u Kraljevu i Novom Sadu"; after a comma only when the word ends a list item: "u Nemačkoj, Francuskoj, Italiji i
    // Španiji", not "u Kraljevu, Caritas ima …"), a capitalised word is a place only when it is a known one; "u
    // Caritasu", "kod Caritasa", "Sedište: Caritas Kraljevo" bring in an unexplained name. A known place followed by
    // more capitalised words ("u Kraljevo Prevozu") is a longer name that contains a place: unexplained too.
    const itemEnd = k + 1 >= b || toks[k + 1].comma || CONNECT.has(toks[k + 1].w) || (toks[k + 1].cap && glued(toks, k + 1));
    if (PLACE_PREPS.has(p.w) || SEAT_WORDS.has(p.w) || (CONNECT.has(p.w) && lastPlace === k - 2) || (lastPlace === k - 1 && toks[k].comma && itemEnd)) {
      const n = placeLen(toks, k, b, anchors);
      if (n) {
        const nx = k + n;
        if (nx < b && toks[nx].cap && !toks[nx].num && glued(toks, nx) && !mentionAt(mentions, nx) && !placeLen(toks, nx, b, anchors) && !EXPLAINED.has(toks[nx].w) && !geoNoun(toks[nx].w)) return k;
        placeRun = false; lastPlace = nx - 1; k = nx - 1; continue;
      }
      const st = ADDRESS_LABELS.has(p.w) ? streetLen(toks, k, b) : 0;
      if (st) { k += st - 1; lastPlace = k; placeRun = false; continue; }
      // a preposition of company after the clause's verb ("Udruženje sarađuje sa Caritasom", "ima partnerstvo sa
      // Caritasom"): the organisation's own fact about another party, as in Remediation 10 (namesCompany makes the next
      // sentence's antecedent unclear). Fronted or before the verb ("Sa Caritasom udruženje ima …", "Udruženje sa
      // Caritasom ima …") the other party shares the subject: unexplained.
      if (REL_PREPS.has(p.w) && verbBefore(toks, a, k - 1)) { placeRun = false; continue; }
    }
    if (EXPLAINED.has(t.w) || geoNoun(t.w) || FORM_START.has(t.w) || REG_LABEL_WORDS.has(t.w) || LABEL_WORDS.has(t.w) || SEAT_WORDS.has(t.w) || FUNC_WORDS.has(t.w) || DE_ARTICLES.has(t.w) || EXTRA_ARTICLES.has(t.w) || PRONOUNS.has(t.w)) continue;
    if (toks[k - 1].num && k - 1 === a) continue;   // the first word after a list number ("(2) Der Sitz …")
    if (nouns && !(toks[k + 1] && k + 1 < b && toks[k + 1].cap && !toks[k + 1].num && glued(toks, k + 1) && !mentionAt(mentions, k + 1))) continue;
    return k;
  }
  return -1;
}
// Remediation 9 (A7-4, positive evidence): a sentence is the organisation's own ("subject") only when the server can
// show, in the sentence itself, that it is about the organisation. Being in an accepted document, following an own
// sentence, or naming no other organisation the detectors can see is never enough. The evidence (s.ev):
//   "name"   the sentence names the organisation (a whole-name match of one of its names, orgMentions);
//   "form"   the sentence refers back with the organisation's own legal-form word ("Udruženje ima …", "Sedište
//            udruženja …", bareOwnForms) and its antecedent is the organisation: the nearest organisation reference
//            before it (same paragraph, else the previous paragraph, else the previous part's tail) is the
//            organisation's alone;
//   "speaker" a first-person organisational word ("naša organizacija", "imamo", "we", "unser") in a part whose speaker
//            the server established: part 1 has title or label evidence for the organisation and names no other
//            organisation at all (later parts: part 1 did, and the part names no other organisation);
//   "block"  a field line ("Broj volontera: 40") inside a legal-name block that is the organisation's label evidence
//            (src/org/subject.js computeEvidence), within that block's paragraph.
// A sentence that also names, or describes without a name, another party ("partnerska organizacija", "naš partner",
// "dobavljač", "korisnik", "investitor", "podizvođač") is never the organisation's alone: "mixed" when it names the
// organisation, "ambiguous" otherwise (and the context becomes another party's). Pronouns are never evidence. Without
// evidence a sentence is "ambiguous" (never "subject"); "other": it names only other organisations; "mixed": both.
const FIRST_PERSON = new Set(["mi", "nas", "nama", "nasa", "nase", "nasi", "naseg", "nasem", "nasoj", "nasu", "nasim", "nasih", "nasima", "nasom", "smo", "imamo", "jesmo",
  "we", "our", "ours", "us", "wir", "unser", "unsere", "unserer", "unseres", "unserem", "unseren", "uns"]);
const PARTY_STEMS = ["partner", "member", "mitglied", "osnivac", "founder", "grunder", "korisni", "beneficiar", "nosilac", "nosioc", "koordinator", "coordinator", "donator", "donor", "sponzor", "sponsor",
  "dobavlj", "podizvodj", "izvodj", "investitor", "investor", "narucil", "klijent", "client", "kupac", "kupc", "customer", "supplier", "contractor", "subcontract", "lieferant", "kunde", "auftragn", "auftragg",
  "zakup", "saradnik", "saradnic", "affiliat", "subsidiar", "tochter", "konzorc", "konsorti", "consorti", "clanic"];
// (one compiled pattern: the test runs for every word of a part)
const PARTY_RE = new RegExp("^(?:" + PARTY_STEMS.join("|") + ")");
const partyWord = (toks, k) => {
  const w = toks[k].w;
  if (w === "clan" || w === "clana" || w === "clanu" || w === "clanom" || w === "clanovi") return !(toks[k + 1] && toks[k + 1].num);   // "Član 5." is an article heading
  return w.length >= 4 && PARTY_RE.test(w);
};
// The structure that lets a part speak for the organisation: {ownLines: Set of line starts inside the organisation's
// own legal-name block, speaker: boolean}. names: the organisation's names (the profile's); mentions: the attribution
// mentions of the part.
// Remediation 10 (A8-4): a field line of an own-information block is the organisation's only when its label is an
// own-information field the server knows: every word of the label is a field word (seat, address, number, founding,
// representative, contact, activity, staff, volunteers, members, budget and the like, in Serbian, Croatian, English and
// German), a function word, a number or the organisation's own generic noun. A label holding any other word ("Caritas
// aktivni volonteri", "Volonteri udruženja penzionera u Kraljevu") or a party word is no evidence (fail-safe: the line
// stays unclear).
const FIELD_LABEL_WORDS = new Set(["e", "mb", "br", "tel", "mob", "fax", "faks", "pib", "id", "no", "nr", "vat", "ust", "plz", "ort", "zip", "code", "web", "site", "ime", "name", "type", "form", "head", "post"]);
const FIELD_LABEL_STEMS = ["naziv", "pun", "skracen", "sedist", "sjedist", "adres", "ulic", "grad", "mest", "mjest", "opstin", "drzav", "zemlj", "postansk", "maticn", "registar", "registrac", "identifikac", "poresk",
  "broj", "datum", "godin", "osnivanj", "osnovan", "zastupn", "ovlasc", "odgovorn", "lic", "predsedn", "predsjedn", "direktor", "sekretar", "telefon", "mobil", "mail", "veb", "sajt", "internet", "stranic",
  "kontakt", "delatnost", "djelatnost", "sifr", "oblast", "cilj", "misij", "vizij", "zaposlen", "volonter", "clanov", "clanstv", "budzet", "prihod", "promet", "godisnj", "ukupn", "aktivn", "stalno", "pravn", "oblik",
  "status", "oznak", "tekuc", "racun", "jezik", "osob", "legal", "full", "short", "official", "register", "office", "seat", "headquart", "address", "street", "city", "town", "country", "postal", "registration",
  "number", "tax", "founded", "founding", "establish", "year", "date", "representat", "director", "president", "chair", "secretar", "contact", "person", "phone", "telephone", "email", "website", "activit",
  "sector", "field", "mission", "vision", "employee", "staff", "volunteer", "budget", "turnover", "revenue", "income", "annual", "total", "active", "language", "sitz", "anschrift", "adresse", "strasse", "stadt",
  "land", "postleitzahl", "steuernummer", "gegrundet", "grundung", "jahr", "datum", "vertret", "vorstand", "vorsitz", "geschaftsfuhr", "telefon", "webseite", "tatigkeit", "zweck", "mitarbeit", "beschaftigt",
  "freiwillig", "ehrenamtlich", "umsatz", "jahresumsatz", "rechtsform", "sprache", "grup", "group", "zielgrupp", "sektor", "sector", "projek", "project", "aktivnost", "program", "iskustv", "experien",
  "erfahr", "kapacit", "capacit", "infrastruk", "infrastruct", "oprem", "equipment", "ausstatt", "prostor", "premise", "struc", "expert", "ekspert", "kompeten", "opis", "descript", "beschreib",
  "teritorij", "territor", "nivo", "level", "obim", "scope"];
const FIELD_LABEL_RE = new RegExp("^(?:" + FIELD_LABEL_STEMS.join("|") + ")");
const fieldLabelWord = (w, generic) => FIELD_LABEL_WORDS.has(w) || FUNC_WORDS.has(w) || (generic && generic.has(w)) || (FIELD_LABEL_RE.test(w) && w.length <= (w.match(FIELD_LABEL_RE)[0].length + 6));
function ownFieldLabel(toks, i, j, generic) {
  let field = false;
  for (let k = i; k < j; k++) {
    const t = toks[k];
    if (t.num) continue;
    if (partyWord(toks, k)) return false;
    if (k > i && t.cap && !fieldLabelWord(t.w, null)) return false;
    if (!fieldLabelWord(t.w, generic)) return false;
    if (!FUNC_WORDS.has(t.w)) field = true;
  }
  return field;
}
export function ownStructure(toks, names, mentions, { part = 1, speakerPrior = false, speakerKnown = false, generic = null } = {}) {
  const ownLines = new Set();
  let evidenced = false;
  // Remediation 9: no own-information block in a part that names another organisation anywhere (also one named only for
  // attribution, src/org/subject.js looseOrgNames): a field line after another organisation's name could be its field.
  const noOther = !mentions.crowded && !mentions.some((m) => !m.ours);
  const scanned = new Set();   // each block paragraph is scanned once, however many labels or names stand in it
  if (part === 1 && noOther) for (const n of names) {
    const ev = subjectEvidence(toks, n, { part, ours: names });
    if (ev.title || ev.labels.length) evidenced = true;
    for (const l of ev.labels) {
      if (scanned.has(l.blk.a)) continue;
      scanned.add(l.blk.a);
      // Remediation 9: the starts of the block's field entries: a line start or a sentence start inside the block's
      // paragraph followed by a short label and a colon ("Sedište: Novi Sad." also when a PDF reading joined the block
      // into one line). Only a sentence that itself opens such an entry counts (src/org/subject.js attributeSentences);
      // a following sentence on the same line ("Naziv: X. Ona ima 77 volontera.") does not.
      for (let i = l.blk.a; i < l.blk.b; i++) {
        if (!(i === l.blk.a || toks[i].line || toks[i].sent)) continue;
        let j = i + 1; while (j < l.blk.b && j - i <= 6 && !toks[j].line && !toks[j].sent && !toks[j].colon) j++;
        if (j < l.blk.b && toks[j].colon && !toks[j].line && !toks[j].sent && ownFieldLabel(toks, i, j, generic)) ownLines.add(i);
      }
    }
  }
  const speaker = noOther && (!!speakerKnown || (part === 1 ? evidenced : !!speakerPrior));
  return { ownLines, speaker };
}
// Remediation 10 (A8-2): the tokens inside quotation marks. Each quotation mark in the text between two words toggles
// the state (Serbian „…“, English “…”, «…», "…"); a paragraph break closes an unbalanced quotation. A quoted statement is
// someone's statement, not the organisation's: a first-person word, a legal-form reference or a field line inside
// quotation marks is never evidence.
// Remediation 11 (A9-3): every quotation form, by the side each mark attaches to, with nesting. The marks: „ “ ” " « »
// ‚ ‘ ’ ' ‹ › and the backtick. A mark attached to the next word only opens a quotation, attached to the previous word
// only closes the innermost open one; a mark between two letters is an apostrophe ("organisation's"); a mark attached on
// both sides or on neither opens when nothing is open and closes otherwise. „ and ‚ always open. Failing closed:
//   - a quotation still open at the end of its paragraph runs to that end;
//   - a closing mark with nothing open (the opening mark lost, or "'" misread) makes the paragraph quoted from its start,
//     or from the end of the previous quotation in it, up to the mark;
//   - a line opened by a dash or bullet ("— Mi imamo …, rekao je gost.", "- Mi imamo …") is direct speech or a list item:
//     its first-person and legal-form words are no evidence there (value 2; its field lines still are);
//   - a sentence with a reporting verb ("rekao je", "izjavila", "kaže", "said", "sagte") is someone's statement: its
//     first-person words are no evidence (attributeSentences, REPORTING).
// x[i]: 1 inside a quotation, 2 on a dash or bullet line.
const Q_MARKS = new Set(["„", "“", "”", '"', "«", "»", "‚", "‘", "’", "'", "‹", "›", "`"]);
const Q_OPEN_ONLY = new Set(["„", "‚"]);
const Q_APOS = new Set(["'", "’", "`"]);
const QUOTED = new WeakMap();
function quotedTokens(toks) {
  let x = QUOTED.get(toks);
  if (x) return x;
  x = new Uint8Array(toks.length);
  const mark = (a, b) => { for (let k = Math.max(0, a); k < b; k++) x[k] = 1; };
  let stack = [], paraStart = 0, lastEnd = 0;
  const flush = (end) => { if (stack.length) mark(stack[0], end); stack = []; };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], g = t.gap;
    if (t.para && i > 0) {
      // marks before the paragraph break belong to the old paragraph, after it to the new one
      const cut = g.search(/\n\s*\n/);
      scan(g.slice(0, cut), i, toks[i - 1] && toks[i - 1].raw, "\n");
      flush(i); paraStart = i; lastEnd = i;
      scan(g.slice(cut), i, "\n", t.raw);
      continue;
    }
    scan(g, i, toks[i - 1] ? toks[i - 1].raw : "", t.raw);
  }
  flush(toks.length);
  // dash and bullet lines
  for (let i = 0; i < toks.length; i++) if (toks[i].bullet) { const ls = toks[i].ls; for (let k = i; k < toks.length && toks[k].ls === ls; k++) if (!x[k]) x[k] = 2; }
  QUOTED.set(toks, x);
  return x;
  function scan(g, i, prevRaw, nextRaw) {
    for (let c = 0; c < g.length; c++) {
      const ch = g[c];
      if (!Q_MARKS.has(ch)) continue;
      const L = c > 0 ? g[c - 1] : (prevRaw ? prevRaw[prevRaw.length - 1] : ""), R = c + 1 < g.length ? g[c + 1] : (nextRaw ? nextRaw[0] : "");
      const la = !!L && !/\s/.test(L), ra = !!R && !/\s/.test(R);
      if (Q_APOS.has(ch) && /\p{L}/u.test(L || "") && /\p{L}/u.test(R || "")) continue;   // an apostrophe
      if (Q_APOS.has(ch) && /\d/.test(R || "") && !la) continue;                         // an elided year ("'90-ih")
      let open;
      if (Q_OPEN_ONLY.has(ch)) open = true;
      else if (ra && !la) open = true;
      else if (la && !ra) open = false;
      else open = stack.length === 0;
      if (open) stack.push(i);
      else if (stack.length) { const a = stack.pop(); mark(a, i); if (!stack.length) lastEnd = i; }
      else { mark(Math.max(paraStart, lastEnd), i); lastEnd = i; }
    }
  }
}
// Remediation 11 (A9-3): verbs that report someone's speech (past and present, Serbian, Croatian, English, German)
const REPORTING = new Set(["rekao", "rekla", "rekli", "reko", "kaze", "kazu", "kazao", "kazala", "kazali", "izjavio", "izjavila", "izjavili", "naveo", "navela", "naveli", "navodi", "istakao", "istakla", "istakli", "istice",
  "dodao", "dodala", "dodali", "dodaje", "objasnio", "objasnila", "objasnili", "porucio", "porucila", "porucili", "poruci", "tvrdi", "tvrdio", "tvrdila", "pita", "pitao", "pitala", "odgovorio", "odgovorila", "izjavljuje",
  "said", "says", "stated", "states", "told", "added", "explained", "claimed", "claims", "sagte", "sagt", "erklarte", "erklart", "betonte", "meinte"]);
// Remediation 10 (A8-2): a first-person pronoun placed in a named place or organisation ("Mi u Caritasu imamo …", "We at
// Caritas have …", "Wir bei der Caritas …"): the speaker names where it speaks from, so the first person is that one's,
// not necessarily the organisation's. Counted as another party unless the name is the organisation's own mention.
const FP_PRONOUNS = new Set(["mi", "we", "wir"]);
const FP_PREPS = new Set([...PLACE_PREPS, "sa", "at", "with", "mit", "bei", "pri", "za", "for", "fur"]);
function speakerPlaced(toks, mentions, k, b) {
  let j = k + 1;
  if (!(j < b && FP_PREPS.has(toks[j].w))) return false;
  j++;
  if (j < b && (DE_ARTICLES.has(toks[j].w) || DEF_ARTICLES.has(toks[j].w))) j++;
  if (!(j < b && toks[j].cap && !toks[j].num)) return false;
  const m = mentions.find((x) => j >= x.s && j < x.e);
  return !(m && m.ours);
}
// Remediation 10 (A8-5): a capitalised word after a preposition of company or of being at someone's ("sarađuje sa
// Caritasom", "We work with Caritas", "Wir arbeiten mit der Caritas", "kod Caritasa", "bei der Caritas"): possibly
// another organisation. The sentence keeps its own status (the cooperation is the organisation's own fact), but the
// antecedent of the next sentence is unclear: a following "Udruženje ima …" may be that organisation.
const REL_PREPS = new Set(["sa", "s", "with", "mit", "kod", "bei", "at", "pri", "za", "for", "fur"]);
function namesCompany(toks, mentions, a, b) {
  for (let k = a; k + 1 < b; k++) {
    if (!REL_PREPS.has(toks[k].w)) continue;
    let j = k + 1;
    if (j < b && (DE_ARTICLES.has(toks[j].w) || DEF_ARTICLES.has(toks[j].w))) j++;
    if (j < b && toks[j].cap && !toks[j].num && !EXPLAINED.has(toks[j].w) && !SEAT_WORDS.has(toks[j].w) && !mentionAt(mentions, j)) return true;
  }
  return false;
}
// Remediation 10 (A8-5): a heading line (a whole line of at most six words, no closing punctuation) made only of words
// the text also writes in lower case or function words ("Aktivnosti", "O nama"), or an article heading of a statute
// ("Član 4.", "Article 5", "§ 3"): it states no fact, so it leaves the context as it was. Any other sentence without
// evidence makes the context unclear. (An annex heading, "Prilog 2.", is no article heading: an annex may be another's.)
const ARTICLE_WORDS = new Set(["clan", "article", "artikel", "paragraf", "paragraph", "stav", "tacka", "odeljak", "poglavlje", "glava", "chapter", "section", "abschnitt", "kapitel"]);
function neutralHeading(toks, mentions, s) {
  if (!toks[s.a].line || s.b - s.a > 6) return false;
  const nx = toks[s.b];
  if (nx && !nx.line) return false;
  if (ARTICLE_WORDS.has(toks[s.a].w) && s.b - s.a <= 3 && toks.slice(s.a + 1, s.b).every((t) => t.num)) return true;
  if (nx && /[.!?:;]/.test(nx.gap)) return false;
  const low = lowerSeen(toks);
  for (let k = s.a; k < s.b; k++) {
    const t = toks[k];
    if (t.num) continue;
    if (mentionAt(mentions, k) || !(low.has(t.w) || FUNC_WORDS.has(t.w))) return false;
  }
  return true;
}
// Remediation 10 (A8-5): a field entry whose label is an own-information field ("Sedište: Novi Sad.") and that holds no
// word the server cannot explain: it brings in no organisation, so it leaves the context as it was (its own status stays
// unclear unless it is block evidence).
function neutralField(toks, mentions, s, generic, anchors = null) {
  let j = s.a + 1;
  while (j < s.b && j - s.a <= 6 && !toks[j].colon) j++;
  return j < s.b && toks[j].colon && ownFieldLabel(toks, s.a, j, generic) && unexplainedIn(toks, mentions, s.a, s.b, anchors) < 0;
}
// Remediation 11 (A9-4): an identity anchor stated next to the organisation's own name in the sentence that contradicts
// the profile: a registration number of the same length as a known one but different ("Udruženje Zeleni Most, matični
// broj 28999999, …"), or a seat or home town that is none of the organisation's places ("Udruženje Zeleni Most iz Niša",
// "… sa sedištem u Nišu", "Udruženje Zeleni Most (Niš)"). Missing evidence is no contradiction: a number of a length the
// profile has none of, or a place when the profile has no seat or city, contradicts nothing. A contradiction is never
// resolved here, also not for a renamed organisation or a former seat: the sentence waits for the member.
const REG_NUM_LABELS = new Set(["mb", "mbr", "maticni", "maticnim", "broj", "brojem", "pib", "reg", "registarski", "registracioni", "registration", "number", "no", "nr", "id", "jmbg"]);
const SEAT_INTRO = new Set(["sedistem", "sediste", "sjedistem", "sjediste", "seat", "sitz", "adresa", "adresom", "address"]);
const FROM_WORDS = new Set(["iz", "from", "aus"]);
function anchorConflict(toks, m, a, b, anchors) {
  if (!anchors) return false;
  const regs = anchors.regs || [], places = anchors.places || [];
  for (let k = a; k < b; k++) {
    const t = toks[k];
    if (!regNum(toks, k)) continue;
    let labelled = false;
    for (let j = k - 1; j >= a && j >= k - 4; j--) if (REG_NUM_LABELS.has(toks[j].w)) { labelled = true; break; }
    if (!labelled) continue;
    const d = t.w.slice(1);
    if (regs.includes(d)) continue;
    if (regs.some((r) => r.length === d.length)) return true;
  }
  if (!places.length) return false;
  const differs = (k) => {
    let n = 0; while (k + n < b && n < 4 && toks[k + n].cap && !toks[k + n].num && (n === 0 || glued(toks, k + n))) n++;
    if (!n) return false;
    return !places.some((ws) => ws.length <= n && ws.every((w, i) => wordForm(w, toks[k + i].w)));
  };
  let k = m.e;
  if (k < b && FROM_WORDS.has(toks[k].w) && differs(k + 1)) return true;
  if (k < b && /\(\s*$/.test(toks[k].gap) && differs(k)) return true;
  for (let j = m.e; j < b && j < m.e + 10; j++) {
    if (!SEAT_INTRO.has(toks[j].w)) continue;
    let q = j + 1;
    if (q < b && (toks[q].w === "u" || toks[q].w === "in")) q++;
    if (q < b && differs(q)) return true;
  }
  return false;
}
export function attributeSentences(toks, mentions, { prevTail = null, bare = null, ownLines = null, speaker = false, intro = null, anchors = null } = {}) {
  const S = sentencesOf(toks);
  const qt = quotedTokens(toks);
  // cur/last: the context ("ours", "other", "unclear"); curL/lastL: whether it was established in this text (the context
  // a previous part ended in counts for a legal-form reference, never for a first-person statement: A8-2)
  let mi = 0, cur = null, last = prevTail, curL = false, lastL = false;
  for (const s of S) {
    // (a paragraph made only of neutral lines, headings or own field entries, passes the context on unchanged)
    if (toks[s.a].para && s.a > 0) { if (cur) { last = cur; lastL = curL; } cur = null; curL = false; }
    s.ours = false; s.other = false; s.ctx = cur || last; s.weak = false; s.ev = null;
    const ctxL = cur ? curL : lastL;
    let contra = false;
    while (mi < mentions.length && mentions[mi].s < s.b) { const m = mentions[mi++]; if (m.s >= s.a) { if (m.ours) { if (anchorConflict(toks, m, s.a, s.b, anchors)) contra = true; else s.ours = true; } else if (m.weak) s.weak = true; else s.other = true; } }
    // Remediation 11 (A9-4): the organisation's name with a contradicting anchor is no evidence, and the sentence gives
    // none at all (it may be about a namesake): ambiguous, and the context unclear after it
    if (contra) s.ours = false;
    let party = false, fp = false, fpQuoted = false, reported = false;
    // a party word, or (Remediation 9) an organisation brought in without a name (introRefs): another party
    for (let k = s.a; k < s.b; k++) {
      if (mentionAt(mentions, k)) continue;
      if (!party && (partyWord(toks, k) || (intro && intro.has(k)))) party = true;
      if (REPORTING.has(toks[k].w)) reported = true;
      if (FIRST_PERSON.has(toks[k].w)) {
        fp = true;
        if (qt[k]) fpQuoted = true;
        if (FP_PRONOUNS.has(toks[k].w) && speakerPlaced(toks, mentions, k, s.b)) party = true;
      }
    }
    if (reported) fpQuoted = true;
    if (contra) { /* no evidence */ }
    else if (s.ours) s.ev = "name";
    // a legal-form reference with an unbroken antecedent; never in a first-person sentence whose speaker is not
    // validated ("naša organizacija" in a document naming several organisations may be any of them), never inside
    // quotation marks
    else if (bare && s.ctx === "ours" && !(fp && !speaker)) { for (let k = s.a; k < s.b; k++) if (bare.has(k) && !mentionAt(mentions, k) && !qt[k]) { s.ev = "form"; s.bareAt = k; break; } }
    // Remediation 10 (A8-2): a first-person statement is the organisation's only where the part's speaker is established
    // AND the statement itself stands in the organisation's context established in this text (after its own sentence,
    // not after a partner's heading, statement or name, not only after an earlier part), outside quotation marks
    if (!s.ev && fp && speaker && s.ctx === "ours" && ctxL && !fpQuoted) s.ev = "speaker";
    if (!s.ev && !contra && ownLines && ownLines.has(s.a) && qt[s.a] !== 1) s.ev = "block";
    const ours = !!s.ev;
    if (s.other) s.status = ours ? "mixed" : "other";
    else if (ours) s.status = party ? (s.ev === "name" ? "mixed" : "ambiguous") : "subject";
    else s.status = "ambiguous";
    // the context: the organisation after its own sentence, another party after a sentence naming or describing one;
    // Remediation 10 (A8-5): unclear after a sentence without evidence (a heading line leaves it as it was)
    if (s.other || party) { cur = "other"; curL = true; }
    else if (ours) { cur = "ours"; curL = s.ev === "name" || s.ev === "block" || ctxL; }
    else if (!s.weak && !neutralHeading(toks, mentions, s) && !neutralField(toks, mentions, s, bare && bare.generic, anchors)) { cur = "unclear"; curL = true; }
    if (contra && !s.other && !party) { cur = "unclear"; curL = true; }
    // a possible organisation named by one capitalised word (weak, see looseOrgNames), or an unexplained capitalised
    // word inside the sentence: never the organisation's alone (only a weak name opening the sentence changes the
    // context: it is that organisation's sentence)
    if (s.weak && s.status !== "other") { s.status = ours ? "mixed" : "ambiguous"; cur = "other"; }
    else if (s.status === "subject" && unexplainedIn(toks, mentions, s.a, s.b, anchors) >= 0) {
      s.status = s.ev === "name" ? "mixed" : "ambiguous";
      // Remediation 10 (A8-5): an unexplained name leaves the antecedent unclear for the next sentence
      cur = "unclear"; curL = true;
    }
    else if (cur === "ours" && namesCompany(toks, mentions, s.a, s.b)) { cur = "unclear"; curL = true; }
    // a crowded part (more other organisations than are tracked): no sentence is the organisation's alone
    if (mentions.crowded && s.status === "subject") s.status = s.ev === "name" ? "mixed" : "ambiguous";
  }
  return { sentences: S, tail: cur || last };
}
// The attribution of one text (a part, a passage, a page) in one pass, shared by the fact attribution, the own-sentence
// record and the assistant's website filter: {toks, mentions, sentences, tail, speaker, pieces()}. The text is joined at
// broken words first (src/org/extract.js joinBreaks), on the side that reads a part and the side that releases a
// passage alike.
export function attributeText(text, names, { part = 1, prevTail = null, speakerPrior = false, speakerKnown = false, anchors = null } = {}) {
  const src = joinBreaks(String(text || ""));
  const toks = tokenize(src);
  const mentions = attributionMentions(toks, orgMentions(toks, names), names);
  const bare = bareOwnForms(toks, names, mentions);
  const st = ownStructure(toks, names, mentions, { part, speakerPrior, speakerKnown, generic: bare.generic });
  const at = attributeSentences(toks, mentions, { prevTail, bare, ownLines: st.ownLines, speaker: st.speaker, intro: introRefs(toks, bare.generic), anchors });
  return { src, toks, mentions, sentences: at.sentences, tail: at.tail, speaker: st.speaker, pieces: () => piecesOf(src, toks, at.sentences) };
}
// Remediation 11 (A9-2, A9-4), Phase C: the organisation's identity anchors for attribution, from its profile (admitted
// values only, src/org/identity.js profileIdentity): registration numbers (digits) and its places (seat and city, as folded
// word lists). Values the profile does not hold are left out: missing, never contradicting.
export function attributionAnchors(profile) {
  const id = profileIdentity(profile || {});
  const regs = [...new Set([id.registrationNumber].filter((x) => typeof x === "string").map((x) => x.replace(/\D/g, "")).filter((x) => x.length >= 6))];
  const places = [];
  for (const v of [id.registeredOffice, id.city]) {
    if (typeof v !== "string") continue;
    for (const part of v.split(/[,;/(]/)) { const ws = foldWords(part).filter((w) => !/\d/.test(w) && w.length >= 2); if (ws.length && ws.length <= 4) places.push(ws); }
  }
  return { regs, places };
}
// Remediation 12 Phase C (architecture review RC4, A10-6; audit F-02): sourceAnchors, which added the number and seat of
// the identity block of the source being read to these anchors, is removed. The model's identity block never becomes an
// anchor: a sentence stating another number or seat than the admitted profile values contradicts.
// The sentences of a text with their attribution and wording (src/org/fingerprint.js own-sentence records):
// [{status, ctx, raw, start, end}] (offsets in the joined text). The same function reads a part when it is stored and a
// passage when it is released, so a whole sentence gets the same words on both sides.
export function ownSentences(text, names, opts = {}) {
  const a = attributeText(text, names, opts);
  return { tail: a.tail, speaker: a.speaker, sentences: a.pieces() };
}
// each sentence is cut further at every full stop (t.brk); the pieces keep the sentence's attribution
function piecesOf(src, toks, sentences) {
  const out = [];
  for (const s of sentences) {
    let a = s.a;
    const push = (b) => out.push({ status: s.status, ctx: s.ctx, ev: s.ev, ours: s.ours, other: s.other, raw: src.slice(toks[a].start, toks[b - 1].end), start: toks[a].start, end: toks[b - 1].end });
    for (let k = s.a + 1; k < s.b; k++) if (toks[k].brk) { push(k); a = k; }
    push(s.b);
  }
  return out;
}
// Remediation 8 (performance): the same pieces as ownSentences, without attribution (the assistant only needs the
// boundaries to look each piece up in the stored record; src/org/doctrust.js ownSegments).
export function sentencePieces(text) {
  const src = joinBreaks(String(text || ""));
  const toks = tokenize(src);
  return piecesOf(src, toks, sentencesOf(toks));
}
// The organisation a quoted fact belongs to: the worst status of every sentence the quote touches, in every place it
// occurs ("unlocated" when it cannot be found). " ... " separates the pieces of a summary.
const RANK_OWN = { subject: 0, ambiguous: 1, mixed: 2, other: 3 };
// mentions (optional, the mentions the sentences were attributed with): in a sentence naming the organisation and
// others ("mixed"), the quoted words decide further: a quote that names only other organisations is "other" (the other
// organisation's budget quoted out of a joint sentence); a quote that names no organisation is "ambiguous"; a quote
// naming the organisation stays "mixed".
export function quoteOwnership(toks, sentences, quote, mentions = null) {
  const pieces = String(quote || "").split(/\s\.\.\.\s|…/).map((x) => x.trim()).filter((x) => quoteWords(x).length);
  if (!pieces.length) return "unlocated";
  let worst = null;
  for (const piece of pieces) {
    const occ = locateQuote(toks, piece);
    if (!occ.length) return "unlocated";
    for (const q of occ) for (const s of sentences) {
      if (!(s.b > q.s && s.a < q.e)) continue;
      let st = s.status;
      if (st === "mixed" && mentions) {
        const a = Math.max(s.a, q.s), b = Math.min(s.b, q.e);
        // the organisation's own name declined after a sentence's opening word (declinedAfterOpener) names no other
        // organisation: unclear, not another organisation's
        const inQ = mentions.filter((m) => m.s >= a && m.s < b && !m.declined);
        st = inQ.some((m) => m.ours) || (s.bareAt !== undefined && s.bareAt >= a && s.bareAt < b) ? "mixed" : inQ.length ? "other" : "ambiguous";
      }
      if (worst === null || RANK_OWN[st] > RANK_OWN[worst]) worst = st;
    }
  }
  return worst || "unlocated";
}

// The title of part 1: {i0, o, end} or null. o: the name occurrence it names.
// Remediation 8 (A7-2): no organisation may be named above the title (a copied statute inside another organisation's
// dossier), and the title line names no other organisation. {foreign: true}: the document's title names another one.
function titleOf(toks, occ, mentions) {
  const found = [];
  for (let i = 0; i < toks.length && toks[i].start < OPEN_CHARS; i++) {
    if (!toks[i].line) continue;
    const ph = TITLES.find((ti) => ti.every((x, k) => toks[i + k] && toks[i + k].w === x));
    if (!ph) continue;
    let j = i + ph.length, c = 0;
    while (j < toks.length && c < 6 && !toks[j].line && (TITLE_CONNECT.has(toks[j].w) || (toks[j].num && toks[j].w.length <= 5))) { j++; c++; }
    const o = occ.find((x) => x.s === j && !toks.slice(i + 1, x.e).some((y) => y.line));
    let end = j; while (end < toks.length && !toks[end].line && !(end > j && toks[end].sent)) end++;
    found.push({ i0: i, ph: ph.length, o, end, foreign: !o && j < toks.length && !toks[j].line && !!startsOrg(toks, j), rel: hasRelation(toks.slice(0, i).map((t) => t.w)) || hasRelation(toks.slice(i + ph.length, end).map((t) => t.w)) });
    break;   // the first title decides
  }
  if (!found.length) return null;
  const t = found[0];
  if (t.foreign) return { foreign: true };
  if (!t.o || t.rel) return null;
  if (mentions.some((m) => !m.ours && m.s < t.end)) return null;   // another organisation above the title or on its line
  return t;
}
// Field labels at the start of a line, an item or a sentence: [{li, le, strict}] (li: first word of the label, le: the
// value's first token).
// Remediation 8 (performance): the labels are looked up by their first word, and the result is kept per token list (it
// is read by the evidence, the title's declaration and the structural subject).
let LABEL_BY_FIRST = null;
function labelIndex() {
  if (LABEL_BY_FIRST) return LABEL_BY_FIRST;
  LABEL_BY_FIRST = new Map();
  for (const [list, strict] of [[STRICT_LABELS, true], [GENERIC_LABELS, false]]) for (const l of list) {
    if (!LABEL_BY_FIRST.has(l[0])) LABEL_BY_FIRST.set(l[0], []);
    LABEL_BY_FIRST.get(l[0]).push([l, strict]);
  }
  return LABEL_BY_FIRST;
}
const longestLabel = (toks, i) => {
  let best = null;
  for (const [l, strict] of (toks[i] && labelIndex().get(toks[i].w)) || []) if (l.every((x, k) => toks[i + k] && toks[i + k].w === x) && (!best || l.length > best.n)) best = { n: l.length, strict };
  return best;
};
const LABELLED = new WeakMap();
function labelledNames(toks) {
  const cached = LABELLED.get(toks);
  if (cached) return cached;
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (!(toks[i].line || toks[i].item || toks[i].sent || /[.;]\s+$/.test(toks[i].gap))) continue;
    const best = longestLabel(toks, i);
    if (!best) continue;
    let j = i + best.n, strict = best.strict;
    for (let g = 0; g < 2; g++) {
      const more = longestLabel(toks, j);
      if (!more) break;
      j += more.n; strict = strict || more.strict;
    }
    while (toks[j] && NAME_LABEL_TAIL.has(toks[j].w)) j++;
    if (!toks[j] || toks[j].line || !(toks[j].colon || toks[j - 1].w === "je" || NAME_LABEL_TAIL.has(toks[j - 1].w))) continue;
    out.push({ li: i, le: j, strict });
    i = j - 1;
  }
  LABELLED.set(toks, out);
  return out;
}
// Paragraph starts, computed once per token list: PARA[i] is the index of the first token of i's paragraph.
const PARA = new WeakMap();
function paraStarts(toks) {
  let p = PARA.get(toks);
  if (p) return p;
  p = new Int32Array(toks.length);
  let a = 0;
  for (let i = 0; i < toks.length; i++) { if (toks[i].para) a = i; p[i] = a; }
  PARA.set(toks, p);
  return p;
}
// Remediation 8 (A7-1): the lines of the part above an own-legal-name field must all be accepted headings: a
// document-type title (naming no organisation or the subject), a heading of OWN_HEADINGS, a line without words (a page
// number), or a page marker of a website reading ("### PAGE …"). Linear in the lines above the field.
function preambleOk(toks, end, mentions) {
  // end: the field's first token; the text before it on its own line counts as a line of the preamble.
  // Remediation 8 (performance): the verdict of every whole line is computed once per token list and mentions, so the
  // check of each label costs the label's own line only (no rescan from the start for every label).
  let per = PREAMBLE.get(toks); if (!per) { per = new WeakMap(); PREAMBLE.set(toks, per); }
  let lines = per.get(mentions);
  if (!lines) {
    lines = { start: [], firstBad: Infinity };
    for (let a = 0; a < toks.length;) {
      let b = a + 1; while (b < toks.length && !toks[b].line) b++;
      lines.start.push(a);
      if (lines.firstBad === Infinity && !preambleLineOk(toks, a, b, mentions)) lines.firstBad = a;
      a = b;
    }
    per.set(mentions, lines);
  }
  // the line holding the field: whole lines before it must all be accepted, then the part of its own line before the field
  let ls = end; while (ls > 0 && !toks[ls].line) ls--;
  if (lines.firstBad < ls) return false;
  return ls >= end || preambleLineOk(toks, ls, end, mentions);
}
const PREAMBLE = new WeakMap();
function preambleLineOk(toks, a, b, mentions) {
  const ws = toks.slice(a, b);
  const words = ws.filter((t) => !t.num).map((t) => t.w);
  return !words.length || /###\s*$/.test(toks[a].gap) && words[0] === "page" && toks[a].w === "page"
    || OWN_HEADINGS.has(words.join(" "))
    || (TITLES.some((ti) => ti.every((x, k) => ws[k] && ws[k].w === x)) && !mentions.some((m) => !m.ours && m.s >= a && m.s < b));
}
// Remediation 8 (A7-4): the organisation a part 1 presents as its own subject by its structure, computed by the server
// (never chosen by the model): the organisation named by the document-type title at the top, or the value of a
// legal-name field under an accepted preamble. Returns its name as written, or null when there is none or when the
// structure names more than one organisation. Used only after a member decided that the source is about the
// organisation (src/org/extract.js factOwnership, ownS): then that structural subject is, by the member's decision, the
// organisation, also when the profile holds another name for it.
const ARTICLE_HEADS = new Set(["clan", "article", "artikel", "art", "paragraf", "odeljak", "section"]);
function structuralPreamble(toks, end, mentions) {
  let ls = end; while (ls > 0 && !toks[ls].line) ls--;
  for (let a = 0; a < ls;) {
    let b = a + 1; while (b < ls && !toks[b].line) b++;
    const words = toks.slice(a, b).filter((t) => !t.num).map((t) => t.w);
    if (!(preambleLineOk(toks, a, b, mentions) || (words.length <= 2 && ARTICLE_HEADS.has(words[0] || "")) || (!words.length))) return false;
    a = b;
  }
  return ls >= end || preambleLineOk(toks, ls, end, mentions);
}
export function structuralSubject(toks, ours = []) {
  const M = orgMentions(toks, ours);
  const found = new Map();
  // the name as the title or field writes it: from the mention to the end of its line or sentence, when the words after
  // the mention continue the name ("Udruženje građana Mladi za Novi Sad": the field names more than a shorter name of
  // the organisation the profile may hold)
  const add = (m, from = null) => {
    if (!m) return;
    const s0 = from !== null ? Math.min(from, m.s) : m.s;
    let e = m.e; while (e < toks.length && !toks[e].line && !toks[e].sent && !toks[e].comma && e - m.e < 6 && (toks[e].cap || FUNC_WORDS.has(toks[e].w))) e++;
    while (e > m.e && FUNC_WORDS.has(toks[e - 1].w)) e--;
    const full = e > m.e;
    found.set(m.key + (full ? " " + toks.slice(m.e, e).map((t) => t.w).join(" ") : ""), m.ours && !full ? null : toks.slice(s0, e).map((t) => t.raw).join(" "));
  };
  for (let i = 0; i < toks.length && toks[i].start < OPEN_CHARS; i++) {
    if (!toks[i].line) continue;
    const ph = TITLES.find((ti) => ti.every((x, k) => toks[i + k] && toks[i + k].w === x));
    if (!ph) continue;
    let j = i + ph.length, c = 0;
    while (j < toks.length && c < 6 && !toks[j].line && (TITLE_CONNECT.has(toks[j].w) || (toks[j].num && toks[j].w.length <= 5))) { j++; c++; }
    add(M.find((m) => m.s === j && !toks.slice(i + 1, m.e).some((y) => y.line)));
    break;
  }
  // (an article heading of a statute, "Član 1.", "Article 1", "§ 1", may stand between: the structure is still the
  // document's own; this relaxed preamble is used here only, never for subject evidence)
  // the field's value: the mention it starts with, or one right after its legal-form words ("Udruženje građana Mladi …")
  for (const l of labelledNames(toks)) if (preambleOk(toks, l.li, M) || structuralPreamble(toks, l.li, M)) add(M.find((m) => m.s >= l.le && m.s - l.le <= 2 && !toks.slice(l.le + 1, m.s + 1).some((t) => t.line || t.sent)), l.le);
  // one organisation only; null when that one is already one of the organisation's names (nothing to add)
  return found.size === 1 ? [...found.values()][0] : null;
}

// The evidence for a name in a text: {occ, title, labels, firstPara, decl, foreignTitle, titleConflict, others, claims}.
// Remediation 8:
//   - ours: the organisation's names from its profile; a mention of them is never another organisation;
//   - title (A7-2): the first sentence that names an organisation in the paragraph after the title must name the subject
//     and no other organisation; otherwise the title is no evidence (titleConflict when another organisation is named
//     there). Values are attached from that declaration, never from the title line;
//   - label (A7-1): part 1 only; the field's preamble is accepted headings only; the part names no other organisation;
//     no competing identity claim;
//   - others: mentions of other organisations in the part; claims: competing identity claims in the part (stored with the
//     reading, so a document is judged on all its parts, src/org/identity.js sourceIdentity).
const EVIDENCE = new WeakMap();
export function subjectEvidence(toks, name, { part = 1, ours = [] } = {}) {
  const ck = part + "\u0001" + name + "\u0001" + ours.join("\u0001");
  let per = EVIDENCE.get(toks);
  if (per && per.has(ck)) return per.get(ck);
  const ev = computeEvidence(toks, name, { part, ours });
  if (!per) { per = new Map(); EVIDENCE.set(toks, per); }
  per.set(ck, ev);
  return ev;
}
function computeEvidence(toks, name, { part, ours }) {
  const M = orgMentions(toks, [name, ...ours.filter((n) => n && n !== name)]);
  const claims = competingClaims(toks, M);
  const occ = nameOccurrences(toks, name).filter((o) => M.some((m) => m.ours && m.s === o.s));
  const ev = { occ, title: null, labels: [], firstPara: null, decl: new Set(), foreignTitle: false, titleConflict: false, others: M.filter((m) => !m.ours).length, claims: claims.length };
  if (!occ.length) return ev;
  const t0 = part === 1 ? titleOf(toks, occ, M) : null;
  ev.foreignTitle = !!(t0 && t0.foreign);
  if (t0 && !t0.foreign) {
    const p = t0.end;
    let q = p + 1; while (q < toks.length && !toks[q].para) q++;
    const fp = p < toks.length ? [p, q] : null;
    // the declaration: the first sentence of that paragraph that names an organisation
    let declOk = false;
    if (fp) for (const s of sentencesOf(toks)) {
      if (s.b <= fp[0] || s.a >= fp[1]) continue;
      const inS = M.filter((m) => m.s >= Math.max(s.a, fp[0]) && m.s < Math.min(s.b, fp[1]));
      if (!inS.length) continue;
      if (inS.some((m) => !m.ours)) { ev.titleConflict = true; break; }
      declOk = true; break;
    }
    if (declOk) {
      ev.title = t0; ev.firstPara = fp;
      ev.decl = new Set(occ.filter((o) => o.s >= fp[0] && o.e <= fp[1] && attached(toks, ev, o.s, { part })));
      // A name field right after the title ("Naziv: Udruženje Zeleni Most" as the first line of the declaration
      // paragraph) also confirms the title: the declaration is a labelled block (its values attach through the label).
      const fieldDecl = !ev.decl.size && labelledNames(toks).some((l) => l.le >= fp[0] && l.le < fp[1] && occ.some((o) => o.s === l.le));
      if (!ev.decl.size && !fieldDecl) { ev.title = null; ev.firstPara = null; }
    }
  }
  if (part === 1 && !ev.foreignTitle && !ev.titleConflict && !ev.others && !ev.claims) {
    const para = paraStarts(toks);
    for (const l of labelledNames(toks)) {
      const o = occ.find((x) => x.s === l.le);
      if (!o) continue;
      if (!l.strict && !ev.title) continue;   // a generic name field counts only under a confirmed title naming the subject
      const a = para[l.li];
      let b = l.li + 1; while (b < toks.length && !toks[b].para) b++;
      if (!ev.title && !preambleOk(toks, l.li, M)) continue;
      ev.labels.push({ ...l, o, blk: { a, b, h: a } });
    }
  }
  return ev;
}
// Evidence occurrences: the title's, a label's, and (tied to the confirmed title) the subject's occurrences in the
// declaration paragraph right after the title.
const isEvidenceOcc = (ev, o) => (ev.title && ev.title.o && ev.title.o.s === o.s) || ev.labels.some((l) => l.o.s === o.s) || (ev.title && ev.decl && [...ev.decl].some((d) => d.s === o.s));

// The legal name: {ok, basis, why}. ok only when every occurrence of the quote is a title or label occurrence of the
// name (the evidence itself). Relation or list context in the quote: why "relation_context" / "list_context" (dropped).
export function subjectName(text, quote, name, { part = 1, toks = null, ours = [] } = {}) {
  const t = toks || tokenize(text);
  const ev = subjectEvidence(t, name, { part, ours });
  if (!ev.occ.length) return { ok: false, why: "name_not_located" };
  const quoted = locateQuote(t, quote);
  if (!quoted.length) return { ok: false, why: "quote_not_located" };
  const per = quoted.map((q) => ev.occ.filter((o) => o.core >= q.s && o.core < q.e));
  if (per.some((x) => !x.length)) return { ok: false, why: "name_not_in_quote" };
  const ctx = per.flat().map((o) => ({ o, c: contextOf(t, o.s, o.e, { part }) }));
  if (ctx.every((x) => !x.c.plain && !isEvidenceOcc(ev, x.o))) return { ok: false, why: ctx.some((x) => x.c.relation) ? "relation_context" : "list_context" };
  if (!per.every((x) => x.some((o) => isEvidenceOcc(ev, o)))) return { ok: false, why: ev.title || ev.labels.length ? "quote_not_evidence" : "no_subject_evidence" };
  return { ok: true, basis: per.every((x) => x.some((o) => !ev.labels.some((l) => l.o === o))) ? "title" : "label" };
}

// Where a value quote may stand to belong to the established subject: the title line, a label block, or (part 1) a
// sentence of the first paragraph after the title that names the subject and nothing relational, outside lists and
// tables.
function attached(t, ev, i, { part = 1 } = {}) {
  // Remediation 8 (A7-2): a value on the title line ("Statut Udruženja Zeleni Most, Kraljevo") is not attached: only the
  // declaration after the title and a label block attach values.
  for (const l of ev.labels) if (i >= l.blk.a && i < l.blk.b) {
    // in a label block: the value's own line starts with a field label or continues the name line
    return true;
  }
  if (part === 1 && ev.firstPara && i >= ev.firstPara[0] && i < ev.firstPara[1]) {
    const s0 = segStart(t, i, ["sent"]); let s1 = i + 1; while (s1 < t.length && !t[s1].sent) s1++;
    if (t[i].table || t[s0].item || lineList(t, i)) return false;
    if (!ev.occ.some((o) => o.s >= s0 && o.e <= s1)) return false;
    if (hasRelation(t.slice(s0, s1).map((x) => x.w))) return false;
    for (let k = s0; k < s1; k++) if (startsOrg(t, k) && !ev.occ.some((o) => k >= o.s && k < o.e)) return false;
    for (let k = s0; k < s1; k++) if (t[k].semi && k > s0) return false;
    return true;
  }
  return false;
}
// Whether a registration number belongs to the established subject: every occurrence of its quote that holds the
// digits is attached to the subject (see attached).
export function subjectNumber(text, quote, number, name, { part = 1, toks = null, ours = [] } = {}) {
  const t = toks || tokenize(text);
  const digits = String(number || "").replace(/\D/g, "");
  if (digits.length < 4 || !name) return false;
  const ev = subjectEvidence(t, name, { part, ours });
  if (!ev.title && !ev.labels.length) return false;
  const quoted = locateQuote(t, quote);
  if (!quoted.length) return false;
  const at = [];
  for (const q of quoted) { const hit = []; for (let i = q.s; i < q.e; i++) if (t[i].w === "#" + digits) hit.push(i); if (!hit.length) return false; at.push(...hit); }
  return at.every((n) => attached(t, ev, n, { part }));
}
// A seat or country quote: "attached" (it belongs to the established subject), "plain" (outside relation and list
// context, but not tied to the subject: it can show a disagreement, never establish identity) or null (dropped).
export function placeQuote(text, quote, { part = 1, toks = null, name = null, subject = false, ours = [] } = {}) {
  const t = toks || tokenize(text);
  const quoted = locateQuote(t, quote);
  if (!quoted.length) return null;
  if (name && subject) {
    const ev = subjectEvidence(t, name, { part, ours });
    if ((ev.title || ev.labels.length) && quoted.every((q) => attached(t, ev, q.s, { part }))) return "attached";
  }
  return plainQuote(text, quote, { part, toks: t, name }) ? "plain" : null;
}

// Whether a seat or country quote stands at least once outside relation and list context, and is not attached to
// another organisation: when the part states a legal name, the last organisation named before the quote in its sentence,
// if any, must be that name.
export function plainQuote(text, quote, { part = 1, toks = null, name = null } = {}) {
  const t = toks || tokenize(text);
  const own = name ? nameOccurrences(t, name).map((o) => o.s) : [];
  return locateQuote(t, quote).some((q) => {
    const c = contextOf(t, q.s, q.e, { part, labels: FIELD_LABELS.place });
    if (c.relation || c.list || c.enumeration) return false;
    if (!c.orgsBefore.length || !name) return true;
    return own.includes(c.orgsBefore[c.orgsBefore.length - 1]);
  });
}
