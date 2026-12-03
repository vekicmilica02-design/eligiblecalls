// Deterministic eligibility checks and compatibility score for one organisation profile against one call.
// Pure functions shared by the browser (all calls, instantly) and the API (stored reports).
//
// Two separate outputs, as required:
//   status  eligible | potential | ineligible | insufficient    mandatory eligibility: can the organisation apply?
//           (country, organisation type, consortium and the conditions read from the call's official documents)
//   score   0..100 strategic compatibility                        how well the call fits the organisation's mission,
//           experience, target groups and capacity; country and organisation type are not part of it
// A failed mandatory check always sets status "ineligible", whatever the score. A condition that could not be
// verified (no official document read, data missing) is "unknown", never counted as met.
//
// Results carry codes and parameters, not sentences: the page renders them in English or Serbian.

import { ORG_TYPES, completeness } from "./schema.js";
import { CALL_RULES } from "./call_rules.js";
import { foldText, TEXT_FIELDS, detectLang } from "./lang.js";
import { callRegion, profileInRegion } from "./geo.js";

// Strategic compatibility only: mandatory conditions (country, organisation type, consortium) decide the status.
export const DEFAULT_WEIGHTS = { objectives: 35, experience: 25, targetGroups: 20, capacity: 10, partnerships: 10 };
// Per-programme overrides (same keys). Empty until a programme's guide gives a reason to differ.
export const PROGRAMME_WEIGHTS = {};
// Compatibility classes, the same everywhere (labels, colours, filters, "70%+" statistics): high from 70, medium 50-69, low below 50.
export const HIGH = 70, MEDIUM = 50;
export const BANDS = [[HIGH, "high"], [MEDIUM, "medium"], [0, "low"]];
export const band = (score) => BANDS.find(([min]) => score >= min)[1];
// Colour tier of a compatibility score: red below 50, yellow 50-69, green from 70. It describes the score only;
// the eligibility status comes from the mandatory checks and is never derived from this tier.
export const SCORE_TIERS = BANDS;
export const scoreTier = (score) => SCORE_TIERS.find(([min]) => (Number(score) || 0) >= min)[1];
// "Highly compatible (70%+)": the score is high and no mandatory condition fails. Every counter, filter and list uses
// this test, so a call that is not eligible is never presented as a strong match, whatever its thematic score.
export const isHigh = (r) => !!r && r.status !== "ineligible" && (Number(r.score) || 0) >= HIGH;
export const STATUS_ORDER = { eligible: 0, potential: 1, insufficient: 2, ineligible: 3 };

const TYPE = Object.fromEntries(ORG_TYPES.map((t) => [t.id, t]));
const INDIVIDUAL_ONLY = new Set(["researcher", "student", "individual"]);

// ---------- text ----------
const STOP = new Set(("the and for with that this from are our we you your have has was were will can not but all any its into about what which who how when where why their they them also more most than then there these those such only other some very just over under onto via per i me my am is be been being do does did a an of to in on at by or as it if so no yes " +
  "call calls topic project projects proposal proposals action actions programme programmes program programs support supports supported funding fund funded eu european union expected outcome outcomes scope objective objectives activities activity applicant applicants " +
  "non form forms make makes making help helps large small new based including include includes use used using well within across towards toward each one two three first level high key per year years way ways part parts work works working org organisation organisations organization organizations " +
  "i u na za sa se je su da od do po iz kao koji koja koje ili ali smo ste sam bi biti mi vi oni ona ono to taj ta te tu ovo ovaj ova kako sta šta gde kada zašto zasto koliko").split(/\s+/));
// Lowercase, Cyrillic transliterated to Latin, diacritics folded (č ć -> c, š -> s, ž -> z, đ -> dj): Serbian text in
// either script and the calls' English text meet on the same plain letters.
export const norm = foldText;
export function terms(s) {
  return norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w));
}

// Serbian to English glossary (site/org/glossary-sr-en.json, loaded by the page with setGlossary): when Serbian
// words of an entry occur in a text, its English words are added, so a Serbian profile meets English call texts
// and an English profile meets Serbian call texts. Without a glossary the text is used as it is.
let GLOSS = null;
const MAX_ENDING = 6;
export function setGlossary(g) {
  const idx = new Map();
  for (const e of (g && g.terms) || []) {
    const words = String(e.sr || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length || !e.en || e.searchOnly) continue;   // searchOnly: keyword search only (site/org/query.js)
    // each word slot: one or more alternatives (a|b|c), each exact or a beginning (ending in *)
    const entry = { words: words.map((w) => w.split("|").map((a) => (a.endsWith("*") ? { pre: a.slice(0, -1) } : { eq: a }))), en: String(e.en), not: e.not || [] };
    for (const k of new Set(words[0].split("|").map((a) => a.replace(/\*$/, "").slice(0, 3)))) {
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push(entry);
    }
  }
  GLOSS = idx.size ? { idx, version: (g && g.version) || "" } : null;
  termMemo.clear(); surfMemo.clear(); expMemo.clear(); vecMemo.clear(); unknownOf.clear(); textOf = new WeakMap(); profMemo = new WeakMap();
}
export const glossaryVersion = () => (GLOSS ? GLOSS.version : "");
const wordMatch = (w, p, not) => (p.eq !== undefined ? w === p.eq : w.startsWith(p.pre) && w.length - p.pre.length <= MAX_ENDING && !not.some((x) => w.startsWith(x)));
// English text is left as it is, so English profiles and calls score exactly as without the glossary.
const EN_FAST = /\b(the|and|of|for|with|to)\b/g, NOT_EN = /[čćšžđČĆŠŽĐ\u0400-\u04FF]/;
function looksEnglish(text) {
  const head = text.slice(0, 800);
  if (NOT_EN.test(head)) return false;
  const n = (head.toLowerCase().match(EN_FAST) || []).length;
  return n >= 3 || (n >= 1 && detectLang(head).lang === "en");
}
const expMemo = new Map();
export function expandText(text) {
  if (!GLOSS || !text) return text || "";
  const hit = expMemo.get(text);
  if (hit !== undefined) return hit;
  const out = looksEnglish(text) ? text : expandWords(text);
  if (expMemo.size > 400) { expMemo.clear(); unknownOf.clear(); }
  expMemo.set(text, out);
  return out;
}
function expandWords(text) {
  const words = norm(text).split(/[^a-z0-9]+/).filter(Boolean);
  const add = [], used = new Set();
  for (let i = 0; i < words.length; i++) {
    const cand = GLOSS.idx.get(words[i].slice(0, 3));
    if (!cand) continue;
    for (const e of cand) {
      if (i + e.words.length > words.length) continue;
      let ok = true;
      for (let j = 0; j < e.words.length && ok; j++) ok = e.words[j].some((p) => wordMatch(words[i + j], p, e.not));
      if (ok) { add.push(e.en); for (let j = 0; j < e.words.length; j++) used.add(i + j); }
    }
  }
  const out = add.length ? text + " " + add.join(" ") : text;
  // Words the glossary did not translate: they still belong to the text's vocabulary, so the thematic share
  // counts them as unmatched (see coverage). Without this, a translated handful of generic terms would cover a
  // Serbian text "fully" and score it higher than the same text in English.
  const rest = new Set();
  words.forEach((w, i) => { if (!used.has(i)) for (const t of terms(w)) rest.add(t); });
  unknownOf.set(out, rest);
  return out;
}
const unknownOf = new Map();   // expanded text -> stems of its words the glossary left untranslated
// Weight of an untranslated word relative to the text's mean word weight. 0.15 brings the five Serbian sample
// profiles closest to their English versions (mean score difference over all calls, and calls at 70%+);
// measured on 15 Nov 2026 with 0, 0.15, 0.25, 0.35 and 0.5. Applies only to text without an English copy.
const UNKNOWN_SHARE = 0.15;

const rawCallText = (c) => expandText([c.title, c.callTitle, (c.keywords || []).join(" "), c.description, c.programmeName].join(" "));
let textOf = new WeakMap();   // call -> its (expanded) text, computed once per call object and glossary
const callText = (c) => { let t = textOf.get(c); if (t === undefined) { t = rawCallText(c); textOf.set(c, t); } return t; };
// The profile's free text for the thematic match. A field with an English copy (machine translation or the user's
// edit, kept per profile version on the server and passed in as profile.textEn) is matched in English.
let profMemo = new WeakMap();
const profileText = (p) => {
  let t = profMemo.get(p);
  if (t === undefined) { t = expandText(TEXT_FIELDS.map((k) => (p.textEn && p.textEn[k]) || p[k]).filter(Boolean).join(" ")); profMemo.set(p, t); }
  return t;
};

