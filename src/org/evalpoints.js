// Erasmus+ evaluation text after the model (src/org/evaluate.js), without a model request. Added after the real-model
// runs of 3 December 2026 (test/fixtures/erasmus-real-model-2026-12-03.json):
// - the same point came back in weaknesses, missing, recommendations and fixes, although the prompt asked for each
//   point once (dedupePoints);
// - the Serbian text called the Serbian partner an EU university, and called universities outside the capital cities
//   rural (partnerCountries gives the model each partner country's status; claimFix corrects the two claims when the
//   model makes them anyway).
// Horizon Europe evaluations do not use this file.
import { countryCode, isEU } from "../../site/org/rules.js";

// ---------- one point once ----------
// Two items make the same point when the smaller one's guide concepts are all in the other one (concepts below:
// named elements of the Programme Guide's award criteria, in English and Serbian, matched as phrases), or, for items
// without such a concept, when most of their content words are shared. A single shared common word (budget, role,
// indicator) is not enough: the concepts are narrow on purpose ("mitigation budgets" is not the lump sum, "the role of
// the chamber" is not the partners' responsibilities).
const CONCEPTS = [
  ["euvalues", /\b(?:eu|european|union) values?\b|\bvalues of the (?:eu|european union|union)\b|\bhuman dignity\b|\brule of law\b|\bhuman rights\b|\bnon ?discrimination\b|\bdiscriminat\w*|\beu vrednost\w*|\bevropsk\w* vrednost\w*|\bvrednost\w* eu\b|\bljudsk\w* dostojanstv\w*|\bvladavin\w* prava\b|\bljudsk\w* prava\b|\bdiskriminacij\w*/g],
  ["gateway", /\bglobal gateway\b/g],
  ["fewer", /\bfewer opportunities\b|\bdisadvantaged\b|\bmarginali[sz]ed\b|\bmanje mogucnost\w*|\bmarginalizovan\w*/g],
  ["lumpsum", /\blump ?sum\w*|\b(?:detailed|exact|confirmed) budget\b|\bbudget (?:table|breakdown|figure|amount|plan)\b|\bcost breakdown\b|\bbreakdown of costs\b|\bfinancial contribution\w*|\bbudzet\w*|\bfinansijsk\w* raspodel\w*/g],
  ["baseline", /\bbaselines?\b|\bbazn\w* vrednost\w*/g],
  ["green", /\bgreen (?:travel|practices?)\b|\benvironmental\w*|\bekolosk\w*|\bzelen\w* put\w*|\bdigitaln\w* otis\w*|\blow ?carbon\b/g],
  ["exploit", /\bexploitation\b|\beksploatacij\w*/g],
  ["finsust", /\bfinancial sustainability\b|\bfunding sources\b|\bizvor\w* sredstava\b|\bfinansijsk\w* model\w*/g],
  ["conflict", /\bconflict\w*|\bkonflikt\w*/g],
  ["roles", /\bresponsibilit\w*|\bwho does what\b|\b(?:roles?|tasks?) (?:and|or) (?:responsibilit\w*|roles?|tasks?|deliverables?)\b|\beach partner to (?:specific )?tasks?\b|\bodgovornost\w*|\bzada[ct]\w* (?:i|po)\b/g],
];
// Function words and the words every recommendation uses ("add", "include", "project"): not content.
const STOP = new Set(("a an the and or of to in on for with by from at as is are be that this these those it its into than which who what how why each all any more most other such also only not no "
  + "add adding include including provide describe specify explain detail details detailed clarify state stating mention explicitly explicit insert give brief briefly concrete specific clear clearly "
  + "section part paragraph sentence project proposal application applicant partner partners show showing ensure e g eg etc "
  + "i u na za sa se da je su od do iz o po kao kako koji koja koje kojih ili ali ne biti bi ce ovaj ova ovo te taj ta to svaki svake svakog projekat projekta projektu "
  + "dodati dodajte ukljuciti ukljucite navesti navedite precizirati precizirajte definisati opisati opis detaljan detaljno konkretne konkretan konkretni jasno npr").split(/\s+/));
