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
//   - match: the registration numbers are equal and nothing conflicts (country, registered office), or the legal
//     names are equal and the registered offices are equal and nothing conflicts. A single matching attribute
//     (only a similar name, only the city) never establishes identity.
//   - mismatch: the registration numbers differ, or the countries differ, or the registered legal names differ (unless
//     the registration numbers match: a renamed organisation keeps its number), or the registered offices differ.
//   - unresolved: not enough to decide (a document without identity data, a profile without anchors, a similar name,
//     a name that differs only from the display name a member typed). It blocks the source just as a mismatch does.
// Activity, mission or sector similarity is never used. Other companies a source mentions (a brand owner, a parent,
// a merger partner) are reported but never prove identity or succession.
// Anything other than "match" keeps every value of the source out of the profile until a member decides.

import { FIELD, metaStatus, TRUSTED } from "../../site/org/schema.js";
import { toLatin } from "../../site/org/templates.js";

const fold = (s) => toLatin(String(s || "")).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj").replace(/ß/g, "ss");
const words = (s) => fold(s).replace(/[„“”"'’‘«»]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

// Words that state a legal form or a generic kind of organisation; left out when two names are compared, so
// "Udruženje Zeleni Srem" and "Zeleni Srem" are the same name, and "Siemens Energy AG" and "Siemens Energy" too.
const FORM_WORDS = new Set(("udruzenje udruzenja udruzenju gradjana drustvo doo d o o ad a d jp jkp ustanova fondacija zaduzbina zadruga preduzece " +
  "ag gmbh mbh kg kgaa se ev e v eg ug ohg verein stiftung gemeinnutzige ggmbh " +
  "ltd limited plc llc inc corp corporation company co association foundation " +
  "sa s a sas sarl sl s l srl spa asbl vzw bv b v nv n v vof stichting vereniging asociacion fundacion " +
  "the of za i and und et y").split(" "));
export const coreName = (s) => words(s).filter((w) => !FORM_WORDS.has(w)).join(" ");

// Legal-form tokens that tell the register division in Germany (HRB for companies, HRA for partnerships).
const COMPANY_FORM = /\b(ag|gmbh|se|kgaa|ggmbh)\b/;

// Registration numbers: letters and digits only, upper case ("HRB 252528" -> "HRB252528"). A number given without the
// register prefix on one side is compared by its digits.
export function regKey(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function sameReg(a, b) {
  const x = regKey(a), y = regKey(b);
  if (!x || !y) return null;
  if (x === y) return true;
  const dx = x.replace(/\D/g, ""), dy = y.replace(/\D/g, "");
  const lx = x.replace(/\d/g, ""), ly = y.replace(/\d/g, "");
  if (dx && dx === dy && (!lx || !ly)) return true;
  return false;
}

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
// Similar but not equal names (one contained in the other, or half the words shared): a possible match, never proof.
export function similarName(a, b) {
  const x = new Set(coreName(a).split(" ").filter(Boolean)), y = new Set(coreName(b).split(" ").filter(Boolean));
  if (!x.size || !y.size) return false;
  const inter = [...x].filter((w) => y.has(w)).length;
  return inter > 0 && (inter === Math.min(x.size, y.size) || inter / new Set([...x, ...y]).size >= 0.5);
}

const trusted = (p, k) => p && p[k] !== undefined && p[k] !== null && p[k] !== "" && TRUSTED.has(metaStatus((p._meta || {})[k]));

// The anchors the profile's identity rests on. names: every name the organisation is known by (legal name, profile
// name, names of confirmed sources); the rest is one value each, the first one known.
export function profileIdentity(profile) {
  const p = profile || {};
  // strongNames: registered legal names (the profile's legal name, names of confirmed sources). names adds the display
  // name, which a member may have typed as a short or provisional name: a difference from it alone is not a mismatch.
  const id = { names: [], strongNames: [], legalName: null, registrationNumber: null, country: null, registeredOffice: null, city: null };
  if (trusted(p, "legalName")) { id.legalName = p.legalName; id.names.push(p.legalName); id.strongNames.push(p.legalName); }
  if (trusted(p, "name")) id.names.push(p.name);
  if (trusted(p, "registrationNumber")) id.registrationNumber = p.registrationNumber;
  if (trusted(p, "country")) id.country = p.country;
  if (trusted(p, "registeredOffice")) id.registeredOffice = p.registeredOffice;
  if (trusted(p, "city")) id.city = p.city;
  for (const s of Object.values(p._sources || {})) {
    if (!["same", "matched"].includes(s.decision) || !s.identity) continue;
    const x = s.identity;
    if (x.legalName) { id.names.push(x.legalName); id.strongNames.push(x.legalName); if (!id.legalName) id.legalName = x.legalName; }
    if (x.registrationNumber && !id.registrationNumber) id.registrationNumber = x.registrationNumber;
    if (x.country && !id.country) id.country = x.country;
    if (x.registeredOffice && !id.registeredOffice) id.registeredOffice = x.registeredOffice;
  }
  id.names = [...new Set(id.names.filter(Boolean))];
  id.strongNames = [...new Set(id.strongNames.filter(Boolean))];
  return id;
}

// Compare the profile's anchors with what a source states about itself.
// source: {legalName, registrationNumber, country, registeredOffice, otherEntities: [{name, relation}]}
// Returns {status: "match"|"mismatch"|"unresolved", reasons: [{code, profile, source}], possibleMatch, otherEntities}.
export function resolveIdentity(pid, source) {
  const s = source || {}, reasons = [], agree = [];
  const office = pid.registeredOffice || pid.city;
  const reg = sameReg(pid.registrationNumber, s.registrationNumber);
  if (reg === true) agree.push("registration");
  if (reg === false) reasons.push({ code: "registration_differs", profile: pid.registrationNumber, source: s.registrationNumber });
  if (pid.country && s.country) {
    if (pid.country === s.country) agree.push("country");
    else reasons.push({ code: "country_differs", profile: pid.country, source: s.country });
  }
  const nameEq = s.legalName && pid.names.length ? pid.names.some((n) => sameName(n, s.legalName)) : null;
  if (nameEq === true) agree.push("name");
  const possible = nameEq === false && pid.names.some((n) => similarName(n, s.legalName));
  const strongDiffers = nameEq === false && (pid.strongNames || []).length > 0;
  if (nameEq === false && reg !== true) reasons.push({ code: possible ? "name_similar_only" : strongDiffers ? "legal_name_differs" : "name_differs", profile: pid.names.join(" / "), source: s.legalName });
  const place = samePlace(office, s.registeredOffice);
  if (place === true) agree.push("office");
  if (place === false) reasons.push({ code: "office_differs", profile: office, source: s.registeredOffice });
  // A German company form registered in division A (partnerships) points at another entity of the group.
  if (s.registrationNumber && /^HRA/.test(regKey(s.registrationNumber)) && s.legalName && COMPANY_FORM.test(fold(s.legalName))) {
    reasons.push({ code: "register_division_inconsistent", source: `${s.legalName}, ${s.registrationNumber}` });
  }
  let status;
  if (reasons.length) status = reasons.some((r) => ["registration_differs", "country_differs", "legal_name_differs", "office_differs"].includes(r.code)) ? "mismatch" : "unresolved";
  else if (agree.includes("registration")) status = "match";
  else if (agree.includes("name") && agree.includes("office")) status = "match";
  else status = "unresolved";
  if (status === "unresolved" && !reasons.length) {
    const have = [s.legalName && "legal name", s.registrationNumber && "registration number", s.registeredOffice && "registered office", s.country && "country"].filter(Boolean);
    reasons.push({ code: !have.length ? "source_states_no_identity" : !pid.names.length && !pid.registrationNumber ? "profile_has_no_identity" : "not_enough_to_match", agree });
  }
  if (status === "match" && nameEq === false) reasons.push({ code: "name_changed_same_registration", profile: pid.names.join(" / "), source: s.legalName });
  return { status, reasons, agree, possibleMatch: possible || false, otherEntities: (s.otherEntities || []).slice(0, 8) };
}

// The identity a source states about itself, from the verified extraction (src/org/extract.js): the identity block,
// else the extracted name, registration number, country and city fields.
export function sourceIdentity(fields) {
  const f = fields || {}, idb = f._identity || {};
  const pick = (k, fk) => (idb[k] && idb[k].value) || (fk && f[fk] && f[fk].found ? f[fk].value : null);
  return {
    legalName: pick("legalName", "legalName") || pick(null, "name"),
    registrationNumber: pick("registrationNumber", "registrationNumber"),
    country: pick("country", "country"),
    registeredOffice: pick("registeredOffice", "registeredOffice") || pick(null, "city"),
    otherEntities: Array.isArray(idb.otherEntities) ? idb.otherEntities : [],
  };
}

// Key of a source in profile._sources: a document by the fingerprint of its text, a website by its host.
export function sourceKey(kind, ref) {
  if (kind === "web") { try { return "web:" + new URL(/^https?:/i.test(ref) ? ref : "https://" + ref).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; } }
  const h = String(ref || "").replace(/[^\w.:-]/g, "").slice(0, 190);
  return h ? "doc:" + h : null;
}

void FIELD;