// Word sets of every call and document frequencies over all calls (rare words count more). Built once per data load.
export function buildDF(calls) {
  const df = new Map(), sets = new WeakMap(), tfs = new WeakMap();
  for (const c of calls) {
    const tf = new Map(); for (const t of terms(callText(c))) tf.set(t, (tf.get(t) || 0) + 1);
    tfs.set(c, tf); sets.set(c, new Set(tf.keys())); for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  }
  return { df, n: calls.length, sets, tfs, text: new WeakMap(), calls };
}
const idfOf = (t, stats) => (stats ? Math.log(1 + stats.n / (1 + (stats.df.get(t) || 0))) : 1);
function callSet(c, stats) {
  if (stats && stats.sets && stats.sets.has(c)) return stats.sets.get(c);
  const v = new Set(terms(callText(c)));
  if (stats && stats.sets) stats.sets.set(c, v);
  return v;
}
// The profile's own words for each stem, so strengths show "young", not the stem "youn".
const surfMemo = new Map();
function surface(text) {
  let m = surfMemo.get(text);
  if (m) return m;
  m = new Map();
  for (const w of String(text || "").toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    const t = terms(w)[0];
    if (t && !m.has(t)) m.set(t, w);
  }
  if (surfMemo.size > 200) surfMemo.clear();
  surfMemo.set(text, m);
  return m;
}
const termMemo = new Map();
function termSet(text) {
  let v = termMemo.get(text);
  if (!v) { v = new Set(terms(text)); if (termMemo.size > 200) termMemo.clear(); termMemo.set(text, v); }
  return v;
}
// Share of the profile text's vocabulary that the call text also uses, each word weighted by how rare it is
// across all calls. Words that occur in no call cannot match anything and are left out of the total.
function coverage(aText, c, stats) {
  const a = termSet(aText);
  const callWords = callSet(c, stats);
  let shared = 0, total = 0; const hits = [];
  for (const t of a) {
    if (stats && !stats.df.get(t)) continue;
    const w = idfOf(t, stats);
    total += w;
    if (callWords.has(t)) { shared += w; hits.push([t, w]); }
  }
  // Untranslated words of a non-English text that no call uses count as unmatched, at UNKNOWN_SHARE of the mean weight.
  const rest = stats && unknownOf.get(aText);
  if (rest && rest.size) {
    let n = 0; for (const t of rest) if (!a.has(t) || !stats.df.get(t)) n++;
    const counted = [...a].filter((t) => stats.df.get(t)).length;
    total += UNKNOWN_SHARE * n * (counted ? total / counted : idfOf("", stats));
  }
  if (!total) return null;
  const surf = surface(aText);
  return { ratio: shared / total, words: hits.sort((x, y) => y[1] - x[1]).slice(0, 8).map(([t]) => surf.get(t) || t) };
}
// TF-IDF vectors (term counts dampened with 1 + log, times rarity across calls) and their lengths.
function tfVec(list, stats, counted = null) {
  let tf = counted;
  if (!tf) { tf = new Map(); for (const t of list) tf.set(t, (tf.get(t) || 0) + 1); }
  const v = new Map(); let n2 = 0;
  for (const [t, k] of tf) { if (stats && !stats.df.get(t)) continue; const w = (1 + Math.log(k)) * idfOf(t, stats); v.set(t, w); n2 += w * w; }
  return { v, n: Math.sqrt(n2) };
}
function callVec(c, stats) {
  if (stats && !stats.vec) stats.vec = new WeakMap();
  let x = stats && stats.vec.get(c);
  if (!x) { const tf = stats && stats.tfs && stats.tfs.get(c); x = tf ? tfVec(null, stats, tf) : tfVec(terms(callText(c)), stats); if (stats) stats.vec.set(c, x); }
  return x;
}
const vecMemo = new Map();
// Thematic similarity of a profile text and a call: cosine of the two TF-IDF vectors. Both lengths are
// normalised, so a fuller profile or a longer call text neither lowers nor raises the match by itself; what
// counts is whether the words that carry most weight in the profile also carry weight in the call.
function similarity(aText, c, stats) {
  let a = vecMemo.get(aText);
  if (!a || a.stats !== stats) {
    a = tfVec(terms(aText), stats); a.stats = stats;
    // Untranslated words of a non-English text that no call uses still belong to the text: they lengthen its vector
    // at UNKNOWN_SHARE of the mean word weight, so a few translated generic words do not make a "perfect" match.
    const rest = stats && unknownOf.get(aText);
    if (rest && rest.size && a.v.size) {
      let k = 0; for (const t of rest) if (!a.v.has(t)) k++;
      const mean = a.n / Math.sqrt(a.v.size);
      a.n = Math.sqrt(a.n * a.n + k * (UNKNOWN_SHARE * mean) ** 2);
    }
    if (vecMemo.size > 50) vecMemo.clear();
    vecMemo.set(aText, a);
  }
  if (!a.n) return null;
  const b = callVec(c, stats);
  if (!b.n) return { ratio: 0, words: [] };
  let dot = 0; const hits = [];
  const [small, big] = a.v.size < b.v.size ? [a.v, b.v] : [b.v, a.v];
  for (const [t, w] of small) { const u = big.get(t); if (u) { dot += w * u; hits.push([t, w * u]); } }
  const surf = surface(aText);
  return { ratio: dot / (a.n * b.n), words: hits.sort((x, y) => y[1] - x[1]).slice(0, 8).map(([t]) => surf.get(t) || t) };
}
// Coverage of 7% or less is what unrelated calls share through common words; 30% is a close thematic match.
const TEXT_FLOOR = 0.07, TEXT_FULL = 0.3;
const textScore = (ratio) => Math.max(0, Math.min(1, (ratio - TEXT_FLOOR) / (TEXT_FULL - TEXT_FLOOR)));
// Cosine of 3% or less is what unrelated calls share; 13% is a close thematic match. Measured on 15 Nov 2026 over
// the open calls with six sample profiles (environment short and full, youth, culture, AI company, Cyrillic): the
// median call scores about 2%, the closest calls 13% to 25%, and a full profile no longer scores lower than a short one.
const SIM_FLOOR = 0.03, SIM_FULL = 0.13;
const simScore = (r) => Math.max(0, Math.min(1, (r - SIM_FLOOR) / (SIM_FULL - SIM_FLOOR)));

// Target groups as they are written in (English) call texts.
const GROUP_RE = {
  children: /\bchild|\bpupil/i, youth: /\byouth\b|young people|\bNEETs?\b/i, students: /\bstudent/i, adults: /\badult (learner|education)|\badults\b/i,
  teachers: /\bteacher|\beducator|school staff|\btrainers?\b/i, "youth-workers": /youth work/i, "fewer-opportunities": /fewer opportunities|disadvantaged|vulnerable|social inclusion|marginali[sz]ed/i,
  disabilities: /disabilit/i, women: /\bwomen\b|\bgirls\b|gender equality/i, minorities: /minorit|\broma\b/i, migrants: /migrant|refugee|asylum|third-country national/i,
  elderly: /older (people|persons|adults)|elderly|ageing|aging/i, unemployed: /unemploy|jobseeker|job seeker/i, rural: /\brural\b/i,
  artists: /\bartists?\b|cultural (and creative )?(professionals|operators|organisations)|creative sector/i, researchers: /\bresearchers?\b/i,
  smes: /\bSMEs?\b|entrepreneur|start-?ups?\b/i, "public-sector": /public (authorit|administration|sector|bodies)/i, "civil-society": /civil society|\bNGOs?\b|non-governmental/i,
  "general-public": /\bcitizens?\b|general public|public awareness/i,
};

// ---------- one check result ----------
// result: pass | fail | warn (possible disqualifier from text, not a verified rule) | unknown | missing (profile data needed)
const chk = (id, result, code, params = {}, source = null) => ({ id, result, code, params, source });

function countryCheck(p, c) {
  if (!p.country) return chk("country", "missing", "country.missing");
  const e = (c.eligibility || {})[p.country];
  const reason = e && c.reasons ? c.reasons[e[1]] || "" : "";
  if (!e) return chk("country", "unknown", "country.notListed", { cc: p.country });
  return chk("country", { Y: "pass", P: "unknown", N: "fail", C: "unknown" }[e[0]], "country." + e[0], { cc: p.country, reason }, c.ruleSource || null);
}

// A call whose work takes place in one region (site/org/geo.js, read from the title): the applicant's own country can
// still be eligible (Horizon Europe associated countries are), but the activities happen there and the call usually
// requires partners from there. "To verify" when the profile shows no country, partner or work in the region.
function geoCheck(p, c) {
  const g = callRegion(c);
  if (!g) return null;
  return profileInRegion(p, g) ? chk("geo", "pass", "geo.inside", { region: g.id }) : chk("geo", "unknown", "geo.outside", { region: g.id, cc: p.country || "" });
}
// Strategic compatibility of a call whose work takes place in a region the organisation has no link with, at most
// (the theme alone made the Africa call "high" for a Serbian company with no partners or work there; 30 Nov 2026).
export const GEO_CAP = 60;