const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj").replace(/[^a-z0-9]+/g, " ");
export function pointSig(s) {
  let t = " " + norm(s) + " ";
  const concepts = new Set();
  for (const [k, re] of CONCEPTS) t = t.replace(re, () => { concepts.add(k); return " "; });
  // first five letters: one stem for "indicator", "indicators" and "indikatori", "indikatore"
  const stems = new Set(t.split(" ").filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.slice(0, 5)));
  return { concepts, stems };
}
export function samePoint(a, b) {
  const A = pointSig(a), B = pointSig(b);
  const [small, big] = A.concepts.size <= B.concepts.size ? [A, B] : [B, A];
  if (small.concepts.size) return [...small.concepts].every((c) => big.concepts.has(c));
  const [s1, s2] = A.stems.size <= B.stems.size ? [A.stems, B.stems] : [B.stems, A.stems];
  const shared = [...s1].filter((w) => s2.has(w)).length;
  return s1.size > 0 && shared >= 3 && shared / s1.size >= 0.6;
}
// Within one criterion: a fix that repeats an earlier fix is dropped (the earlier one stays); a recommendation that a
// fix already covers is dropped (the fix is the more specific: it names the part); "missing" items that repeat a
// weakness are dropped (the weakness stays). At most 2 recommendations remain. Nothing is compared across criteria.
export function dedupePoints(item) {
  const fixes = [];
  for (const f of item.fixes || []) if (!fixes.some((k) => samePoint(k.change, f.change))) fixes.push(f);
  const recommendations = [];
  for (const r of item.recommendations || []) {
    if (fixes.some((f) => samePoint(f.change, r)) || recommendations.some((k) => samePoint(k, r))) continue;
    if (recommendations.length < 2) recommendations.push(r);
  }
  const weaknesses = item.weaknesses || [];
  const missing = (item.missing || []).filter((m, i, all) => !weaknesses.some((w) => samePoint(w, m)) && !all.slice(0, i).some((k) => samePoint(k, m)));
  return { ...item, fixes, recommendations, missing };
}

// ---------- partner countries ----------
// Third countries associated to Erasmus+ (Programme Guide, Part A "Eligible countries"); the same lists as
// ingest/build.py ERASMUS_LISTS. 2027: Switzerland and the United Kingdom join (Programme Guide 2027, Version 1 of
// 18.11.2026, PDF page 36). Checked against the guide's own text in test/erasmus-real-model.test.js.
export const ERASMUS_ASSOCIATED = { 2026: ["MK", "RS", "TR", "IS", "LI", "NO"], 2027: ["MK", "RS", "TR", "IS", "LI", "NO", "CH", "GB"] };
const assocOf = (year) => ERASMUS_ASSOCIATED[year] || ERASMUS_ASSOCIATED[Math.max(...Object.keys(ERASMUS_ASSOCIATED).map(Number))];
export function countryStatus(name, year) {
  const cc = countryCode(name);
  if (!cc) return "unknown";
  return isEU(cc) ? "eu" : assocOf(year).includes(cc) ? "associated" : "third";
}
// One line for the prompt: each partner country with its status, as the guide names them.
export function partnerCountries(participants, year) {
  const groups = { eu: [], associated: [], third: [], unknown: [] };
  for (const p of participants || []) {
    const name = String((p && p.country) || "").trim();
    if (!name) continue;
    const st = countryStatus(name, year);
    if (!groups[st].includes(name)) groups[st].push(name);
  }
  const label = { eu: "EU Member State", associated: "associated third country, not an EU Member State", third: "non-associated third country", unknown: "status unknown" };
  return Object.entries(groups).filter(([, v]) => v.length).map(([k, v]) => `${v.join(", ")}: ${label[k]}`).join("; ");
}

