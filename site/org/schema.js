// Organisation profile: one schema for the browser form, the API validation and the AI extraction.
// Plain ES module. Served to the browser from /org/schema.js and imported by src/org/*.
import { equivalent, changedFieldsCanon } from "./canon.js";

export const ORG_TYPES = [
  // id, applicant categories of the call data (taxonomy.json "applicants") the type falls under, legal entity?
  { id: "ngo", en: "NGO / association", sr: "Udruženje / NVO", cats: ["ngo", "organisation"], legal: true },
  { id: "foundation", en: "Foundation or endowment", sr: "Fondacija ili zadužbina", cats: ["ngo", "organisation"], legal: true },
  { id: "social-enterprise", en: "Social enterprise or cooperative", sr: "Socijalno preduzeće ili zadruga", cats: ["ngo", "sme", "organisation"], legal: true },
  { id: "public-authority", en: "Public authority (local, regional, national)", sr: "Javni organ (lokalni, pokrajinski, republički)", cats: ["public", "organisation"], legal: true },
  { id: "public-body", en: "Other public body or institution", sr: "Druga javna ustanova", cats: ["public", "organisation"], legal: true },
  { id: "university", en: "University or higher education institution", sr: "Univerzitet ili visokoškolska ustanova", cats: ["university", "organisation"], legal: true },
  { id: "research", en: "Research organisation", sr: "Istraživačka organizacija", cats: ["university", "organisation"], legal: true },
  { id: "school", en: "School (primary or secondary)", sr: "Škola (osnovna ili srednja)", cats: ["organisation"], legal: true },
  { id: "vet", en: "VET provider or training centre", sr: "Ustanova za stručno obrazovanje ili centar za obuku", cats: ["organisation"], legal: true },
  { id: "adult-education", en: "Adult education organisation", sr: "Organizacija za obrazovanje odraslih", cats: ["organisation"], legal: true },
  { id: "sme", en: "Company: micro, small or medium (SME)", sr: "Preduzeće: mikro, malo ili srednje (MSP)", cats: ["sme", "organisation"], legal: true },
  { id: "startup", en: "Startup", sr: "Startap", cats: ["startup", "sme", "organisation"], legal: true },
  { id: "company", en: "Large company", sr: "Veliko preduzeće", cats: ["organisation"], legal: true },
  { id: "cultural", en: "Cultural organisation (museum, theatre, gallery, library)", sr: "Ustanova kulture (muzej, pozorište, galerija, biblioteka)", cats: ["organisation"], legal: true },
  { id: "informal-group", en: "Informal group (not registered)", sr: "Neformalna grupa (nije registrovana)", cats: [], legal: false },
  { id: "other", en: "Other legal entity", sr: "Drugo pravno lice", cats: ["organisation"], legal: true },
];

export const TARGET_GROUPS = [
  ["children", "Children", "Deca"], ["youth", "Young people", "Mladi"], ["students", "Students", "Studenti"],
  ["adults", "Adult learners", "Odrasli polaznici"], ["teachers", "Teachers and educators", "Nastavnici i edukatori"],
  ["youth-workers", "Youth workers", "Omladinski radnici"], ["fewer-opportunities", "People with fewer opportunities", "Osobe sa manje mogućnosti"],
  ["disabilities", "People with disabilities", "Osobe sa invaliditetom"], ["women", "Women and girls", "Žene i devojčice"],
  ["minorities", "Ethnic minorities, including Roma", "Nacionalne manjine, uključujući Rome"], ["migrants", "Migrants and refugees", "Migranti i izbeglice"],
  ["elderly", "Older people", "Starije osobe"], ["unemployed", "Unemployed people", "Nezaposleni"], ["rural", "Rural communities", "Ruralne zajednice"],
  ["artists", "Artists and cultural professionals", "Umetnici i profesionalci u kulturi"], ["researchers", "Researchers", "Istraživači"],
  ["smes", "SMEs and entrepreneurs", "MSP i preduzetnici"], ["public-sector", "Public sector staff", "Zaposleni u javnom sektoru"],
  ["civil-society", "Civil society organisations", "Organizacije civilnog društva"], ["general-public", "General public", "Šira javnost"],
].map(([id, en, sr]) => ({ id, en, sr }));