// ---------- applicant types ----------
// Where the call's applicant list comes from (the note written by ingest/build.py applicants_for):
// "keywords": types mentioned somewhere in the call text, which is a mention and not a restriction;
// "generic": any eligible legal entity; "source": the source's own list of target groups or a rule for the programme.
// A list with no note is treated as "keywords": an unsupported list never makes a call ineligible.
export function applicantBasis(c) {
  const apps = c.applicants || [], n = String(c.applicantNote || "");
  if (apps.includes("organisation") || /^Any eligible legal entity/i.test(n)) return "generic";
  if (!n || /^Derived from keywords/i.test(n)) return "keywords";
  return "source";
}
// Organisation types that certainly do not belong to an applicant category. A type that might belong to it is not
// listed: it gets "to verify", never "not eligible".
// SMEs and start-ups: Commission Recommendation 2003/361/EC counts any entity "engaged in an economic activity,
// irrespective of their legal form" with fewer than 250 staff, so an association, foundation, research organisation or
// private school or university can qualify. Certainly outside: public bodies (public control), a large company, an
// unregistered group (not a legal entity), and any organisation with 250 or more staff (SME_STAFF).
const NOT_BUSINESS = new Set(["public-authority", "public-body", "company", "informal-group"]);
const NOT_IN = {
  sme: NOT_BUSINESS,
  startup: NOT_BUSINESS,
  university: new Set(["sme", "startup", "company", "ngo", "foundation", "social-enterprise", "public-authority", "school", "informal-group"]),
  ngo: new Set(["sme", "startup", "company"]),   // universities, schools and public bodies are often non-profit
  public: new Set(["sme", "startup", "company", "ngo", "foundation", "social-enterprise", "informal-group"]),
};
const SME_STAFF = 250;
const certainlyOutside = (p, cat) => (NOT_IN[cat] && NOT_IN[cat].has(p.orgType))
  || ((cat === "sme" || cat === "startup") && Number(p.employees) >= SME_STAFF);

// A sentence of the call text that restricts who may apply: an eligibility phrase followed (within 120 characters) by
// exactly one kind of applicant, no other kind of applicant, no negation and no selection step in the sentence.
// Wording that describes the target audience ("addressed to", "dedicated to", "supports SMEs") is not a restriction.
const RESTRICT = /\b(?:only|exclusively|solely|limited to|restricted to|reserved for|(?:is|are) open (?:only )?to|open only to|must be submitted by|(?:applicants?|beneficiaries|participants|eligible (?:applicants|entities|organi[sz]ations))\s+(?:must|shall|need to)\s+be|eligible (?:applicants|entities) are)\b/i;
const NEGATE = /\b(?:not|except|excluding|excluded|cannot|neither|nor|also)\b|can't/i;
const PROCESS = /\b(?:invited?|invitations?|shortlist\w*|selected|will be considered|evaluat\w*|ranked|scored)\b/i;
const LEAD_RX = /\b(?:lead applicants?|lead partners?|main applicants?|coordinators?|coordinating (?:organi[sz]ation|entity))\b/i;
const CAT_RX = [
  ["sme", /\b(?:SMEs?|small and medium[- ]sized enterprises?|small (?:and|or) medium enterprises?|micro,? small (?:and|or) medium[- ]sized enterprises?|micro-enterprises?)\b/i],
  ["startup", /\b(?:start-?ups?|scale-?ups?)\b/i],
  ["university", /\b(?:universit(?:y|ies)|higher education institutions?|HEIs?|research (?:organi[sz]ations?|institutions?|institutes?|performing organi[sz]ations?)|RTOs?)\b/i],
  ["ngo", /\b(?:NGOs?|non-governmental organi[sz]ations?|civil society organi[sz]ations?|CSOs?|non-profit organi[sz]ations?|not-for-profit organi[sz]ations?)\b/i],
  ["public", /\b(?:public (?:authorit(?:y|ies)|bod(?:y|ies)|administrations?|entities)|municipalit(?:y|ies)|local (?:and regional )?authorit(?:y|ies))\b/i],
];
const OTHER_RX = /\b(?:any (?:legal )?entit(?:y|ies)|all (?:types of )?(?:legal )?entities|legal entities|any (?:type of )?organi[sz]ation|organi[sz]ations of (?:any|all)|anyone|any company|companies|large (?:companies|enterprises)|mid-?caps?|businesses|individuals|natural persons?|researchers?|students?|founders?|incubators?|accelerators?|clusters?|schools?|associations?|foundations?|cooperatives?|individual (?:applicants|persons|researchers))\b/i;
const SENT_MAX = 350;
const sentences = (text) => String(text || "").split(/(?<=[.!?;:])\s+|\n+|\s+[-•·]\s+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
export function restrictionInText(text) {
  const found = [];
  for (const s of sentences(text)) {
    if (s.length < 15 || s.length > SENT_MAX) continue;
    const m = RESTRICT.exec(s);
    if (!m || NEGATE.test(s) || PROCESS.test(s) || OTHER_RX.test(s)) continue;
    const cats = CAT_RX.filter(([, rx]) => rx.test(s));
    if (!cats.length) continue;
    const after = s.slice(m.index + m[0].length);
    const first = Math.min(...cats.map(([, rx]) => { const k = after.search(rx); return k < 0 ? Infinity : k; }));
    if (!(first <= 120)) continue;   // the kind of applicant must follow the restricting phrase
    const ids = cats.map(([id]) => id);
    // "SMEs or start-ups" is one kind of applicant (businesses); anything else mixed is not a single restriction.
    const kind = ids.every((x) => x === "sme" || x === "startup") ? "business" : ids.length === 1 ? ids[0] : null;
    if (!kind) continue;
    found.push({ cats: ids, kind, lead: LEAD_RX.test(s), quote: s });
  }
  // Sentences that disagree (SMEs here, universities there) leave the question open.
  const full = found.filter((x) => !x.lead), use = full.length ? full : found;
  if (!use.length || new Set(use.map((x) => x.kind)).size > 1) return null;
  return { cats: [...new Set(use.flatMap((x) => x.cats))], lead: !full.length, quote: use[0].quote };
}
// For a restriction from the source's own list: the sentence of the call text that states it, when there is one
// (an eligibility heading followed by the kind of applicant, in English or Serbian), to show as the reason.
const ELIG_ANCHOR = /(?:who can apply|eligible (?:applicants|candidates|entities)|eligibility (?:requirements|criteria)|podobni (?:su )?podnosioci|pravo (?:na )?učešća|pravo da podnesu prijavu)/i;
const SME_SR = /\b(?:mikro,? mal[aeio]+ (?:i|ili) srednj[aeio]+ preduzeć\w*|MSP|malih i srednjih preduzeća)\b/i;
function sourceQuote(c, cats) {
  const text = [c.conditions, c.description].filter(Boolean).join("\n").replace(/\s+/g, " ");
  const rxs = CAT_RX.filter(([id]) => cats.includes(id)).map(([, rx]) => rx).concat(cats.includes("sme") ? [SME_SR] : []);
  const a = ELIG_ANCHOR.exec(text);
  if (!a) return "";
  const win = text.slice(a.index, a.index + 260);
  const hit = rxs.map((rx) => win.search(rx)).filter((k) => k >= 0).sort((x, y) => x - y)[0];
  if (hit === undefined) return "";
  const end = win.slice(hit).search(/[;.]/);
  return win.slice(0, end < 0 ? win.length : hit + end).trim();
}
// The applicant restriction the call data supports, or null. Generic lists ("organisation") never restrict, and a list
// derived from keywords restricts only when a sentence of the call text says so.
export function applicantRestriction(c) {
  const apps = c.applicants || [], basis = applicantBasis(c);
  if (basis === "generic") return null;
  if (basis === "source" && apps.length && apps.every((a) => NOT_IN[a])) return { cats: apps, lead: false, quote: sourceQuote(c, apps) || c.applicantNote || "", basis };
  if (basis !== "keywords" || !apps.length || apps.includes("organisation")) return null;
  const r = restrictionInText([c.conditions, c.description].filter(Boolean).join("\n"));
  return r ? { ...r, basis: "text" } : null;
}

// Individuals only. A list of researchers, students or individuals says only that the text mentions them. The call is
// closed to organisations when the text says so explicitly ("apply only as a natural person and not as a legal entity",
// "applications submitted by a legal entity ... ineligible"), or when it says that applicants are natural persons,
// individuals or nationals and nothing in the text or the note makes an organisation the applicant, host, beneficiary
// or consortium member. Otherwise it stays "to verify".
const IND_STRONG = /\b(?:(?:must )?apply (?:only )?as an? natural person|applications? submitted by an? legal entit(?:y|ies)\b[^.]{0,80}\bineligible|legal (?:entities|persons) (?:are|is) not eligible|natural persons only|only natural persons|individual applicants only|open only to individuals|only individuals (?:can|may) apply)\b/i;
const IND_WEAK = /\b(?:natural persons?|individuals only|open (?:only )?to individuals|applications? (?:are|is) (?:only )?(?:accepted|open) (?:from|to) individuals|applicants? must be (?:individuals|natural persons|nationals of|citizens of)|applicants? are eligible\b[^.]{0,60}\bif they\b[^.]{0,40}\benrolled|who:\s*[^.]{0,60}\bnationals)\b/i;
const ORG_RX = /\b(?:organi[sz]ations? (?:with|on the) (?:standard|non-standard)|open to organi[sz]ations|organi[sz]ations? (?:can|may) apply|(?:research|host|eligible|lead|home|member|approved|partner|applicant) (?:organi[sz]ations?|institutions?|universit(?:y|ies))|host institutions?|legal entit(?:y|ies)|legal persons?|consorti(?:a|um) (?:must|of|composed|comprising)|registered organi[sz]ations|charities|coordinators?|lead applicants?|companies|enterprises|SMEs?|start-?ups?)\b/i;
export function individualRestriction(c) {
  const apps = c.applicants || [];
  if (!apps.length || !apps.every((a) => INDIVIDUAL_ONLY.has(a))) return null;
  const text = [c.conditions, c.description].filter(Boolean).join("\n"), flat = text.replace(/\s+/g, " ");
  // The quote: the sentence around the match (the sentence splitter cuts "Who: ..." lines at the colon).
  const around = (i) => { const st = Math.max(flat.lastIndexOf(". ", i) + 1, i - 200); const en = flat.indexOf(". ", i); return flat.slice(st, en < 0 ? Math.min(flat.length, i + 250) : Math.min(en + 1, i + 250)).trim(); };
  const strong = [...flat.matchAll(new RegExp(IND_STRONG.source, "gi"))].map((m) => around(m.index)).sort((a, b) => (/legal entit/i.test(b) - /legal entit/i.test(a)))[0];
  if (strong) return { quote: strong, strength: "explicit" };
  if (ORG_RX.test(text) || ORG_RX.test(c.applicantNote || "")) return null;
  for (const m of flat.matchAll(new RegExp(IND_WEAK.source, "gi"))) { const q = around(m.index); if (!NEGATE.test(q)) return { quote: q, strength: "persons" }; }
  return null;
}

function applicantCheck(p, c) {
  if (!p.orgType) return chk("applicant", "missing", "applicant.missing");
  const t = TYPE[p.orgType];
  const apps = c.applicants || [];
  if (!apps.length) return chk("applicant", "unknown", "applicant.notStated");
  const basis = applicantBasis(c);
  const rx = applicantRestriction(c);
  if (rx) {
    const src = rx.basis === "text" ? "call-text" : "derived";
    const prm = { listed: apps, allowed: rx.cats, quote: rx.quote, basis: rx.basis, url: c.url || "" };
    if (rx.cats.some((a) => t.cats.includes(a)) && !rx.cats.every((a) => certainlyOutside(p, a))) return chk("applicant", "pass", "applicant.restrictedPass", prm, src);
    if (rx.lead) return chk("applicant", "unknown", "applicant.leadOnly", prm, "call-text");
    if (rx.cats.every((a) => certainlyOutside(p, a))) return chk("applicant", "fail", "applicant.restricted", prm, src);
    const business = rx.cats.every((a) => a === "sme" || a === "startup");
    return chk("applicant", "unknown", business ? "applicant.smeCheck" : "applicant.restrictedCheck", prm, src);
  }
  if (!t.legal && !apps.includes("individual")) return chk("applicant", "unknown", "applicant.informal", { listed: apps });
  if (apps.some((a) => t.cats.includes(a))) return chk("applicant", "pass", "applicant.listed", { listed: apps, note: c.applicantNote || "" }, "derived");
  if (apps.every((a) => INDIVIDUAL_ONLY.has(a))) {
    const ind = t.legal ? individualRestriction(c) : null;
    return ind ? chk("applicant", "fail", "applicant.individualsOnly", { listed: apps, quote: ind.quote, basis: "text", url: c.url || "" }, "call-text")
      : chk("applicant", "unknown", "applicant.individualsMentioned", { listed: apps, basis }, "derived");
  }
  return chk("applicant", "unknown", "applicant.notListed", { listed: apps, type: p.orgType, basis });
}

function partnershipCheck(p, c, rule) {
  if (c.partnership === "individual") return chk("partnership", "fail", "partnership.individual");
  if (c.partnership !== "consortium") return chk("partnership", "pass", c.partnership === "alone" ? "partnership.alone" : "partnership.unspecified");
  const needCountries = rule && rule.minCountries ? rule.minCountries - 1 : null; // partners from other countries
  const have = (p.partnerCountries || []).filter((x) => x !== p.country).length;
  if (!p.partnerCountries && !p.partnerships) return chk("partnership", "missing", "partnership.consortiumMissing", { need: needCountries, note: c.partnershipNote || "" });
  if (needCountries !== null && have >= needCountries) return chk("partnership", "pass", "partnership.consortiumMet", { have, need: needCountries });
  // Partners can still be found before the deadline: a gap, not a disqualification.
  return chk("partnership", "unknown", "partnership.consortiumGap", { have, need: needCountries, note: c.partnershipNote || "" });
}

// ---------- conditions read from the call's official documents (site/org/eligibility.json) ----------
// elig: the call's entry ({status, title, docUrl, verified, conditions: [{type, value, quote | ref}]}); quotes of
// framework conditions (Horizon Europe General Annex B) come from frameworks. ai: conditions checked by the AI against
// the official text for this profile ({result, condition, quote, reason, field}), each quote verified by the server.
const FOR_PROFIT = new Set(["sme", "startup", "company"]);
const EU27 = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]);
// The closed list of eligible countries read from the call document (ingest/eligibility_docs.py, condition "countries"):
// true or false when the list decides for this country, null when it has a category the document does not enumerate
// (associated or third countries and the like), so nothing can be concluded from it.
export function countryInList(cond, cc) {
  if (!cond || cond.open || !cc) return null;
  if ((cond.excluded || []).includes(cc)) return false;
  return (!!cond.eu && EU27.has(cc)) || (cond.named || []).includes(cc);
}
const PUBLIC = new Set(["public-authority", "public-body", "university", "school", "research"]);

