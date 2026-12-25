// Project Generator quality layer (December 2026), shared by the API (src/org/proposal.js) and the page (app.js).
//
//   callRequirements  reads the requirements of one call from its own topic text: expected outcomes, scope items,
//                     initiatives the call names, other "should / must / expected to" conditions. Nothing is written
//                     for a particular call; a call without such text yields no requirements and a review finding.
//   validatePlan      checks the plan (the single source of truth every section is written from) before any section
//                     is written: tasks, deliverables, data management plan, final outputs, timeline, effort against
//                     the requested amount, consortium eligibility, requirement coverage, quantitative targets.
//   checkSections     checks the written sections against the plan and against each other: codes, months, leads,
//                     partner names, countries and types, person-months, budget shares, counts, licences, code
//                     hosting, abbreviations, numbers and resources that no source supports.
//   traceMatrix       the requirement -> work package, tasks, responsible partner, outputs, sections table.
//
// Findings: { cat, rule, where, title, quote, expected, source, fix, severity }
//   cat: "contradiction" (two statements cannot both be true), "missing" (needed information or plan element absent),
//        "unsupported" (a number or fact no source supports), "review" (possible problem a person must judge).
// Nothing here rewrites or deletes text: every finding is shown to the applicant.

export const PV = 3;   // plan version: drafts with requirements, task effort, targets and coverage

const clip = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const uniq = (a) => [...new Set(a)];
const STOP = new Set("about above after again against their there these those which while would could should other under within without between through during before being where when whose shall might must also into from with this that will have been were more most such only same than then them they very each both what your ours ourselves including include includes project projects proposal proposals action actions expected outcome outcomes scope results result support activities activity work package packages".split(" "));
const words = (t) => new Set([...(String(t || "").toLowerCase().match(/[a-zà-ž]{5,}/g) || []).map((w) => w.replace(/(?:ies|es|s)$/, "")).filter((w) => !STOP.has(w)),
  ...(String(t || "").match(/\b[A-Z]{3,6}\b/g) || []).map((w) => w.toLowerCase())]);
const overlap = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };

// ---------- titles ----------
// Two titles say the same thing: the same words (spelling, plural and small words aside), or, with three or more
// words, nearly all of them, and the same numbers ("Pilot 1" and "Pilot 2" differ).
const TSTOP = new Set("a an and the of for to in on at by with from each all every per its their our new first second third final project i u za na sa od do se je".split(" "));
export function titleWords(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w && !TSTOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(ies|es|s)$/, "") : w));
}
export function sameTitle(a, b) {
  const x = titleWords(a), y = titleWords(b);
  if (!x.length || !y.length) return false;
  const nx = x.filter((w) => /^\d+$/.test(w)).join(","), ny = y.filter((w) => /^\d+$/.test(w)).join(",");
  if (nx !== ny) return false;
  const X = new Set(x), Y = new Set(y), both = [...X].filter((w) => Y.has(w)).length;
  const jac = both / new Set([...X, ...Y]).size;
  return jac === 1 || (Math.min(X.size, Y.size) >= 3 && jac >= 0.8);
}
export const similarTitle = sameTitle;