// ---------- claims the application does not make ----------
// "Rural": a university outside a capital city is not thereby rural. When the application never says rural, the
// claim is replaced by the application's own wording when it says "outside the capital cities"; otherwise the word
// "rural" is left out. Only phrases about institutions and partners are changed ("students from rural communities" in a
// recommendation is a suggestion, not a claim about the partners, and stays).
// "From the EU": when a partner is from an associated country and at most one partner is from an EU Member State,
// a plural "universities/partners from the EU" (or "EU universities/partners") cannot be right: it takes in the
// associated country's partner. It becomes "from the EU and associated countries" ("from associated countries" when
// no partner is from the EU). With two or more partners from Member States the phrase may be right and stays.
const INST_EN = "(universit(?:y|ies)|HEIs?|institutions?|partners?|partner universit(?:y|ies))";
const INST_SR = "(univerzitet\\p{L}*|institucij\\p{L}*|ustanov\\p{L}*|partner\\p{L}*|fakultet\\p{L}*)";
const INST_EN_PL = "(universities|HEIs|institutions|partners|partner universities)";
const INST_SR_PL = "(univerziteti|univerzitetima|univerzitete|partneri|partnerima|partnere|ustanove|ustanovama|fakulteti|fakultetima|fakultete|institucijama)";
const applyAll = (ev, fn) => ({ ...ev, summary: fn(ev.summary), priorityActions: (ev.priorityActions || []).map(fn),
  criteria: ev.criteria.map((c) => ({ ...c, justification: fn(c.justification), headline: fn(c.headline),
    ...Object.fromEntries(["strengths", "weaknesses", "missing", "assumptions", "recommendations"].map((k) => [k, (c[k] || []).map(fn)])),
    fixes: (c.fixes || []).map((x) => ({ ...x, change: fn(x.change) })) })) });
// The replacement starts with a capital letter at the start of a sentence, and with the case it has elsewhere.
const cap = (to, at, str) => (at === 0 || /[.!?:]\s*$/.test(str.slice(0, at)) ? to[0].toUpperCase() + to.slice(1) : to);
export function claimFix(ev, { appText = "", participants = [], year = null, lang = "en" } = {}) {
  const app = String(appText);
  const rural = !/\brural|\bruraln/i.test(app);
  const capital = /outside (?:the )?capital|van glavn\p{L}* grad/iu.test(app);
  const sts = (participants || []).map((p) => countryStatus(p && p.country, year));
  const nEU = sts.filter((x) => x === "eu").length, assoc = sts.includes("associated") && nEU <= 1, eu = nEU > 0;
  const fn = (t) => {
    if (typeof t !== "string" || !t) return t;
    let s = t;
    if (rural) {
      s = s.replace(new RegExp(`\\b[Rr]ural ${INST_EN}`, "g"), (m, n, at, str) => cap((capital ? `${n} outside the capital cities` : n), at, str))
        .replace(new RegExp(`(?<![\\p{L}])[Rr]uraln\\p{L}* ${INST_SR}`, "gu"), (m, n, at, str) => cap((capital ? `${n} van glavnih gradova` : n), at, str))
        .replace(/(?<![\p{L}])ruralnost(?![\p{L}])/gu, capital ? "položaj van glavnih gradova" : "položaj")
        .replace(/\brurality\b/g, capital ? "location outside the capital cities" : "location");
    }
    if (assoc) {
      const en = eu ? "from the EU and associated countries" : "from associated countries", sr = eu ? "iz EU i pridruženih zemalja" : "iz pridruženih zemalja";
      s = s.replace(new RegExp(`\\b${INST_EN_PL} from the EU\\b(?! and associated)`, "g"), (m, n, at, str) => cap(`${n} ${en}`, at, str))
        .replace(new RegExp(`\\bEU ${INST_EN_PL}\\b`, "g"), (m, n, at, str) => cap(`${n} ${en}`, at, str))
        .replace(new RegExp(`(?<![\\p{L}])${INST_SR_PL} iz EU(?![\\p{L}])(?! i pridru)`, "giu"), (m, n, at, str) => cap(`${n} ${sr}`, at, str));
    }
    return s;
  };
  return applyAll(ev, fn);
}