// ---------- the AI check's country condition against the official list of participating countries ----------
// The call's country code (c.eligibility[cc]) comes from the Commission's list of participating countries of the
// programme (ingest/build.py PROGRAMMES; for Horizon Europe "EU Grants: List of participating countries (HE)" V4.2,
// 07.10.2026) and from the topic restrictions in ingest/build.py CALL_RULES. The AI check reads only the call's own text,
// which for Horizon Europe says "Member States or Associated Countries" without naming them, and the model does not
// reliably know which countries are associated: it wrote "RS, which is not a Member State" for a Serbian company and
// failed a Serbian NGO on a Creative Europe call open to "countries associated to the Creative Europe Programme"
// (production, 16 Nov and 1 Dec 2026).
//
// Where the list says the organisation's country is eligible ("Y"), the AI's condition on that country (field
// "country") is settled by reading the sentence it quotes (countryReading):
//   open        the sentence admits associated, EEA, third or participating countries in general, about the
//               organisation's establishment                                     -> "pass"  (basis "list")
//   named       the sentence names the country among those allowed                 -> "pass"  (basis "list")
//   excluded    the sentence names the country among those excluded                -> the AI's "fail" stands; any
//               other AI result becomes "unknown"                                   (basis "restrict")
//   restrict    participation limited to named countries, "the following" countries, or EU Member States only
//                                                                                   -> "unknown" (basis "restrict")
//   security    control, ownership, Article 22(5)/(6) or security conditions: not a question of the country of
//               establishment                                                       -> "unknown" (basis "security")
//   consortium  composition of the consortium ("at least one ... in a Member State" with no general admission of
//               associated countries), or the AI scoped it to the
//               consortium: the result stays as it is ("unknown" at most), only the remark on the country changes
//   unclear     anything else (activities, location, wording the reader cannot place) -> an AI "fail" or "unknown"
//               becomes "unknown" (basis "unclear"); an AI "pass" stands
// So the list never turns a sentence it cannot read into "met", and the AI alone never turns a country the list makes
// eligible into a rejection, except where the quoted text names that country as excluded. An AI "fail" or "unknown"
// whose reason is not about the country at all (legal form, a gender equality plan) is left as it is. Codes "P", "C", "N" and calls without
// data leave the AI's result as it is; a stored result settled earlier against a "Y" that no longer holds goes back to
// the AI's own result. The other conditions (legal form, applicant type, size, consortium, coordinator, call-specific
// exclusions) are untouched and count as before.
const COUNTRY_NAMES = {
  AT: "Austria", BE: "Belgium", BG: "Bulgaria", HR: "Croatia", CY: "Cyprus", CZ: "Czechia|Czech Republic", DK: "Denmark", EE: "Estonia",
  FI: "Finland", FR: "France", DE: "Germany", GR: "Greece", HU: "Hungary", IE: "Ireland", IT: "Italy", LV: "Latvia", LT: "Lithuania",
  LU: "Luxembourg", MT: "Malta", NL: "Netherlands", PL: "Poland", PT: "Portugal", RO: "Romania", SK: "Slovakia", SI: "Slovenia", ES: "Spain",
  SE: "Sweden", IS: "Iceland", LI: "Liechtenstein", NO: "Norway", CH: "Switzerland", GB: "United Kingdom|UK", AL: "Albania",
  BA: "Bosnia and Herzegovina", XK: "Kosovo", ME: "Montenegro", MK: "North Macedonia", RS: "Serbia", TR: "T[üu]rkiye|Turkey", UA: "Ukraine",
  MD: "Moldova", GE: "Georgia", AM: "Armenia", FO: "Faroe Islands|Faroes", IL: "Israel", TN: "Tunisia", EG: "Egypt", CA: "Canada",
  JP: "Japan", KR: "Republic of Korea|South Korea|Korea", NZ: "New[ -]Zealand", AU: "Australia", MA: "Morocco", US: "United States",
  CN: "China", RU: "Russia|Russian Federation", BY: "Belarus",
};
// Serbian names, for the AI's reason when the check ran in Serbian.
const COUNTRY_NAMES_SR = { RS: "Srbij", ME: "Crn[ae] Gor", BA: "Bosn", MK: "Severn[ae] Makedonij", AL: "Albanij", XK: "Kosov", UA: "Ukrajin", MD: "Moldavij", NO: "Norve[šs]k", IS: "Island", CH: "[ŠS]vajcarsk", GB: "Ujedinjen[aoe]g? Kraljevstv", TR: "Turs" };
const COUNTRY_RX = Object.fromEntries(Object.entries(COUNTRY_NAMES).map(([cc, n]) => [cc, new RegExp("\\b(?:" + n + ")\\b", "i")]));
const LIMIT = /\b(?:limited|restricted)\s+to\b|\bonly\b[^.;]{0,60}\bestablished\b|\bopen (?:only )?to\b/i;
const FOLLOWING = /\bfollowing\s+(?:additional\s+)?(?:associated\s+|third\s+|non-EU\s+)?countr/i;
const EXCLUDE = /\bexclud(?:ed|ing|es)\b|\bexcept\b|\bother than\b|\bwith the exception of\b|\bnot eligible\b|\bineligible\b|\bcannot (?:participate|apply)\b|\bmay not (?:participate|apply)\b/i;
const OPEN = /\bassociated countr|\bcountries associated\b|\bassociated to (?:the |Horizon|this )|third[- ]countr|non-EU|\bEEA\b|participating countr|eligible countr|programme countr/i;
const SECURITY = /\bcontroll?(?:ed)?\b[^.;]{0,40}\bby\b|\bcontrol(?:led)? (?:directly or indirectly|by)\b|\bownership\b|\b22\s*\(\s*[56]\s*\)|\b12\s*\(\s*[56]\s*\)|\bsecurity (?:reasons|clearance|scrutiny|assessment|interests)|\bguarantee the protection\b|\bEU classified\b/i;
const ONLY_MS = /\bonly\b[^.;]{0,60}\b(?:EU )?Member States?\b|\bMember States? only\b/i;
const COMPOSITION = /\bat least (?:one|two|three|four|five|\d+)\b[^.;]{0,120}\b(?:Member State|countr)/i;
const ESTABLISH = /\bestablish|\blegal entit|\bentities\b|\bapplicant|\bbeneficiar|\bparticipa|\borganisations?\b|\bcoordinator|\beligible for funding\b/i;
// "any legal entity established in the United States is eligible to receive Union funding": an extension to one more
// country, not a limit on the others
const EXTEND = /\b(?:is|are)\s+(?:also\s+|exceptionally\s+)?eligible\s+(?:to\s+receive|for)\b[^.;]{0,30}\bfunding\b/i;
// "entities not established in these countries [A, B, Serbia, ...] are ineligible": the named list is the allowed list
const NOT_IN_LIST = /\bnot\s+(?:established|located|based)\s+in\b/i;
const ACTIVITY = /\bactivit|\bcarried out\b|\btake place\b|\bimplemented in\b|\bpilot|\bdemonstrat|\bdeploy|\bsites?\b|\blocated\b|\bperformed in\b/i;
export const isEU = (cc) => EU27.has(cc);
export const countriesNamed = (text) => Object.keys(COUNTRY_RX).filter((cc) => COUNTRY_RX[cc].test(String(text || "")));
// What the quoted sentence says about the organisation's country cc (see the table above).
export function countryReading(quote, cc) {
  const q = String(quote || "");
  // "the following countries: A, B, C" and named lists are read without the general words around them
  const generalAssoc = OPEN.test(q.replace(/\bfollowing\s+(?:additional\s+)?(?:associated\s+|third\s+|non-EU\s+)?countr[^:]*:[^.;]*/gi, ""));
  const named = countriesNamed(q);
  if (named.includes(cc)) {
    // An exclusion that governs a list of allowed countries ("not established in these countries ... ineligible") does
    // not exclude a country named only after it.
    const m = NOT_IN_LIST.exec(q);
    const allowedList = !!m && !COUNTRY_RX[cc].test(q.slice(0, m.index));
    return EXCLUDE.test(q) && !allowedList ? "excluded" : "named";
  }
  if (SECURITY.test(q)) return "security";
  if (FOLLOWING.test(q) || ONLY_MS.test(q)) return "restrict";
  if (EXTEND.test(q) && !LIMIT.test(q) && !EXCLUDE.test(q)) return "unclear";
  if (LIMIT.test(q) && !generalAssoc) return "restrict";
  // "at least one legal entity established in a Member State": the composition of the consortium, not a limit on
  // who may take part (General Annex B admits Associated Countries in the same sentence; that reads as "open")
  if (COMPOSITION.test(q) && !generalAssoc) return "consortium";
  if (/\bMember States?\b|\bthe Union\b|\bEU\b/i.test(q) && !generalAssoc) return "restrict";
  if (named.some((x) => !EU27.has(x)) && !generalAssoc) return "restrict";
  if (generalAssoc && ESTABLISH.test(q) && !(ACTIVITY.test(q) && !/\bestablish/i.test(q))) return "open";
  return "unclear";
}
// Kept for callers of the first version: true when the sentence may leave cc out.
export const countryRestrictive = (quote, cc) => ["restrict", "excluded", "security"].includes(countryReading(quote, cc));
// Is the AI's reason about the country at all (English or Serbian)? A fail for another reason is not ours to settle.
function aboutCountry(reason, cc) {
  const r = String(reason || "");
  if (!r) return true;
  if (new RegExp("\\b" + cc + "\\b").test(r) || (COUNTRY_RX[cc] && COUNTRY_RX[cc].test(r))) return true;
  if (COUNTRY_NAMES_SR[cc] && new RegExp(COUNTRY_NAMES_SR[cc], "i").test(r)) return true;
  return /countr|Member State|associat|non-EU|\bEU\b|EEA|držav|drzav|zemlj|članic|clanic|pridružen|pridruzen/i.test(r);
}
// The call's entry for a country in the official list, as {code, reason}; null when the data has none. With the
// call's official-document entry (site/org/eligibility.json), a country list read from the call document that leaves
// the country out wins over the programme list: the AI's reading is then not settled as "met" (code "N").
export function listEntry(c, cc, eligEntry = null) {
  const e = c && cc ? (c.eligibility || {})[cc] : null;
  return e ? withDocument({ code: e[0], reason: (c.reasons && c.reasons[e[1]]) || "" }, cc, eligEntry) : null;
}
// list ({code, reason}) after the call document's own country list, if one was read and it leaves cc out. Shared with
// the server (src/org/official.js), which has the code from the call file instead of calls.json.
export function withDocument(list, cc, eligEntry) {
  const doc = list && list.code === "Y" && eligEntry && eligEntry.status === "verified" ? (eligEntry.conditions || []).find((x) => x.type === "countries") : null;
  return doc && countryInList(doc, cc) === false ? { code: "N", reason: doc.quote || "" } : list;
}
// Which AI conditions are about countries, and which are about the consortium the project will form.
// The model files the eligible-countries condition under "country", under "partnerCountries" or under no field at all;
// the condition's own name says what it is about.
const COUNTRY_COND = /\bcountr|\bMember States?\b|\bAssociated\b|\bdržav|\bdrzav|\bzemlj/i;
const CONSORTIUM_COND = /consorti|konzorcij|\bpartner|\bbeneficiar|\bkorisnik|minimum number|minimal\w* broj|\bat least (?:one|two|three|four|five|\d+)\b|\bnajmanje\b/i;
const PARTNER_FIELDS = new Set(["partnerCountries", "partnerships"]);
const LIMIT_WORDS = /\bonly\b|\blimited\b|\brestrict|\bexclusive|\bsolely\b|\bWidening\b|\bsamo\b|\bisključivo\b|\biskljucivo\b|\bograničen|\bogranicen/i;
// A check that still needs something from the organisation: anything but "met" and a requirement for the consortium
// ("req"), which the partners meet and which neither the status nor the gaps count.
export const isOpen = (x) => !!x && x.result !== "pass" && x.result !== "req";
export function isCountryCondition(a) {
  return !!a && (a.field === "country" || ((!a.field || PARTNER_FIELDS.has(a.field)) && COUNTRY_COND.test(a.condition || "")));
}
// A rule for the consortium as a whole (composition, minimum number of partners or countries): a requirement the
// partners meet, never a condition on the organisation itself. Conditions about one role or a profile field other
// than the partners (legal form, coordinator) are not.
export function isConsortiumCondition(a) {
  if (!a || isCountryCondition(a)) return false;
  if (a.appliesTo === "consortium" || PARTNER_FIELDS.has(a.field)) return true;
  return !a.field && (a.appliesTo === "all" || !a.appliesTo) && CONSORTIUM_COND.test(a.condition || "");
}
// conds: the AI's conditions ({result, field, appliesTo, quote, reason, ...}); list: the listEntry of the
// organisation's country. Returns the conditions settled as below, and how many country results changed (corrected). A settled
// condition keeps the AI's own result as aiResult and names its basis; used by the matching (officialChecks below),
// the report page (site/org/app.js) and the server before it stores a check (src/org/official.js verifyConditions):
// one implementation, so the three agree.
// - The organisation's own country (isCountryCondition), when the official list of participating countries has it as
//   eligible (code "Y"): the list decides. "Met" (basis "list") unless the quoted sentence limits the call to named
//   countries or to EU Member States ("restrict"), excludes the country ("restrict") or is about control, ownership or
//   security ("security"): those stay "to verify". A sentence on the countries of the consortium ("at least one
//   legal entity established in a Member State") is met by an organisation in a Member State; for one in an associated
//   country it is a consortium requirement (result "req", basis "consortium").
// - A consortium rule (isConsortiumCondition) that the profile does not show as met: result "req", basis "team". The
//   partners still to be found are not a reason to doubt the organisation's own eligibility; the partnership check
//   (partnershipCheck, off.consortium) reports what the profile shows about them.
export function reconcileAiCountry(conds, list, cc) {
  const all = Array.isArray(conds) ? conds : [];
  const yes = !!list && list.code === "Y" && !!cc;
  let corrected = 0;
  const conditions = all.map((stored) => {
    if (!stored) return stored;
    // A row settled earlier (stored by the server, or by an earlier version of these rules) is settled again from the
    // AI's own result, so a change of the list or of these rules reaches stored checks too.
    const a = stored.basis ? (({ basis, aiResult, listReason, ...rest }) => ({ ...rest, result: aiResult || stored.result }))(stored) : stored;
    const own = a.result;
    const keep = () => { if (a.result !== stored.result) corrected++; return a; };
    const set = (result, basis, extra = {}) => {
      if (result !== stored.result) corrected++;
      return { ...a, result, aiResult: own, basis, ...extra };
    };
    // Consortium rules do not count in corrected: the AI's summary may still be right about them.
    if (isConsortiumCondition(a)) return own === "pass" ? a : { ...a, result: "req", aiResult: own, basis: "team" };
    if (!isCountryCondition(a) || !yes) return keep();
    const fromList = (result, basis) => set(result, basis, { listReason: list.reason || "" });
    // A sentence the AI scoped to the consortium that names Member States without limiting the call to them states the
    // composition ("established in a Member State" for one of the members), not who may take part.
    const r0 = countryReading(a.quote, cc), q = String(a.quote || "");
    const reading = a.appliesTo === "consortium" && r0 === "restrict" && !(LIMIT.test(q) || FOLLOWING.test(q) || ONLY_MS.test(q)) ? "consortium" : r0;
    // control, ownership and security conditions: never "met" from the list, never a rejection from the AI alone
    if (reading === "security") return own === "pass" ? keep() : fromList("unknown", "security");
    // A result the AI gave for another reason (a gender equality plan, legal form, IP access...) under the country field
    // is not about the country: it stays as it is.
    if (own !== "pass" && !aboutCountry(a.reason, cc)) return keep();
    // A rule for the coordinator only ("the coordinator must be established in a Member State") is not about who may
    // take part at all: the list cannot answer it, and an AI "fail" on it stands (officialChecks turns it into
    // "coordinator not possible" instead of a rejection of the whole call).
    if (a.appliesTo === "coordinator" && own === "fail" && (reading === "restrict" || reading === "excluded")) return keep();
    // Admitted by name, by the general rule (Member States and Associated Countries), or by a sentence that sets no
    // limit of its own ("described in Annex B", an extension to one more country): the list decides. A sentence the
    // rules above cannot read that still has words of a limit ("only", "limited", "Widening") stays to verify.
    if (reading === "unclear" && LIMIT_WORDS.test(q)) return own === "pass" ? keep() : fromList("unknown", "unclear");
    if (reading === "open" || reading === "named" || reading === "unclear") return own === "pass" ? keep() : fromList("pass", "list");
    if (reading === "consortium") return isEU(cc) ? (own === "pass" ? keep() : fromList("pass", "list")) : fromList("req", "consortium");
    if (reading === "excluded" && own === "fail") return keep();
    return fromList("unknown", "restrict");
  });
  return { conditions, corrected };
}