export const SCOPES = [["local", "Local", "Lokalni"], ["regional", "Regional", "Regionalni"], ["national", "National", "Nacionalni"], ["international", "International", "Međunarodni"]].map(([id, en, sr]) => ({ id, en, sr }));
export const EXPERIENCE = [["none", "None", "Nema"], ["partner", "As partner", "Kao partner"], ["coordinator", "As coordinator", "Kao koordinator"], ["both", "As partner and as coordinator", "Kao partner i kao koordinator"]].map(([id, en, sr]) => ({ id, en, sr }));

// kind: text (one line), long (text area), int, year, enum (one of), multi (list of ids), url, bool, countries
// w: weight of the field in older versions of the completeness percentage (kept for reference). req: needed for any
// eligibility check. core: one of the 12 fields matching reads (CORE_FIELDS); the profile is 100% complete when all 12
// are filled. Every other field is extra detail for applications and never counts as missing.
export const FIELDS = [
  { id: "name", kind: "text", max: 200, w: 4, req: true, en: "Organisation name", sr: "Naziv organizacije" },
  // Other names a member declares for the organisation: the name in another language, a translation, an abbreviation
  // ("Novi Sad Humanitarian Centre", "NSHC"). Admitted like the name (src/org/identity.js profileIdentity): attribution
  // and the identity comparison read them as the organisation's names. Never read from a source by the model (noExtract).
  { id: "otherNames", kind: "names", max: 300, w: 0, optional: true, noExtract: true, en: "Other names (optional)", sr: "Drugi nazivi (opciono)" },
  // Identity of the legal entity the profile represents (src/org/identity.js compares sources with it).
  { id: "legalName", kind: "text", max: 200, w: 0, optional: true, en: "Registered legal name (optional)", sr: "Pun registrovani naziv (opciono)" },
  { id: "registeredOffice", kind: "text", max: 200, w: 0, optional: true, en: "Registered office (optional)", sr: "Registrovano sedište (opciono)" },
  { id: "orgType", kind: "enum", options: ORG_TYPES, w: 6, req: true, en: "Organisation type", sr: "Vrsta organizacije" },
  { id: "country", kind: "country", w: 6, req: true, en: "Country of establishment", sr: "Država sedišta" },
  { id: "city", kind: "text", max: 120, w: 1, en: "City", sr: "Grad" },
  { id: "registrationNumber", kind: "text", max: 60, w: 1, optional: true, en: "Registration number (optional)", sr: "Matični broj (opciono)" },
  { id: "oid", kind: "text", max: 20, w: 1, optional: true, en: "Erasmus+ OID or EU PIC (optional)", sr: "Erasmus+ OID ili EU PIC (opciono)" },
  { id: "yearEstablished", kind: "year", w: 4, en: "Year of establishment", sr: "Godina osnivanja" },
  { id: "website", kind: "url", w: 2, en: "Website", sr: "Veb-sajt" },
  { id: "description", kind: "long", max: 3000, w: 6, en: "Organisation description", sr: "Opis organizacije" },
  { id: "mission", kind: "long", max: 2000, w: 5, en: "Mission and vision", sr: "Misija i vizija" },
  { id: "objectives", kind: "long", max: 3000, w: 6, en: "Main objectives", sr: "Glavni ciljevi" },
  { id: "activityAreas", kind: "multi", source: "sectors", w: 7, en: "Areas of activity", sr: "Oblasti delovanja" },
  { id: "targetGroups", kind: "multi", options: TARGET_GROUPS, w: 6, en: "Target groups", sr: "Ciljne grupe" },
  { id: "previousProjects", kind: "long", max: 4000, w: 6, en: "Previous projects and experience", sr: "Prethodni projekti i iskustvo" },
  { id: "employees", kind: "int", max: 1000000, w: 2, en: "Number of employees", sr: "Broj zaposlenih" },
  { id: "volunteers", kind: "int", max: 1000000, w: 2, en: "Number of volunteers", sr: "Broj volontera" },
  { id: "geoScope", kind: "enum", options: SCOPES, w: 2, en: "Geographic scope of activities", sr: "Geografski obuhvat aktivnosti" },
  { id: "euFunding", kind: "enum", options: EXPERIENCE, w: 4, en: "Experience with EU-funded projects", sr: "Iskustvo sa projektima finansiranim od EU" },
  { id: "erasmus", kind: "enum", options: EXPERIENCE, w: 3, en: "Previous Erasmus+ participation", sr: "Prethodno učešće u Erasmus+" },
  { id: "fundingDetails", kind: "long", max: 3000, w: 3, en: "Details of EU and Erasmus+ projects", sr: "Detalji EU i Erasmus+ projekata" },
  { id: "eche", kind: "bool", w: 0, en: "Holds an Erasmus Charter for Higher Education (ECHE)", sr: "Ima Erasmus povelju za visoko obrazovanje (ECHE)" },
  { id: "partnerCountries", kind: "countries", w: 3, en: "Countries of existing international partners", sr: "Države postojećih međunarodnih partnera" },
  { id: "partnerships", kind: "long", max: 3000, w: 3, en: "Existing partnerships and networks", sr: "Postojeća partnerstva i mreže" },
  { id: "infrastructure", kind: "long", max: 2000, w: 2, en: "Infrastructure and resources", sr: "Infrastruktura i resursi" },
  { id: "capacity", kind: "long", max: 2000, w: 3, en: "Financial and administrative capacity", sr: "Finansijski i administrativni kapacitet" },
  { id: "expertise", kind: "long", max: 3000, w: 4, en: "Expertise and competencies", sr: "Stručnost i kompetencije" },
];
export const FIELD = Object.fromEntries(FIELDS.map((f) => [f.id, f]));
export const SOURCES = ["manual", "document", "web", "assistant"];   // assistant: written by the profile assistant from the named sources
export const CONFIDENCE = ["high", "medium", "low"];
// Trust status of a profile value (see src/org/trust.js for who may set which). Two vocabularies, one meaning:
//   status (R10 key, used by the page and older code)  trust (Remediation 12 key, authoritative)
//   unverified                                         legacy_unverified   a value from before Remediation 12 that no
//                                                                         member declared; or any record without trust
//   user_confirmed                                     member_declared     a member typed it, or confirmed one legacy value
//   user_confirmed                                     member_confirmed    a member confirmed one claim (document,
//                                                                         website or assistant)
//   independently_verified                             registry_verified   checked by server code against a register
//                                                                         (no writer in Remediation 12)
// A pending claim is never a stored value: it has no record and is not in the profile.
export const STATUSES = ["unverified", "user_confirmed", "independently_verified"];
export const TRUST_LEVELS = ["legacy_unverified", "member_declared", "member_confirmed", "registry_verified"];
export const TRUST_TO_STATUS = { legacy_unverified: "unverified", member_declared: "user_confirmed", member_confirmed: "user_confirmed", registry_verified: "independently_verified" };
// Values with these statuses are inputs of matching, eligibility checks, the official AI check and model prompts
// (trustedProfile; src/org/modelgate.js). ADMITTED is the same set in the Remediation 12 vocabulary.
export const TRUSTED = new Set(["user_confirmed", "independently_verified"]);
export const ADMITTED = new Set(["member_declared", "member_confirmed", "registry_verified"]);
// What a member decided about a source (a document or a website): which organisation it is about.
//   same      the source is about this legal organisation (its data may fill the profile, unconfirmed)
//   related   about a related entity (brand owner, parent, subsidiary, predecessor): kept for reference, never applied
//   different about another organisation: never applied, never used by the assistant
//   matched   set by the server: identity established from the source itself (registration number, or legal name and seat)
// matched: no longer written (Remediation 12, R-D6); a stored "matched" decision counts as no decision.
export const SOURCE_DECISIONS = ["same", "related", "different", "matched"];
export const RELATIONS = ["brand", "parent", "subsidiary", "predecessor", "successor", "other"];

