// Organisation identity: is a source (an uploaded document, a website) about the legal organisation the profile
// represents? Deterministic, no model call. Used before any value of a source enters the profile (src/org/api.js
// apply), and to choose the sources the profile assistant may use (src/org/assistant.js).
//
// The profile's identity anchors are its trusted identity fields (legal name, name, registration number, country,
// registered office or city) and the identity of every source a member has confirmed as "same" or the server has
// "matched" (profile._sources). A source's identity is what it states about itself (src/org/extract.js
// verifyIdentity: each value backed by a quote found in the source).
//
// Rules:
//   - registration numbers are compared by register (compareReg below): equivalent labels are one register, a
//     different number in the same register conflicts, two known registers (MB and PIB) are not compared, and numbers
//     whose register cannot be established never agree and never match;
//   - match: the registration numbers are equal in the same register and the same country (for a German commercial or
//     association register, also the same seat, which stands for the register court) and nothing conflicts; or the legal
//     names are equal, with the same legal form stated on both sides, and the registered offices are equal and nothing
//     conflicts. A single matching attribute (only a similar name, only the city) never establishes identity, and
//     neither does a name without a legal form on one side.
//   - mismatch: the registration numbers in the same register differ, or the countries differ, or the registered legal
//     names differ (unless the registration numbers match: a renamed organisation keeps its number), or the legal forms
//     differ (an AG and a GmbH, a foundation and an association are different legal entities), or the registered
//     offices differ.
//   - Values the source states only outside its identity block (its extracted name, city, register number, country) can
//     block a source but never establish identity, and never complete the context of a registration number: the country
//     and, for a German court register, the seat must come from the identity block too.
//   - A document read in several parts is one source: when its parts state different values of a decisive item
//     (registered name or legal form, registration number, registered office, country), it cannot establish identity
//     (reason source_identity_inconsistent; unresolved unless something else conflicts). All values are kept for review,
//     with each part's own identity block. A member's "same" decision on such a document releases only the parts that
//     agree with the profile (partStates, conflictRecord); each other part needs its own approval (src/org/api.js).
//   - unresolved: not enough to decide (a document without identity data, a profile without anchors, a similar name,
//     a name that differs only from the display name a member typed). It blocks the source just as a mismatch does.
// Activity, mission or sector similarity is never used. Other companies a source mentions (a brand owner, a parent,
// a merger partner) are reported but never prove identity or succession.
// Anything other than "match" keeps every value of the source out of the profile until a member decides.

import { FIELD, statusOf, TRUSTED, ADMITTED, trustOfRecord, splitNames, otherNameOk } from "../../site/org/schema.js";
import { sha256 } from "./hmac.js";
import { toLatin } from "../../site/org/templates.js";