function officialChecks(p, c, elig, frameworks, ai) {
  const out = [];
  if (!elig || elig.status !== "verified") {
    out.push(chk("official", "unknown", "off.unverified", { status: (elig && elig.status) || "not_researched", url: (elig && elig.docUrl) || c.url || "" }, "official"));
  } else {
    const src = { title: elig.title || "", url: elig.docUrl || c.url || "", verified: elig.verified || "", published: elig.published || "" };
    const q = (x) => ({ ...src, quote: x.quote || (x.ref && frameworks && frameworks[x.ref] ? frameworks[x.ref].consortium.quote : ""), ...(x.ref && frameworks && frameworks[x.ref] ? { title: frameworks[x.ref].title, url: frameworks[x.ref].url } : {}) });
    const by = Object.fromEntries((elig.conditions || []).map((x) => [x.type, x]));
    const t = p.orgType, typ = TYPE[t];
    if (by.naturalPersons && by.naturalPersons.value === false) {
      out.push(!t ? chk("off.natural", "missing", "off.natural.missing", { ...q(by.naturalPersons), fields: ["orgType"] }, "official")
        : INDIVIDUAL_ONLY.has(t) ? chk("off.natural", "fail", "off.natural.fail", q(by.naturalPersons), "official") : chk("off.natural", "pass", "off.natural.pass", q(by.naturalPersons), "official"));
    }
    if (by.legalEntity && t && typ && !typ.legal && !INDIVIDUAL_ONLY.has(t)) {
      out.push(by.noLegalPersonality ? chk("off.legal", "warn", "off.legal.exceptional", q(by.noLegalPersonality), "official") : chk("off.legal", "fail", "off.legal.fail", q(by.legalEntity), "official"));
    }
    if (by.coordinatorNonProfit && t && FOR_PROFIT.has(t)) out.push(chk("off.coordinator", "warn", "off.coordinator.forProfit", q(by.coordinatorNonProfit), "official"));
    else if (by.forProfitPartnerOnly && t && FOR_PROFIT.has(t)) out.push(chk("off.coordinator", "warn", "off.forProfit.partner", q(by.forProfitPartnerOnly), "official"));
    if (by.publicOnly && t) out.push(PUBLIC.has(t) ? chk("off.public", "pass", "off.public.pass", q(by.publicOnly), "official") : chk("off.public", "warn", "off.public.check", q(by.publicOnly), "official"));
    const minA = by.minApplicants && by.minApplicants.value, minC = by.minCountries && by.minCountries.value;
    if ((minA && minA > 1) || (minC && minC > 1)) {
      const needC = minC ? minC - 1 : null, have = (p.partnerCountries || []).filter((x) => x !== p.country).length;
      const prm = { ...q(by.minCountries || by.minApplicants), minApplicants: minA || null, minCountries: minC || null, have, need: needC };
      out.push(!p.partnerCountries && !p.partnerships ? chk("off.consortium", "missing", "off.consortium.missing", { ...prm, fields: ["partnerCountries"] }, "official")
        : (needC === null || have >= needC) ? chk("off.consortium", "pass", "off.consortium.met", prm, "official")
        : chk("off.consortium", "unknown", "off.consortium.gap", prm, "official"));
    } else if (minA === 1) out.push(chk("off.consortium", "pass", "off.consortium.single", q(by.minApplicants), "official"));
    const inList = countryInList(by.countries, p.country);
    if (!out.length && inList !== false) out.push(chk("official", "pass", "off.read", { ...src, n: (elig.conditions || []).length }, "official"));
    if (inList !== null) out.unshift(chk("off.country", inList ? "pass" : "fail", inList ? "off.country.pass" : "off.country.fail", { ...q(by.countries), cc: p.country }, "official"));
  }
  for (const a of reconcileAiCountry(ai, listEntry(c, p.country, elig), p.country).conditions) {
    if (!a || !["pass", "fail", "unknown", "req"].includes(a.result)) continue;
    // A condition the AI scoped to the coordinator does not decide whether the organisation may take part: a "fail"
    // there means "coordinator not possible" (roleOf), and the call stays open to the organisation as a partner.
    const coordOnly = a.appliesTo === "coordinator" && a.result === "fail";
    out.push(chk("ai." + (a.id || out.length), coordOnly ? "warn" : a.result, coordOnly ? "off.ai.coordinator" : a.basis === "team" ? "off.ai.team" : a.basis ? "off.ai.country." + a.basis : "off.ai",
      { condition: a.condition, quote: a.quote, reason: a.reason, field: a.field || "", appliesTo: a.appliesTo || "all", title: a.title || (elig && elig.title) || "", url: a.url || (elig && elig.docUrl) || "",
        ...(coordOnly ? { roleResult: "fail" } : {}),
        ...(a.basis === "team" ? { aiResult: a.aiResult } : a.basis ? { cc: p.country, eu: EU27.has(p.country), listReason: a.listReason, aiResult: a.aiResult } : {}) }, "official-ai"));
  }
  return out;
}