const isStr = (v) => typeof v === "string";
const clip = (s, n) => String(s).replace(/\u0000/g, "").trim().slice(0, n);

// Validate one value. Returns { ok, value } or { ok: false, error }. ctx: { countries:Set, sectors:Set, year }
// Other names (kind "names"): separated by semicolons or line breaks, at most MAX_OTHER_NAMES. Each must be specific
// enough to stand for this organisation alone: two or more name words, or an abbreviation of 3 to 8 capital letters
// ("NSHC", "BOŠ"). One ordinary word ("Centar", "Udruženje", "Fondacija") is refused: it would also name other
// organisations' sentences as this one's.
export const MAX_OTHER_NAMES = 4;
const NAME_WORD = /[\p{L}\p{N}]+/gu;
export const splitNames = (v) => [...new Set(String(v || "").split(/[;\n]+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean))];
export function otherNameOk(n) {
  const s = String(n || "").trim();
  if (!s || s.length > 120) return false;
  if (/^[\p{Lu}][\p{Lu}\p{N}]{2,7}$/u.test(s)) return true;
  return (s.match(NAME_WORD) || []).filter((w) => w.length >= 2).length >= 2;
}
export function cleanValue(f, v, ctx) {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return { ok: true, value: null };
  switch (f.kind) {
    case "text": case "long":
      if (!isStr(v)) return { ok: false, error: "text" };
      return { ok: true, value: clip(v, f.max || 2000) || null };
    case "names": {
      if (!isStr(v)) return { ok: false, error: "names" };
      const list = splitNames(v);
      if (!list.length) return { ok: true, value: null };
      if (list.length > MAX_OTHER_NAMES || list.some((n) => !otherNameOk(n))) return { ok: false, error: "names" };
      return { ok: true, value: clip(list.join("; "), f.max || 300) };
    }
    case "url": {
      if (!isStr(v)) return { ok: false, error: "url" };
      let s = v.trim(); if (!/^https?:\/\//i.test(s)) s = "https://" + s;
      try { const u = new URL(s); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return { ok: false, error: "url" }; return { ok: true, value: u.href.slice(0, 300) }; }
      catch { return { ok: false, error: "url" }; }
    }
    case "int": { const n = typeof v === "number" ? v : isStr(v) && /^\s*\d+\s*$/.test(v) ? +v : NaN; return Number.isInteger(n) && n >= 0 && n <= (f.max || 1e9) ? { ok: true, value: n } : { ok: false, error: "int" }; }
    case "year": { const n = typeof v === "number" ? v : isStr(v) && /^\s*\d{4}\s*$/.test(v) ? +v : NaN; return Number.isInteger(n) && n >= 1800 && n <= (ctx.year || 2100) ? { ok: true, value: n } : { ok: false, error: "year" }; }
    case "bool": return typeof v === "boolean" ? { ok: true, value: v } : { ok: false, error: "bool" };
    case "enum": return f.options.some((o) => o.id === v) ? { ok: true, value: v } : { ok: false, error: "enum" };
    case "country": return isStr(v) && ctx.countries.has(v.toUpperCase()) ? { ok: true, value: v.toUpperCase() } : { ok: false, error: "country" };
    case "countries": case "multi": {
      if (!Array.isArray(v)) return { ok: false, error: "list" };
      const allowed = f.kind === "countries" ? ctx.countries : f.source === "sectors" ? ctx.sectors : new Set(f.options.map((o) => o.id));
      const out = [...new Set(v.filter(isStr).map((x) => (f.kind === "countries" ? x.toUpperCase() : x)))];
      if (out.some((x) => !allowed.has(x))) return { ok: false, error: "option" };
      return { ok: true, value: out.slice(0, 60) };
    }
  }
  return { ok: false, error: "kind" };
}

// List fields whose legacy "manual" records cannot be trusted: until 30 November 2026 the profile form recorded a list
// as typed by the member when only the order of its items differed from the form's order, so an untouched list from a
// document, a website or the assistant could carry {source: "manual", verified: true}. Such a record reads as unverified
// until a member confirms the list (POST /api/orgs/:id/profile/confirm writes an explicit status). The rule looks only
// at the record's shape and the field: no date, note, organisation or client data decides it.
export const LEGACY_REVIEW_FIELDS = new Set(["activityAreas", "targetGroups", "partnerCountries"]);
export function legacyReview(m, field) {
  if (!LEGACY_REVIEW_FIELDS.has(field) || !m || typeof m !== "object") return false;
  // Remediation 12 closure (2026-12-09): after the status migration such a list keeps its explanation (the migration
  // records it as legacy_unverified with the class earlier_form_list, src/org/migrate.js)
  if (m.trust === "legacy_unverified" && m.legacy && typeof m.legacy === "object" && m.legacy.class === "earlier_form_list") return true;
  return !STATUSES.includes(m.status) && m.verified === true && (m.source || "manual") === "manual";
}

// Status of a stored provenance record of a field (Remediation 12). A record with a valid trust key has that trust; any
// other record, and a missing record, reads as unverified (legacy_unverified): nothing shows that a member declared
// it. There is no exception for a profile without records (review F-11): input that is the member's own is marked with
// memberInput() below.
// Remediation 12 Phase C (audit F-01, F-02): a member_confirmed record counts only when the claim it confirms was read
// under the attribution policy of Phase C or later (apv, src/org/policy.js APV). Before it, attribution names and anchors
// could include untrusted legal names, automatic "matched" decisions, other documents' decisions and the model's
// identity block, so a confirmed claim may be another organisation's statement. Such a record reads as
// legacy_unverified: the value and the record stay, nothing is rebound, and a member confirms the value again.
export const MIN_CLAIM_APV = 13;
export function trustOfRecord(m) {
  if (!m || typeof m !== "object" || !TRUST_LEVELS.includes(m.trust)) return "legacy_unverified";
  if (m.trust === "member_confirmed" && !(Number.isInteger(m.apv) && m.apv >= MIN_CLAIM_APV)) return "legacy_unverified";
  return m.trust;
}
// Remediation 12 (review F-11): a missing, empty or malformed _meta never shows trust. A profile without records reads
// every value as unverified. Input the caller itself built from a member's own words (a visitor's eligibility answers,
// a project's text joined to trusted facts) is marked explicitly with memberInput() and is the member's own.
export function metaStatus(m, field) {
  void field;
  return TRUST_TO_STATUS[trustOfRecord(m)];
}
// PC-01 (Phase C independent audit, 11 December 2026): the only marker of input that is already trusted as a whole is a
// non-enumerable own _trusted property set in memory by memberInput, trustedProfile, projectMatchInput or gateProfile.
// Parsed JSON (a stored profile row, an API body) can only create enumerable properties, so a _trusted key in stored data
// is never trust, whatever its value (true, a string, an object). src/org/identity.js identityAdmitted applies the same rule.
export function markedTrusted(p) {
  if (!p || typeof p !== "object") return false;
  const d = Object.getOwnPropertyDescriptor(p, "_trusted");
  return !!d && d.enumerable === false && d.value === true;
}
export function memberInput(obj) {
  const o = obj || {};
  if (!markedTrusted(o)) Object.defineProperty(o, "_trusted", { value: true, enumerable: false, configurable: true });
  return o;
}
// The R10 rule for list records saved between 13 and 30 November 2026; kept for the page's explanation only.
// Provenance of one field: where the value came from, the quote it rests on, when, and its trust status.
export function cleanMeta(m, field) {
  if (!m || typeof m !== "object") return null;
  const out = { source: SOURCES.includes(m.source) ? m.source : "manual", status: metaStatus(m, field) };
  if (TRUST_LEVELS.includes(m.trust)) { out.trust = m.trust; out.verified = m.trust !== "legacy_unverified"; }
  for (const k of ["claim", "valueHash", "gp", "legacyClass"]) if (isStr(m[k])) out[k] = clip(m[k], 200);
  if (Number.isInteger(m.apv)) out.apv = m.apv;
  if (isStr(m.sourceName)) out.sourceName = clip(m.sourceName, 160);
  if (isStr(m.sourceUrl) && /^https?:\/\//.test(m.sourceUrl)) out.sourceUrl = clip(m.sourceUrl, 300);
  if (isStr(m.sourceKey)) out.sourceKey = clip(m.sourceKey, 200);
  if (isStr(m.evidence)) out.evidence = clip(m.evidence, 500);
  if (CONFIDENCE.includes(m.confidence)) out.confidence = m.confidence;
  if (isStr(m.at)) out.at = clip(m.at, 30);
  if (isStr(m.confirmedAt)) out.confirmedAt = clip(m.confirmedAt, 30);
  if (isStr(m.confirmedBy)) out.confirmedBy = clip(m.confirmedBy, 40);
  if (isStr(m.verifiedBy)) out.verifiedBy = clip(m.verifiedBy, 160);
  // A value from a part of a document that disagrees on identity, applied only after a member approved that part. The
  // marker stays with the value (also after confirmation), so its origin is never lost.
  if (m.conflict && typeof m.conflict === "object") {
    const c = m.conflict, parts = Array.isArray(c.parts) ? c.parts.filter((n) => Number.isInteger(n) && n > 0 && n <= 20).slice(0, 20) : [];
    if (parts.length) out.conflict = { parts, items: Array.isArray(c.items) ? c.items.filter(isStr).map((x) => clip(x, 40)).slice(0, 8) : [],
      ...(isStr(c.run) ? { run: clip(c.run, 40) } : {}), ...(isStr(c.approvedAt) ? { approvedAt: clip(c.approvedAt, 30) } : {}), ...(isStr(c.approvedBy) ? { approvedBy: clip(c.approvedBy, 40) } : {}) };
  }
  return out;
}
// The conflict record of a source decision (src/org/identity.js conflictRecord), validated.
const PART_STATES = ["agrees", "conflicting", "unstated"];
function cleanConflict(c) {
  if (!c || typeof c !== "object" || !isStr(c.run)) return null;
  const parts = {};
  for (const [n, st] of Object.entries(c.parts && typeof c.parts === "object" ? c.parts : {}).slice(0, 20)) if (/^\d{1,2}$/.test(n) && PART_STATES.includes(st)) parts[n] = st;
  const approved = (Array.isArray(c.approved) ? c.approved : []).filter((a) => a && Number.isInteger(a.part) && parts[a.part] && parts[a.part] !== "agrees")
    .map((a) => ({ part: a.part, ...(isStr(a.by) ? { by: clip(a.by, 40) } : {}), ...(isStr(a.at) ? { at: clip(a.at, 30) } : {}) })).slice(0, 20);
  return { run: clip(c.run, 40), items: Array.isArray(c.items) ? c.items.filter(isStr).map((x) => clip(x, 40)).slice(0, 8) : [], of: Number.isInteger(c.of) ? c.of : null, parts, approved, ...(c.legacy === true ? { legacy: true } : {}) };
}

// One source decision (profile._sources[key]): what a member or the server decided about a document or website.
const IDENTITY_KEYS = ["legalName", "registrationNumber", "registeredOffice", "country"];
export function cleanSource(s) {
  if (!s || typeof s !== "object" || !SOURCE_DECISIONS.includes(s.decision)) return null;
  const out = { kind: s.kind === "web" ? "web" : "document", decision: s.decision };
  if (isStr(s.name)) out.name = clip(s.name, 160);
  if (s.decision === "related" && RELATIONS.includes(s.relation)) out.relation = s.relation;
  if (s.identity && typeof s.identity === "object") {
    const id = {};
    for (const k of IDENTITY_KEYS) if (isStr(s.identity[k]) && s.identity[k].trim()) id[k] = clip(s.identity[k], 200);
    if (Object.keys(id).length) out.identity = id;
  }
  if (isStr(s.at)) out.at = clip(s.at, 30);
  if (isStr(s.by)) out.by = clip(s.by, 40);
  // The extraction run the decision is about, and the profile's identity anchors when it was made (anchorsOf): a decision
  // about a document applies only to that run and only while the identity revision and the anchors are unchanged (src/org/identity.js documentDecision).
  if (isStr(s.run) && /^[0-9a-f]{24}$/.test(s.run)) out.run = s.run;
  if (isStr(s.anchors) && /^a3:[0-9a-f]{66}$/.test(s.anchors)) out.anchors = s.anchors;
  // The positive subject evidence an automatic match ("matched") rests on (src/org/subject.js): set by the server only.
  if (s.decision === "matched" && ["title", "label"].includes(s.evidence)) out.evidence = s.evidence;
  // The identity revision the decision was made under (set by the server, never by the page).
  if (Number.isInteger(s.rev) && s.rev >= 0) out.rev = s.rev;
  if (Number.isInteger(s.read) && s.read >= 1 && s.read <= 20) out.read = s.read;
  const conflict = cleanConflict(s.conflict);
  if (conflict) out.conflict = conflict;
  return out;
}

// Whole profile. Unknown keys are dropped. Returns { profile, errors: {field: code} }.
export function cleanProfile(input, ctx) {
  const profile = {}, errors = {}, meta = {}, sources = {};
  const src = input && typeof input === "object" ? input : {};
  for (const f of FIELDS) {
    const r = cleanValue(f, src[f.id], ctx);
    if (!r.ok) { errors[f.id] = r.error; continue; }
    if (r.value !== null) profile[f.id] = r.value;
  }
  for (const [k, m] of Object.entries((src._meta && typeof src._meta === "object") ? src._meta : {})) {
    if (FIELD[k] && profile[k] !== undefined) { const c = cleanMeta(m, k); if (c) meta[k] = c; }
  }
  if (Object.keys(meta).length) profile._meta = meta;
  for (const [k, s] of Object.entries((src._sources && typeof src._sources === "object") ? src._sources : {}).slice(0, 100)) {
    const c = cleanSource(s); if (c && /^(doc|web):[^\s]{1,190}$/.test(k)) sources[k] = c;
  }
  if (Object.keys(sources).length) profile._sources = sources;
  return { profile, errors };
}

// The profile's identity anchors and the identity revision are kept on the server (src/org/identity.js anchorsOf,
// identityRev; src/org/api.js saveProfile): a full SHA-256 digest of the canonical trusted values, and a revision that
// rises whenever a trusted anchor changes (remediation 6, A5-3, A5-10, A5-11).

// Trust status of one field of a profile ("missing" when the field is empty).
export function statusOf(profile, id) {
  const p = profile || {}, v = p[id];
  if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return "missing";
  if (markedTrusted(p)) return "user_confirmed";   // explicit member input (memberInput, projectMatchInput, gateProfile); PC-01
  const meta = p._meta && typeof p._meta === "object" && !Array.isArray(p._meta) ? p._meta : {};
  return metaStatus(meta[id], id);
}
// The fields whose value is unverified only because of the legacy list rule (shown with their own explanation).
export function legacyReviewFields(profile) {
  const p = profile || {}, meta = p._meta || {};
  return FIELDS.map((f) => f.id).filter((id) => statusOf(p, id) === "unverified" && legacyReview(meta[id], id));
}
// The fields that have a value but are not trusted (unverified).
export function untrustedFields(profile) {
  return FIELDS.map((f) => f.id).filter((id) => statusOf(profile, id) === "unverified");
}

// Version of the trust policy: which records count as trusted (statuses, the legacy list rule). An official AI check is
// stored with this version and with the fields that were trusted when it ran (src/org/official.js). A check made under
// another policy, or with other trusted fields, no longer applies, even when the profile version has not changed.
export const TRUST_POLICY = "2026-12-11-r12c";   // Phase C: confirmations under APV 12 no longer trusted (trustOfRecord)
// Trust of one field in the Remediation 12 vocabulary ("missing" when the field is empty).
export function trustOf(profile, id) {
  const st = statusOf(profile, id);
  if (st === "missing") return "missing";
  if (markedTrusted(profile)) return "member_declared";   // PC-01: in-memory marker only
  const meta = (profile || {})._meta;
  const m = meta && typeof meta === "object" && !Array.isArray(meta) ? meta[id] : null;
  return trustOfRecord(m);
}
export function trustedFieldIds(profile) {
  return FIELDS.map((f) => f.id).filter((id) => TRUSTED.has(statusOf(profile, id)));
}
// Whether a stored official check applies to the profile now: "current", or why not: "version" (made with another
// profile version), "policy" (made before the current trust policy) or "trusted" (other values were trusted then).
export function checkState(check, profile, version) {
  if (!check || check.profileVersion !== version) return "version";
  const t = check.trust;
  if (!t || t.policy !== TRUST_POLICY) return "policy";
  if (JSON.stringify(t.fields || []) !== JSON.stringify(trustedFieldIds(profile))) return "trusted";
  return "current";
}
export function currentChecks(checks, profile, version) {
  return (checks || []).filter((x) => checkState(x, profile, version) === "current");
}

// The profile as matching, eligibility checks and the official AI check may use it: only values a member typed or
// accepted (user_confirmed) and values checked by the server (independently_verified). Unverified values from
// documents, websites and the assistant are left out, so they cannot raise a score or satisfy a condition. English
// copies (textEn) are kept only for trusted fields. The same input object gives the same output object, so callers
// that memoise by object (rules.js profileText) keep working.
const TRUST_MEMO = new WeakMap();
export function trustedProfile(profile) {
  const p = profile || {};
  if (markedTrusted(p)) return p;   // PC-01: a stored _trusted key returns nothing more than the trusted fields
  if (TRUST_MEMO.has(p)) return TRUST_MEMO.get(p);
  const out = {};
  for (const f of FIELDS) if (TRUSTED.has(statusOf(p, f.id))) out[f.id] = p[f.id];
  if (p.textEn && typeof p.textEn === "object") {
    const te = {};
    for (const [k, v] of Object.entries(p.textEn)) if (out[k] !== undefined) te[k] = v;
    if (Object.keys(te).length) out.textEn = te;
  }
  Object.defineProperty(out, "_trusted", { value: true, enumerable: false });
  if (typeof p === "object") TRUST_MEMO.set(p, out);
  return out;
}

// Input for matching one of the organisation's own projects with calls (Project Generator, site/org/projects.js). Two
// kinds of information, kept apart on purpose:
//   - organisation facts: only the trusted profile (trustedProfile), so eligibility, type, country, capacity and the
//     other organisation-level inputs follow the trust policy exactly as everywhere else;
//   - the project's own text, which the member wrote for this project: it stands in for the organisation's free text and
//     decides the theme. It is project input, not a profile value: it is never stored in the profile and gives the
//     profile's description no status.
// The organisation's own free text (description, mission, objectives, expertise) and its English copies are left out, so
// the project, not the organisation's general activity, decides the thematic match.
const ORG_FREE_TEXT = new Set(["description", "mission", "objectives", "expertise", "textEn"]);
export function projectMatchInput(profile, projectText) {
  const org = trustedProfile(profile || {}), out = {};
  for (const [k, v] of Object.entries(org)) if (!ORG_FREE_TEXT.has(k)) out[k] = v;
  const text = String(projectText || "").trim();
  if (text) out.description = text;
  // Already reduced to trusted organisation facts plus project input: assess must not filter it again by the profile's
  // provenance records (it has none), which would drop the project text.
  Object.defineProperty(out, "_trusted", { value: true, enumerable: false });
  return out;
}

// Two values of a field are the same value when their canonical forms are equal (site/org/canon.js; N-01: symmetric,
// lists compared as sets, Unicode NFC, spacing, number type and web-address form). Without a field: compared as text.
export function sameValue(a, b, field = null) {
  const f = field && FIELD[field] ? FIELD[field] : Array.isArray(a) || Array.isArray(b) ? { id: "", kind: "multi" } : { id: "", kind: "text" };
  if (!field && (typeof a === "number" || typeof b === "number")) return String(a) === String(b);
  return equivalent(f, a, b);
}

// Completeness (December 2026): the share of the 12 fields matching reads (CORE_FIELDS) that are filled, each counting
// the same, and the empty ones in the order a member is asked about them. 100% means matching has everything it uses;
// the other fields are extra detail for applications and never count as missing.
export const CORE_FIELDS = ["orgType", "country", "activityAreas", "targetGroups", "yearEstablished", "employees", "volunteers", "euFunding", "erasmus", "partnerCountries", "previousProjects", "partnerships"];
export function completeness(profile) {
  const p = profile || {};
  const filled = (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);
  const missing = CORE_FIELDS.filter((id) => !filled(p[id]));
  return { pct: Math.round((100 * (CORE_FIELDS.length - missing.length)) / CORE_FIELDS.length), missing, done: CORE_FIELDS.length - missing.length, total: CORE_FIELDS.length };
}

// Fields whose value changed between two versions: semantic changes only (site/org/canon.js equivalent). A save that only
// changes spacing, list order or number representation changes no field (A-02).
export function changedFields(a, b) {
  return changedFieldsCanon(FIELDS, a, b);
}

export function contextFrom(taxonomy, year = new Date().getUTCFullYear()) {
  return { countries: new Set(taxonomy.countries.map((c) => c.id)), sectors: new Set(taxonomy.sectors.map((s) => s.id)), year };
}