export const fold = (s) => toLatin(String(s || "")).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj").replace(/ß/g, "ss");
export const words = (s) => fold(s).replace(/[„“”"'’‘«»]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

// Words that state a legal form or a generic kind of organisation; left out when two names are compared, so
// "Udruženje Zeleni Srem" and "Zeleni Srem" are the same name, and "Siemens Energy AG" and "Siemens Energy" too.
const FORM_WORDS = new Set(("udruzenje udruzenja udruzenju gradjana drustvo doo d o o ad a d jp jkp ustanova fondacija zaduzbina zadruga preduzece " +
  "ag gmbh mbh kg kgaa se ev e v eg ug ohg verein stiftung gemeinnutzige ggmbh " +
  "ltd limited plc llc inc corp corporation company co association foundation " +
  "sa s a sas sarl sl s l srl spa asbl vzw bv b v nv n v vof stichting vereniging asociacion fundacion " +
  "the of za i and und et y").split(" "));

// Legal forms, by class: the same legal form in the languages and spellings of the sources (folded words; dotted
// abbreviations become separate letters, so "d.o.o." is "d o o"). The class, not the spelling, is compared:
// "d.o.o." equals "doo" and "društvo sa ograničenom odgovornošću", "Udruženje građana" equals "Udruženje".
const LEGAL_FORMS = {
  // Remediation 8: "udruženje građana" (the full Serbian form) is one legal form, so the name after it is the core name
  association: ["udruzenje gradjana", "udruzenja gradjana", "udruzenju gradjana", "udruzenjem gradjana", "udruzenje", "udruzenja", "udruzenju", "udruzenjem", "udruga", "udruge", "zdruzenje", "association", "verein", "e v", "ev", "asociacion", "asociacio", "vereniging", "asbl", "aisbl", "vzw"],
  foundation: ["fondacija", "fondacije", "fondaciju", "fondacijom", "zaduzbina", "zaduzbine", "foundation", "stiftung", "fundacion", "fundacio", "fondation", "fondazione", "stichting"],
  llc: ["d o o", "doo", "drustvo sa ogranicenom odgovornoscu", "drustvo s ogranicenom odgovornoscu", "gmbh", "ggmbh", "gesmbh", "ltd", "limited", "llc", "sarl", "s a r l", "srl", "s r l", "s l", "bv", "b v", "sp z o o"],
  jsc: ["a d", "akcionarsko drustvo", "ag", "aktiengesellschaft", "plc", "s a", "spa", "s p a", "nv", "n v", "d d", "dionicko drustvo", "inc", "incorporated", "corp", "corporation"],
  european_company: ["societas europaea"],
  partnership: ["kg", "ohg", "kgaa", "komanditno drustvo", "ortacko drustvo", "vof", "llp"],
  cooperative: ["zadruga", "zadruge", "zadrugu", "genossenschaft", "cooperative", "cooperativa", "cooperatie"],
  public_enterprise: ["jp", "jkp", "javno preduzece", "javno komunalno preduzece"],
  institution: ["ustanova", "ustanove", "ustanovu"],
  sole_trader: ["preduzetnik"],
};
// Two-letter forms that are also ordinary words or initials ("sa" and "se" in Serbian): they count only when written in
// capitals in a name that is not written entirely in capitals, or as the name's last word.
const CAPS_ONLY = { SA: "jsc", AD: "jsc", DD: "jsc", SE: "european_company", EG: "cooperative", UG: "llc", SL: "llc" };
const FORM_SEQ = Object.entries(LEGAL_FORMS).flatMap(([cls, list]) => list.map((p) => [cls, p.split(" ")]));
// The core name: the name without its legal form, spelled out or abbreviated ("Siemens Energy Aktiengesellschaft" and
// "Siemens Energy AG" are both "siemens energy"). The forms are compared separately (legalForms).
export const FORM_LONGEST = FORM_SEQ.map(([, seq]) => seq).sort((a, b) => b.length - a.length);
export function coreName(s) {
  const w = words(s), keep = [];
  for (let i = 0; i < w.length;) {
    const seq = FORM_LONGEST.find((q) => q.length > 1 && q.every((x, j) => w[i + j] === x));
    if (seq) { i += seq.length; continue; }
    if (!FORM_WORDS.has(w[i]) && !FORM_LONGEST.some((q) => q.length === 1 && q[0] === w[i])) keep.push(w[i]);
    i++;
  }
  return keep.join(" ");
}
export function legalForms(name) {
  const out = new Set();
  if (!name) return out;
  const w = words(name);
  for (const [cls, seq] of FORM_SEQ) {
    for (let i = 0; i + seq.length <= w.length; i++) if (seq.every((x, j) => w[i + j] === x)) { out.add(cls); break; }
  }
  const raw = toLatin(String(name)).split(/[^A-Za-z0-9]+/).filter(Boolean);
  const allCaps = !/[a-z]/.test(raw.join(""));
  raw.forEach((t, i) => { if (CAPS_ONLY[t] && (!allCaps || i === raw.length - 1)) out.add(CAPS_ONLY[t]); });
  // "GmbH & Co. KG" is a limited partnership, not a GmbH.
  if (out.has("partnership")) out.delete("llc");
  return out;
}
const sameForms = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

// Legal-form tokens that tell the register division in Germany (HRB for companies, HRA for partnerships).
const COMPANY_FORM = /\b(ag|gmbh|se|kgaa|ggmbh)\b/;

// Registration numbers. regKey: letters and digits only, upper case ("HRB 252528" -> "HRB252528"); kept for the
// German register-division check below.
export function regKey(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

// Registration-number policy (4 December 2026, third audit N1). A number is read as {register, number}:
//   - known registers by their label, in any spelling: Serbian MB (MB, M.B., matični broj, mat. br., "matični broj
//     udruženja / organizacije / pravnog lica ..."), Serbian PIB (PIB, poreski identifikacioni broj), and the German court
//     registers HRA, HRB, VR, GnR, PR (with an optional court letter after the number, "HRB 1234 B");
//   - any other label is kept as written (two numbers under the same unknown label are in the same register);
//   - a number without a label gets a register only by the documented Serbian formats, and only where Serbia is the
//     jurisdiction (its own country is RS, or the number it is compared with carries a Serbian label and its own country is
//     not known): 8 digits is a legal entity's MB, 9 digits a PIB (Agencija za privredne registre; Poreska uprava). Any
//     other bare number has no known register.
// Two numbers compare as: "same" (same register and number, or the same digits where no register contradicts it),
// "different" (same register, other number: a conflict), "other_register" (two different known registers: an
// organisation can have both, not a conflict), "unknown" (different digits and the registers cannot be established: never
// a match, and never silently ignored). A number that holds two numbers ("MB 28123456, PIB 101234567") is "unknown".
const MB_LABEL = /^(mb|m b|mbr|maticni broj|maticni br|mat br|mat broj|maticni broj (organizacije|udruzenja|udruzenja gradjana|pravnog lica|drustva|privrednog drustva|preduzeca|ustanove|fondacije|zaduzbine|zadruge|preduzetnika))$/;
const PIB_LABEL = /^(pib|p i b|poreski identifikacioni broj|poreski broj)$/;
export const COURT_CODES = ["hra", "hrb", "vr", "gnr", "pr"];
// Words of a Serbian register label. Next to a German court code in the same value they make the value ambiguous.
const RS_LABEL_WORDS = new Set(["mb", "mbr", "maticni", "pib", "poreski"]);
const hasRsLabel = (w) => w.some((x, i) => RS_LABEL_WORDS.has(x) || (x === "m" && w[i + 1] === "b") || (x === "p" && w[i + 1] === "i" && w[i + 2] === "b") || (x === "mat" && /^br/.test(w[i + 1] || "")));
// Strict positional reading (5 December 2026, remediation 5, F1): a label counts only directly in front of its number.
//   - A German court code (HRA, HRB, VR, GnR, PR) is the register only as the last word before the number ("HRB 1234",
//     "Amtsgericht München HRB 1234"); a court name or a court code anywhere else changes nothing. If the value also holds
//     a Serbian register label ("MB PR 66999999", "matični broj preduzetnika PR 66999999") it is ambiguous.
//   - A Serbian label (MB, PIB in any spelling) is the register when it ends directly in front of the number. Words in
//     front of it (a name such as "Studio Alfa PR") and after the number (a legal form, "(APR)") do not change it.
//   - Otherwise the words in front of the number are an unsupported label, kept as written; no words: a bare number.
export function parseReg(s) {
  const raw = toLatin(String(s || "")).replace(/\s+/g, " ").trim();
  const m = raw.match(/\d+(?:[.\s-]\d+)*/);
  if (!m) return null;
  const before = raw.slice(0, m.index), after = raw.slice(m.index + m[0].length);
  const digits = m[0].replace(/\D/g, "");
  if (/\d/.test(after)) return { register: null, number: digits, label: "", ambiguous: true };
  const split = (x) => fold(x).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const bw = split(before), aw = split(after);
  const last = bw[bw.length - 1];
  if (last && COURT_CODES.includes(last)) {
    if (hasRsLabel(bw.slice(0, -1)) || hasRsLabel(aw)) return { register: null, number: digits, label: bw.join(" "), ambiguous: true };
    const letter = (after.match(/^\s*([A-Za-z])\b/) || [])[1];
    return { register: "DE-" + last.toUpperCase(), number: digits, suffix: letter ? letter.toUpperCase() : "", label: last };
  }
  // Two Serbian register labels in front of one number ("MB i PIB 28123456", "PIB/MB 101234567", "matični broj i poreski
  // identifikacioni broj ..."): which register the number belongs to is not stated, so the value is ambiguous (remediation
  // 6, A5-9). The last label does not decide it.
  const mbWord = (w, i) => ["mb", "mbr", "maticni"].includes(w) || (w === "m" && bw[i + 1] === "b") || (w === "mat" && /^br/.test(bw[i + 1] || ""));
  const pibWord = (w, i) => ["pib", "poreski"].includes(w) || (w === "p" && bw[i + 1] === "i" && bw[i + 2] === "b");
  if (bw.some(mbWord) && bw.some(pibWord)) return { register: null, number: digits, label: bw.join(" "), ambiguous: true };
  // Remediation 7 (A6-2): a Serbian register label after the number ("28123456 PIB", "101234567 (MB)", "28123456 МБ").
  // Both labels after it, or a label after it that contradicts the one before it: ambiguous. A label after the number
  // alone names the register when the number has that register's length (MB 8 digits, PIB 9); otherwise ambiguous.
  const mbA = aw.some((w, i) => ["mb", "mbr", "maticni"].includes(w) || (w === "m" && aw[i + 1] === "b") || (w === "mat" && /^br/.test(aw[i + 1] || "")));
  const pibA = aw.some((w, i) => ["pib", "poreski"].includes(w) || (w === "p" && aw[i + 1] === "i" && aw[i + 2] === "b"));
  if (mbA && pibA) return { register: null, number: digits, label: aw.join(" "), ambiguous: true };
  const afterReg = mbA ? "RS-MB" : pibA ? "RS-PIB" : null;
  let pre = null;
  for (let i = 0; i < bw.length && !pre; i++) {
    const lab = bw.slice(i).join(" ");
    if (MB_LABEL.test(lab)) pre = { register: "RS-MB", number: digits, label: lab };
    else if (PIB_LABEL.test(lab)) pre = { register: "RS-PIB", number: digits, label: lab };
  }
  if (!pre && bw.length) pre = { register: "LABEL:" + bw.join(" "), number: digits, label: bw.join(" ") };
  if (afterReg) {
    if (pre && pre.register !== afterReg) return { register: null, number: digits, label: [...bw, ...aw].join(" "), ambiguous: true };
    if (!pre && digits.length !== (afterReg === "RS-MB" ? 8 : 9)) return { register: null, number: digits, label: aw.join(" "), ambiguous: true };
    return pre || { register: afterReg, number: digits, label: aw.join(" ") };
  }
  return pre || { register: null, number: digits, label: "" };
}
const RS_FORMAT = { 8: "RS-MB", 9: "RS-PIB" };
function registerOf(p, country, otherRegister) {
  if (p.register) return p.register;
  const rs = country === "RS" || (!country && /^RS-/.test(otherRegister || ""));
  return rs ? RS_FORMAT[p.number.length] || null : null;
}
export function compareReg(a, b, { countryA = null, countryB = null } = {}) {
  const pa = parseReg(a), pb = parseReg(b);
  if (!pa || !pb) return null;
  if (pa.ambiguous || pb.ambiguous) return pa.number === pb.number && !pa.ambiguous && !pb.ambiguous ? "same" : "unknown";
  // A German court register (HRA, HRB, VR, GnR, PR) is compared only in a German jurisdiction: its own stated country is
  // DE, or, when it states none, the other side's country is DE, or neither states a country and the other value is a
  // German court register too. Otherwise ("PR 66999999" against a Serbian profile, with or without a stated country)
  // the comparison is unknown: never a match, never "another register" (remediation 6, A5-2).
  const deOk = (p, own, other, otherP) => !/^DE-/.test(p.register || "") || own === "DE" || (!own && (other === "DE" || (!other && /^DE-/.test(otherP.register || ""))));
  if (!deOk(pa, countryA, countryB, pb) || !deOk(pb, countryB, countryA, pa)) return "unknown";
  // A bare number takes Serbia as its jurisdiction from its own country, or from the other number's (stated or inferred)
  // Serbian register when its own country is not known.
  let ra = registerOf(pa, countryA, null), rb = registerOf(pb, countryB, ra);
  if (!ra) ra = registerOf(pa, countryA, rb);
  // Only two known registers (Serbian MB and PIB, German court registers) are "other registers"; an unsupported label is
  // compared only with the same label, and otherwise its register is unknown.
  const known = (r) => !!r && !/^LABEL:/.test(r);
  if (ra && rb && (ra === rb || (known(ra) && known(rb)))) {
    if (ra !== rb) return "other_register";
    if (pa.number !== pb.number) return "different";
    return (pa.suffix || "") === (pb.suffix || "") ? "same" : "unknown";
  }
  return pa.number === pb.number ? "same" : "unknown";
}
const isCourt = (s) => { const p = parseReg(s); return !!(p && /^DE-/.test(p.register || "")); };
// German registers are kept per local court (Amtsgericht): the same HRB number exists at many courts.

// Place names: the same city in another language or in a Serbian case form is the same place.
const EXONYMS = [["munchen", "munich", "monaco di baviera"], ["beograd", "belgrade", "belgrad"], ["wien", "vienna", "vienne", "bec"], ["koln", "cologne", "keulen"],
  ["bruxelles", "brussels", "brussel", "bruessel"], ["praha", "prague", "prag"], ["warszawa", "warsaw", "warschau"], ["den haag", "the hague", "la haye", "s gravenhage"],
  ["novi sad", "neusatz", "ujvidek"], ["nis", "nish"], ["zagreb", "agram"], ["ljubljana", "laibach"], ["bucuresti", "bucharest", "bukarest"], ["athina", "athens", "athen"],
  ["lisboa", "lisbon", "lissabon"], ["roma", "rome", "rom"], ["milano", "milan", "mailand"], ["torino", "turin"], ["firenze", "florence", "florenz"], ["napoli", "naples", "neapel"],
  ["geneve", "geneva", "genf"], ["zurich", "zuerich"], ["antwerpen", "antwerp", "anvers"], ["gent", "ghent", "gand"], ["luik", "liege", "luttich"], ["sevilla", "seville"],
  ["a coruna", "la coruna"], ["kobenhavn", "copenhagen", "kopenhagen"], ["sofia", "sofiya"], ["skopje", "skoplje"], ["podgorica"], ["sarajevo"]];
const EXO = new Map(); EXONYMS.forEach((g, i) => g.forEach((n) => EXO.set(n, i)));
// Serbian case endings of place names ("u Čačku", "u Novom Sadu", "u Sremskoj Mitrovici", "u Šapcu").
const SR_END = ["", "a", "e", "i", "o", "u", "om", "em", "oj", "og", "oga", "ome", "omu", "im", "ih", "ima", "ama"];
export function stemVariants(w) {
  const out = new Set([w]);
  if (/[aeiou]$/.test(w) && w.length > 3) out.add(w.slice(0, -1));
  // Fleeting a: Čačak -> Čačk-, Kragujevac -> Kragujevc-; with voicing: Šabac -> Šapc-.
  const m = w.match(/^(.*[^aeiou])a([^aeiou])$/);
  if (m && m[1].length >= 2) { out.add(m[1] + m[2]); out.add(m[1].replace(/b$/, "p").replace(/d$/, "t").replace(/g$/, "k").replace(/z$/, "s") + m[2]); }
  // Palatalisation before -i: Palanka -> Palanci, Bačka -> Bačkoj (k stays before -oj).
  for (const s of [...out]) { if (/k$/.test(s)) out.add(s.slice(0, -1) + "c"); if (/g$/.test(s)) out.add(s.slice(0, -1) + "z"); if (/h$/.test(s)) out.add(s.slice(0, -1) + "s"); }
  return [...out].filter((s) => s.length >= 2);
}
// One word of a value stands in a text word: the same word, or a stem variant plus a Serbian case ending.
export function wordForm(value, textWord) {
  if (value === textWord) return true;
  if (/\d/.test(value)) return false;
  for (const s of stemVariants(value)) if (textWord.startsWith(s) && SR_END.includes(textWord.slice(s.length))) return true;
  return false;
}
// Every word of the place (3+ letters) appears, in order-free form, among the words of the text.
function placeIn(place, text) {
  const pw = words(place).filter((w) => w.length >= 3), tw = words(text);
  return pw.length > 0 && pw.every((w) => tw.some((t) => wordForm(w, t)));
}
// Same place: equal names, an exonym of each other, or one named in the other's address ("Balanstraße 71b, 81541 München").
export function samePlace(a, b) {
  if (!a || !b) return null;
  const fa = words(a).join(" "), fb = words(b).join(" ");
  if (fa === fb) return true;
  const ga = [...EXO.keys()].filter((n) => (" " + fa + " ").includes(" " + n + " ")).map((n) => EXO.get(n));
  const gb = [...EXO.keys()].filter((n) => (" " + fb + " ").includes(" " + n + " ")).map((n) => EXO.get(n));
  if (ga.length && gb.length) return ga.some((g) => gb.includes(g));
  return placeIn(a, b) || placeIn(b, a);
}
function sameName(a, b) {
  if (!a || !b) return null;
  const x = coreName(a), y = coreName(b);
  if (!x || !y) return fold(a).trim() === fold(b).trim();
  return x === y;
}
// The same name in another grammatical case ("Novosadskog humanitarnog centra" for "Novosadski humanitarni centar",
// "Udruženja Zeleni Most" in a title): the same number of core words, each the other's word with a Serbian case ending
// (wordForm, either way). A possible match the member decides, never proof and never an automatic match.
export function declinedName(a, b) {
  const x = coreName(a).split(" ").filter(Boolean), y = coreName(b).split(" ").filter(Boolean);
  if (!x.length || x.length !== y.length || x.join(" ") === y.join(" ")) return false;
  return x.every((w, i) => w.length >= 3 && y[i].length >= 3 && (wordForm(w, y[i]) || wordForm(y[i], w)));
}
// Similar but not equal names (one contained in the other, or half the words shared): a possible match, never proof.
export function similarName(a, b) {
  const x = new Set(coreName(a).split(" ").filter(Boolean)), y = new Set(coreName(b).split(" ").filter(Boolean));
  if (!x.size || !y.size) return false;
  const inter = [...x].filter((w) => y.has(w)).length;
  return inter > 0 && (inter === Math.min(x.size, y.size) || inter / new Set([...x, ...y]).size >= 0.5);
}

// Remediation 12 Phase C (audit F-01): the one rule for which identity values count (names, anchors, the names digest,
// the identity revision). A value counts when its stored record has an admitted trust (site/org/schema.js trustOfRecord:
// a missing, malformed or pre-Phase-C confirmation record does not), or when the object is the model gate's output
// (src/org/modelgate.js gateProfile, marked with a symbol JSON cannot create), or input the caller itself built from a
// member's own words (site/org/schema.js memberInput: a non-enumerable _trusted). A _trusted key that is enumerable came
// from parsed JSON (a stored profile) and is not read: a key written into stored data must not make its values trusted.
const GATED = Symbol.for("eligiblecalls.r12.gated");
const markedInput = (p) => { const d = Object.getOwnPropertyDescriptor(p, "_trusted"); return !!d && d.value === true && d.enumerable === false; };
export function identityAdmitted(p, k) {
  if (!p || typeof p !== "object") return false;
  const v = p[k];
  if (typeof v !== "string" || !v.trim()) return false;
  if (p[GATED] === true || markedInput(p)) return true;
  const meta = p._meta && typeof p._meta === "object" && !Array.isArray(p._meta) ? p._meta : {};
  return ADMITTED.has(trustOfRecord(meta[k]));
}
const trusted = identityAdmitted;
void TRUSTED; void statusOf;

// Ownership of a registration number (5 December 2026, remediation 5, F8). A number found somewhere in a document is not
// evidence that it belongs to the document's subject: a statute may name a partner with the partner's number. A number
// establishes the source's identity only when its own quote ties it to the source's own legal name: the name (its core
// words, in order) comes before the number, and between them there is only a register label, a legal form of the name,
// punctuation, or the seat ("sa sedištem u Kraljevu", or the source's own stated seat); never a relation word (partner, member, founder, beneficiary,
// formerly ...), another organisation's legal form or another number. Anything else: the number neither establishes nor
// supports identity (it can still conflict).
const RELATION_STEMS = ["partner", "clan", "member", "osnivac", "osnivack", "founder", "korisnik", "beneficiar", "nosilac", "nosioc", "koordinator", "coordinator",
  "ugovor", "agreement", "contract", "mrez", "network", "saradnj", "cooperat", "izmedju", "between", "ranij", "formerly", "previous", "bivs", "prethodn",
  "zastup", "represent", "predstavlj", "pravni sledbenik", "successor", "predecessor", "naslednik", "parent", "subsidiar", "kcerk", "ogranak", "branch",
  // remediation 6 (A5-1): handovers and transfers, and the same relations in German and English
  "preuzim", "preuze", "predaj", "preda ", "predat", "prenos", "prenet", "prenel", "ustup", "handover", "hand over", "handed over", "takes over", "taken over", "took over", "transfer",
  "ubernimm", "uebernimm", "ubernahm", "ubergab", "uebergab", "ubertrag", "uebertrag", "mitglied", "grunder", "grundung", "netzwerk", "vertrag", "zwischen", "nachfolg", "vorgang",
  "ehemal", "fruher", "frueher", "tochter", "muttergesellschaft", "konsorti", "consorti", "begunstig", "beguenstig", "zuwendungsempf", "affiliat", "on behalf", "u ime ", "im namen",
  "donator", "donor", "sponzor", "sponsor", "membership", "signator", "potpisni", "potpisuj", "unterzeichn", "verbund", "savez", "federacij", "federation", "alliance", "allianz"];
export { RELATION_STEMS, LABEL_WORDS, SEAT_WORDS };
const LABEL_WORDS = new Set(["mb", "m", "b", "mbr", "maticni", "mat", "br", "broj", "pib", "p", "i", "poreski", "identifikacioni", "reg", "registarski", "registracioni", "registration", "number", "no", "nr", "nummer",
  "hra", "hrb", "vr", "gnr", "pr", "amtsgericht", "registergericht", "handelsregister", "vereinsregister", "apr", "organizacije", "udruzenja", "gradjana", "pravnog", "lica", "drustva", "privrednog", "preduzeca", "ustanove", "fondacije", "zaduzbine", "zadruge", "preduzetnika", "je", "is", "under", "pod", "brojem", "upisan", "upisano", "upisana", "registar", "registru", "register", "registered", "eingetragen", "im", "unter"]);
const SEAT_WORDS = new Set(["sa", "s", "sedistem", "sediste", "sedista", "u", "with", "seat", "in", "registered", "office", "mit", "sitz", "adresa", "address", "ulica", "ul", "bb", "broj"]);
const FORM_TOKENS = new Set(FORM_SEQ.filter(([, q]) => q.length === 1).map(([, q]) => q[0]));
export function registrationOwned(quote, legalName, number, seat = null) {
  const core = coreName(legalName).split(" ").filter(Boolean);
  const digits = String(number || "").replace(/\D/g, "");
  if (!core.length || digits.length < 4 || !quote) return false;
  // remediation 6: a relation word in front of the name ("formerly X, registration number …") makes the number another's
  if (nameQuotedAsOther(quote, legalName)) return false;
  const tok = fold(String(quote).replace(/\d+(?:[.\s-]\d+)*/g, (m) => " #" + m.replace(/\D/g, "") + " ")).replace(/[^a-z0-9#]+/g, " ").trim().split(" ").filter(Boolean);
  const j = tok.indexOf("#" + digits);
  if (j < 0) return false;
  // The last occurrence of the name's core words before the number.
  let end = -1;
  for (let i = 0; i + core.length <= j; i++) if (core.every((w, k) => tok[i + k] === w)) end = i + core.length;
  if (end < 0) return false;
  const between = tok.slice(end, j);
  if (between.length > 14) return false;
  // The name's own legal form directly after its core ("Zeleni Most d.o.o.") is part of the name.
  let i = 0;
  for (let guard = 0; guard < 3; guard++) {
    const seq = FORM_LONGEST.find((q) => q.every((x, k) => between[i + k] === x));
    if (!seq) break;
    i += seq.length;
  }
  const rest = between.slice(i);
  if (rest.some((w) => w.startsWith("#"))) return false;
  const joined = " " + rest.join(" ") + " ";
  if (RELATION_STEMS.some((st) => joined.includes(" " + st))) return false;
  if (rest.some((w) => FORM_TOKENS.has(w) && !LABEL_WORDS.has(w))) return false;
  // What remains: register-label words and a seat phrase (its place name is one or two words after "u" / "in").
  const seatWords = new Set(words(seat || "").filter((w) => w.length >= 3));
  // The place of a register court ("Amtsgericht München") belongs to the label.
  const allowed = rest.filter((w, k) => !LABEL_WORDS.has(w) && !SEAT_WORDS.has(w) && !seatWords.has(w) && !/^(amtsgericht|registergericht)$/.test(rest[k - 1] || ""));
  const seatAt = rest.findIndex((w) => w === "u" || w === "in");
  return allowed.length === 0 || (seatAt >= 0 && allowed.length <= 2 && allowed.every((w) => rest.indexOf(w) > seatAt && rest.indexOf(w) <= seatAt + 3));
}
// A legal name quoted as somebody else's: a relation word directly in front of it ("sa partnerom Udruženjem Zeleni Most",
// "member of the X network"). Such a quote does not state the source's own name.
export function nameQuotedAsOther(quote, legalName) {
  const core = coreName(legalName).split(" ").filter(Boolean);
  if (!core.length || !quote) return false;
  const tok = fold(String(quote)).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  for (let i = 0; i + core.length <= tok.length; i++) {
    if (!core.every((w, k) => tok[i + k] === w)) continue;
    const lead = " " + tok.slice(Math.max(0, i - 8), i).join(" ") + " ";   // remediation 6: 8 words, not 4 ("Ugovor između A i B")
    if (RELATION_STEMS.some((st) => lead.includes(" " + st))) return true;
  }
  return false;
}

// The anchors the profile's identity rests on (Remediation 12 Phase C, audit F-01 and F-02; architecture review RC4, A1):
// admitted values of the profile only (identityAdmitted). names: the admitted legal name and the admitted name;
// strongNames: the admitted legal name. Source decisions ("same" or a historical "matched"), their identity blocks and
// unrecorded or legacy values add nothing: a decision admits its own reading and nothing else. These names and anchors
// are what attribution reads (src/org/extract.js ownIdentity, src/org/subject.js attributionAnchors) and what the names
// digest binds (src/org/doctrust.js namesDigest).
export function profileIdentity(profile) {
  const p = profile || {};
  const id = { names: [], strongNames: [], legalName: null, registrationNumber: null, country: null, registeredOffice: null, city: null };
  if (trusted(p, "legalName")) { id.legalName = p.legalName.trim(); id.names.push(id.legalName); id.strongNames.push(id.legalName); }
  if (trusted(p, "name")) id.names.push(p.name.trim());
  // Other names a member declared (the name in another language, an abbreviation): names for attribution and for the
  // comparison of a source's legal name, never a legal name (strongNames). Each must still be specific on its own: an
  // abbreviation of 3 to 8 capitals or a name whose core (without its legal form) has two words or more.
  if (trusted(p, "otherNames")) for (const n of splitNames(p.otherNames)) {
    if (otherNameOk(n) && (/^[\p{Lu}][\p{Lu}\p{N}]{2,7}$/u.test(n) || coreName(n).split(" ").filter(Boolean).length >= 2)) id.names.push(n);
  }
  if (trusted(p, "registrationNumber")) id.registrationNumber = p.registrationNumber;
  if (trusted(p, "country")) id.country = p.country;
  if (trusted(p, "registeredOffice")) id.registeredOffice = p.registeredOffice;
  if (trusted(p, "city")) id.city = p.city;
  id.names = [...new Set(id.names)];
  return id;
}
// The organisation's attribution names (Phase C): profileIdentity's names, nothing else.
export const ownNamesOf = (profile) => profileIdentity(profile).names;

// Compare the profile's anchors with what a source states about itself.
// source: {legalName, registrationNumber, country, registeredOffice, otherEntities: [{name, relation}], fallback: [keys
// not stated in the identity block], block: whether the source has an identity block}.
// Returns {status: "match"|"mismatch"|"unresolved", reasons: [{code, profile, source}], possibleMatch, otherEntities}.
export function resolveIdentity(pid, source) {
  const s = source || {}, reasons = [], agree = [];
  const fb = new Set(s.fallback || []);                           // can block, never establish identity
  const office = pid.registeredOffice || pid.city;
  const reg = compareReg(pid.registrationNumber, s.registrationNumber, { countryA: pid.country, countryB: s.country });
  const place = samePlace(office, s.registeredOffice);
  if (reg === "different") reasons.push({ code: "registration_differs", profile: pid.registrationNumber, source: s.registrationNumber });
  // Different digits whose registers cannot be established: neither a conflict nor an agreement, and never a match.
  if (reg === "unknown") reasons.push({ code: "registration_not_comparable", profile: pid.registrationNumber, source: s.registrationNumber });
  if (reg === "same" && !fb.has("registrationNumber")) {
    // The same number identifies the organisation only in the same country, and for a German court register also at the
    // same seat (the register court).
    // Both the country and the court seat must be stated in the source's identity block: values from its other extracted
    // fields cannot complete the context (they may be the model's reading of the text, not the source's own statement).
    const sameCountry = !!pid.country && !!s.country && !fb.has("country") && pid.country === s.country;
    const court = isCourt(s.registrationNumber) || isCourt(pid.registrationNumber);
    const sameCourt = place === true && !fb.has("registeredOffice");
    // A number whose quote does not tie it to the source's own legal name (registrationOwned, F8) neither agrees nor matches.
    // Remediation 7: a number stated next to a name that is not established as the subject's own legal name says so
    // first, whatever the country context: it can never agree. (A number with no name at all keeps the context reason.)
    if (s.registrationOwned === false && s.legalName) reasons.push({ code: "registration_owner_unclear", profile: pid.registrationNumber, source: s.registrationNumber });
    else if (sameCountry && (!court || sameCourt)) { if (s.registrationOwned === false) reasons.push({ code: "registration_owner_unclear", profile: pid.registrationNumber, source: s.registrationNumber }); else agree.push("registration"); }
    else reasons.push({ code: "registration_context_missing", profile: [pid.registrationNumber, pid.country, court ? office : null].filter(Boolean).join(", "), source: [s.registrationNumber, s.country, court ? s.registeredOffice : null].filter(Boolean).join(", ") });
  }
  if (pid.country && s.country) {
    if (pid.country === s.country) agree.push("country");
    else reasons.push({ code: "country_differs", profile: pid.country, source: s.country });
  }
  const nameEq = s.legalName && pid.names.length ? pid.names.some((n) => sameName(n, s.legalName)) : null;
  if (nameEq === true && !fb.has("legalName")) agree.push("name");
  const possible = nameEq === false && pid.names.some((n) => similarName(n, s.legalName) || declinedName(n, s.legalName));
  const strongDiffers = nameEq === false && (pid.strongNames || []).length > 0;
  if (nameEq === false && !agree.includes("registration")) reasons.push({ code: possible ? "name_similar_only" : strongDiffers ? "legal_name_differs" : "name_differs", profile: pid.names.join(" / "), source: s.legalName });
  // Legal form, compared apart from the name: an explicit difference is a different legal entity; a form missing on
  // either side leaves identity open.
  let formAgrees = false;
  if (nameEq === true) {
    const fs = legalForms(s.legalName);
    const withForm = pid.names.filter((n) => sameName(n, s.legalName) && legalForms(n).size);
    if (fs.size && withForm.length) {
      if (withForm.some((n) => sameForms(legalForms(n), fs))) formAgrees = true;
      else reasons.push({ code: "legal_form_differs", profile: withForm.join(" / "), source: s.legalName });
    } else reasons.push({ code: "legal_form_unknown", profile: pid.names.join(" / "), source: s.legalName });
  }
  if (place === true && !fb.has("registeredOffice")) agree.push("office");
  if (place === false) reasons.push({ code: "office_differs", profile: office, source: s.registeredOffice });
  // A German company form registered in division A (partnerships) points at another entity of the group.
  if (s.registrationNumber && (parseReg(s.registrationNumber) || {}).register === "DE-HRA" && s.legalName && COMPANY_FORM.test(fold(s.legalName))) {
    reasons.push({ code: "register_division_inconsistent", source: `${s.legalName}, ${s.registrationNumber}` });
  }
  // Parts of one document that state different decisive identity values: never a match on the document's own data.
  if ((s.inconsistent || []).length) reasons.push({ code: "source_identity_inconsistent", source: s.inconsistent.map((x) => x.values.join(" / ")).join("; "), items: s.inconsistent.map((x) => x.key) });
  // Remediation 8: positive subject evidence that the rest of the document contradicts (another organisation's identity
  // stated as well): open, decided by a member.
  if (s.competing) reasons.push({ code: "competing_identity", source: s.legalName });
  // Identity values taken only from the extracted fields (no identity block): open, never a match on their own.
  if (s.block === false && (s.fallback || []).length) reasons.push({ code: "source_identity_missing", source: (s.fallback || []).join(", ") });
  const BLOCKING = ["registration_differs", "country_differs", "legal_name_differs", "legal_form_differs", "office_differs"];
  const SOFT = ["legal_form_unknown", "registration_context_missing", "source_identity_missing", "registration_owner_unclear", "competing_identity"];   // open, not a conflict
  const hard = reasons.filter((r) => !SOFT.includes(r.code));
  let status;
  if (reasons.some((r) => BLOCKING.includes(r.code))) status = "mismatch";
  else if (hard.length) status = "unresolved";
  else if (agree.includes("registration")) status = "match";
  else if (agree.includes("name") && formAgrees && agree.includes("office")) status = "match";
  else status = "unresolved";
  if (status === "unresolved" && !reasons.length) {
    const have = [s.legalName && "legal name", s.registrationNumber && "registration number", s.registeredOffice && "registered office", s.country && "country"].filter(Boolean);
    reasons.push({ code: !have.length ? "source_states_no_identity" : !pid.names.length && !pid.registrationNumber ? "profile_has_no_identity" : "not_enough_to_match", agree });
  }
  if (status === "match" && nameEq === false) reasons.push({ code: "name_changed_same_registration", profile: pid.names.join(" / "), source: s.legalName });
  // named (Quick setup v3, informational): the source's name and one of the profile's names compare equal, whatever the
  // source of that name (identity block or extracted field). It establishes nothing; the page uses it to ask a member
  // about such sources with one question (one decision per source is still recorded).
  return { status, reasons, agree, named: nameEq === true, possibleMatch: possible || (status !== "match" && nameEq === true) || false, otherEntities: (s.otherEntities || []).slice(0, 8) };
}

// The identity a source states about itself, from the verified extraction (src/org/extract.js): the identity block,
// else the extracted name, registration number, country and city fields.
// member: the identity as compared under a member's "same" decision (part states, src/org/identity.js partStates): the
// identity block's values count as the source's own (the member vouches for the document); a number is still owned only
// with its recorded ownership.
export function sourceIdentity(fields, { member = false } = {}) {
  const f = fields || {}, idb = f._identity || {}, fallback = [], fromFields = [];
  const block = ["legalName", "registrationNumber", "registeredOffice", "country"].some((k) => idb[k] && idb[k].value);
  // A value from the identity block, else one from the extracted fields (marked: it can block, never establish).
  const pick = (k, fks) => {
    if (idb[k] && idb[k].value) return idb[k].value;
    for (const fk of fks) if (f[fk] && f[fk].found && f[fk].value) { fallback.push(k); fromFields.push(k); return f[fk].value; }
    return null;
  };
  // Remediation 7 (A6-1): identity is established only with positive subject evidence recorded by the extraction
  // (src/org/subject.js): the legal name with subject: true (a document-type title or an own-legal-name field, quoted as
  // such), the number with owned: true, the seat and country with attached: true. Everything else, including every run
  // stored before these flags existed, can block, never establish identity (fallback): such a source is decided by a
  // member, never matched automatically.
  const rn = idb.registrationNumber, ln = idb.legalName;
  // Remediation 8 (A7-1, A7-2): the evidence counts only when the whole document (all parts, scope summed by
  // src/org/extract.js mergeIdentity) states no competing identity claim, and, for an own-legal-name field, names no other
  // organisation at all. A reading without a scope (made before remediation 8) is not evidence.
  const sc = idb.scope && typeof idb.scope === "object" ? idb.scope : null;
  const evidenced = !!(ln && ln.value && ln.subject === true && ["title", "label"].includes(ln.basis));
  const scopeOk = !!sc && Number.isInteger(sc.claims) && sc.claims === 0 && (ln && ln.basis === "label" ? Number.isInteger(sc.others) && sc.others === 0 : true);
  const subject = evidenced && scopeOk;
  // competing: shown to the member as the reason the source needs review: evidence that the whole document does not
  // support, or a source that names the organisation next to another identity claim.
  const competing = (evidenced && !scopeOk) || !!(ln && ln.value && ln.subject !== true && sc && Number.isInteger(sc.claims) && sc.claims > 0);
  const owned = !!(subject && rn && rn.value && rn.owned === true);
  const legalName = pick("legalName", ["legalName", "name"]);
  if (ln && ln.value && !subject && !member && !fallback.includes("legalName")) fallback.push("legalName");
  const country = pick("country", ["country"]), registeredOffice = pick("registeredOffice", ["registeredOffice", "city"]);
  for (const k of ["country", "registeredOffice"]) if (idb[k] && idb[k].value && !member && !(subject && idb[k].attached === true) && !fallback.includes(k)) fallback.push(k);
  return {
    registrationOwned: owned,
    subjectBasis: subject ? ln.basis : null,
    competing,
    legalName,
    registrationNumber: pick("registrationNumber", ["registrationNumber"]),
    country,
    registeredOffice,
    otherEntities: Array.isArray(idb.otherEntities) ? idb.otherEntities : [],
    // fromFields: values taken from the extracted fields, not from the identity block (a member's decision records the
    // block's values, never these)
    fallback, fromFields, block, inconsistent: identityConflicts(idb),
  };
}

// The other values of an identity item that later parts of a document stated (src/org/extract.js mergeIdentity), in the
// current form whatever form the run was stored in ([{value, evidence}], or one string in runs stored before 4 Dec 2026).
export function alsoOf(item) {
  const a = item && item.also;
  if (!a) return [];
  return (Array.isArray(a) ? a : [a]).map((x) => (typeof x === "string" ? { value: x } : x)).filter((x) => x && typeof x.value === "string" && x.value.trim());
}
// Decisive items on which the parts of one document disagree. Spelling variants of one value are not a disagreement:
// names are compared by their core and legal form, numbers by register and digits (numbers of different registers, such
// as MB and PIB, are not comparable and do not disagree; different digits whose registers cannot be established do
// disagree, so a document cannot match on either of them), places by samePlace, countries by code.
const DIFFERENT = {
  legalName: (a, b) => sameName(a, b) === false || (legalForms(a).size > 0 && legalForms(b).size > 0 && !sameForms(legalForms(a), legalForms(b))),
  registrationNumber: (a, b, country) => ["different", "unknown"].includes(compareReg(a, b, { countryA: country, countryB: country })),
  registeredOffice: (a, b) => samePlace(a, b) === false,
  country: (a, b) => String(a).toUpperCase() !== String(b).toUpperCase(),
};
export function identityConflicts(idb) {
  const out = [];
  for (const k of Object.keys(DIFFERENT)) {
    const it = idb && idb[k];
    if (!it || typeof it.value !== "string") continue;
    const values = [it.value, ...alsoOf(it).map((x) => x.value)];
    const country = idb.country && typeof idb.country.value === "string" ? idb.country.value.toUpperCase() : null;
    const differ = values.some((a, i) => values.slice(i + 1).some((b) => DIFFERENT[k](a, b, country)));
    if (differ) out.push({ key: k, values });
  }
  return out;
}

// Parts of a document whose parts disagree on identity (sourceIdentity(...).inconsistent), each compared with the
// organisation's own anchors: "agrees" (states identity that agrees with the profile, and nothing that conflicts),
// "conflicting" (states identity that conflicts with the profile, or that cannot be compared with it), "unstated" (states
// no decisive identity, or the profile has nothing to compare with). Only parts that agree are released by a member's
// "same" decision; the others stay held back until a member approves each one (src/org/api.js).
const PART_CONFLICT = ["registration_differs", "registration_not_comparable", "country_differs", "legal_name_differs", "legal_form_differs", "office_differs", "name_differs", "name_similar_only", "register_division_inconsistent"];
export function partStates(fields, pid) {
  const out = {};
  for (const [n, p] of Object.entries((fields && fields._parts) || {})) {
    const idb = (p && p.identity) || {};
    if (!["legalName", "registrationNumber", "registeredOffice", "country"].some((k) => idb[k] && idb[k].value)) { out[n] = "unstated"; continue; }
    // Under a member's decision (remediation 7): a part agrees when the values it states are the profile's, with or
    // without subject evidence of its own; a part that names other values still conflicts and stays held back.
    const r = resolveIdentity(pid, sourceIdentity({ _identity: idb }, { member: true }));
    out[n] = r.reasons.some((x) => PART_CONFLICT.includes(x.code)) ? "conflicting"
      : (r.agree || []).some((a) => ["name", "registration", "office"].includes(a)) ? "agrees" : "unstated";
  }
  return out;
}
// The record kept with a member's decision about a document whose parts disagree: which run, which items disagree, the
// state of each part, how many parts the document has, and the parts a member approved one by one. A run stored before
// parts were recorded has no part data: "legacy", nothing of it is released.
export function conflictRecord(runId, fields, profile) {
  const items = identityConflicts((fields && fields._identity) || {}).map((x) => x.key);
  if (!items.length) return null;
  const parts = partStates(fields, profileIdentity(profile));
  return { run: runId, items, of: (fields && fields._of) || null, parts, approved: [], ...(Object.keys(parts).length ? {} : { legacy: true }) };
}
// Part numbers a decision releases: parts that agree with the profile and parts a member approved.
export function releasedParts(conflict) {
  if (!conflict) return null;
  const out = new Set(Object.entries(conflict.parts || {}).filter(([, st]) => st === "agrees").map(([n]) => +n));
  for (const a of conflict.approved || []) out.add(+a.part);
  return out;
}

// ---------- Identity anchors and the identity revision (remediation 6: A5-3, A5-10, A5-11) ----------
// The anchors are the trusted values (user_confirmed or independently verified) of the fields the identity check reads.
// Each is reduced to a canonical form, so that equivalent writings are equal and different identities are not:
//   - legal name and name: the core name (folded: Latin script, lower case, no diacritics or punctuation) plus the class
//     of its legal form ("Udruženje", "Udruzenje" and "Udruženje građana" are equal; "Fondacija" is not);
//   - registration number: register and digits ("MB 28123456" equals "MB 28.123.456"; a bare 8-digit number of a Serbian
//     organisation is its MB); an ambiguous value is kept apart;
//   - seat and city: folded words ("Kraljevo", "KRALJEVO" and "Краљево" are equal); country: its code.
// anchorsOf stores which anchors had a value and a SHA-256 digest of their canonical values (no short or public hash).
// The identity revision (profile._identityRev) is kept by the server alone (src/org/api.js saveProfile): it rises
// whenever a trusted anchor that had a value changes or loses it. A document decision names the revision it was made
// under; once the revision rises, the decision never applies again, even if the old values come back (sticky).
export const ANCHOR_KEYS = ["legalName", "name", "registrationNumber", "registeredOffice", "city", "country"];
export const identityRev = (p) => (p && Number.isInteger(p._identityRev) && p._identityRev >= 0 ? p._identityRev : 0);
const hexOf = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const nameCanon = (v) => coreName(v) + "|" + [...legalForms(v)].sort().join("+");
const placeCanon = (v) => words(v).join(" ");
function regCanon(v, country) {
  const p = parseReg(v);
  if (!p) return "?" + words(v).join(" ");
  if (p.ambiguous) return "?" + p.number + "|" + words(v).join(" ");
  const r = registerOf(p, country, null) || p.register || "bare";
  return r + ":" + p.number + (p.suffix ? "/" + p.suffix : "");
}
// Memoised by the values and statuses themselves (a page state checks many documents against one profile).
const CANON = new Map();
export function anchorCanon(profile) {
  const p = profile || {};
  const ck = ANCHOR_KEYS.map((k) => (identityAdmitted(p, k) ? "a" : "n") + "\u0001" + String(p[k] ?? "")).join("\u0002");
  const hit = CANON.get(ck);
  if (hit) return hit;
  const c = Object.freeze(anchorCanonOf(p));
  if (CANON.size > 64) CANON.delete(CANON.keys().next().value);
  CANON.set(ck, c);
  return c;
}
function anchorCanonOf(p) {
  const t = (k) => identityAdmitted(p, k);
  const country = t("country") ? String(p.country).trim().toUpperCase() : "";
  return {
    legalName: t("legalName") ? nameCanon(p.legalName) : "",
    name: t("name") ? nameCanon(p.name) : "",
    registrationNumber: t("registrationNumber") ? regCanon(p.registrationNumber, country || null) : "",
    registeredOffice: t("registeredOffice") ? placeCanon(p.registeredOffice) : "",
    city: t("city") ? placeCanon(p.city) : "",
    country,
  };
}
const DIGEST = new Map();
const digestOf = (c, mask) => {
  const msg = ANCHOR_KEYS.filter((_, i) => mask & (1 << i)).map((k) => k + "=" + c[k]).join("\n");
  let d = DIGEST.get(msg);
  if (!d) { d = hexOf(sha256(msg)); if (DIGEST.size > 64) DIGEST.delete(DIGEST.keys().next().value); DIGEST.set(msg, d); }
  return d;
};
export function anchorsOf(profile) {
  const c = anchorCanon(profile);
  const mask = ANCHOR_KEYS.reduce((m, k, i) => (c[k] ? m | (1 << i) : m), 0);
  return "a3:" + mask.toString(16).padStart(2, "0") + digestOf(c, mask);
}
// Against a stored value: whether the anchors that had a value then are equal now (same), and which have a value now
// that had none then (added). null when the stored value is not in this format.
export function anchorsCheck(stored, profile) {
  const m = /^a3:([0-9a-f]{2})([0-9a-f]{64})$/.exec(String(stored || ""));
  if (!m) return null;
  const mask = parseInt(m[1], 16), c = anchorCanon(profile);
  return { same: digestOf(c, mask) === m[2], added: ANCHOR_KEYS.filter((k, i) => !(mask & (1 << i)) && c[k]) };
}
// The identity revision of a profile about to be saved, from the profile before the save. Never taken from the client.
export function nextIdentityRev(prev, next) {
  const a = anchorCanon(prev), b = anchorCanon(next);
  return identityRev(prev) + (ANCHOR_KEYS.some((k) => a[k] && a[k] !== b[k]) ? 1 : 0);
}

// Whether a member's or the server's decision about a document still applies (remediation 6). A decision names the
// reading (run) it was made on, the identity revision and the anchors at that time.
//   - "ok": same reading, same revision, the anchors that had a value then are equal now, and any anchor added since does
//     not conflict with the document (a document whose parts disagree: no released part conflicts with it);
//   - "stale": the revision rose (a trusted anchor changed or was removed, at any time since, even if changed back), the
//     anchors differ, or an added anchor conflicts with the document: nothing of it is released, approvals included,
//     until a member decides again;
//   - "legacy": a decision stored before revisions (no run, no revision, or anchors in an earlier format): nothing is
//     released; the document is read and decided again;
//   - "other_run": the decision is about another reading of the document (a re-read never inherits a decision);
//   - "none", "related", "different": no decision, or a decision that never releases anything.
// run: {id, fields} of the run being used (the fields without fingerprints are enough), or null.
// Remediation 7 (A6-1): an automatic decision ("matched", set by the server) counts only when it recorded the positive
// subject evidence it rests on (evidence: "title" or "label"). Matches recorded before (from an opening position, a
// registration number next to a name …) are not trusted: the source is decided again, by a member unless it now matches
// with evidence.
// Remediation 12 (R-D6) and Phase C (audit F-01): a stored "matched" decision, with or without evidence, is no decision:
// it releases nothing and needs a member's decision (needs_review). Only a member's "same" can be "ok".
export function documentDecision(rec, profile, run) {
  if (!rec) return { state: "none" };
  if (rec.decision === "matched") return { state: "needs_review" };
  if (rec.decision !== "same") return { state: rec.decision };
  return decisionState(rec, profile, run);
}
function decisionState(rec, profile, run) {
  if (!rec.run || !Number.isInteger(rec.rev) || !/^a3:/.test(rec.anchors || "")) return { state: "legacy" };
  if (run && run.id !== rec.run) return { state: "other_run" };
  if (rec.rev !== identityRev(profile)) return { state: "stale" };
  const ch = anchorsCheck(rec.anchors, profile);
  if (!ch || !ch.same) return { state: "stale" };
  if (!ch.added.length) return { state: "ok" };
  const f = run && run.fields;
  if (!f) return { state: "stale" };
  const pid = profileIdentity(profile);
  if (identityConflicts(f._identity || {}).length) {
    const st = partStates(f, pid), rel = releasedParts(rec.conflict) || new Set(), approved = new Set(((rec.conflict && rec.conflict.approved) || []).map((a) => +a.part));
    if ([...rel].every((n) => approved.has(n) || st[n] !== "conflicting")) return { state: "ok", added: ch.added };
  } else if (resolveIdentity(pid, sourceIdentity(f)).status !== "mismatch") return { state: "ok", added: ch.added };
  return { state: "stale" };
}

// Key of a source in profile._sources: a document by the fingerprint of its text, a website by its host.
export function sourceKey(kind, ref) {
  if (kind === "web") { try { return "web:" + new URL(/^https?:/i.test(ref) ? ref : "https://" + ref).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; } }
  const h = String(ref || "").replace(/[^\w.:-]/g, "").slice(0, 190);
  return h ? "doc:" + h : null;
}

void FIELD;