// Areas of activity as phrases in a call's own text (folded, lowercase), for a profile that has areas but no free
// text yet. The call's sector tags come from its identifier (a whole Horizon cluster shares them), so on their own
// they cannot tell a quantum-computing call from a film-education call for a "research, digital, culture" profile.
const AREA_RE = {
  culture: /\bcultur/, film: /\bfilm|\bcinema|audiovisual/, tv: /televis|\btv\b|broadcast/, media: /\bmedia\b|journalis|\bnews\b/,
  "creative-industries": /creative (and cultural )?(industr|sector)|cultural and creative|creative economy/, architecture: /architect/,
  design: /\bdesign(ers?)?\b(?! (of|and implement))/, digital: /\bdigital/, it: /computing|information technolog|\bict\b|software/,
  ai: /artificial intelligence|\bai\b|machine learning/, cybersecurity: /cyber/, innovation: /innovat/, research: /\bresearch/,
  education: /educat|\bschool|\bteach|\blearners?\b|\bskills\b|\btraining\b/, youth: /\byouth|young people/,
  "social-inclusion": /inclusion|inclusive|disadvantaged|vulnerable/, employment: /employ|labour market|\bjobs?\b/,
  "human-rights": /human rights|equality|discriminat/, democracy: /democra|\bcivic|citizen/, "civil-society": /civil society|\bngos?\b|non-governmental/,
  justice: /justice|judicial/, security: /security/, defence: /defen[cs]e|military/, health: /health/,
  environment: /environment|biodivers|pollution|ecosystem/, climate: /climate/, energy: /energy/, sustainability: /sustainab/,
  food: /\bfood|agricultur|\bfarm/, transport: /transport|mobility/, cities: /\bcit(y|ies)\b|urban/, "regional-dev": /regional|cohesion|territorial/,
  "intl-cooperation": /international cooperation|third countr/, entrepreneurship: /entrepreneur/, startups: /start-?ups?\b/,
  smes: /\bsmes?\b|small and medium/,
};
const AREA_LABEL = { "creative-industries": "creative industries", it: "IT", ai: "AI", "social-inclusion": "social inclusion", "human-rights": "human rights",
  "civil-society": "civil society", "regional-dev": "regional development", "intl-cooperation": "international cooperation", smes: "SMEs", tv: "television" };