// ---------- requirements of the call ----------
const BULLET = /^\s*(?:[-•*▪●–]|\d{1,2}[.)]|\([a-z0-9]{1,2}\))\s+(\S.*?)\s*$/;
const HEAD = /^\s*([A-Z][^:\n]{1,58}):\s*$/;
const HEAD_INLINE = /^\s*(Expected Outcomes?|Expected Impacts?|Scope|Objectives?|Expected Results?|Specific objectives?|Proposals should|Projects should|Activities|Eligible activities|Priorities)\s*:\s*(\S.*)$/i;
const CUE = /\b(?:(?:are|is|will be) expected to|should|must|shall|(?:are|is) required to|need to|are invited to|are encouraged to|have to)\b/i;
const INIT_VERB = /\b(?:contribute to|participate in|take part in|cooperate with|collaborate with|link(?:s|ed)? (?:up )?with|liaise with|(?:build|create|seek) synerg(?:y|ies) with|engage with|join|align with|connect with|coordinate with)\b/i;
const INIT_NOUN = /\b(?:initiatives?|partnerships?|platforms?|networks?|clusters?|alliances?|data spaces?|missions?|communit(?:y|ies)|observator(?:y|ies)|programmes?|hubs?|projects?|task forces?)\b/i;
const GENERIC_ACR = new Set(["EU", "EC", "RES", "AI", "SME", "SMES", "ICT", "IT", "TRL", "US", "UN", "CO2", "R&I", "RD", "HE", "MS", "AC", "UK", "FAIR", "DMP", "GDPR", "IP", "KPI", "KPIS", "NGO", "NGOS", "ICTS"]);
const kindOfHead = (h) => (/outcome|impact|result/i.test(h) ? "outcome" : /scope|objective|should|expected to|must|focus|activit|address|aim|eligible|priorit/i.test(h) ? "scope" : null);
function namesInitiative(t) {
  if (!INIT_VERB.test(t) || !INIT_NOUN.test(t)) return false;
  const acr = (t.match(/\b[A-Z][A-Z0-9&-]{1,}[A-Za-z0-9-]*\b/g) || []).filter((a) => !GENERIC_ACR.has(a.toUpperCase().replace(/[^A-Z0-9&]/g, "")));
  const multi = (t.slice(1).match(/\b[A-Z][a-z]+(?:\s(?:of|for|and|on)?\s?[A-Z][a-z]+)+\b/g) || []).filter((m) => !/^(?:European|Member States?|European Union)$/.test(m));
  return acr.length > 0 || multi.length > 0;
}
const label = (t) => { t = clip(t, 400); if (t.length <= 110) return t; const c = t.slice(0, 110); return c.slice(0, Math.max(60, c.lastIndexOf(" "))) + "…"; };
// text: the call's topic text (site/org/call/<id>.json "text", else the index excerpt). Returns [{ id, kind, text, label }].
export function callRequirements(text, { max = 24 } = {}) {
  const t = String(text || "").replace(/\r/g, "").replace(/\[\d+\]\s*https?:\/\/\S+/g, "").replace(/\s?\[\d+\]/g, "").replace(/\u00a0/g, " ");
  const found = [];
  let kind = null, last = null, objective = false;
  const add = (k, s) => {
    s = clip(s.replace(/^[-–:;,.\s]+/, ""), 400);
    if (s.length < 15 || /:\s*$/.test(s)) return;
    const kk = namesInitiative(s) ? "initiative" : k || "condition";
    found.push({ kind: kk, text: s });
  };
  for (const raw of t.split("\n")) {
    const line = raw.trim();
    if (!line) { last = null; continue; }
    const hi = line.match(HEAD_INLINE);
    if (hi) { kind = kindOfHead(hi[1]) || kind; objective = false; last = null; for (const s of sentencesOf(hi[2])) if (CUE.test(s) || kind) add(kind, s); continue; }
    const h = line.match(HEAD);
    // a section heading ("Scope:", "Expected Outcome:") sets the kind; a lead-in sentence ending with a colon
    // ("Projects are expected to contribute to:") keeps the kind of the section it is in
    if (h) { const k = kindOfHead(h[1]); if (k && (!kind || h[1].trim().split(/\s+/).length <= 4 || !CUE.test(h[1]))) kind = k; objective = /^\s*(?:general |specific )?objectives?\s*$/i.test(h[1]); last = null; continue; }
    const b = line.match(BULLET);
    if (b) { add(kind || "scope", b[1]); last = found[found.length - 1] || null; continue; }
    // a continuation of the previous bullet (starts in lower case)
    if (last && /^[a-z(]/.test(line)) { last.text = clip(last.text + " " + line, 400); continue; }
    last = null;
    // under an "Objective:" heading every sentence states what the projects must do ("Develop sustainable networks of
    // towns ..."), with or without "should"
    if (objective) { for (const s of sentencesOf(line)) if (s.length >= 40 && !/:\s*$/.test(s)) add("scope", s); continue; }
    for (const s of sentencesOf(line)) if (CUE.test(s) && !/following\b[^.]*:\s*$/i.test(s)) add(kind && kind !== "outcome" ? kind : kind === "outcome" ? "outcome" : "condition", s);
  }
  // dedupe, keep the call's order; initiatives and outcomes first when the list is cut
  const seen = new Set(), list = [];
  for (const r of found) { const k = r.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); if (!seen.has(k)) { seen.add(k); list.push(r); } }
  const rank = { initiative: 0, outcome: 1, scope: 2, condition: 3 };
  const keep = new Set([...list].sort((a, b) => rank[a.kind] - rank[b.kind]).slice(0, max));
  return list.filter((r) => keep.has(r)).map((r, i) => ({ id: "R" + (i + 1), kind: r.kind, text: r.text, label: label(r.text) }));
}
export function sentencesOf(t) {
  const out = [];
  for (const line of String(t || "").split("\n")) {
    const l = line.trim();
    if (!l) continue;
    for (const s of l.split(/(?<=[.!?])\s+(?=[A-Z„"(\d])/)) if (s.trim()) out.push(s.trim());
  }
  return out;
}
export const reqLine = (r) => `${r.id} [${r.kind}] ${r.text}`;

// ---------- numbers ----------
const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 };
export function parseNum(s) {
  s = String(s || "").trim().toLowerCase();
  if (NUMW[s] !== undefined) return NUMW[s];
  if (/^\d{1,3}(?:[ ,.\u202f\u2009]\d{3})+$/.test(s)) return +s.replace(/[ ,.\u202f\u2009]/g, "");
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) ? v : null;
}
const NUM_RE = /(?<![\w.])(\d{1,3}(?:[ ,\u202f\u2009]\d{3})+|\d+(?:[.,]\d+)?)(?![\w])(\s*(?:million|mio|m\b|bn|billion|k\b))?/gi;
// Every number written in a source text, with "1 500", "6,000,000", "1.2 million" read as numbers.
export function numbersIn(text) {
  const out = new Set();
  for (const m of String(text || "").matchAll(NUM_RE)) {
    let v = parseNum(m[1]);
    if (v === null) continue;
    out.add(v);
    const mult = (m[2] || "").trim().toLowerCase();
    if (/^(?:million|mio|m)$/.test(mult)) out.add(Math.round(v * 1e6));
    if (/^(?:bn|billion)$/.test(mult)) out.add(Math.round(v * 1e9));
    if (mult === "k") out.add(v * 1000);
  }
  for (const [w, v] of Object.entries(NUMW)) if (new RegExp("\\b" + w + "\\b", "i").test(text)) out.add(v);
  return out;
}

// ---------- plan helpers ----------
export const monthsOf = (s) => { const m = String(s || "").match(/M?\s*(\d{1,3})\s*(?:[-–]|to)\s*M?\s*(\d{1,3})/i); if (m) return [+m[1], +m[2]]; const one = String(s || "").match(/M\s*(\d{1,3})\b/i); return one ? [+one[1], +one[1]] : null; };
const pmSum = (o) => Object.values(o || {}).reduce((t, x) => t + (+x || 0), 0);
const r1 = (n) => Math.round(n * 10) / 10;
export const allTasks = (p) => (p.workPackages || []).flatMap((w) => (w.tasks || []).map((t) => ({ ...t, wp: w.id })));
export const wpPm = (w) => pmSum(w.pm);
export const totalPm = (p) => (p.workPackages || []).reduce((t, w) => t + wpPm(w), 0);
const PERSONNEL = /personnel|staff|salar|osoblj|zarad|plat[ae]/i;

// The plausibility band for the implied personnel cost of one person-month. It is not a rate: real rates depend on
// each participant's own costs, which the applicant knows. A plan outside the band is flagged for a person to check.
export const PM_COST_BAND = [3000, 15000];

// The consortium the call needs and what is known of it. Placeholders ("partner to be confirmed") count as unknown,
// and a country written in a placeholder's description is not a confirmed country.
const PH_NAME = /^\s*\(?\s*(?:partner to be confirmed|potrebno potvrditi|to be confirmed)\s*\)?\s*$/i;
// Drafts written before December 2026 kept a pre-filled "(partner to be confirmed)" line as a named partner.
export const isPlaceholder = (x) => !!(x && (x.placeholder || PH_NAME.test(x.name || "")));
export function consortiumState(draft) {
  const ps = (draft.participants || []).map((x) => (isPlaceholder(x) ? { ...x, placeholder: true } : x)), cr = draft.callRules || {};
  // affiliated entities and associated partners do not count for the consortium composition (Programme Guide; Horizon
  // Europe likewise counts beneficiaries only)
  const named = ps.filter((x) => !x.placeholder && x.name);
  const nonBen = named.filter(notBeneficiary);
  const ben = named.filter((x) => !notBeneficiary(x));
  // "from three different EU Member States or third countries associated to the Programme": only those count
  const known = cr.countGroup ? ben.filter((x) => erasmusGroup(x.country) === cr.countGroup) : ben;
  const countries = uniq(known.filter((x) => x.country).map((x) => String(x.country).toLowerCase()));
  const eu = known.filter((x) => isEU(x.country)).length;
  // third countries not associated to the Programme: their region; organisations from different regions cannot take
  // part in the same project when a part asks for the same region; a region the action does not name is not eligible
  const thirds = named.filter((x) => erasmusGroup(x.country) === "third").map((x) => ({ code: x.code, country: x.country, region: erasmusRegion(x.country) }));
  const sameRegion = (cr.parts || []).some((pt) => pt.sameRegion);
  const offRegion = cr.regions && cr.regions.length ? thirds.filter((x) => (x.region && !cr.regions.includes(x.region)) || (cr.regionExcept || []).includes(iso2(x.country))) : [];
  const inRegion = thirds.filter((x) => x.region && !offRegion.includes(x));
  const crossRegion = sameRegion && uniq(inRegion.map((x) => x.region)).length > 1 ? inRegion : [];
  const notOpen = cr.onlyProgramme ? thirds : [];
  // the countries the applicants must come from (the call's applicant condition), not where activities take place
  const minC = cr.applicantCountries || cr.minCountries || null;
  // the parts of the consortium the guide states ("minimum 2 legal entities from 2 different eligible third countries
  // not associated to the Programme"): how many of each the known participants give
  const parts = (cr.parts || []).map((pt) => {
    let m = ben.filter((x) => erasmusGroup(x.country) === pt.group);
    // "2 legal entities from 2 different eligible third countries ... belonging to the same eligible Region": the
    // largest group within one region counts
    if (pt.sameRegion && pt.group === "third") { const by = {}; for (const x of m) { const r = erasmusRegion(x.country) || "?" + x.country; (by[r] = by[r] || []).push(x); } m = Object.values(by).sort((a, b) => uniq(b.map((x) => String(x.country).toLowerCase())).length - uniq(a.map((x) => String(x.country).toLowerCase())).length)[0] || []; }
    return { ...pt, known: m.length, knownCountries: uniq(m.map((x) => String(x.country).toLowerCase())).length };
  });
  return { minApplicants: cr.minApplicants || null, minCountries: minC, minEU: cr.minEU || null, eu, known: known.length, countries: countries.length, placeholders: ps.filter((x) => x.placeholder).map((x) => x.code), parts,
    countGroup: cr.countGroup || null, nonBeneficiaries: nonBen.map((x) => x.code), crossRegion, offRegion, notOpen };
}
// EU Member States, by English and Serbian name (and ISO code); every other eligible country (associated countries
// such as Serbia, Norway or Ukraine) is not one.
const EU27_ISO = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");
const EU27 = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Czech Republic", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
  "Austrija", "Belgija", "Bugarska", "Hrvatska", "Kipar", "Češka", "Danska", "Estonija", "Finska", "Francuska", "Nemačka", "Grčka", "Mađarska", "Irska", "Italija", "Letonija", "Litvanija", "Luksemburg", "Malta", "Holandija", "Poljska", "Portugalija", "Rumunija", "Slovačka", "Slovenija", "Španija", "Švedska"];
const NON_EU = ["Serbia", "Montenegro", "North Macedonia", "Albania", "Bosnia and Herzegovina", "Kosovo", "Ukraine", "Moldova", "Georgia", "Armenia", "Türkiye", "Turkey", "Norway", "Iceland", "Liechtenstein", "Switzerland", "United Kingdom", "Faroe Islands",
  "Srbija", "Srbiji", "Crna Gora", "Severna Makedonija", "Albanija", "Bosna i Hercegovina", "Ukrajina", "Moldavija", "Gruzija", "Jermenija", "Turska", "Norveška", "Island", "Lihtenštajn", "Švajcarska", "Ujedinjeno Kraljevstvo"];
// Erasmus+ "EU Member States and third countries associated to the Programme" (Programme Guide 2027, Part A, Eligible
// countries): the EU 27 and Iceland, Liechtenstein, North Macedonia, Norway, Serbia, Switzerland and Türkiye.
// The United Kingdom is associated from the 2027 Guide on ("subject to complying with all the conditions of the
// respective association agreement").
const ERASMUS_ASSOC = ["IS", "LI", "MK", "NO", "RS", "CH", "TR", "GB", "UK", "Iceland", "Liechtenstein", "North Macedonia", "Republic of North Macedonia", "Norway", "Serbia", "Republic of Serbia", "Switzerland", "Türkiye", "Turkiye", "Turkey", "Republic of Türkiye",
  "United Kingdom", "Great Britain", "Island", "Lihtenštajn", "Severna Makedonija", "Norveška", "Srbija", "Republika Srbija", "Švajcarska", "Turska", "Ujedinjeno Kraljevstvo", "Velika Britanija"].map((x) => x.toLowerCase());
// Third countries not associated to the Programme by region (Programme Guide 2027, Part A, Eligible countries):
// 1 Western Balkans, 2 Neighbourhood East, 3 South-Mediterranean countries, 4 Russian Federation, 9 Sub-Saharan Africa.
const REGION_OF = {};
const addRegion = (r, list) => list.forEach((x) => { REGION_OF[x.toLowerCase()] = r; });
addRegion(1, ["AL", "BA", "XK", "ME", "Albania", "Bosnia and Herzegovina", "Kosovo", "Montenegro", "Albanija", "Bosna i Hercegovina", "Crna Gora"]);
addRegion(2, ["AM", "AZ", "BY", "GE", "MD", "UA", "Armenia", "Azerbaijan", "Belarus", "Georgia", "Moldova", "Republic of Moldova", "Ukraine", "Jermenija", "Azerbejdžan", "Belorusija", "Gruzija", "Moldavija", "Ukrajina"]);
addRegion(3, ["DZ", "EG", "IL", "JO", "LB", "LY", "MA", "PS", "SY", "TN", "Algeria", "Egypt", "Israel", "Jordan", "Lebanon", "Libya", "Morocco", "Palestine", "Syria", "Tunisia", "Alžir", "Egipat", "Izrael", "Jordan", "Liban", "Libija", "Maroko", "Palestina", "Sirija", "Tunis"]);
addRegion(4, ["RU", "Russia", "Russian Federation", "Rusija"]);
addRegion(9, ["AO", "BJ", "BW", "BF", "BI", "CM", "CV", "CF", "TD", "KM", "CG", "CD", "CI", "DJ", "GQ", "ER", "ET", "SZ", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR", "MG", "MW", "ML", "MR", "MU", "MZ", "NA", "NE", "NG", "RW", "ST", "SN", "SC", "SL", "SO", "ZA", "SS", "SD", "TZ", "TG", "UG", "ZM", "ZW",
  "Angola", "Benin", "Botswana", "Burkina Faso", "Burundi", "Cameroon", "Cabo Verde", "Cape Verde", "Central African Republic", "Chad", "Comoros", "Congo", "Democratic Republic of the Congo", "Côte d'Ivoire", "Côte d’Ivoire", "Ivory Coast", "Djibouti", "Equatorial Guinea", "Eritrea", "Ethiopia", "Eswatini", "Gabon", "Gambia", "Ghana", "Guinea", "Guinea-Bissau", "Kenya", "Lesotho", "Liberia", "Madagascar", "Malawi", "Mali", "Mauritania", "Mauritius", "Mozambique", "Namibia", "Niger", "Nigeria", "Rwanda", "Sao Tome and Principe", "Senegal", "Seychelles", "Sierra Leone", "Somalia", "South Africa", "South Sudan", "Sudan", "Tanzania", "Togo", "Uganda", "Zambia", "Zimbabwe"]);
export const erasmusRegion = (c) => REGION_OF[String(c || "").trim().toLowerCase()] || null;
// Country names (English and Serbian) a text names: EU Member States, other European countries and the third
// countries of Regions 1 to 4 and 9. Used to read a country requirement from a partner place's description.
const NAMED = [...new Set([...EU27, ...NON_EU, ...Object.keys(REGION_OF).filter((k) => k.length > 2)].map((x) => x.toLowerCase()))].sort((a, b) => b.length - a.length);
export const countriesIn = (text) => { const t = " " + String(text || "").toLowerCase() + " "; return NAMED.filter((n) => new RegExp("[^\\p{L}]" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^\\p{L}]", "u").test(t)); };
const ISO_OF = { belarus: "BY", belorusija: "BY" };
const iso2 = (c) => { const v = String(c || "").trim(); return /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : ISO_OF[v.toLowerCase()] || null; };
// a participant that is not a beneficiary: an associated partner or an affiliated entity, by its role or type
const NON_BEN = /\bassociated partners?\b|\baffiliated entit(?:y|ies)\b|\bpridružen\w*\s+partner\w*|\bpovezan\w*\s+(?:lic\w*|subjek\w*|entitet\w*)/i;
export const notBeneficiary = (x) => NON_BEN.test(`${(x && x.role) || ""} ${(x && x.type) || ""}`);
export const erasmusGroup = (c) => { const v = String(c || "").trim(); if (!v) return null; return isEU(v) || ERASMUS_ASSOC.includes(v.toLowerCase()) ? "programme" : "third"; };
export const isEU = (c) => { const v = String(c || "").trim(); return EU27_ISO.includes(v.toUpperCase()) || EU27.some((n) => n.toLowerCase() === v.toLowerCase()); };
const NON_EU_RE = new RegExp("\\b(" + NON_EU.map((c) => c.replace(/ /g, "\\s+")).join("|") + ")\\b");
const EU_CLAIM = [
  /\b(?:other|another|one more|further|second)\s+EU\s+(?:Member\s+States?|countr(?:y|ies))\b/i,
  /\bEU\s+(?:Member\s+States?|countr(?:y|ies))\s*(?:\(|:|,?\s*(?:such as|including|like|namely|i\.e\.|e\.g\.))[^.]{0,80}$/i,
  /\b(?:drug\w*|još jedn\w*)\s+(?:zemlj\w+|držav\w+)\s+(?:članic\w+\s+)?(?:EU|Evropske unije)\b/i,
];
// A sentence that counts a non-EU country among the EU Member States ("Serbia and at least one other EU country",
// "Serbia, an EU Member State", "EU Member States such as Serbia").
export function euMisclassified(sentence) {
  const m = String(sentence || "").match(NON_EU_RE);
  if (!m) return null;
  const c = m[1].replace(/\s+/g, " "), after = sentence.slice(m.index + m[0].length), before = sentence.slice(0, m.index);
  if (/^\s*(?:,|\(|is|as|being)?\s*(?:an?\s+)?(?:EU\s+(?:Member\s+State|country)|Member\s+State\s+of\s+the\s+(?:EU|European Union))\b/i.test(after)) return c;
  if (EU_CLAIM[0].test(after) && !/\bnon-EU\b|\bassociated\b|\boutside\b/i.test(sentence)) return c;
  if (EU_CLAIM[1].test(before)) return c;
  if (EU_CLAIM[2].test(after)) return c;
  return null;
}

// ---------- messages ----------
// Plain words for every finding, in the page's two languages. {0}, {1} ... are filled from args.
const MSG = {
  en: {
    cat: { contradiction: "Contradiction", missing: "Missing", unsupported: "Unsupported claim", review: "Check" },
    P_REQS_NONE: "The call's requirements could not be read from its text; check the call document yourself.",
    P_COV_MISSING: "Requirement {0} of the call has no task in the plan: {1}",
    P_COV_BADREF: "Requirement {0} is mapped to {1}, which is not a task of the plan.",
    P_COV_WEAK: "Requirement {0} is mapped to {1}, whose title does not mention what the call asks: {2}",
    P_COV_MGMT: "Requirement {0} is mapped only to the management work package {1}.",
    P_TASKS: "{0} has {1} task(s); a work package needs at least two.",
    P_DELIV_FEW: "{0} has {1} deliverable(s); the plan asks for 2 or 3 per work package.",
    P_DELIV_MANY: "{0} has {1} deliverables; the plan asks for 2 or 3 per work package.",
    P_DMP: "No data management plan deliverable (type DMP) by month 6.",
    P_FINAL: "No deliverable or milestone in the last months of the project (after M{0}).",
    P_DEL_TASK: "{0} is produced by {1}, which is not a task of the plan.",
    P_FINAL_DEL: "No deliverable is due in the last quarter of the project (after M{0}); final outputs are usually delivered near the end.",
    P_DEL_TYPE_DMP: "{0} \"{1}\" has type DMP but is not a data management plan.",
    P_DEL_TYPE: "{0} \"{1}\" is a document but has type {2}; reports and plans are type R.",
    P_DEL_SEN: "{0} \"{1}\" is a public or open release but its dissemination level is SEN.",
    P_DEL_TASK_WP: "{0} belongs to {1} but is produced by task {2} of {3}.",
    P_DEL_EARLY: "{0} is due in M{1}, before the task that produces it starts (M{2}).",
    P_DEL_LATE: "{0} is due in M{1}, well after the task that produces it ends (M{2}).",
    P_DEL_WIN: "{0} is due in M{1}, outside its work package ({2}, M{3}-M{4}).",
    P_MS_WIN: "{0} is due in M{1}, outside the work packages it belongs to ({2}).",
    P_TASK_WIN: "{0} runs {1}, outside its work package ({2}, M{3}-M{4}).",
    P_TASK_MONTHS: "{0} has no readable months.",
    P_TASK_PM: "{0} has no person-months.",
    P_WP_PM: "{0} has no person-months.",
    P_PM_GIVEN: "{0}: the person-months given for the work package ({1}) differ from the sum of its tasks ({2}); the tasks count.",
    P_SHARE_SUM: "The budget shares of the work packages add up to {0}%, not 100%.",
    P_SHARES_RESCALED: "The work packages' budget shares in the AI plan added up to {0}%; they were scaled to exactly 100%. Check the shares.",
    P_DUP_DROPPED: "Left out of the plan as a repeat of an item it already has: {0}.",
    P_SIMILAR: "{0} and {1} look like the same {2} at different places in the plan; check that both are needed.",
    P_LEAD_NO_PM: "{0} is led by {1}, who has no person-months in it (effort: {2}).",
    P_CONSORTIUM_EU: "The call needs at least {0} applicants from EU Member States; known so far: {1}.",
    S_EU_MS: "{0} is described as an EU Member State or EU country; it is not one (it may still be an eligible associated country).",
    S_PART_SHARE_WP: "{0}: {1}% of the budget is the share of {2}, not of {0}; in the plan {0} has {3}% of the effort.",
    S_PART_SHARE: "{0}: {1}% of the budget; the plan gives no budget share per participant ({0} has {2}% of the effort).",
    S_PART_PM: "{0}: {1} person-months{2} in the text; the plan gives {3}.",
    S_PART_PM_SUM: "{0}: the person-months listed here add up to {1}; the plan gives {2}.",
    S_DEL_NAME: "{0} is called \"{1}\"; in the plan {0} is \"{2}\"{3}.",
    S_ALL_LEAD: "The text says {0} leads all {1}; in the plan {2} are led by others.",
    P_SHARE_EFFORT: "{0} has {1}% of the budget but {2}% of the effort, and no reason is given (travel, events, equipment, subcontracting).",
    P_COST_PM: "Requested {0} EUR with {1} person-months: about {2} EUR per person-month of personnel cost ({3}). Plausible range used for this check: {4}-{5} EUR. Check the effort against the budget.",
    P_COST_PM_ALL: "Requested {0} EUR with {1} person-months: {2} EUR per person-month even if every euro were personnel cost. Check the effort against the budget.",
    P_AMOUNT: "The requested amount is not set; the call states up to {0} EUR per project.",
    P_OVERMAX: "The requested amount {0} EUR is above the call's {1} EUR per project.",
    P_CONSORTIUM: "The call needs at least {0} independent legal entities from {1} different countries; known so far: {2} entities from {3} countries.",
    P_CONSORTIUM_PART: "The consortium needs: {0}. Known so far: {1} such organisations from {2} countries.",
    P_CONSORTIUM_GROUP: "Only organisations from EU Member States and third countries associated to the Programme count towards this minimum.",
    P_CONSORTIUM_NONBEN: "{0}: associated partners and affiliated entities do not count for the consortium composition.",
    P_CONSORTIUM_REGION: "Organisations from different eligible regions cannot take part in the same project: {0}.",
    P_CONSORTIUM_OFFREGION: "{0}: this action names third countries not associated to the Programme of Regions {1} only.",
    P_CONSORTIUM_THIRD: "{0}: this action is open to organisations from EU Member States and third countries associated to the Programme; check this participant's eligibility in the Programme Guide.",
    P_GUIDE_NONE: "No eligibility rule of the Erasmus+ Programme Guide was matched to this call: the platform states no minimum number of organisations. Check eligibility in the call document and the Guide.",
    P_GUIDE_NONUM: "{0}: the Guide gives the consortium rule in words the platform does not turn into numbers (for example several project types). Check which rule applies.",
    P_PLACEHOLDER: "{0} is a place for a partner: its identity and country are not confirmed.",
    P_PH_COUNTRY: "{0}: the country written in its description ({1}) is not a confirmed country.",
    P_TARGET_TASK: "Target {0} names {1}, which is not a task of the plan.",
    P_TARGET_MONTH: "Target {0} is due in M{1}, after the end of the project (M{2}).",
    P_TARGET_DUP: "Two targets give different numbers for {0}: {1}.",
    P_LICENCE: "The plan releases software or data, but no licence is decided.",
    P_HOSTING: "The plan releases software, but where the code is published is not decided.",
    S_CODE: "{0} is not a code of the plan.",
    S_DEL_WP: "{0} is put in {1}; in the plan it belongs to {2}.",
    S_DEL_MONTH: "{0} is given month {1}; in the plan it is due in M{2}.",
    S_MS_MONTH: "{0} is given month {1}; in the plan it is due in M{2}.",
    S_MONTH: "M{0} is after the end of the project (M{1}).",
    S_DURATION: "The text gives a duration of {0} months; the project lasts {1} months.",
    S_LEAD: "{0} is said to lead {1}; in the plan {1} is led by {2}.",
    S_PARTNER_CODE: "{0} is not a participant of the plan.",
    S_NEW_WP: "\"{0}\": the plan has no such work package.",
    S_DEL_LEAD: "{0} is said to deliver {1}; in the plan {1} is led by {2}.",
    S_TARGET_MONTH: "Target {0} ({1}) is given {2}; in the plan it is due in {3}.",
    S_PARTNER_NAME: "\"{0}\" looks like a misspelling of the participant {1}.",
    S_COUNTRY: "{0} is placed in {1}; in the participant list it is in {2}.",
    S_COUNTRY_PH: "{0} is placed in {1}, but its identity and country are not confirmed.",
    S_KIND: "{0} is described as {1}; in the participant list it is \"{2}\".",
    S_PM_WP_TOTAL: "{0}: the text gives {1} person-months in total; the plan gives {2}.",
    S_PM_WP_SUM: "{0}: the person-months in the text add up to {1}; the plan gives {2}.",
    S_PM_ACT_SUM: "{0}: the person-months of its activities add up to {1}; the task has {2}.",
    S_PERSON: "{0}: a person's name that no source gives; staff names come from the profile or the applicant's facts.",
    S_PART_NAME: "{0} is written \"{1}\"; the participant list names it \"{2}\".",
    S_MS_LIST: "Milestones in {0}; the plan's milestones are due in {1}.",
    S_MEETING_FREQ: "The {0} meets {1} here and {2} in {3}.",
    S_LUMPSUM: "\"{0}\": a lump-sum grant is paid for completed work packages, not for costs; check that this cost reporting is needed.",
    S_AGENCY: "This action is managed centrally by the European Education and Culture Executive Agency (EACEA), not by a National Agency.",
    S_PM_REF: "{0}: {1} person-months in the text; the plan gives {2}.",
    S_FTE: "{0}: {1} FTE is about {2} person-months over {3} months; the plan gives {0} {4} person-months.",
    S_SHARE: "{0} is given {1}% of the budget; the plan gives {2}%.",
    S_STAFF_SHARE: "{0} is given {1}% of the staff; its share of the person-months in the plan is {2}%.",
    S_COUNT: "{0} {1}: the plan's target is {2}.",
    S_COUNT_MIX: "Different numbers of {0} across the sections: {1}.",
    S_COUNT_PLAN: "{0} {1}: the plan has {2}.",
    S_LICENCE: "Licence {0}; the plan's licence is {1}.",
    S_LICENCE_MIX: "Different software licences across the sections: {0}.",
    S_LICENCE_PERM: "\"Permissive\" licence together with the copyleft licence {0}.",
    S_HOSTING: "Code published on {0}; the plan says {1}.",
    S_HOSTING_MIX: "Different places for the code across the sections: {0}.",
    S_ABBR: "The abbreviation {0} stands for different things: {1}.",
    S_ABBR2: "{0} has different abbreviations: {1}.",
    S_GANTT: "The text says a chart or table is still to be inserted; the platform draws the Gantt chart and tables 3.1a-3.1h.",
    S_FINAL_EARLY: "{0} is described as final or closing, but it is due in M{1} of {2}.",
    S_NUMBER: "{0}: no source (plan, profile, your facts, call) gives this number.",
    S_NUMBER_FACT: "{0}: presented as an existing fact or past result, but no source gives this number.",
    S_TARGET_DONE: "{0}: a target of the plan is presented as already achieved.",
    S_RESOURCE: "Resources or earlier work that no source mentions: {0}.",
    S_EXTERNAL: "Named service or network that no source mentions: {0}. Check that it exists and fits.",
  },
  sr: {
    cat: { contradiction: "Protivrečnost", missing: "Nedostaje", unsupported: "Nepotkrepljena tvrdnja", review: "Proveriti" },
    P_REQS_NONE: "Zahtevi poziva nisu mogli da se pročitaju iz njegovog teksta; proverite dokument poziva.",
    P_COV_MISSING: "Zahtev {0} poziva nema zadatak u planu: {1}",
    P_COV_BADREF: "Zahtev {0} je povezan sa {1}, što nije zadatak plana.",
    P_COV_WEAK: "Zahtev {0} je povezan sa {1}, čiji naziv ne pominje ono što poziv traži: {2}",
    P_COV_MGMT: "Zahtev {0} je povezan samo sa radnim paketom upravljanja {1}.",
    P_TASKS: "{0} ima {1} zadatak(a); radni paket treba da ima bar dva.",
    P_DELIV_FEW: "{0} ima {1} rezultat(a) (deliverable); plan traži 2 ili 3 po radnom paketu.",
    P_DELIV_MANY: "{0} ima {1} rezultata (deliverables); plan traži 2 ili 3 po radnom paketu.",
    P_DMP: "Nema plana upravljanja podacima (tip DMP) do 6. meseca.",
    P_FINAL: "Nema rezultata ni kontrolne tačke u poslednjim mesecima projekta (posle M{0}).",
    P_DEL_TASK: "{0} nastaje u {1}, što nije zadatak plana.",
    P_FINAL_DEL: "Nijedan rezultat nije predviđen u poslednjoj četvrtini projekta (posle M{0}); završni rezultati se obično isporučuju pred kraj.",
    P_DEL_TYPE_DMP: "{0} \"{1}\" ima tip DMP, a nije plan upravljanja podacima.",
    P_DEL_TYPE: "{0} \"{1}\" je dokument, a ima tip {2}; izveštaji i planovi su tipa R.",
    P_DEL_SEN: "{0} \"{1}\" je javno ili otvoreno objavljivanje, a nivo širenja je SEN.",
    P_DEL_TASK_WP: "{0} pripada {1}, a nastaje u zadatku {2} iz {3}.",
    P_DEL_EARLY: "{0} je predviđen za M{1}, pre početka zadatka u kom nastaje (M{2}).",
    P_DEL_LATE: "{0} je predviđen za M{1}, dugo posle kraja zadatka u kom nastaje (M{2}).",
    P_DEL_WIN: "{0} je predviđen za M{1}, van trajanja radnog paketa ({2}, M{3}-M{4}).",
    P_MS_WIN: "{0} je predviđena za M{1}, van trajanja radnih paketa kojima pripada ({2}).",
    P_TASK_WIN: "{0} traje {1}, van trajanja radnog paketa ({2}, M{3}-M{4}).",
    P_TASK_MONTHS: "{0} nema čitljive mesece.",
    P_TASK_PM: "{0} nema čovek-mesece.",
    P_WP_PM: "{0} nema čovek-mesece.",
    P_PM_GIVEN: "{0}: čovek-meseci dati za radni paket ({1}) razlikuju se od zbira zadataka ({2}); važi zbir zadataka.",
    P_SHARE_SUM: "Udeli radnih paketa u budžetu daju zbir {0}%, a ne 100%.",
    P_SHARES_RESCALED: "Udeli radnih paketa u budžetu u AI planu davali su zbir {0}%; svedeni su tačno na 100%. Proverite udele.",
    P_DUP_DROPPED: "Izostavljeno iz plana kao ponavljanje stavke koju plan već ima: {0}.",
    P_SIMILAR: "{0} i {1} izgledaju kao ista stavka ({2}) na različitim mestima u planu; proverite da li su obe potrebne.",
    P_LEAD_NO_PM: "{0} vodi {1}, koji u njemu nema osoba-meseci (angažovanje: {2}).",
    P_CONSORTIUM_EU: "Poziv traži najmanje {0} podnosilaca iz država članica EU; za sada je poznato {1}.",
    S_EU_MS: "{0} se opisuje kao država članica EU ili zemlja EU; to nije (može ipak biti prihvatljiva pridružena zemlja).",
    S_PART_SHARE_WP: "{0}: {1}% budžeta je udeo {2}, a ne {0}; u planu {0} ima {3}% angažovanja.",
    S_PART_SHARE: "{0}: {1}% budžeta; plan ne daje udeo u budžetu po učesniku ({0} ima {2}% angažovanja).",
    S_PART_PM: "{0}: u tekstu {1} osoba-meseci{2}; plan daje {3}.",
    S_PART_PM_SUM: "{0}: ovde navedeni osoba-meseci daju zbir {1}; plan daje {2}.",
    S_DEL_NAME: "{0} se naziva \"{1}\"; u planu je {0} \"{2}\"{3}.",
    S_ALL_LEAD: "U tekstu piše da {0} vodi sve ({1}); u planu {2} vode drugi.",
    P_SHARE_EFFORT: "{0} ima {1}% budžeta, ali {2}% rada, bez navedenog razloga (putovanja, događaji, oprema, podugovaranje).",
    P_COST_PM: "Traženo {0} EUR za {1} čovek-meseci: oko {2} EUR troškova osoblja po čovek-mesecu ({3}). Raspon prihvatljivosti za ovu proveru: {4}-{5} EUR. Proverite rad u odnosu na budžet.",
    P_COST_PM_ALL: "Traženo {0} EUR za {1} čovek-meseci: {2} EUR po čovek-mesecu čak i da je ceo iznos za osoblje. Proverite rad u odnosu na budžet.",
    P_AMOUNT: "Traženi iznos nije unet; poziv navodi do {0} EUR po projektu.",
    P_OVERMAX: "Traženi iznos {0} EUR je veći od iznosa poziva od {1} EUR po projektu.",
    P_CONSORTIUM: "Poziv traži najmanje {0} nezavisnih pravnih lica iz {1} različitih zemalja; za sada je poznato {2} lica iz {3} zemalja.",
    P_CONSORTIUM_PART: "Konzorcijum mora da ima: {0}. Za sada poznato: {1} takvih organizacija iz {2} zemalja.",
    P_CONSORTIUM_GROUP: "U ovaj minimum se računaju samo organizacije iz država članica EU i trećih zemalja pridruženih Programu.",
    P_CONSORTIUM_NONBEN: "{0}: pridruženi partneri i povezani subjekti se ne računaju u sastav konzorcijuma.",
    P_CONSORTIUM_REGION: "Organizacije iz različitih prihvatljivih regiona ne mogu da učestvuju u istom projektu: {0}.",
    P_CONSORTIUM_OFFREGION: "{0}: ova akcija od trećih zemalja koje nisu pridružene Programu navodi samo regione {1}.",
    P_CONSORTIUM_THIRD: "{0}: ova akcija je otvorena za organizacije iz država članica EU i trećih zemalja pridruženih Programu; proverite prihvatljivost ovog učesnika u Vodiču kroz Program.",
    P_GUIDE_NONE: "Ovom pozivu nije pridruženo nijedno pravilo prihvatljivosti iz Vodiča kroz Program Erasmus+: platforma ne navodi najmanji broj organizacija. Proverite prihvatljivost u dokumentu poziva i u Vodiču.",
    P_GUIDE_NONUM: "{0}: Vodič navodi pravilo o konzorcijumu rečima koje platforma ne pretvara u brojeve (na primer više vrsta projekata). Proverite koje pravilo važi.",
    P_PLACEHOLDER: "{0} je mesto za partnera: njegov identitet i zemlja nisu potvrđeni.",
    P_PH_COUNTRY: "{0}: zemlja navedena u opisu ({1}) nije potvrđena.",
    P_TARGET_TASK: "Cilj {0} navodi {1}, što nije zadatak plana.",
    P_TARGET_MONTH: "Cilj {0} je predviđen za M{1}, posle kraja projekta (M{2}).",
    P_TARGET_DUP: "Dva cilja daju različite brojeve za {0}: {1}.",
    P_LICENCE: "Plan objavljuje softver ili podatke, ali licenca nije izabrana.",
    P_HOSTING: "Plan objavljuje softver, ali nije odlučeno gde se kod objavljuje.",
    S_CODE: "{0} nije oznaka iz plana.",
    S_DEL_WP: "{0} je stavljen u {1}; u planu pripada {2}.",
    S_DEL_MONTH: "{0} ima mesec {1}; u planu je predviđen za M{2}.",
    S_MS_MONTH: "{0} ima mesec {1}; u planu je predviđena za M{2}.",
    S_MONTH: "M{0} je posle kraja projekta (M{1}).",
    S_DURATION: "Tekst navodi trajanje od {0} meseci; projekat traje {1} meseci.",
    S_LEAD: "Navodi se da {0} vodi {1}; u planu {1} vodi {2}.",
    S_PARTNER_CODE: "{0} nije učesnik plana.",
    S_NEW_WP: "\"{0}\": plan nema takav radni paket.",
    S_DEL_LEAD: "Navodi se da {0} isporučuje {1}; u planu {1} vodi {2}.",
    S_TARGET_MONTH: "Cilj {0} ({1}) ima rok {2}; u planu je predviđen za {3}.",
    S_PARTNER_NAME: "\"{0}\" izgleda kao pogrešno napisan naziv učesnika {1}.",
    S_COUNTRY: "{0} je smešten u {1}; u spisku učesnika je u {2}.",
    S_COUNTRY_PH: "{0} je smešten u {1}, ali njegov identitet i zemlja nisu potvrđeni.",
    S_KIND: "{0} je opisan kao {1}; u spisku učesnika je \"{2}\".",
    S_PM_WP_TOTAL: "{0}: tekst navodi ukupno {1} čovek-meseci; plan navodi {2}.",
    S_PM_WP_SUM: "{0}: čovek-meseci u tekstu daju zbir {1}; plan navodi {2}.",
    S_PM_ACT_SUM: "{0}: čovek-meseci njegovih aktivnosti daju zbir {1}; zadatak ima {2}.",
    S_PERSON: "{0}: ime osobe koje nijedan izvor ne navodi; imena zaposlenih dolaze iz profila ili podataka podnosioca.",
    S_PART_NAME: "{0} je napisan kao \"{1}\"; spisak učesnika ga navodi kao \"{2}\".",
    S_MS_LIST: "Prekretnice u {0}; prekretnice plana su u {1}.",
    S_MEETING_FREQ: "{0}: sastanci su ovde {1}, a u delu {3} {2}.",
    S_LUMPSUM: "\"{0}\": paušalni grant se isplaćuje za završene radne pakete, ne za troškove; proverite da li je ovo izveštavanje o troškovima potrebno.",
    S_AGENCY: "Ovom akcijom upravlja centralno Izvršna agencija za obrazovanje i kulturu (EACEA), a ne nacionalna agencija.",
    S_PM_REF: "{0}: {1} čovek-meseci u tekstu; plan navodi {2}.",
    S_FTE: "{0}: {1} FTE je oko {2} čovek-meseci za {3} meseci; plan za {0} navodi {4} čovek-meseci.",
    S_SHARE: "{0} ima {1}% budžeta; plan navodi {2}%.",
    S_STAFF_SHARE: "{0} ima {1}% osoblja; njegov udeo u čovek-mesecima plana je {2}%.",
    S_COUNT: "{0} {1}: cilj u planu je {2}.",
    S_COUNT_MIX: "Različit broj ({0}) u različitim delovima: {1}.",
    S_COUNT_PLAN: "{0} {1}: plan ima {2}.",
    S_LICENCE: "Licenca {0}; licenca u planu je {1}.",
    S_LICENCE_MIX: "Različite licence za softver u različitim delovima: {0}.",
    S_LICENCE_PERM: "\"Permisivna\" licenca zajedno sa copyleft licencom {0}.",
    S_HOSTING: "Kod se objavljuje na {0}; plan navodi {1}.",
    S_HOSTING_MIX: "Različita mesta za objavu koda u različitim delovima: {0}.",
    S_ABBR: "Skraćenica {0} označava različite stvari: {1}.",
    S_ABBR2: "{0} ima različite skraćenice: {1}.",
    S_GANTT: "Tekst kaže da grafikon ili tabelu tek treba ubaciti; platforma crta Gantov dijagram i tabele 3.1a-3.1h.",
    S_FINAL_EARLY: "{0} je opisan kao završni, a predviđen je za M{1} od {2}.",
    S_NUMBER: "{0}: nijedan izvor (plan, profil, vaši podaci, poziv) ne navodi ovaj broj.",
    S_NUMBER_FACT: "{0}: predstavljeno kao postojeća činjenica ili ostvaren rezultat, a nijedan izvor ne navodi ovaj broj.",
    S_TARGET_DONE: "{0}: cilj iz plana predstavljen je kao već ostvaren.",
    S_RESOURCE: "Resursi ili raniji rad koje nijedan izvor ne pominje: {0}.",
    S_EXTERNAL: "Imenovana usluga ili mreža koju nijedan izvor ne pominje: {0}. Proverite da li postoji i odgovara.",
  },
};
const fill = (s, args) => String(s || "").replace(/\{(\d+)\}/g, (_, i) => (args[+i] === undefined ? "" : String(args[+i])));
export const catLabel = (cat, lang) => (MSG[lang === "sr" ? "sr" : "en"].cat[cat] || cat);
export const findingText = (f, lang) => fill(MSG[lang === "sr" ? "sr" : "en"][f.rule] || f.rule, f.args || []);
const CAT_ORDER = { contradiction: 0, missing: 1, unsupported: 2, review: 3 };
export const sortFindings = (list) => [...list].sort((a, b) => (CAT_ORDER[a.cat] - CAT_ORDER[b.cat]) || ((b.severity === "high") - (a.severity === "high")));
// Rules the plan repair request can address (src/org/proposal.js repairPlan): additions only.
export const FIXABLE = new Set(["P_COV_MISSING", "P_DELIV_FEW", "P_DMP", "P_FINAL", "P_TASKS", "P_TASK_PM", "P_WP_PM"]);
const F = (cat, rule, args, o = {}) => ({ cat, rule, args, where: o.where || "plan", title: o.title || "", quote: o.quote || "", expected: o.expected || "", source: o.source || "", severity: o.severity || "normal", fix: FIXABLE.has(rule) && (o.where || "plan") === "plan" });

// ---------- plan validation ----------
// draft: { plan, participants, requirements, callRules, facts, template, pv }; tpl: the draft's template.
export function validatePlan(draft, tpl) {
  const out = [], p = draft.plan || {}, ps = (draft.participants || []).map((x) => (isPlaceholder(x) ? { ...x, placeholder: true } : x)), f = draft.facts || {};
  const dur = p.durationMonths || 0, he = tpl && tpl.programme === "horizon", tables = !!(tpl && tpl.tables);
  const wps = p.workPackages || [], tasks = allTasks(p), taskById = new Map(tasks.map((t) => [t.id, t]));
  const isNew = (draft.pv || 0) >= PV;
  const code = (c) => { const x = ps.find((y) => y.code === c); return x ? `${c} ${x.name}` : c; };
  // requirements of the call and where the plan answers them
  const reqs = draft.requirements || [];
  if (isNew && !reqs.length) out.push(F("review", "P_REQS_NONE", []));
  if (isNew) for (const r of reqs) {
    const cov = ((p.cov || {})[r.id] || []).filter(Boolean);
    const okTasks = cov.filter((c) => taskById.has(c));
    for (const c of cov) if (!taskById.has(c)) out.push(F("contradiction", "P_COV_BADREF", [r.id, c], { source: "plan: coverage" }));
    if (!okTasks.length) { out.push(F("missing", "P_COV_MISSING", [r.id, r.label], { severity: r.kind === "initiative" || r.kind === "outcome" ? "high" : "normal", expected: "a task, its lead, an output", source: "call text" })); continue; }
    const mgmt = (t) => { const w = wps.find((x) => x.id === taskById.get(t).wp); return w && /manag|upravlj|koordin/i.test(w.title); };
    const rw = words(r.text);
    const tw = words(okTasks.map((t) => { const x = taskById.get(t), w = wps.find((y) => y.id === x.wp) || {}; return [x.title, w.title, ...(w.objectives || []), ...(p.deliverables || []).filter((d) => d.task === t).map((d) => d.name + " " + d.description), ...(p.targets || []).filter((q) => q.task === t).map((q) => q.what)].join(" "); }).join(" "));
    if (rw.size >= 3 && overlap(rw, tw) === 0) out.push(F("review", okTasks.every(mgmt) && r.kind !== "condition" ? "P_COV_MGMT" : "P_COV_WEAK", okTasks.every(mgmt) && r.kind !== "condition" ? [r.id, uniq(okTasks.map((t) => taskById.get(t).wp)).join(", ")] : [r.id, okTasks.join(", "), r.label]));
  }
  if (tables) {
    for (const w of wps) {
      if ((w.tasks || []).length < 2 && !(tpl.key === "KA220")) out.push(F("missing", "P_TASKS", [w.id, (w.tasks || []).length]));
      const ds = (p.deliverables || []).filter((d) => d.wp === w.id);
      const exc = (p.exceptions || []).some((e) => /deliverable/i.test(e.rule) && (!e.wp || e.wp === w.id));
      if (he && ds.length < 2 && !exc) out.push(F("missing", "P_DELIV_FEW", [w.id, ds.length]));
      else if (!he && !ds.length && !exc) out.push(F("missing", "P_DELIV_FEW", [w.id, 0]));
      if (he && ds.length > 3 && !exc) out.push(F("review", "P_DELIV_MANY", [w.id, ds.length]));
      for (const t of w.tasks || []) {
        const m = t.start && t.end ? [t.start, t.end] : monthsOf(t.months);
        if (!m) { if (isNew) out.push(F("review", "P_TASK_MONTHS", [t.id])); continue; }
        if (m[0] < w.start || m[1] > w.end) out.push(F("contradiction", "P_TASK_WIN", [t.id, `M${m[0]}-M${m[1]}`, w.id, w.start, w.end]));
      }
      if (isNew && (w.tasks || []).length && (w.tasks || []).some((t) => pmSum(t.pm) > 0) && (w.tasks || []).some((t) => !pmSum(t.pm))) for (const t of w.tasks.filter((x) => !pmSum(x.pm))) out.push(F("missing", "P_TASK_PM", [t.id]));
      if (!wpPm(w) && tpl.key !== "KA220" && tpl.key !== "KA210" && tpl.key !== "HE-RIA-IA-S1") out.push(F("missing", "P_WP_PM", [w.id]));
      if (w.pmGiven && Math.abs(w.pmGiven - wpPm(w)) > 0.5) out.push(F("contradiction", "P_PM_GIVEN", [w.id, r1(w.pmGiven), r1(wpPm(w))], { source: "plan" }));
    }
    if (he && !(p.deliverables || []).some((d) => d.type === "DMP" && d.month <= 6 && /data management|\bDMP\b|upravljanj\w* podacima/i.test(`${d.name} ${d.description || ""}`))) out.push(F("missing", "P_DMP", []));
    const late = Math.max(1, dur - Math.max(2, Math.round(dur * 0.15)));
    if (dur && !(p.deliverables || []).some((d) => d.month > late) && !(p.milestones || []).some((m) => m.month > late)) out.push(F("missing", "P_FINAL", [late]));
    const q4 = Math.max(1, Math.round(dur * 0.75));
    if (dur && he && !(p.deliverables || []).some((d) => d.month > q4)) out.push(F("review", "P_FINAL_DEL", [q4]));
    for (const d of p.deliverables || []) {
      const text = `${d.name} ${d.description || ""}`;
      if (d.type === "DMP" && !/data management|\bDMP\b|upravljanj\w* podacima/i.test(text)) out.push(F("contradiction", "P_DEL_TYPE_DMP", [d.id, d.name]));
      else if (["DEC", "DEM", "DATA", "OTHER"].includes(d.type) && /\b(?:plan|report|strategy|analysis|charter|guidelines?|methodolog\w*|study|assessment|roadmap|brief|izveštaj|plan)\b/i.test(d.name) && !/\b(?:platform|website|portal|software|module|dataset|event|workshop|video)\b/i.test(d.name)) out.push(F("review", "P_DEL_TYPE", [d.id, d.name, d.type]));
      if (d.dissemination === "SEN" && /\bopen[- ]source\b|\bpublic(?:ly)?\b|\bopen data\b|\bwebsite\b|\bplatform\b|\bdataset|\brelease/i.test(text)) out.push(F("review", "P_DEL_SEN", [d.id, d.name]));
      const w = wps.find((x) => x.id === d.wp);
      if (d.task) {
        const t = taskById.get(d.task);
        if (!t) out.push(F("contradiction", "P_DEL_TASK", [d.id, d.task]));
        else {
          if (t.wp !== d.wp) out.push(F("contradiction", "P_DEL_TASK_WP", [d.id, d.wp, t.id, t.wp]));
          const m = t.start && t.end ? [t.start, t.end] : monthsOf(t.months);
          if (m && d.month < m[0]) out.push(F("contradiction", "P_DEL_EARLY", [d.id, d.month, m[0]]));
          else if (m && d.month > m[1] + 3) out.push(F("review", "P_DEL_LATE", [d.id, d.month, m[1]]));
        }
      }
      if (w && (d.month < w.start || d.month > w.end + 1)) out.push(F("contradiction", "P_DEL_WIN", [d.id, d.month, w.id, w.start, w.end]));
    }
    for (const m of p.milestones || []) {
      const ws = wps.filter((w) => (m.wps || []).includes(w.id));
      if (ws.length && !ws.some((w) => m.month >= w.start && m.month <= w.end + 1)) out.push(F("contradiction", "P_MS_WIN", [m.id, m.month, ws.map((w) => `${w.id} M${w.start}-M${w.end}`).join(", ")]));
    }
    // budget shares and effort (actual-cost and lump-sum Horizon and EU grants; Erasmus+ lump sums are split by code)
    if (!(tpl.programme === "erasmus")) {
      const shares = wps.map((w) => +w.share || 0), sum = shares.reduce((t, x) => t + x, 0), tpm = totalPm(p);
      if (sum > 0 && Math.abs(sum - 100) > 1) out.push(F("contradiction", "P_SHARE_SUM", [r1(sum)]));
      if (sum > 0 && tpm > 0) for (const w of wps) {
        const s = (100 * (+w.share || 0)) / sum, e = (100 * wpPm(w)) / tpm;
        if (Math.abs(s - e) > 12 && !w.costNote) out.push(F("review", "P_SHARE_EFFORT", [w.id, Math.round(s), Math.round(e)]));
      }
      const amount = f.amount || null;
      if (!amount && draft.call && draft.call.maxPerProject) out.push(F("missing", "P_AMOUNT", [draft.call.maxPerProject]));
      if (amount && draft.call && draft.call.maxPerProject && amount > draft.call.maxPerProject) out.push(F("contradiction", "P_OVERMAX", [amount, draft.call.maxPerProject]));
      if (amount && tpm > 0) {
        const pc = (p.budget || []).filter((b) => PERSONNEL.test(b.category)).reduce((t, b) => t + b.share, 0);
        if (pc > 0) {
          const per = Math.round((amount * pc) / 100 / tpm);
          const [lo, hi] = PM_COST_BAND;
          if (per > hi || per < lo) out.push(F("review", "P_COST_PM", [amount, r1(tpm), per, `${r1(pc)}% personnel share`, lo, hi], { severity: per > 2 * hi || per < lo / 2 ? "high" : "normal", source: "plan: budget shares and person-months" }));
        } else {
          const per = Math.round(amount / tpm);
          if (per > 2 * PM_COST_BAND[1] || per < PM_COST_BAND[0]) out.push(F("review", "P_COST_PM_ALL", [amount, r1(tpm), per], { severity: "high" }));
        }
      }
    }
  }
  // what the code changed in the AI plan: shares scaled to 100, repeats left out; items that only look alike
  if (p.sharesGiven) out.push(F("review", "P_SHARES_RESCALED", [p.sharesGiven]));
  if ((p.dropped || []).length) out.push(F("review", "P_DUP_DROPPED", [p.dropped.map((x) => (x.kind === "task" ? `${x.id} "${x.title}" (as ${x.as})` : `${x.kind} "${x.name}" (M${x.month})`)).slice(0, 8).join("; ")]));
  for (const w of wps) {
    const ts = w.tasks || [];
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) if (similarTitle(ts[i].title, ts[j].title)) out.push(F("review", "P_SIMILAR", [ts[i].id, ts[j].id, "task"]));
    for (const t of ts) { const pm = t.pm || {}; if (pmSum(pm) > 0 && t.lead && !(pm[t.lead] > 0)) out.push(F("review", "P_LEAD_NO_PM", [t.id, code(t.lead), Object.entries(pm).map(([k, v]) => `${k} ${v}`).join(", ")])); }
  }
  { const ds = p.deliverables || []; for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) if (ds[i].wp === ds[j].wp && similarTitle(ds[i].name, ds[j].name)) out.push(F("review", "P_SIMILAR", [ds[i].id, ds[j].id, "deliverable"])); }
  { const ms = p.milestones || []; for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) if (similarTitle(ms[i].name, ms[j].name)) out.push(F("review", "P_SIMILAR", [ms[i].id, ms[j].id, "milestone"])); }
  // consortium the call needs
  const cs = consortiumState(draft);
  if (cs.minEU && cs.eu < cs.minEU) out.push(F("missing", "P_CONSORTIUM_EU", [cs.minEU, cs.eu], { severity: "high", source: "call conditions" }));
  if (cs.minApplicants && (cs.known < cs.minApplicants || cs.countries < (cs.minCountries || 0))) out.push(F("missing", "P_CONSORTIUM", [cs.minApplicants, cs.minCountries || cs.minApplicants, cs.known, cs.countries], { severity: "high", source: "call conditions" }));
  for (const pt of cs.parts || []) if (pt.known < pt.n || pt.knownCountries < pt.countries) out.push(F("missing", "P_CONSORTIUM_PART", [pt.text, pt.known, pt.knownCountries], { severity: "high", source: (draft.callRules || {}).source || "call conditions" }));
  { const src = (draft.callRules || {}).source || "call conditions", lab = (xs) => xs.map((x) => `${x.code} (${x.country}${x.region ? ", Region " + x.region : ""})`).join(", ");
    if (cs.countGroup === "programme" && cs.minApplicants && (cs.known < cs.minApplicants || cs.countries < (cs.minCountries || 0))) out.push(F("review", "P_CONSORTIUM_GROUP", [], { source: src }));
    if (cs.nonBeneficiaries.length && cs.minApplicants) out.push(F("review", "P_CONSORTIUM_NONBEN", [cs.nonBeneficiaries.join(", ")], { source: src }));
    if (cs.crossRegion.length) out.push(F("contradiction", "P_CONSORTIUM_REGION", [lab(cs.crossRegion)], { severity: "high", source: src }));
    if (cs.offRegion.length) out.push(F("contradiction", "P_CONSORTIUM_OFFREGION", [lab(cs.offRegion), (draft.callRules.regions || []).join(", ")], { severity: "high", source: src }));
    if (cs.notOpen.length) out.push(F("review", "P_CONSORTIUM_THIRD", [lab(cs.notOpen)], { source: src }));
    const cr = draft.callRules || {};
    if (cr.guideMissing) out.push(F("review", "P_GUIDE_NONE", [], { source: "Erasmus+ Programme Guide" }));
    if (cr.guideNoNumbers) out.push(F("review", "P_GUIDE_NONUM", [(cr.guide && cr.guide.source) || "Erasmus+ Programme Guide"], { source: (cr.guide && cr.guide.source) || "Erasmus+ Programme Guide" })); }
  for (const x of ps.filter((y) => y.placeholder)) {
    out.push(F("missing", "P_PLACEHOLDER", [x.code]));
    const c = countryIn(`${x.type || ""} ${x.role || ""}`);
    if (c) out.push(F("review", "P_PH_COUNTRY", [x.code, c]));
  }
  // quantitative targets of the plan
  const seenT = new Map();
  for (const q of p.targets || []) {
    if (q.task && !taskById.has(q.task)) out.push(F("contradiction", "P_TARGET_TASK", [q.id, q.task]));
    if (dur && q.month > dur) out.push(F("contradiction", "P_TARGET_MONTH", [q.id, q.month, dur]));
    const k = nounKey(q.what) + "|" + (q.month || "");
    if (seenT.has(k) && seenT.get(k).n !== q.n) out.push(F("contradiction", "P_TARGET_DUP", [nounKey(q.what), `${seenT.get(k).n} / ${q.n}`]));
    else seenT.set(k, q);
  }
  if (isNew) {
    const soft = /\b(?:software|open[- ]source|code|module|tool|library|platform|repositor|algorithm)/i;
    const releases = [...(p.targets || []).map((q) => q.what), ...(p.deliverables || []).map((d) => d.name + " " + d.description)].some((t) => soft.test(t));
    if (releases && !p.licence) out.push(F("missing", "P_LICENCE", []));
    if (releases && !p.hosting) out.push(F("missing", "P_HOSTING", []));
  }
  // one finding per message
  const seen = new Set();
  return sortFindings(out.filter((x) => { const k = x.rule + "|" + (x.args || []).join("|"); if (seen.has(k)) return false; seen.add(k); return true; }));
}

// ---------- requirement traceability ----------
const SECTION_OF_KIND = { outcome: ["s21", "s23"], scope: ["s12a"], initiative: ["s12a", "s22"], condition: ["s12a"] };
export function traceMatrix(draft, units = []) {
  const p = draft.plan || {}, ps = draft.participants || [];
  const tasks = allTasks(p), byId = new Map(tasks.map((t) => [t.id, t]));
  const name = (c) => { const x = ps.find((y) => y.code === c); return x ? x.name : c; };
  const keys = new Set(units.map((u) => u.key));
  return (draft.requirements || []).map((r) => {
    const ts = ((p.cov || {})[r.id] || []).filter((c) => byId.has(c));
    const wps = uniq(ts.map((t) => byId.get(t).wp));
    const outputs = [...(p.deliverables || []).filter((d) => ts.includes(d.task)).map((d) => d.id), ...(p.targets || []).filter((q) => ts.includes(q.task)).map((q) => `${q.n} ${q.what}`)];
    const secs = [...(SECTION_OF_KIND[r.kind] || []).filter((k) => !keys.size || keys.has(k)), ...wps.map((w) => "wp_" + w).filter((k) => !keys.size || keys.has(k))];
    return { id: r.id, kind: r.kind, label: r.label, text: r.text, wps, tasks: ts, partners: uniq(ts.map((t) => name(byId.get(t).lead))), outputs, sections: secs, covered: ts.length > 0 };
  });
}

// ---------- section checks ----------
const COUNTRIES = ["Albania", "Armenia", "Austria", "Belgium", "Bosnia and Herzegovina", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Czech Republic", "Denmark", "Estonia", "Faroe Islands", "Finland", "France", "Georgia", "Germany", "Greece", "Hungary", "Iceland", "Ireland", "Israel", "Italy", "Kosovo", "Latvia", "Liechtenstein", "Lithuania", "Luxembourg", "Malta", "Moldova", "Montenegro", "Netherlands", "North Macedonia", "Norway", "Poland", "Portugal", "Romania", "Serbia", "Slovakia", "Slovenia", "Spain", "Sweden", "Switzerland", "Tunisia", "Türkiye", "Turkey", "Ukraine", "United Kingdom", "Morocco", "Egypt", "Canada", "Japan", "New Zealand", "Korea", "United States",
  "Austrija", "Belgija", "Bugarska", "Hrvatska", "Kipar", "Češka", "Danska", "Estonija", "Finska", "Francuska", "Nemačka", "Grčka", "Mađarska", "Irska", "Italija", "Letonija", "Litvanija", "Luksemburg", "Holandija", "Poljska", "Portugalija", "Rumunija", "Slovačka", "Slovenija", "Španija", "Švedska", "Srbija", "Crna Gora", "Severna Makedonija", "Bosna i Hercegovina", "Albanija", "Norveška", "Švajcarska", "Turska", "Ukrajina", "Island", "Grčka", "Ujedinjeno Kraljevstvo"];
const COUNTRY_RE = new RegExp("\\b(" + COUNTRIES.map((c) => c.replace(/ /g, "\\s+")).join("|") + ")\\b");
export const countryIn = (t) => { const m = String(t || "").match(COUNTRY_RE); return m ? m[1].replace(/\s+/g, " ") : null; };
const sameCountry = (a, b) => { const n = (s) => String(s || "").toLowerCase().replace(/czech republic/, "czechia").replace(/turkey/, "türkiye").trim(); return n(a) === n(b) || n(a).startsWith(n(b)) || n(b).startsWith(n(a)); };
const KINDS = {
  university: /\buniversit|\bfacult|\bacadem|\bfakultet|\buniverzitet/i,
  research: /\bresearch (?:institute|institution|centre|center|organisation|organization)|\bRTO\b|\binstitut/i,
  operator: /\bgrid operator|\bsystem operator|\bTSO\b|\bDSO\b|\butilit(?:y|ies)\b|\boperator\b/i,
  company: /\bcompan(?:y|ies)\b|\bSMEs?\b|\benterprise\b|\bindustr|\bfirm\b|\bpreduze/i,
  ngo: /\bNGOs?\b|\bassociation\b|\bnon-profit|\bcivil society|\bfoundation\b|\budruženj|\bfondacij/i,
  public: /\bpublic (?:authority|body)|\bministr|\bmunicipal|\bagency\b|\bopštin|\bministarstv/i,
};
const kindsOf = (t) => Object.keys(KINDS).filter((k) => KINDS[k].test(String(t || "")));
const KIND_WORDS = { university: "a university", research: "a research organisation", operator: "a grid or system operator", company: "a company", ngo: "a non-profit organisation", public: "a public body" };
const LICENCES = [["GPL", /\b(?:GNU\s+)?(?:GPL|General Public Licen[cs]e)(?:[- ]?v?\s?([23](?:\.0)?))?\b(?!-compatible)/i, "copyleft"], ["LGPL", /\bLGPL/i, "copyleft"], ["AGPL", /\bAGPL/i, "copyleft"], ["EUPL", /\bEUPL|European Union Public Licen[cs]e/i, "copyleft"], ["MPL", /\bMPL\b|Mozilla Public Licen[cs]e/i, "copyleft"],
  ["MIT", /\bMIT (?:licen[cs]e|-licensed)\b|\bunder (?:the )?MIT\b/i, "permissive"], ["Apache-2.0", /\bApache(?:[- ]2(?:\.0)?)?(?: licen[cs]e)?\b/i, "permissive"], ["BSD", /\bBSD(?:-[23]-Clause)?\b/i, "permissive"]];
const DATA_LIC = /\bCC[- ]BY(?:[- ](?:SA|NC|ND))*(?:[- ]4\.0)?\b|\bCC0\b|Creative Commons/i;
const HOSTS = [["GitHub", /\bGitHub\b/i], ["GitLab", /\bGitLab\b/i], ["code.europa.eu", /\bcode\.europa\.eu\b/i], ["Bitbucket", /\bBitbucket\b/i], ["SourceForge", /\bSourceForge\b/i]];
const COUNT_NOUNS = ["module", "repositor", "dataset", "platform", "workshop", "webinar", "member", "paper", "publication", "pilot", "hackathon", "hub", "showcase", "blueprint", "tool", "use case", "living lab", "demonstrator", "training", "summer school", "conference", "policy brief", "guideline", "newsletter", "challenge", "event"];
const nounKey = (t) => { const s = String(t || "").toLowerCase(); for (const n of COUNT_NOUNS) if (s.includes(n)) return n; return s.split(/\s+/).slice(-1)[0] || s; };
const QUAL = /\b(?:first|initial|remaining|additional|further|at least|up to|per|each|another|other|of the|out of|more than|over|about|around|minimum of|maximum of|every|last|next|second|third|subsequent|planned for|included in|one of|two of|three of)\s*$/i;
const CLAIM = /%|\bper ?cent\b|\bCO₂|\bCO2\b|\bMt\b|\btonnes?\b|\bkWh|\bMWh|\bGWh|\bTWh|\bEUR\b|€|\bdownloads?\b|\busers?\b|\battendees\b|\bparticipants\b|\binteractions\b|\borgani[sz]ations\b|\binstitutions\b|\bcompanies\b|\boperators\b|\bbodies\b|\bmembers\b|\bvisitors\b|\bsubscribers\b|\bfollowers\b|\bcitations\b|\bR&D (?:sites|centres)|\bsites\b|\bclusters\b|\bFTE\b|\bbaseline\b|\breduc|\bincreas|\bimprov|\bsaving|\bgrowth\b|\bfaster\b|\baccuracy\b|\bstakeholders\b|\bpeople\b|\bresearchers\b|\bstudents\b|\bcitizens\b|\bpilot studies\b|\bstudies\b|\bpersons?\b|\bkLOC\b|\blines of code\b|\btests\b|\bpages?\b|\bspeakers\b|\bexperts\b|\binterviews\b|\bTB\b|\bGB\b/i;
const FACT = /\bbaseline\b|\brecorded\b|\balready\b|\bachieved\b|\bhas (?:reached|delivered|attracted|trained|served)|\bhave (?:reached|delivered|attracted|trained|served)|\bexisting\b|\bcurrently (?:has|counts|serves)|\bpreliminary benchmark|\bmeasured\b|\bin the past\b|\bpreviously\b/i;
const RES = /\b(?:HPC|high-performance computing|laborator(?:y|ies)|test ?beds?|R&D (?:centres?|centers?|sites?)|data cent(?:re|er)s?|supercomput\w*|computing clusters?|clusters?|pilot sites?|facilit(?:y|ies)|research infrastructures?|cloud (?:platform|environment|infrastructure)|FTE|staff members|team of (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)|employees)\b/i;
const PREV = /\b(?:previous|earlier|past|former|ongoing|existing)\b[^.]{0,40}\bprojects?\b|\bprojects?\b[^.]{0,10}\((?:[A-Z][\w-]+)/i;
const EXT = /\b(?:portal|repository|network|observatory|registry|catalogue|catalog|hub|community|platform)\b/i;
const KNOWN_EXT = /^(?:European Network of Transmission System Operators(?: for Electricity)?(?: \(ENTSO-E\))?|European Open Science Cloud(?: \(EOSC\))?|GitHub|GitLab|Zenodo|OpenAIRE|EOSC|European Open Science Cloud|Software Heritage|CORDIS|Funding|Tenders|Portal|LinkedIn|ResearchGate|ORCID|ENTSO-E|EU DSO Entity|Horizon Europe|Horizon|Europe|European Commission|Commission|European Union|Union|European|EU|BRIDGE|Twitter|X|YouTube|Mastodon|Bluesky|Slack|Zoom|Teams)$/i;
const CAPS = /\b(?:[A-Z][a-z]+(?:[- ](?:[A-Z][a-z]+|[A-Z]{2,}[\w-]*))+|[A-Z]{2,}[\w-]*|[A-Z][a-z]{3,})\b/g;
const COMMON_CAPS = new Set("The This These Those That There Their Each Every With From Into Data Open Science Work Package Task Tasks Deliverable Deliverables Milestone Milestones Project Partner Partners Participant Participants Section Table Figure Month Months Year Years Phase Community Practice Platform Repository Repositories Network Networks Workshop Workshops Webinar Webinars Module Modules Tool Tools Lead Coordinator Consortium Objective Objectives Impact Impacts Outcome Outcomes Results Result Dissemination Exploitation Communication Management Plan Report Charter Software Grid Grids Energy European Europe Union Member States Horizon Call Topic Scope Expected Specific Needs Target Groups Measures Summary Capacity Quality Implementation Excellence Methodology Coordination Support Action Actions Research Innovation Industry Policy Makers Operators Researchers Stakeholders Gender Ethics Security Risk Risks Mitigation Annual Quarterly Monthly First Second Third Final Initial Through During After Before Within Over Under Based Using Together However Moreover Furthermore Additionally Finally Also Both Other Such Where When While Which Whose Will Would Should Could Must Shall May Might January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday Digital Twin Twins Artificial Intelligence Machine Learning Living Labs Hubs Hub Innovation Ecosystem Showcase Showcases Blueprint Blueprints Simulation Forecasting Observation Asset Decision Making Standards Standardisation Standardization Industrialisation Industrialization Cooperation Collaboration Coordination Training Interoperability Framework Licence License Public Private Equipment Consumables Meetings Outputs Personnel Resources Justification Activities Activity Description Objective Deliverables Required Allocate Conduct Produce Organise Organize Develop Implement Ensure Provide Use Deploy Set Run Prepare Invite Design Collect Analyse Analyze Compile Draft Circulate Populate Monitor Specify Launch Recruitment Testing Feedback Issue Final Validation Architecture Prototype Documentation Requirements Upload Versioning Access Compliance Integration Module Development Cross Coordination Reporting Senior Junior Cloud Synthetic Expected Estimated Budget Total Personnel Regular Potential Mitigation Description Work".split(" "));
const lev = (a, b) => { a = a.toLowerCase(); b = b.toLowerCase(); const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TBC_NEAR = /\((?:to be confirmed|potrebno potvrditi|partner to be confirmed)\)/i;

// The texts the sections may draw facts and numbers from: the plan, the profile (as the model saw it), the
// applicant's facts and the call.
function sourceText(draft) {
  const f = draft.facts || {};
  return [JSON.stringify(draft.plan || {}), JSON.stringify(draft.participants || []), (draft.sources && draft.sources.profile) || "", f.team || "", f.track || "", f.extra || "",
    (f.partners || []).map((x) => [x.name, x.country, x.type, x.role].join(" ")).join("\n"), draft.callText ? draft.callText.head + "\n" + draft.callText.x : "",
    (draft.requirements || []).map((r) => r.text).join("\n"), (draft.call && draft.call.title) || "", f.amount ? String(f.amount) : ""].join("\n");
}

// units: unitsOf(template, plan, lang). Returns findings with where = unit key and title = the unit's heading.
const IMPORTANT = /%|\bper ?cent\b|\bCO₂|\bCO2\b|\bMt\b|\btonnes?\b|\b[kMGT]Wh\b|\bEUR\b|€|\bdownloads?\b|\busers?\b|\battendees\b|\binteractions\b|\borgani[sz]ations\b|\binstitutions\b|\bcompanies\b|\bbodies\b|\bvisitors\b|\bsubscribers\b|\bfollowers\b|\bcitations\b|\bFTE\b|\bbaseline\b|\breduc|\bincreas|\bimprov|\bsaving|\bgrowth\b|\bfaster\b|\baccuracy\b|\bpilot studies\b|\bstakeholders\b|\bmembers\b|\boperators\b/i;
const STANDARD_BEFORE = /\b(?:IEC|ISO|EN|IEEE|CEN|CENELEC|ETSI|RFC|ITU|Regulation|Directive|Article|Art\.|No\.|Decision|COM|SWD|TSC|IS)\s*\(?[A-Z]{0,3}\)?\s*$/;
const UNIT_AFTER = /^\s*(?:%|per ?cent|Mt|t\b|tonnes?|[kMGT]Wh|EUR|€|million|bn)/i;
const LEAD_VERB = /\b(?:lead(?:s|er)?(?: of)?|will lead|is the lead(?:er)?(?: of| for)?|coordinates?|is responsible for)\b/i;
const FINAL_RE = /\b(?:final|closing|end-of-project|end of the project|lessons learned|consolidat\w*)\b/gi;
// The words naming a deliverable just before or inside its code's brackets, when they end in a deliverable noun
// ("mid-term project report", "governance structures report"); verbs and connecting words before them are cut.
const DEL_NOUN = /(?:report|plan|package|materials?|agreements?|website|platform|event|conference|strategy|toolkit|guide|guidelines|study|review|assessment|brief|charter|roadmap|dataset|module|software|demonstrator|kit|manual|curriculum|video|campaign|newsletter|recommendations|analysis|map|catalogue|handbook|statement|policy)$/i;
const CUT = new Set("the a an in with by through and of to for from on is are will be was were as at its their our this that these those which who reported presented documented described produced delivered submitted prepared see under via including includes".split(" "));
function delPhrase(s) {
  const ws = String(s || "").trim().split(/\s+/);
  const out = [];
  for (let i = ws.length - 1; i >= 0 && out.length < 6; i--) { const w = ws[i].replace(/[^\w&'-]/g, ""); if (!w || CUT.has(w.toLowerCase())) break; out.unshift(w); }
  const ph = out.join(" ");
  return ph && DEL_NOUN.test(ph) && out.length >= 2 ? ph : null;
}
const GENERIC_DEL = new Set(["report", "plan", "deliverable", "document", "package", "project", "d"]);
const QUAL_DEL = new Set("final first initial interim draft updat update comprehensive detailed full complete short overall consolidated".split(" "));
const SMALL = new Set("a an and the of for to in on at by with from".split(" "));
const delWords = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w && !SMALL.has(w)).map((w) => (w.length > 4 ? w.replace(/(ies|es|s)$/, "") : w));
function namesDeliverable(phrase, name, strong = false) {
  const a = delWords(phrase).filter((w) => !GENERIC_DEL.has(w)), b = delWords(name).filter((w) => !GENERIC_DEL.has(w));
  const initials = delWords(name).map((w) => w[0]).join("");
  if (delWords(phrase).length === 1 && delWords(phrase)[0] === initials) return true;
  if (!a.length) return !strong;
  const both = a.filter((w) => b.includes(w)).length;
  // "the final sustainability plan" names the "Sustainability plan": qualifiers aside, every word is in the name
  const glued = (t) => delWords(t).join("").replace(/s$/, "");
  if (glued(phrase) && glued(phrase) === glued(name)) return true;   // "knowledgesharing platform": a lost hyphen
  const named = a.filter((w) => !QUAL_DEL.has(w));
  if (named.length && named.every((w) => b.includes(w))) return true;
  // "Quality Management Plan" is not the "Data Management Plan": two named words need two in common
  return both >= Math.min(2, a.length) || (!strong && a.length === 1 && both > 0);
}
// A person's name: two capitalised words (Latin letters, with diacritics) that are not role or project words, said to
// hold a role or to work for a participant.
const NM = "[A-ZČĆŠŽĐÁÉÍÓÚÄÖÜ][a-zčćšžđáéíóúäöüß]+(?:-[A-Z][a-z]+)?";
const ROLE_WORDS = "(?:[A-Z][a-z]+[ -](?:and |& )?){0,4}(?:Manager|Coordinator|Officer|Director|Leader|Lead|Expert|Advisor|Adviser|Chair|Secretary|Head)";
const PERSON_RES = [
  new RegExp(`\\b(${NM} ${NM})\\s+(?:as|is|will act as|will be|serves as)\\s+(?:the |our |a |an )?${ROLE_WORDS}\\b`, "g"),
  new RegExp(`\\b${ROLE_WORDS}\\s*(?:[:–-]|,|is|will be)\\s*(${NM} ${NM})\\b`, "g"),
  new RegExp(`\\b(${NM} ${NM})\\s*\\(P\\d{1,2}\\)`, "g"),
];
const NOT_NAME = new Set("Project Programme Quality Risk Data Work Package Task Steering Management Team Board Committee Assurance Financial Technical Scientific Communication Dissemination Senior Junior Lead Partner Partners Coordinator Manager Officer General Assembly Advisory Executive Youth Club Department Projects Local National European Union The This Each All Our Their Its Mid Final Annual Monthly".split(" "));
const LUMP_COST = /\bcontingency (?:line|reserve|budget|fund)\b|\bactual costs?\b|\bcost[- ]type table\b|\b(?:quarterly|monthly|interim|external)\s+(?:external\s+)?financial (?:reports?|statements?)\b|\bfinancial statements\b|\baudit(?:ed|s)?\s+(?:quarterly|of (?:the )?(?:costs|expenditure))\b/i;
// Meetings: which body, and how often ("the Steering Committee meets quarterly", "monthly coordination meetings")
const MEET_BODY = [["steering", /\bsteering[- ](?:committee|board|group)\b/i], ["assembly", /\bgeneral assembly\b/i], ["pmt", /\bproject management (?:team|board|committee)\b|\bPMT\b/],
  ["consortium", /\bconsortium meetings?\b/i], ["coordination", /\bcoordination (?:team|meetings?|committee)\b/i]];
const MEET_NAME = { steering: "steering committee", assembly: "general assembly", pmt: "project management team", consortium: "consortium meetings", coordination: "coordination meetings" };
const FREQ = [["weekly", /(?<!bi-?)\bweekly\b|\bevery week\b/i], ["every two weeks", /\bbi-?weekly\b|\bfortnightly\b|\bevery (?:two|2) weeks\b/i], ["every two months", /\bbi-?monthly\b|\bevery (?:two|2) months\b/i],
  ["monthly", /(?<!bi-?)\bmonthly\b|\bevery month\b|\bonce a month\b/i], ["quarterly", /\bquarterly\b|\bevery (?:three|3) months\b/i], ["twice a year", /\bsemi-?annual(?:ly)?\b|\btwice a year\b|\bevery (?:six|6) months\b/i],
  ["yearly", /\bannual(?:ly)?\b|\byearly\b|\bonce a year\b/i]];
const meetingBody = (sx) => { const hits = MEET_BODY.filter(([, re]) => re.test(sx)); return hits.length === 1 && /\bmeet\w*\b/i.test(sx) ? hits[0][0] : null; };
const meetingFreq = (sx) => { const hits = FREQ.filter(([, re]) => re.test(sx)); return hits.length === 1 ? hits[0][0] : null; };
// Names next to a role; and names given a participant code ("Ana Petrović (P1)"), with that code.
export function personNames(sx) {
  const out = new Map();
  PERSON_RES.forEach((re, i) => { for (const m of sx.matchAll(re)) { const nm = m[1]; if (nm.split(" ").some((w) => NOT_NAME.has(w))) continue; if (!out.has(nm) || i < 2) out.set(nm, i < 2 ? null : (sx.slice(m.index).match(/\(P(\d{1,2})\)/) || [])[1] ? "P" + sx.slice(m.index).match(/\(P(\d{1,2})\)/)[1] : null); } });
  return [...out].map(([name, code]) => ({ name, code }));
}
const ROLE_NEAR = /\b(?:manager|coordinator|officer|director|leader|leads?|expert|advisor|adviser|chair|secretary|head|composed of|members?|representatives?|staff|team)\b/i;
const wordsOf = (t) => String(t || "").toLowerCase().split(/[^a-zčćšžđáéíóúäöüß]+/).filter((w) => w.length > 2);
export function checkSections(draft, units) {
  const out = [], p = draft.plan || {}, ps = (draft.participants || []).map((x) => (isPlaceholder(x) ? { ...x, placeholder: true } : x)), S = draft.sections || {};
  const dur = p.durationMonths || 0, wps = p.workPackages || [], tasks = allTasks(p);
  const wpIds = new Set(wps.map((w) => w.id)), tIds = new Set(tasks.map((t) => t.id)), dById = new Map((p.deliverables || []).map((d) => [d.id, d])), msById = new Map((p.milestones || []).map((m) => [m.id, m]));
  const src = sourceText(draft), srcNums = numbersIn(src), srcLow = src.toLowerCase();
  for (const n of [dur, ...wps.flatMap((w) => [w.start, w.end, wpPm(w)])]) if (n) srcNums.add(n);
  srcNums.add(r1(totalPm(p)));
  // each participant's effort in total, per work package and per task is the plan's too
  for (const x of draft.participants || []) srcNums.add(r1(wps.reduce((t, w) => t + ((w.pm || {})[x.code] || 0), 0)));
  for (const w of wps) { for (const v of Object.values(w.pm || {})) srcNums.add(r1(v)); for (const t of w.tasks || []) { for (const v of Object.values(t.pm || {})) srcNums.add(r1(v)); srcNums.add(r1(pmSum(t.pm))); } }
  // percentages: only those written as percentages in the sources (a budget share is a percentage only next to "budget")
  const srcPct = new Set([...String(src).matchAll(/(\d+(?:[.,]\d+)?)\s?(?:%|per ?cent)/gi)].map((m) => parseNum(m[1])));
  const sharePct = new Set(wps.map((w) => Math.round(+w.share || 0)).concat((p.budget || []).map((b) => Math.round(b.share))));
  // numbers of the profile and the facts only (resources and earlier work are traced to these, not to the plan)
  const f0 = draft.facts || {};
  const ownNums = numbersIn([(draft.sources && draft.sources.profile) || "", f0.team || "", f0.track || "", f0.extra || ""].join("\n"));
  const ownLow = [(draft.sources && draft.sources.profile) || "", f0.team || "", f0.track || "", f0.extra || "", (f0.partners || []).map((x) => [x.name, x.type, x.role].join(" ")).join(" ")].join("\n").toLowerCase();
  const tpm = totalPm(p), shareSum = wps.reduce((t, w) => t + (+w.share || 0), 0);
  const pPm = (c) => wps.reduce((t, w) => t + ((w.pm || {})[c] || 0), 0);
  // participant references: code, full name, distinctive first word of the name
  const refs = [];
  for (const x of ps) {
    refs.push({ x, re: new RegExp("\\b" + esc(x.code) + "\\b") });
    if (!x.placeholder && x.name && x.name.length >= 3) {
      refs.push({ x, re: new RegExp("\\b" + esc(x.name) + "\\b", "i") });
      const first = x.name.split(/\s+/)[0];
      if (first.length >= 4 && first !== x.name && !COMMON_CAPS.has(first)) refs.push({ x, re: new RegExp("\\b" + esc(first) + "\\b") });
    }
  }
  const refsIn = (s) => uniq(refs.filter((r) => r.re.test(s)).map((r) => r.x));
  const leadOf = (w) => (wps.find((x) => x.id === w) || {}).lead;
  const pname = (c) => `${c} ${(ps.find((y) => y.code === c) || {}).name || ""}`.trim();
  const counts = new Map();   // noun -> [{ n, unit, quote }]
  const licences = new Map(), hosts = new Map(), abbr = new Map(), full = new Map();
  const push = (cat, rule, args, u, quote, o = {}) => out.push({ cat, rule, args, where: u.key, title: u.title2, quote: clip(quote, 260), expected: o.expected || "", source: o.source || "plan", severity: o.severity || "normal", fix: false });
  const countIn = (sx, u, wpOnly = false) => {
    for (const m of sx.matchAll(/(?<![\w.])(\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|fifty)\s+((?:(?:new|open[- ]source|software|additional|independent|in-person|online|external|existing|peer[- ]reviewed|innovation|EU|European|national|regional|international|thematic|technical|scientific|annual|public|open|integrated|interoperable|reusable|data|policy|use)\s+){0,3})(modules?|repositor(?:y|ies)|datasets?|platforms?|workshops?|webinars?|members?|papers?|publications?|pilots?|hackathons?|hubs?|showcases?|blueprints?|tools?|use cases?|living labs?|demonstrators?|summer schools?|conferences?|policy briefs?|guidelines?|challenges?|work packages?|deliverables?|milestones?|partners?|participants?|beneficiaries)\b/gi)) {
      const n = parseNum(m[1]); if (n === null) continue;
      const noun = m[3].toLowerCase();
      const pre = sx.slice(Math.max(0, m.index - 30), m.index);
      if (QUAL.test(pre) || /\b(?:first|initial|remaining|additional|further)\b/i.test(m[2])) continue;
      if (wpOnly) { if (!/^(?:work packages?|deliverables?|milestones?|partners?|participants?|beneficiaries)/.test(noun)) { const key = nounKey(noun); if (!counts.has(key)) counts.set(key, []); counts.get(key).push({ n, u, sx, noun }); } continue; }
      if (/^work packages?/.test(noun)) { if (n !== wps.length) push("contradiction", "S_COUNT_PLAN", [n, noun, wps.length], u, sx, { expected: String(wps.length) }); continue; }
      // in a work package's own part a count is that work package's ("2 deliverables (D1.1, D1.2)")
      const ownWp = u && u.ref && wps.some((w) => w.id === u.ref) ? u.ref : null;
      if (/^deliverables?/.test(noun)) { const all = (p.deliverables || []).length, own = ownWp ? (p.deliverables || []).filter((d) => d.wp === ownWp).length : null; if (n !== all && n !== own && !/\bWP\d/.test(sx)) push("review", "S_COUNT_PLAN", [n, noun, own ?? all], u, sx); continue; }
      if (/^milestones?/.test(noun)) { const all = (p.milestones || []).length, own = ownWp ? (p.milestones || []).filter((m) => (m.wps || []).includes(ownWp)).length : null; if (n !== all && n !== own) push("review", "S_COUNT_PLAN", [n, noun, own ?? all], u, sx); continue; }
      if (/^(?:partners?|participants?|beneficiaries)/.test(noun)) { if (/\bconsortium\b|\bpartners? (?:from|in)\b|\bbrings together\b/i.test(sx) && n !== ps.length && n < 20) push("contradiction", "S_COUNT_PLAN", [n, noun, ps.length], u, sx, { expected: String(ps.length) }); continue; }
      const key = nounKey(noun);
      if (!counts.has(key)) counts.set(key, []);
      counts.get(key).push({ n, u, sx, noun, month: (sx.slice(m.index).match(/\b(?:by|in|at|until)\s+(?:M|month\s)(\d{1,3})\b/i) || [])[1] });
    }
  };
  // the plan's own texts count too: a milestone that verifies "5 datasets" against an objective of 2 datasets
  { const pu = { key: "plan", title2: "Plan" };
    for (const t of [...(p.objectives || []).map((o) => o.text + " " + o.target), ...wps.flatMap((w) => w.objectives || []), ...(p.deliverables || []).map((d) => d.name + ". " + d.description), ...(p.milestones || []).map((m) => m.name + ". " + m.verification)]) countIn(t, pu, true); }
  const meetings = [];
  const lumpSum = !!((draft.callRules || {}).lumpSum || (draft.facts || {}).lumpSumFunding);
  const cid = String((draft.call || {}).id || ""), central = /^ERASMUS-/.test(cid) && !/^ERASMUS-NA-/.test(cid);
  for (const u0 of units) {
    const s = S[u0.key];
    const text = s ? (s.text || Object.values(s.answers || {}).join("\n")) : "";
    if (!text) continue;
    const u = { ...u0, title2: s.title || u0.title };
    const thisWp = u.ref && wpIds.has(u.ref) ? u.ref : null;
    const sents = sentencesOf(text.replace(/^\s*(?:###|-)\s+/gm, ""));
    // EU Member States: a non-EU country (an eligible associated country such as Serbia) counted as an EU country
    for (const sx of sents) { const c = euMisclassified(sx); if (c) push("contradiction", "S_EU_MS", [c], u, sx, { source: "EU membership" }); }
    // lump-sum grants pay for completed work packages, not costs: cost reporting promised in the text is to be checked
    if (lumpSum) for (const sx of sents) { const m = sx.match(LUMP_COST); if (m && !/\b(?:no|not|instead of|rather than|without)\b[^.;]{0,25}$/i.test(sx.slice(0, m.index))) push("review", "S_LUMPSUM", [m[0]], u, sx, { source: "call: lump sum" }); }
    // a centrally managed Erasmus+ action (EACEA) has no National Agency in its reporting
    if (central) for (const sx of sents) if (/\b(?:submit\w*|report\w*|sent|send|deliver\w*|approv\w*|contract\w*|grant agreement)\b[^.;]{0,70}\bNational Agenc|\bNational Agenc\w*\b[^.;]{0,40}\b(?:approv\w*|contract\w*|grant|monitor\w*)/i.test(sx)) push("review", "S_AGENCY", [], u, sx, { source: "call: managed by EACEA" });
    // how often the same body meets
    for (const sx of sents) {
      const b = meetingBody(sx), f = b && meetingFreq(sx);
      if (b && f) meetings.push({ b, f, u, sx });
    }
    // "key milestones at months 6, 8, 12, 15, 20 and 24": the months of the plan's milestones
    for (const sx of sents) for (const m of sx.matchAll(/\bmilestones?\b[^.;]{0,25}?\b(?:at|in|on|due in)\s+(?:months?\s+|M)((?:M?\d{1,3}(?:\s*,\s*|\s+and\s+|\s*&\s*))+M?\d{1,3})\b/gi)) {
      const said = uniq((m[1].match(/\d{1,3}/g) || []).map(Number)), plan = uniq((p.milestones || []).map((y) => +y.month).filter(Boolean));
      if (said.length < 2 || !plan.length) continue;
      const extra = said.filter((n) => !plan.includes(n)), missing = plan.filter((n) => !said.includes(n));
      if (extra.length) push("contradiction", "S_MS_LIST", [said.map((n) => "M" + n).join(", "), plan.sort((a, b) => a - b).map((n) => "M" + n).join(", ")], u, sx, { expected: plan.map((n) => "M" + n).join(", ") });
      else if (missing.length) push("review", "S_MS_LIST", [said.map((n) => "M" + n).join(", "), plan.sort((a, b) => a - b).map((n) => "M" + n).join(", ")], u, sx);
    }
    // people: a first and last name next to a role or a participant code that no source names ("Ana Petrović as the
    // Project Manager", "T1.1: Ana Petrović (P1)")
    for (const sx of sents) for (const { name: nm, code } of personNames(sx)) {
      if (srcLow.includes(nm.toLowerCase()) || ps.some((x) => (x.name || "").includes(nm))) continue;
      const x = code && ps.find((y) => y.code === code);
      if (x && !x.placeholder && wordsOf(x.name).some((w) => wordsOf(nm).includes(w))) {
        // "Mensa Srbija (P1)" where the participant list has "Mensa Srbije": another spelling of the participant's name
        if (!(x.name || "").includes(nm)) push("review", "S_PART_NAME", [code, nm, x.name], u, sx, { expected: x.name, source: "participant list" });
        continue;
      }
      if (code && !ROLE_NEAR.test(sx)) continue;
      push("unsupported", "S_PERSON", [nm], u, sx, { expected: "(to be confirmed)", source: "profile, facts" });
    }
    // participants: share of the budget, person-months in total and per work package, sums of staff lists
    for (const sx of sents) {
      const who = refsIn(sx);
      if (who.length !== 1 || !tpm) continue;
      const x = who[0], own = pPm(x.code), effort = Math.round((100 * own) / tpm);
      // its share of the budget, where the work packages have shares: each package's share split by effort within it
      const budgetShare = shareSum > 0 ? Math.round(wps.reduce((t, w) => { const all = wpPm(w); return t + (all ? ((+w.share || 0) * (((w.pm || {})[x.code] || 0) / all)) : 0); }, 0) * 100 / shareSum) : null;
      const at = sx.search(refs.find((r) => r.x === x && r.re.test(sx)).re);
      for (const m of sx.matchAll(/(\d+(?:[.,]\d+)?)\s?(?:%|per ?cent)\s+of\s+the\s+(?:total\s+|overall\s+)?budget/gi)) {
        if (m.index < at) continue;
        const between = sx.slice(at, m.index);
        if (/\bWP\d|\bwork package\b|\bT\d+\.\d/i.test(between)) continue;
        const v = parseNum(m[1]); if (v === null || Math.abs(v - effort) <= 2 || (budgetShare !== null && Math.abs(v - budgetShare) <= 2)) continue;
        const w = shareSum > 0 ? wps.find((y) => Math.round((100 * (+y.share || 0)) / shareSum) === Math.round(v)) : null;
        if (w) push("contradiction", "S_PART_SHARE_WP", [x.code, v, w.id, effort], u, sx, { expected: `${effort}% of the effort` });
        else push("review", "S_PART_SHARE", [x.code, v, effort], u, sx);
      }
      for (const m of sx.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:PM|person[- ]?months?)?\s+(?:in|for|on)\s+(WP\d{1,2})\b/gi)) {
        if (m.index < at || !/PM|person[- ]?month/i.test(sx)) continue;
        if (/\bT\d+\.\d/.test(sx.slice(Math.max(at, m.index - 25), m.index))) continue;
        const w = wps.find((y) => y.id === m[2].toUpperCase()); if (!w) continue;
        const v = parseNum(m[1]), plan = (w.pm || {})[x.code] || 0;
        if (v !== null && Math.abs(v - plan) > 0.5) push("contradiction", "S_PART_PM", [x.code, v, " in " + w.id, r1(plan)], u, sx, { expected: String(r1(plan)) });
      }
      for (const m of sx.matchAll(/\b(?:contributes?|supplies|provides|brings|allocates?|has|totals?|with)\s+(?:a\s+total\s+of\s+)?(\d+(?:[.,]\d+)?)\s*(?:PM\b|person[- ]?months?)(?!\s+(?:in|for|on)\s+(?:WP|T\d|task))/gi)) {
        // a participant's total: not in a work package's own part, not in a sentence about a work package or task
        if (m.index < at || thisWp || /\bWP\d|\bT\d+\.\d|\bwork package\b|\btask\b/i.test(sx.slice(0, m.index))) continue;
        const v = parseNum(m[1]);
        if (v !== null && Math.abs(v - own) > 0.5) push("contradiction", "S_PART_PM", [x.code, v, "", r1(own)], u, sx, { expected: String(r1(own)) });
      }
    }
    { // staff lists: "(P1 name, 12 person-months; P2, 4 person-months)" summed per participant within this part
      const per = new Map();
      for (const r of refs) for (const m of text.matchAll(new RegExp(r.re.source + "\\)?\\s*,\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:PM\\b|person[- ]?months?)", r.re.flags.includes("i") ? "gi" : "g"))) {
        const k = r.x.code, list = per.get(k) || new Map(); list.set(m.index + m[0].length, parseNum(m[m.length - 1])); per.set(k, list);
      }
      for (const [k, list] of per) {
        if (list.size < 2) continue;
        const sum = r1([...list.values()].reduce((t, v) => t + (v || 0), 0)), plan = r1(pPm(k));
        if (plan && Math.abs(sum - plan) > 0.5) push("review", "S_PART_PM_SUM", [k, sum, plan], u, text.slice(0, 200));
      }
    }
    // "all tasks are led by the coordinator" against the plan's leads
    for (const sx of sents) {
      const m = sx.match(/\ball(?:\s+the)?\s+(tasks|work packages)\s+(?:are|will be)\s+led\s+by\b/i) || sx.match(/\bleads?\s+all(?:\s+the)?\s+(tasks|work packages)\b/i);
      if (!m) continue;
      const who = refsIn(sx.slice(m.index)).concat(/\bcoordinator\b/i.test(sx) ? ps.filter((y) => y.role === "coordinator" || y.applicant) : []);
      const x = who[0]; if (!x) continue;
      const items = /work/i.test(m[1]) ? wps : tasks, others = items.filter((y) => y.lead && y.lead !== x.code);
      if (others.length) push("contradiction", "S_ALL_LEAD", [pname(x.code), m[1].toLowerCase(), others.map((y) => y.id).slice(0, 6).join(", ")], u, sx);
    }
    // deliverables named as another deliverable ("mid-term report (D3.3)" where D3.3 is the workshop package)
    for (const m of text.matchAll(/([A-Za-z][A-Za-z&' -]{2,70}?)\s*\((D\d{1,2}\.\d{1,2})\s*[,)/&]|\b(D\d{1,2}\.\d{1,2})\s*\(([A-Za-z][^,()\n]{2,60})[,)]/g)) {
      const code = m[2] || m[3], phrase0 = m[1] || m[4];
      const d = dById.get(code); if (!d) continue;
      const phrase = delPhrase(phrase0);
      if (!phrase || namesDeliverable(phrase, d.name) || namesDeliverable(phrase, `${d.name} ${d.description || ""}`)) continue;
      const alt = (p.deliverables || []).find((y) => y.id !== d.id && namesDeliverable(phrase, y.name, true));
      push(alt ? "contradiction" : "review", "S_DEL_NAME", [d.id, phrase, d.name, alt ? ` (that is ${alt.id} "${alt.name}")` : ""], u, around(text, m.index), { expected: d.name });
    }
    // codes, months, durations
    for (const m of text.matchAll(/\b(WP\d{1,2}|T\d{1,2}\.\d{1,2}|D\d{1,2}\.\d{1,2}|MS\d{1,2}|M\d{1,2}\.\d{1,2})\b/g)) {
      const c = m[1];
      const ok = c.startsWith("WP") ? wpIds.has(c) : c.startsWith("T") ? tIds.has(c) : c.startsWith("D") ? dById.has(c) : c.startsWith("MS") ? msById.has(c) : false;
      if (!ok) push("contradiction", "S_CODE", [c], u, around(text, m.index), { expected: "a code of the plan" });
    }
    for (const m of text.matchAll(/\bTask\s+(\d{1,2})\.(\d{1,2})\b/g)) if (!tIds.has(`T${m[1]}.${m[2]}`)) push("contradiction", "S_CODE", [`T${m[1]}.${m[2]}`], u, around(text, m.index));
    for (const m of text.matchAll(/\b(D\d{1,2}\.\d{1,2})\b([^;\n]{0,45}\w*)/g)) {
      const d = dById.get(m[1]); if (!d) continue;
      const tail = m[2].split(/\.\s|\b(?:D\d|MS\d|and|or)\b/)[0];
      const w = tail.match(/\bWP(\d{1,2})\b/), mo = tail.match(/\b(?:M|month\s)(\d{1,3})\b(?!\.\d)/i);
      if (w && "WP" + w[1] !== d.wp) push("contradiction", "S_DEL_WP", [d.id, "WP" + w[1], d.wp], u, around(text, m.index), { expected: d.wp });
      if (mo && +mo[1] !== d.month && !/^\s*[-–]/.test(tail.slice(tail.indexOf(mo[0]) + mo[0].length))) push("contradiction", "S_DEL_MONTH", [d.id, "M" + mo[1], d.month], u, around(text, m.index), { expected: "M" + d.month });
    }
    for (const m of text.matchAll(/\b(MS\d{1,2})\b([^;\n]{0,45}\w*)/g)) {
      const ms = msById.get(m[1]); if (!ms) continue;
      const tail = m[2].split(/\.\s|\b(?:D\d|MS\d|and|or)\b/)[0];
      const mo = tail.match(/\b(?:M|month\s)(\d{1,3})\b(?!\.\d)/i);
      if (mo && +mo[1] !== ms.month) push("contradiction", "S_MS_MONTH", [ms.id, "M" + mo[1], ms.month], u, around(text, m.index), { expected: "M" + ms.month });
    }
    if (dur) for (const m of text.matchAll(/\b(?:M|month\s)(\d{1,3})\b(?!\.\d)/gi)) if (+m[1] > dur && +m[1] <= 120) push("contradiction", "S_MONTH", [m[1], dur], u, around(text, m.index));
    for (const m of text.matchAll(/\b(\d{1,3})[- ]month (?:project|action)\b|\b(?:project|action) duration of (\d{1,3}) months\b|\b(?:the project|the action|it) (?:lasts|runs for|will last|will run for) (\d{1,3}) months\b/gi)) {
      const v = +(m[1] || m[2] || m[3]); if (dur && v !== dur) push("contradiction", "S_DURATION", [v, dur], u, around(text, m.index), { expected: dur + " months" });
    }
    for (const m of text.matchAll(/\b(?:a|an|dedicated|separate|specific|additional|new|its own)\s+(?:[\w-]+\s+){0,3}work package\b(?!\s*\(?WP\d)/gi)) push("review", "S_NEW_WP", [clip(m[0], 80)], u, around(text, m.index));
    for (const m of text.matchAll(/\bP(\d{1,2})\b/g)) if (!ps.some((x) => x.code === "P" + m[1])) push("contradiction", "S_PARTNER_CODE", ["P" + m[1]], u, around(text, m.index));
    if (/\b(?:gantt chart|chart|table|tables)\b[^.\n]{0,60}\b(?:to be inserted|will be inserted|to be added|is to be inserted|inserted later|to follow|will follow later)\b|\(to be inserted\)/i.test(text)) { const i = text.search(/to be inserted|will be inserted|to be added|inserted later|to follow|will follow later/i); push("contradiction", "S_GANTT", [], u, around(text, i)); }
    // licences, hosting, abbreviations
    for (const [name, re, kind] of LICENCES) { const m = text.match(re); if (m) { const k = name === "GPL" && m[1] ? "GPL-" + m[1].replace(".0", "") : name; if (!licences.has(k)) licences.set(k, { kind, u, quote: around(text, m.index) }); } }
    if (/\bpermissive\b/i.test(text)) licences.set("permissive", { kind: "permissive-word", u, quote: around(text, text.search(/\bpermissive\b/i)) });
    for (const [name, re] of HOSTS) { const m = text.match(re); if (m && /\b(?:code|software|module|repositor|source|release|deposit|host|publish)/i.test(around(text, m.index, 140))) if (!hosts.has(name)) hosts.set(name, { u, quote: around(text, m.index) }); }
    for (const m of text.matchAll(/\b((?:[A-Z][\w-]*|of|for|and|on|the|in|to)(?:[ -](?:[A-Z][\w-]*|of|for|and|on|the|in|to)){1,7})\s\(([A-Z][A-Za-z0-9&-]{1,10})\)/g)) {
      const fn = m[1].replace(/^(?:the|of|for|and|on|in|to)\s+/i, "").toLowerCase().replace(/[-\s]+/g, " ").trim(), ab = m[2];
      if (fn.split(" ").length < 2 || /^(?:M|D|MS|WP|T|P|O|R|Q|A)\d/.test(ab)) continue;
      if (!abbr.has(ab)) abbr.set(ab, new Map()); abbr.get(ab).set(fn, { u, quote: around(text, m.index) });
      if (!full.has(fn)) full.set(fn, new Map()); full.get(fn).set(ab, { u, quote: around(text, m.index) });
    }
    // misspelt participant names
    for (const x of ps.filter((y) => !y.placeholder && y.name)) {
      const nm = x.name.split(/\s+/)[0];
      if (nm.length < 5 || COMMON_CAPS.has(nm)) continue;
      for (const m of text.matchAll(/\b[A-Z][a-zA-Z]{3,}\b/g)) {
        const w = m[0];
        if (w === nm || w.slice(0, 2).toLowerCase() !== nm.slice(0, 2).toLowerCase() || Math.abs(w.length - nm.length) > 2 || COMMON_CAPS.has(w)) continue;
        if (new RegExp("\\b" + esc(w) + "\\b", "i").test(src) || ps.some((y) => (y.name || "").includes(w))) continue;
        if (lev(w, nm) <= Math.max(2, Math.floor(nm.length * 0.45))) push("contradiction", "S_PARTNER_NAME", [w, x.name], u, around(text, m.index), { expected: x.name, source: "participant list" });
      }
    }
    // sentence-level checks
    const wpPms = [], taskPmSeen = new Map(), actPm = new Map();
    let prevWho = [], curTask = null;
    for (const sx of sents) {
      let who = refsIn(sx);
      // "It will deliver D2.1": the participant of the sentence before
      if (!who.length && /^(?:It|Its|This partner|The partner|This participant)\b/.test(sx) && prevWho.length === 1) who = prevWho;
      prevWho = who.length ? who : /^(?:It|Its|This|The)\b/.test(sx) ? prevWho : [];
      // leads of work packages and tasks
      const leadClaims = [];
      for (const m of sx.matchAll(/\bWP(\d{1,2})\b[^.;]{0,40}?\b(?:led by|lead(?:er)?:|coordinated by|under the lead of)\s+([^,;.)]{2,60})/gi)) leadClaims.push(["WP" + m[1], m[2]]);
      for (const m of sx.matchAll(/(\bP\d{1,2}\b|[A-Z][\w&-]+(?:\s[A-Z][\w&-]+){0,3})(?:,[^,.;()]{1,50},)?\s*(?:\(|,)?\s*(?:lead(?:er)? (?:of )?|leads |will lead |is the lead(?:er)? (?:of|for) |coordinates )(?:the )?(?:work package )?(WP\d{1,2}(?:\s*(?:,|and)\s*WP\d{1,2})*)/g)) for (const w of m[2].match(/WP\d{1,2}/g)) leadClaims.push([w, m[1]]);
      for (const m of sx.matchAll(/\b(?:T|Task\s)(\d{1,2})\.(\d{1,2})\b[^.;]{0,60}?\(\s*lead\s+([^,;)]{2,40})/gi)) leadClaims.push([`T${m[1]}.${m[2]}`, m[3]]);
      for (const [c, whoTxt] of leadClaims) {
        const x = refsIn(whoTxt)[0];
        if (!x) continue;
        const lead = c.startsWith("WP") ? leadOf(c) : (tasks.find((t) => t.id === c) || {}).lead;
        if (!lead || x.code === lead) continue;
        push("contradiction", "S_LEAD", [pname(x.code), c, pname(lead)], u, sx, { expected: lead });
      }
      // who delivers a deliverable
      if (who.length === 1) for (const m of sx.matchAll(/\b(?:deliver(?:s|ing)?|produc(?:e|es|ing)|prepar(?:e|es|ing)|submit(?:s|ting)?|(?:is|are) responsible for)\b[^.;]{0,40}?\b(D\d{1,2}\.\d{1,2})\b/gi)) {
        const d = dById.get(m[1]); if (!d || d.lead === who[0].code) continue;
        push("contradiction", "S_DEL_LEAD", [pname(who[0].code), d.id, pname(d.lead)], u, sx, { expected: d.lead });
      }
      // countries and kinds of organisations
      for (const x of who) {
        const ref = refs.filter((r) => r.x === x).map((r) => r.re);
        for (const re of ref) {
          const m = sx.match(new RegExp(re.source + "[^.;]{0,40}?\\b(?:in|from|based in|located in|headquartered in|,)\\s+(" + COUNTRY_RE.source.slice(3, -3) + ")\\b", re.flags));
          if (m) {
            const c = m[m.length - 1];
            if (x.placeholder) push("unsupported", "S_COUNTRY_PH", [x.code, c], u, sx, { expected: "(to be confirmed)", source: "participant list" });
            else if (x.country && !sameCountry(c, x.country)) push("contradiction", "S_COUNTRY", [pname(x.code), c, x.country], u, sx, { expected: x.country, source: "participant list" });
            break;
          }
        }
        const xk = kindsOf(`${x.type || ""} ${x.role || ""} ${x.placeholder ? "" : x.name}`);
        if (!xk.length) continue;
        let m = null;
        for (const re of ref) { m = sx.match(new RegExp(re.source + "[^.;]{0,30}?\\b(?:is|as|, a|, an|–|-|\\()\\s*(?:a |an |the )?(?:[\\w-]+ ){0,3}?(universit\\w*|facult\\w*|research (?:institute|institution|centre|center)|grid operator|system operator|compan(?:y|ies)|SME|NGO|association|public authority|ministry|municipality|agency)\\b", re.flags)); if (m) break; }
        if (!m && who.length === 1) m = sx.match(/\bits (universit\w*|facult\w*)/i);
        if (m) {
          const claimed = kindsOf(m[m.length - 1]);
          if (claimed.length && !claimed.some((k) => xk.includes(k))) push("contradiction", "S_KIND", [x.code, KIND_WORDS[claimed[0]], clip(`${x.type || ""}${x.role ? "; " + x.role : ""}`, 90)], u, sx, { expected: x.type, source: "participant list" });
        }
      }
      // person-months, FTE, budget and staff shares
      const pmHits = [...sx.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:person[- ]months?|PMs?\b|pm\b)/g)];
      const tcode = (sx.match(/\b(?:T|Task\s)(\d{1,2})\.(\d{1,2})\b/) || []).slice(1, 3).join(".");
      // a task heading ("T2.1 Conduct ...", "Task 2.1: ...") opens its part; a code inside an activity line does not
      const head = (sx.match(/^\s*(?:Task\s+)?T?(\d{1,2})\.(\d{1,2})\b/) || []).slice(1, 3).join(".");
      if (thisWp && head && tIds.has("T" + head)) curTask = "T" + head;
      if (thisWp && pmHits.length) {
        const tot = !/\b(?:T|Task\s?|Activity\s?)\d{1,2}\.\d/.test(sx) && sx.match(/\b(?:total|overall|in all)\b(?:\D|WP\d{1,2}){0,30}?(\d+(?:[.,]\d+)?)\s*(?:person[- ]months?|PMs?\b|pm\b)/i);
        if (tot) wpPms.push({ v: parseNum(tot[1]), total: true, sx });
        // a participant's effort over the work package ("P2 allocates 10 PM across the tasks", "P2's 10 PM effort")
        else if (who.length && !tcode && (/\b(?:across|over|in total|altogether|allocat\w*)\b/i.test(sx) || who.some((x) => pmHits.some((m) => Math.abs(parseNum(m[1]) - ((wps.find((w) => w.id === thisWp).pm || {})[x.code] || 0)) <= 0.01)))) { /* not a part */ }
        else for (const m of pmHits) {
          const v = parseNum(m[1]); if (v === null) continue;
          // the work package's own total named among its tasks ("... and 9 person-months" for WP1 of 9) is not a part
          const wpTotal = wpPm(wps.find((w) => w.id === thisWp) || {});
          if (Math.abs(v - wpTotal) <= 0.01 && /\bwork package\b|\bWP\d|\btotal\b|\boverall\b|\bin all\b/i.test(sx) && !(curTask && !taskPmSeen.has(curTask) && head)) continue;
          // the task's own effort (its first figure), then the figures of its activities ("– 0.5 PM"), which are part of it
          const tk = curTask && tasks.find((t) => t.id === curTask);
          // the task's heading named again with the same figure is not one of its activities
          if (tk && head && "T" + head === curTask && taskPmSeen.get(curTask) === v) continue;
          if (tk && taskPmSeen.has(curTask)) {
            const own = Object.values(tk.pm || {}).reduce((a, b) => a + (+b || 0), 0);
            if (v <= own + 0.01) { const a = actPm.get(curTask) || { sum: 0, n: 0, sx: [] }; a.sum += v; a.n++; a.sx.push(sx); actPm.set(curTask, a); continue; }
          }
          if (tk) taskPmSeen.set(curTask, v);
          wpPms.push({ v, total: false, sx });
        }
      } else for (const m of pmHits) {
        const w = sx.slice(0, m.index).match(/\bWP(\d{1,2})\b[^.;]{0,50}$/);
        // "P1 will lead WP1, WP3 and WP4 and will contribute 40 person-months": the participant's own total, not WP1's
        if (w && who.length === 1 && Math.abs(parseNum(m[1]) - pPm(who[0].code)) <= 0.5 && /\b(?:contribut\w*|suppl\w*|provid\w*|allocat\w*|bring\w*)\b/i.test(sx.slice(0, m.index))) continue;
        if (w && wpIds.has("WP" + w[1])) { const plan = wpPm(wps.find((x) => x.id === "WP" + w[1])); const v = parseNum(m[1]); if (Math.abs(plan - v) > 0.5) push("contradiction", "S_PM_REF", ["WP" + w[1], v, r1(plan)], u, sx, { expected: r1(plan) + " PM" }); }
      }
      for (const m of sx.matchAll(/(\d+(?:[.,]\d+)?)\s*FTE\b/g)) {
        const x = who[0]; if (!x || who.length > 1) continue;
        const v = parseNum(m[1]), w = sx.match(/\bWP(\d{1,2})\b/), months = w && wpIds.has("WP" + w[1]) ? (() => { const ww = wps.find((y) => y.id === "WP" + w[1]); return ww.end - ww.start + 1; })() : dur;
        const pm = Math.round(v * months), plan = pPm(x.code);
        if (pm > Math.max(plan * 1.5, plan + 2)) push("contradiction", "S_FTE", [x.code, v, pm, months, r1(plan)], u, sx, { expected: r1(plan) + " PM" });
      }
      { const ws = uniq([...sx.matchAll(/\bWP(\d{1,2})\b/g)].map((m) => "WP" + m[1])).filter((w) => wpIds.has(w));
        if (ws.length === 1 || (ws.length > 1 && /\beach\b/i.test(sx))) for (const m of sx.matchAll(/(\d+(?:[.,]\d+)?)\s?%\s*of the (?:total |overall |project(?:'s)? )?(budget|staff|personnel|effort|resources)/gi)) {
          const v = parseNum(m[1]);
          for (const wid of ws) {
            const w = wps.find((x) => x.id === wid);
            if (/budget|resources/i.test(m[2]) && shareSum > 0) { const sh = r1((100 * (+w.share || 0)) / shareSum); if (Math.abs(sh - v) > 1.5) push("contradiction", "S_SHARE", [w.id, v, sh], u, sx, { expected: sh + "%" }); }
            if (/staff|personnel|effort/i.test(m[2]) && tpm > 0) { const sh = r1((100 * wpPm(w)) / tpm); if (Math.abs(sh - v) > 3) push("contradiction", "S_STAFF_SHARE", [w.id, v, sh], u, sx, { expected: sh + "%" }); }
          }
        } }
      countIn(sx, u);
      // numbers no source gives
      if (CLAIM.test(sx) && !TBC_NEAR.test(sx) && !/\(to be confirmed|\(potrebno potvrditi/i.test(sx)) {
        const bad = [];
        for (const m of sx.matchAll(NUM_RE)) {
          const at = m.index, tok = m[0];
          const before = sx.slice(Math.max(0, at - 12), at), after = sx.slice(at + tok.length, at + tok.length + 12);
          if (/(?:\bWP|\bT|\bD|\bMS|\bM|\bP|\bO|\bR|\bQ|\bA|\bCO|\bTask\s|\bActivity\s)$/i.test(before)) continue;   // codes WP3, D3.1, M12, CO2
          if (/^\.\d/.test(after) || STANDARD_BEFORE.test(before)) continue;
          let v = parseNum(m[1]); if (v === null) continue;
          const mult = /^\s*(?:million|mio|m)\b/i.test(m[2] || "");
          if (mult) v = Math.round(v * 1e6);
          if (v >= 1900 && v <= 2100 && Number.isInteger(v) && !mult) continue;
          const pct = /^\s?(?:%|per ?cent)/i.test(after);
          if (pct && /^\s?(?:%|per ?cent)\s*of the (?:total |overall |project(?:'s)? )?(?:budget|staff|personnel|effort|resources)/i.test(after + sx.slice(at + tok.length + 12, at + tok.length + 50))) continue;   // shares: checked against the plan above
          if (pct ? (srcPct.has(v) || (sharePct.has(v) && /\bbudget|\bshare|\bcost|\beffort|\bstaff|\bpersonnel/i.test(sx))) : srcNums.has(v)) continue;
          if (!mult && !pct && v <= 12 && !UNIT_AFTER.test(after)) continue;   // small counts are checked against the plan's targets
          if (!mult && v <= 1 && !UNIT_AFTER.test(after)) continue;
          bad.push(tok.trim() + (pct ? "%" : ""));
        }
        if (bad.length) {
          const doneTarget = (p.targets || []).some((q) => new RegExp("\\b" + q.n + "\\b").test(sx)) && /\b(?:has|have) (?:already )?(?:reached|achieved|delivered)|\bachieved\b|\balready\b/i.test(sx);
          const important = IMPORTANT.test(sx);
          // quantities of activities in a work package description (tests, pages, interviews) are asked for by the
          // template: they are shown for checking, not as unsupported claims
          const cat = doneTarget ? "review" : (u.wp && !important) ? "review" : "unsupported";
          push(cat, FACT.test(sx) ? "S_NUMBER_FACT" : "S_NUMBER", [uniq(bad).slice(0, 4).join(", ")], u, sx, { expected: "(to be confirmed) or a number from the plan", source: "plan, profile, facts, call" });
        }
      }
      // a count of a plan target given with another month
      for (const q of p.targets || []) {
        const k = nounKey(q.what);
        const m = sx.match(new RegExp("\\b" + q.n + "\\b[^.;]{0,40}?" + esc(k) + "\\w*[^.;]{0,25}?\\b(?:by|in|at|until)\\s+(?:M|month\\s)(\\d{1,3})\\b", "i"));
        if (m && q.month && +m[1] !== q.month) push("review", "S_TARGET_MONTH", [q.id, `${q.n} ${k}`, "M" + m[1], "M" + q.month], u, sx, { expected: "M" + q.month, source: "plan: targets" });
      }
      // resources, facilities and earlier projects of participants that no source names
      if ((RES.test(sx) || PREV.test(sx)) && !TBC_NEAR.test(sx) && (who.length || /\b(?:its|our|their)\b/i.test(sx))) {
        // a capitalised word that opens the sentence, a list item or a label ("Activity 3: Promote ...") is not a name
        const opener = (w) => { const i = sx.indexOf(w); return i >= 0 && /(?:^|[:;•–-]|\d[.)])\s*$/.test(sx.slice(0, i)); };
        const names = uniq((sx.match(CAPS) || []).filter((w) => !opener(w) && !COMMON_CAPS.has(w) && !COMMON_CAPS.has(w.split(/[ -]/)[0]) && !ps.some((x) => (x.name || "").includes(w) || x.code === w) && !COUNTRIES.includes(w) && !/^(?:WP|D|MS|M|T|P|O|R|Q)\d/.test(w)));
        const unknown = names.filter((w) => !ownLow.includes(w.toLowerCase()) && !srcLow.includes(w.toLowerCase()));
        const nums = [...sx.matchAll(/(\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|fifty)\s*(?:FTE|R&D (?:sites|centres|centers)|sites|clusters|laborator\w*|data cent\w*|staff members|staff|employees|team members|trainers|facilitators)\b/gi)].filter((m) => !ownNums.has(parseNum(m[1]))).map((m) => m[0]);
        if (unknown.length || nums.length) push("unsupported", "S_RESOURCE", [uniq([...nums, ...unknown]).slice(0, 5).join(", ")], u, sx, { source: "profile, facts" });
      }
      // named external services or networks that no source names: multi-word names with a service noun in them, or an
      // abbreviation written next to one
      for (const m of sx.matchAll(/\b((?:[A-Z][\w-]+\s){1,5}(?:Portal|Repository|Network|Platform|Observatory|Registry|Catalogue|Catalog|Cloud|Hub|Alliance|Initiative)\b(?:\s(?:of|for)\s(?:[A-Z][\w-]+\s?){1,5})?(?:\s\([A-Z][\w-]{1,10}\))?|[A-Z][A-Z0-9-]{2,}\s(?:network|portal|repository|platform|initiative)\b)/g)) {
        const w = m[1].trim();
        const own = String(p.title || "").toLowerCase(), wl = w.toLowerCase().replace(/^the\s+/, "").replace(/\s\([^)]*\)$/, "");
        if (KNOWN_EXT.test(w) || srcLow.includes(w.toLowerCase().replace(/\s\([^)]*\)$/, "")) || ps.some((x) => (x.name || "").includes(w)) || (own && (own.includes(wl) || wl.includes(own))) || (p.acronym && w.includes(`(${p.acronym})`))) continue;   // the project's own name
        out.push({ cat: "review", rule: "S_EXTERNAL", args: [w], where: u.key, title: u.title2, quote: clip(sx, 260), expected: "", source: "", severity: "normal", fix: false });
      }
      // deliverables or milestones described as final but due early: the code right after the words
      for (const fm of sx.matchAll(FINAL_RE)) {
        const after = sx.slice(fm.index, fm.index + 90);
        const c = (after.match(/\b(D\d{1,2}\.\d{1,2}|MS\d{1,2})\b/) || [])[1];
        const it = c && (dById.get(c) || msById.get(c));
        if (it && dur && it.month < dur * 0.75 && !/\bfirst\b|\binitial\b|\bdraft\b/i.test(after)) push("contradiction", "S_FINAL_EARLY", [c, it.month, dur], u, sx, { expected: `M${it.month}: ${it.name}` });
      }
    }
    for (const [id, a] of actPm) {
      const tk = tasks.find((t) => t.id === id), own = r1(Object.values(tk.pm || {}).reduce((x, y) => x + (+y || 0), 0));
      if (a.n >= 2 && Math.abs(r1(a.sum) - own) > 0.25) push("contradiction", "S_PM_ACT_SUM", [id, r1(a.sum), own], u, clip(a.sx.join(" "), 260), { expected: own + " PM" });
    }
    if (thisWp && wpPms.length) {
      const plan = r1(wpPm(wps.find((x) => x.id === thisWp)));
      const tot = wpPms.filter((x) => x.total), parts = wpPms.filter((x) => !x.total);
      for (const x of tot) if (Math.abs(x.v - plan) > 0.5) push("contradiction", "S_PM_WP_TOTAL", [thisWp, x.v, plan], u, x.sx, { expected: plan + " PM" });
      // activities that add up to more than their task's figure add the difference
      const sum = r1(parts.reduce((t, x) => t + x.v, 0) + [...actPm].reduce((t, [id, a]) => t + Math.max(0, a.sum - (taskPmSeen.get(id) || 0)), 0));
      if (sum > plan * 1.15 + 0.5) push(sum > plan * 2 ? "contradiction" : "review", "S_PM_WP_SUM", [thisWp, sum, plan], u, parts.map((x) => x.sx).join(" "), { expected: plan + " PM" });
    }
  }
  for (const [b, list] of Object.entries(meetings.reduce((o, x) => ((o[x.b] ||= []).push(x), o), {}))) {
    const fs = uniq(list.map((x) => x.f));
    if (fs.length < 2) continue;
    const first = list[0], other = list.find((x) => x.f !== first.f);
    push("contradiction", "S_MEETING_FREQ", [MEET_NAME[b], first.f, other.f, other.u.title2], first.u, first.sx, { expected: "one frequency" });
  }
  // counts against the plan's targets and across sections (and the plan's own texts)
  const targetsBy = new Map();
  for (const q of p.targets || []) { const k = nounKey(q.what); if (!targetsBy.has(k)) targetsBy.set(k, []); targetsBy.get(k).push(q); }
  for (const [k, list] of counts) {
    const ts = targetsBy.get(k) || [];
    if (ts.length) {
      for (const c of list) if (!ts.some((q) => q.n === c.n)) out.push({ cat: "contradiction", rule: "S_COUNT", args: [c.n, c.noun, ts.map((q) => `${q.n}${q.month ? " by M" + q.month : ""}`).join(" / ")], where: c.u.key, title: c.u.title2, quote: clip(c.sx, 260), expected: ts.map((q) => q.n).join(" / "), source: "plan: targets", severity: "normal", fix: false });
    } else {
      const vals = uniq(list.map((c) => c.n));
      if (vals.length > 1) out.push({ cat: "contradiction", rule: "S_COUNT_MIX", args: [k, list.map((c) => `${c.n} (${c.u.title2 || c.u.key})`).slice(0, 5).join(", ")], where: list[0].u.key, title: list[0].u.title2, quote: clip(list[0].sx, 260), expected: "", source: "sections", severity: "normal", fix: false });
    }
  }
  // licences and code hosting
  const pl = p.licence ? String(p.licence) : "";
  const soft = [...licences.entries()].filter(([, v]) => v.kind === "copyleft" || v.kind === "permissive");
  if (pl) {
    for (const [k, v] of soft) if (!new RegExp(esc(k.replace(/-.*/, "")), "i").test(pl)) push("contradiction", "S_LICENCE", [k, pl], v.u, v.quote, { expected: pl });
    if (licences.has("permissive") && LICENCES.some(([, re, kind]) => kind === "copyleft" && re.test(pl))) { const v = licences.get("permissive"); push("contradiction", "S_LICENCE", ["permissive", pl], v.u, v.quote, { expected: pl }); }
  } else if (soft.length > 1) { const v = soft[1][1]; push("contradiction", "S_LICENCE_MIX", [soft.map(([k]) => k).join(", ")], v.u, v.quote); }
  if (!pl && licences.has("permissive")) { const cl = soft.find(([, v]) => v.kind === "copyleft"); if (cl) { const v = licences.get("permissive"); push("contradiction", "S_LICENCE_PERM", [cl[0]], v.u, v.quote); } }
  const ph = p.hosting ? String(p.hosting) : "";
  if (ph) { for (const [k, v] of hosts) if (!new RegExp(esc(k), "i").test(ph) && !(k === "GitLab" && /code\.europa\.eu/i.test(ph))) push("contradiction", "S_HOSTING", [k, ph], v.u, v.quote, { expected: ph }); }
  else if (hosts.size > 1 && !(hosts.size === 2 && hosts.has("GitLab") && hosts.has("code.europa.eu"))) { const [, v] = [...hosts.entries()][1]; push("contradiction", "S_HOSTING_MIX", [[...hosts.keys()].join(", ")], v.u, v.quote); }
  const distinct = (names) => names.filter((a) => !names.some((b) => b !== a && (b.includes(a) || a.includes(b)))).length > 1;
  for (const [ab, m] of abbr) if (m.size > 1 && distinct([...m.keys()])) { const [, v] = [...m.entries()][1]; out.push({ cat: "review", rule: "S_ABBR", args: [ab, [...m.keys()].join(" / ")], where: v.u.key, title: v.u.title2, quote: v.quote, expected: "", source: "sections", severity: "normal", fix: false }); }
  for (const [fn, m] of full) if (m.size > 1) { const [, v] = [...m.entries()][1]; out.push({ cat: "review", rule: "S_ABBR2", args: [fn, [...m.keys()].join(" / ")], where: v.u.key, title: v.u.title2, quote: v.quote, expected: "", source: "sections", severity: "normal", fix: false }); }
  const seen = new Set();
  return sortFindings(out.filter((x) => { const k = x.rule + "|" + x.where + "|" + (x.args || []).join("|"); if (seen.has(k)) return false; seen.add(k); return true; }));
}
function around(t, i, n = 220) { const s = Math.max(0, t.lastIndexOf("\n", i) + 1, i - n / 2); const e = Math.min(t.length, i + n / 2); const nl = t.indexOf("\n", i); return clip(t.slice(s, nl > 0 && nl < e ? nl : e), n); }

// Counts by category, for the page's summary line.
export const findingCounts = (list) => list.reduce((o, f) => { o[f.cat] = (o[f.cat] || 0) + 1; return o; }, { contradiction: 0, missing: 0, unsupported: 0, review: 0 });