const areaHits = new WeakMap();   // call -> Set of area ids its text names
function callAreas(c) {
  let v = areaHits.get(c);
  if (!v) { const t = norm(callText(c)); v = new Set(Object.keys(AREA_RE).filter((a) => AREA_RE[a].test(t))); areaHits.set(c, v); }
  return v;
}
// Share of the profile's areas (weighted by how rare each is across all calls) that the call's text names.
// 10% or less is noise; 60% means the call speaks to most of what the organisation does.
const AREA_FLOOR = 0.1, AREA_FULL = 0.6;
function areaMatch(areas, c, stats) {
  const all = stats && stats.calls;
  if (all && !stats.areaW) {
    stats.areaW = {};
    for (const a of Object.keys(AREA_RE)) { let df = 0; for (const x of all) if (callAreas(x).has(a)) df++; stats.areaW[a] = df ? Math.log(1 + all.length / df) : 0; }
  }
  const w = (a) => (stats && stats.areaW ? stats.areaW[a] || 0 : AREA_RE[a] ? 1 : 0);
  const mine = areas.filter((a) => w(a) > 0), hit = callAreas(c);
  const total = mine.reduce((s, a) => s + w(a), 0);
  if (!total) return null;
  const got = mine.filter((a) => hit.has(a));
  const share = got.reduce((s, a) => s + w(a), 0) / total;
  return { score: Math.max(0, Math.min(1, (share - AREA_FLOOR) / (AREA_FULL - AREA_FLOOR))), words: got.sort((a, b) => w(b) - w(a)).map((a) => AREA_LABEL[a] || a) };
}

// ---------- weighted dimensions (each 0..1, plus whether profile data was missing) ----------
// Call sectors are derived from the call identifier (a whole Horizon cluster or mission shares them), so a shared
// sector is weak evidence; the call's own text decides most of the thematic match.
function dimObjectives(p, c, stats) {
  const areas = p.activityAreas || [];
  const cs = (c.sectors || []).filter((s) => s !== "other");
  const shared = cs.filter((s) => areas.includes(s));
  const sect = !areas.length ? null : !cs.length ? 0.3 : shared.length ? Math.min(1, 0.5 + 0.25 * (shared.length - 1)) : 0;
  const ptext = profileText(p);
  // Free text when the profile has it (area names are then scored by the sector match, not twice); otherwise the
  // area names themselves, so a profile with areas only still gets a match on the call's text.
  const ov = ptext ? similarity(ptext, c, stats) : null;
  const am = !ptext && areas.length ? areaMatch(areas, c, stats) : null;
  const text = ov ? simScore(ov.ratio) : am ? am.score : null;
  if (sect === null && text === null) return { s: 0.5, missing: ["activityAreas", "objectives"] };
  const s = sect === null ? text : text === null ? 0.6 * sect : 0.3 * sect + 0.7 * text;
  return { s, sect, text, textFrom: ov ? "profile" : am ? "areas" : null, sharedSectors: shared, words: text > 0 ? (ov ? ov.words : am.words) : [] };
}

function dimExperience(p, c, stats) {
  const field = c.programme === "ERASMUS" ? (p.erasmus || p.euFunding) : p.euFunding;
  if (!field && !p.previousProjects) return { s: 0.5, missing: ["euFunding", "previousProjects"] };
  let s = { both: 1, coordinator: 1, partner: 0.75, none: 0.35 }[field] ?? 0.5;
  const ov = p.previousProjects ? coverage(expandText(p.previousProjects), c, stats) : null;
  if (ov) s = Math.min(1, s + 0.15 * textScore(ov.ratio));
  return { s, role: field || null };
}

function dimTargets(p, c, stats) {
  const groups = p.targetGroups || [];
  if (!groups.length) return { s: 0.5, missing: ["targetGroups"] };
  let mentioned = stats && stats.text && stats.text.get(c);
  if (!mentioned) {
    const text = callText(c) + " " + (c.conditions || "");
    mentioned = Object.keys(GROUP_RE).filter((g) => GROUP_RE[g].test(text));
    if (stats && stats.text) stats.text.set(c, mentioned);
  }
  const hit = groups.filter((g) => mentioned.includes(g));
  // A call that names none of the groups gives no support either way: below the middle, so silence never adds points.
  return { s: hit.length >= 2 ? 1 : hit.length === 1 ? 0.7 : mentioned.length ? 0.1 : 0.3, matched: hit };
}

// Grant size per project: the stated maximum or typical amount, else the topic budget divided by the expected grants.
function grantSize(f) {
  if (f.maxPerGrant || f.approxPerGrant) return f.maxPerGrant || f.approxPerGrant;
  if (f.topicBudget && f.expectedGrants) return f.topicBudget / f.expectedGrants;
  return null;
}
// Staff needed per grant size; a volunteer counts as a tenth of an employee.
const CAPACITY = {
  small: [[1, 1], [0, 0.6]],
  medium: [[5, 1], [2, 0.7], [0, 0.4]],
  large: [[20, 1], [8, 0.7], [3, 0.4], [0, 0.2]],
  xlarge: [[50, 1], [20, 0.6], [8, 0.3], [0, 0.1]],
};
function dimCapacity(p, c, now) {
  if (p.employees === undefined && p.volunteers === undefined) return { s: 0.5, missing: ["employees", "volunteers"] };
  const staff = (p.employees || 0) + 0.1 * (p.volunteers || 0);
  const per = grantSize(c.funding || {});
  const size = !per ? "medium" : per <= 60000 ? "small" : per <= 500000 ? "medium" : per <= 2500000 ? "large" : "xlarge";
  let s = CAPACITY[size].find(([min]) => staff >= min)[1];
  const age = p.yearEstablished ? new Date(now).getUTCFullYear() - p.yearEstablished : null;
  if (age !== null && age < 2) s = Math.max(0, s - 0.2);
  return { s, size, staff: Math.round(staff * 10) / 10, perGrant: per };
}

function dimPartnerships(p, c, rule) {
  if (c.partnership === "alone") return { s: 1 };
  if (c.partnership !== "consortium") return { s: 0.6 }; // not stated: the call document may still require partners
  if (!p.partnerCountries && !p.partnerships) return { s: 0.5, missing: ["partnerCountries"] };
  const have = (p.partnerCountries || []).filter((x) => x !== p.country).length;
  const need = rule && rule.minCountries ? rule.minCountries - 1 : 2;
  return { s: have >= need ? 1 : have > 0 ? 0.6 : 0.2, have, need };
}

const RESULT_SCORE = { pass: 1, unknown: 0.5, warn: 0.3, missing: 0.5, fail: 0 };
const COUNTRY_SCORE = { Y: 1, P: 0.6, C: 0.4, N: 0 };

// ---------- assessment ----------
export function assess(profile, call, { now = Date.now(), weights = null, stats = null, relevanceCap = true, elig = null, ai = null } = {}) {
  const p = profile || {};
  const c = call;
  const ruleFns = CALL_RULES.filter((r) => r.match(c));
  const ruleInfo = Object.assign({}, ...ruleFns.map((r) => r.info || {}));

  const e0 = elig && elig.calls ? elig.calls[c.id] : null;
  const official = elig ? officialChecks(p, c, e0, elig.frameworks, ai && ai[c.id]) : [];
  // The official consortium condition replaces the one derived from the call data.
  const checks = [countryCheck(p, c), applicantCheck(p, c), ...(official.some((x) => x.id === "off.consortium") ? [] : [partnershipCheck(p, c, ruleInfo)])];
  const geo = geoCheck(p, c);
  if (geo) checks.push(geo);
  for (const r of ruleFns) for (const x of r.checks(p, c, { now })) checks.push(x);
  checks.push(...official);

  const w = { ...DEFAULT_WEIGHTS, ...(PROGRAMME_WEIGHTS[c.programme] || {}), ...(weights || {}) };
  const e = (c.eligibility || {})[p.country];
  const appl = checks.find((x) => x.id === "applicant");
  const dims = {
    orgType: { s: RESULT_SCORE[appl.result], ...(appl.result === "missing" ? { missing: ["orgType"] } : {}) },
    country: p.country ? { s: e ? COUNTRY_SCORE[e[0]] : 0.4 } : { s: 0.5, missing: ["country"] },
    objectives: dimObjectives(p, c, stats),
    experience: dimExperience(p, c, stats),
    targetGroups: dimTargets(p, c, stats),
    capacity: dimCapacity(p, c, now),
    partnerships: dimPartnerships(p, c, ruleInfo),
  };
  let sum = 0, tot = 0;
  for (const k of Object.keys(DEFAULT_WEIGHTS)) { sum += (w[k] || 0) * dims[k].s; tot += w[k] || 0; }
  let score = tot ? Math.round((100 * sum) / tot) : 0;
  // Relevance cap: experience, target groups and capacity alone must not make an unrelated call look compatible.
  // With no thematic match the score stays at most 40 (low); a full match lifts the cap to 95.
  const capped = relevanceCap && !dims.objectives.missing ? Math.min(score, Math.round(40 + 55 * dims.objectives.s)) : score;
  const capApplied = capped < score;
  score = capped;
  const geoCap = !!geo && geo.result !== "pass" && score > GEO_CAP;
  if (geoCap) score = GEO_CAP;

  const results = checks.map((x) => x.result);
  const status = results.includes("fail") ? "ineligible"
    : (!p.country || !p.orgType) ? "insufficient"
    : results.some((r) => r === "unknown" || r === "warn" || r === "missing") ? "potential" : "eligible";

  const missing = [...new Set([
    ...checks.filter((x) => x.result === "missing").flatMap((x) => (x.id === "country" ? ["country"] : x.id === "applicant" ? ["orgType"] : x.id === "partnership" ? ["partnerCountries"] : x.params.fields || [])),
    ...Object.values(dims).flatMap((d) => d.missing || []),
  ])];
  const strengths = [];
  if (dims.objectives.sharedSectors && dims.objectives.sharedSectors.length) strengths.push({ code: "str.sectors", params: { sectors: dims.objectives.sharedSectors } });
  if (dims.objectives.words && dims.objectives.words.length >= 3) strengths.push({ code: "str.words", params: { words: dims.objectives.words } });
  if (dims.targetGroups.matched && dims.targetGroups.matched.length) strengths.push({ code: "str.groups", params: { groups: dims.targetGroups.matched } });
  if (dims.experience.role === "coordinator" || dims.experience.role === "partner" || dims.experience.role === "both") strengths.push({ code: "str.experience", params: { role: dims.experience.role, programme: c.programme } });
  if (dims.capacity.s >= 1) strengths.push({ code: "str.capacity", params: { size: dims.capacity.size } });
  if (e && e[0] === "Y") strengths.push({ code: "str.country", params: { cc: p.country } });

  const gaps = checks.filter(isOpen);
  const next = recommendations(p, c, checks, dims, missing);
  const role = roleOf(p, c, checks, status, e0);
  return { callId: c.id, status, score, capApplied, geoCap, band: band(score), weights: w, dims, checks, gaps, strengths, missing, next, role, at: new Date(now).toISOString() };
}

// Coordinator and partner: what the data supports, separately from the overall status. coordinator and partner are
// "yes", "no", "check" or (partner, single-applicant calls) "na"; code names the basis the page explains. Partner eligibility never implies coordinator
// eligibility: the coordinator is "yes" only where a source says so (a single-applicant call, or Horizon Europe,
// whose General Annex B sets no condition for the coordinator beyond the beneficiaries' own).
export function roleOf(p, c, checks, status, elig) {
  const by = Object.fromEntries(checks.map((x) => [x.id, x]));
  if (!p.country || !p.orgType) return { coordinator: "check", partner: "check", code: "role.missing" };
  if (status === "ineligible") return { coordinator: "no", partner: "no", code: "role.none" };
  // The official AI check found a condition the organisation does not meet as coordinator only (officialChecks).
  const aiCoord = checks.filter((x) => x.source === "official-ai" && x.params && x.params.roleResult === "fail");
  if (aiCoord.length) return { coordinator: "no", partner: checks.every((x) => aiCoord.includes(x) || !isOpen(x)) ? "yes" : "check", code: "role.aiCoordinator" };
  if (by.procurer && by.procurer.result !== "pass") return { coordinator: "no", partner: "check", code: "role.pcp" };
  if (by.coordType && by.coordType.result !== "pass") {
    const cb = by.coordType.result === "warn" ? "no" : "check";
    return { coordinator: cb, partner: checks.every((x) => x.id === "coordType" || !isOpen(x)) ? "yes" : "check", code: cb === "no" ? "role.coordType" : "role.coordRule" };
  }
  if (by["off.coordinator"]) return { coordinator: "no", partner: "yes", code: by["off.coordinator"].code === "off.coordinator.forProfit" ? "role.coordNonProfit" : "role.forProfitPartner" };
  if (by.europeanNgo || (by.heis && by.heis.result !== "pass")) return { coordinator: "check", partner: status === "eligible" ? "yes" : "check", code: "role.coordRule" };
  const conds = (elig && elig.status === "verified" && elig.conditions) || [];
  const single = c.partnership === "alone" || conds.some((x) => x.type === "minApplicants" && x.value === 1);
  if (single) return { coordinator: status === "eligible" ? "yes" : "check", partner: "na", code: "role.single" };
  if ((c.programme === "HORIZON" || c.programme === "EURATOM") && by.country && by.country.result === "pass" && !/^HORIZON-JU|^HORIZON-EIC|^HORIZON-MSCA|^HORIZON-ERC/.test(c.id))
    return { coordinator: status === "eligible" ? "yes" : "check", partner: status === "eligible" ? "yes" : "check", code: "role.horizon" };
  return { coordinator: "check", partner: status === "eligible" ? "yes" : "check", code: "role.document" };
}

function recommendations(p, c, checks, dims, missing) {
  const out = [];
  const by = Object.fromEntries(checks.map((x) => [x.id, x]));
  if (checks.some((x) => x.result === "fail")) out.push({ code: "rec.notEligible" });
  if (missing.length) out.push({ code: "rec.complete", params: { fields: missing.slice(0, 5) } });
  if (by.country && (by.country.result === "unknown")) out.push({ code: "rec.checkCountry", params: { cc: p.country } });
  if (by.applicant && ["unknown", "warn"].includes(by.applicant.result)) out.push({ code: "rec.checkApplicant" });
  if (by.partnership && ["unknown", "missing"].includes(by.partnership.result)) out.push({ code: "rec.partners", params: { need: by.partnership.params.need } });
  if (by["off.consortium"] && ["unknown", "missing"].includes(by["off.consortium"].result)) out.push({ code: "rec.partners", params: { need: by["off.consortium"].params.need } });
  if (by.official && by.official.result === "unknown") out.push({ code: "rec.verifyOfficial" });
  if (by.geo && by.geo.result !== "pass") out.push({ code: "rec.geo", params: { region: by.geo.params.region } });
  for (const x of checks) if ((x.result === "warn" || (x.result === "unknown" && x.source === "call-rule")) && !String(x.id).startsWith("off") && !String(x.id).startsWith("ai.")) out.push({ code: "rec.rule", params: { id: x.id } });
  if (checks.some((x) => x.source === "official" && x.result === "warn")) out.push({ code: "rec.officialWarn" });
  if (dims.targetGroups.s <= 0.2) out.push({ code: "rec.groups" });
  if (c.conditionsTruncated || c.descriptionTruncated || /described in the call document/i.test(c.conditions || "")) out.push({ code: "rec.readDocument" });
  out.push({ code: "rec.officialPage" });
  return out;
}

// Mandatory eligibility in numbers: requirements met, failed and still to verify (unknown, warn, missing). Consortium
// requirements ("req") are none of these: they are counted apart.
export function mandatorySummary(checks) {
  const n = { pass: 0, fail: 0, verify: 0, req: 0 };
  for (const x of checks || []) n[x.result === "pass" ? "pass" : x.result === "fail" ? "fail" : x.result === "req" ? "req" : "verify"]++;
  return n;
}

// All calls at once, sorted: eligible and potential first, then by score. Ineligible calls go last,
// so a high score never hides a failed mandatory check.
export function assessAll(profile, calls, opts = {}) {
  const stats = opts.stats || buildDF(calls);
  // Calls that fail a mandatory condition go last; the rest are ranked by compatibility, so the matching list, the
  // overview and the idea shortlist show the same order. Equal scores: eligible before "to verify".
  const last = (r) => (r.status === "ineligible" ? 1 : 0);
  return calls.map((c) => assess(profile, c, { ...opts, stats })).sort((a, b) => (last(a) - last(b)) || (b.score - a.score) || (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]));
}

// Fingerprint of the call fields the assessment reads, to know when a stored report is out of date.
export function callFingerprint(c) {
  const s = JSON.stringify([c.title, c.nextDeadline, c.eligibility, c.reasons, c.applicants, c.partnership, c.sectors, c.funding, c.conditions, c.description]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export { completeness };
