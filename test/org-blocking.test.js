// node test/org-blocking.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model)
// Regression tests for the three blocking findings of the second independent audit (4 December 2026):
//   H1  a document whose parts state different identity details cannot establish identity;
//   H2  country and court seat from outside the identity block never complete a registration number's context;
//   M1  the Project Generator matches a project by its own text, with only trusted organisation facts.
// Synthetic organisations and documents only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { resolveIdentity, sourceIdentity, profileIdentity, identityConflicts } from "../src/org/identity.js";
import { projectMatchInput, trustedProfile, statusOf } from "../site/org/schema.js";
import { assess } from "../site/org/rules.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { memberInput } from "../site/org/schema.js";
// Remediation 12 conversion (docs/r12/test-changes.md section 3): the automatic fill (/apply) is expressed with
// test/r12/legacy-compat.mjs (a member confirming tier E claims of a reading the member decided "same"); a profile built
// in the test is the member's own input (memberInput, review F-11); trusted fixture records carry the trust key.

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-04T15:00:00Z");
let script = () => "{}";
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "500", MAX_ORGS_PER_USER: "40",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 40 } }]); } },
};
const fetchImpl = async () => new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.81", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
  if (cookie) h.cookie = cookie;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, now: NOW, fetchImpl });
  const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; }
  return { status: r.status, j };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const r = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env, now: NOW, fetchImpl });
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await signIn("blocking-owner@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
const compat = legacyCompat({ env, call, cookie: owner, now: () => Date.now() });
const pI = (p) => profileIdentity(p && !p._meta && !p._trusted ? memberInput({ ...p }) : p);
async function orgWith(name, profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  return r.j.id;
}
// One document in parts: each part gets its own scripted model answer (identity block and fields with quotes from that part).
async function upload(org, parts, hash) {
  let runId = null;
  for (const [i, p] of parts.entries()) {
    script = () => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
    const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text: p.text, part: i + 1, parts: parts.length, fresh: true, sourceHash: hash, ...(runId ? { runId } : {}) } });
    assert.equal(x.status, 200, JSON.stringify(x.j));
    runId = x.j.id;
  }
  const a = await compat.apply(org, runId);
  assert.equal(a.status, 200, JSON.stringify(a.j));
  return { runId, result: a.j.result, stored: JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(runId).fields) };
}
const q = (value, evidence) => ({ value, evidence });

// ======================================================================== H1 identity across document parts
const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
// Remediation 7 (A6-1): part 1 starts with a title that names the organisation ("Izveštaj o radu Udruženja Zeleni Most"),
// the positive subject evidence an automatic match now needs. Before, the report title named no organisation and the
// first organisation named in the opening was taken as the subject.
const PART1 = { text: "Izveštaj o radu Udruženja Zeleni Most za 2025, deo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo. Udruženje je u 2025. imalo 8 zaposlenih.",
  identity: { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "matični broj 28123456"), registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "sedište Kraljevo") },
  fields: { employees: { value: 8, evidence: "imalo 8 zaposlenih", confidence: "high" } } };
const PART2 = { text: "IZVEŠTAJ O RADU 2025, deo 2. Udruženje Zeleni Most, matični broj 28999999, sedište Čačak. Udruženje ima 77 volontera i radi u školama.",
  identity: { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28999999"), registrationNumber: q("28999999", "matični broj 28999999"), registeredOffice: q("Čačak", "sedište Čačak") },
  fields: { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera", confidence: "high" } } };

await t("H1 (audit ID-MP): part 2 states another MB and seat: not a match, nothing applied, no identity anchor, not usable by the assistant", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const before = await get(org);
  const { result, stored } = await upload(org, [PART1, PART2], "zeleni-most-izvestaj");
  assert.notEqual(result.identity.status, "match");
  assert.equal(result.blocked, true);
  assert.ok(result.identity.reasons.some((r) => r.code === "source_identity_inconsistent"), JSON.stringify(result.identity.reasons));
  // the later values are kept for review, with their quotes
  assert.deepEqual(stored._identity.registrationNumber.also, [{ value: "28999999", evidence: "matični broj 28999999" }]);
  assert.deepEqual(stored._identity.registeredOffice.also.map((x) => x.value), ["Čačak"]);
  const after = await get(org);
  assert.equal(after.version, before.version, "no new profile version");
  assert.equal(after.profile.volunteers, undefined); assert.equal(after.profile.employees, undefined);
  assert.equal((after.profile._sources || {})["doc:zeleni-most-izvestaj"], undefined, "not recorded as matched");
  // The assistant: the document is not a usable source.
  script = () => "Answer that must not be produced.";
  const before2 = seen.length;
  const a = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { question: "Koliko volontera ima udruženje?", passages: [{ source: "zeleni-most-izvestaj.pdf", hash: "zeleni-most-izvestaj", text: PART2.text }] } });
  assert.equal(a.status, 409, JSON.stringify(a.j)); assert.equal(a.j.error, "no_confirmed_sources");
  assert.equal(seen.length, before2, "no model call with the conflicting document");
});
await t("H1: a member's \"same\" decision lets the document be used, but its conflicting items never become identity anchors", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const { runId } = await upload(org, [PART1, PART2], "zeleni-most-odluka");
  const d = await call("POST", `/api/orgs/${org}/extractions/${runId}/identity`, { cookie: owner, body: { decision: "same" } });
  assert.equal(d.status, 200, JSON.stringify(d.j));
  const p = (await get(org)).profile;
  const src = p._sources["doc:zeleni-most-odluka"];
  assert.equal(src.decision, "same");
  assert.equal(src.identity.registrationNumber, undefined, "conflicting MB not an anchor");
  assert.equal(src.identity.registeredOffice, undefined, "conflicting seat not an anchor");
  assert.equal(src.identity.legalName, "Udruženje Zeleni Most", "the consistent legal name is kept");
  // Since the R1 fix (4 Dec 2026): "same" releases only the part that agrees with the profile. Part 2 (another MB and seat)
  // stays held back, so its volunteers are not applied; part 1's employees are, unverified.
  // Remediation 12 (changed expectation): a decision applies nothing; the released part's value is a pending claim the
  // member may confirm, the held part's value is rejected (held_part)
  assert.equal(p.volunteers, undefined, "values of the held-back part are not applied");
  assert.equal(p.employees, undefined, "a decision applies nothing");
  const cl = (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.filter((c) => c.originId === runId);
  assert.equal(cl.find((c) => c.field === "volunteers").reason, "held_part");
  assert.equal(cl.find((c) => c.field === "employees").state, "pending");
  // the organisation's anchors still name only its own MB
  assert.equal(pI(p).registrationNumber, "MB 28123456");
});
await t("H1: different legal forms across parts block; different seats across parts block; repeated identical values do not", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const form = await upload(org, [PART1, { ...PART2, text: "Deo 2. Fondacija Zeleni Most, sedište Kraljevo, dodeljuje stipendije mladima u celoj Srbiji i ima 3 zaposlena.",
    identity: { legalName: q("Fondacija Zeleni Most", "Fondacija Zeleni Most, sedište Kraljevo") }, fields: {} }], "forma");
  assert.notEqual(form.result.identity.status, "match");
  assert.deepEqual(identityConflicts(form.stored._identity).map((x) => x.key), ["legalName"]);
  const seat = await upload(org, [PART1, { ...PART2, text: "Deo 2. Udruženje Zeleni Most, sedište Čačak, ulica Gradsko šetalište 4, telefon kancelarije udruženja.",
    identity: { registeredOffice: q("Čačak", "sedište Čačak") }, fields: {} }], "sediste");
  assert.notEqual(seat.result.identity.status, "match");
  assert.deepEqual(identityConflicts(seat.stored._identity).map((x) => x.key), ["registeredOffice"]);
  const same = await upload(org, [PART1, { ...PART1, text: PART1.text.replace("deo 1", "deo 2").replace("8 zaposlenih", "8 zaposlenih u kancelariji"),
    fields: { volunteers: { value: 20, evidence: "imalo 8 zaposlenih u kancelariji", confidence: "low" } } }], "isti");
  assert.equal(same.result.identity.status, "match", JSON.stringify(same.result.identity.reasons));
  assert.deepEqual(identityConflicts(same.stored._identity), []);
  assert.equal(same.stored._identity.registrationNumber.also, undefined, "the same value twice is not stored twice");
});
await t("H1: spelling variants across parts are not a conflict (case forms of the seat, MB written with and without the label)", () => {
  const idb = { legalName: { value: "Udruženje Zeleni Most", also: [{ value: "UDRUŽENJE ZELENI MOST" }, { value: "Удружење Зелени Мост" }] },
    registrationNumber: { value: "28123456", also: [{ value: "MB 28123456" }, { value: "PIB 101234567" }] }, registeredOffice: { value: "Kraljevo", also: [{ value: "Kraljevu" }] } };
  assert.deepEqual(identityConflicts(idb), [], "MB and PIB are different registers, not a conflict");
  // a run stored before the fix (one string in also) is read too
  assert.deepEqual(identityConflicts({ registrationNumber: { value: "28123456", also: "28999999" } }).map((x) => x.key), ["registrationNumber"]);
});
await t("H1: a later part without identity data changes nothing; a document without decisive identity data stays unresolved", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const later = await upload(org, [PART1, { text: "Deo 2. Aktivnosti u 2025. godini: radionice u školama, akcije čišćenja reke Ibar i javne tribine o klimi.", identity: {}, fields: {} }], "kasnije");
  assert.equal(later.result.identity.status, "match");
  const none = await upload(org, [{ text: "Godišnji plan: radionice u školama, akcije čišćenja reke Ibar, javne tribine o klimatskim promenama i rad sa volonterima.", identity: {}, fields: {} },
    { text: "Plan za 2026: nove radionice, saradnja sa lokalnom samoupravom i školama, kampanja na društvenim mrežama i letnji kamp.", identity: {}, fields: {} }], "bez-identiteta");
  assert.equal(none.result.identity.status, "unresolved"); assert.equal(none.result.blocked, true);
});

// ======================================================================== H2 registration context only from the identity block
// Remediation 7 (A6-1): identity blocks written by hand carry the flags the extraction records with positive subject
// evidence (legal name: subject, basis; number: owned; seat and country: attached). A block without them is a run stored
// before those flags existed and never matches automatically (test/org-remediation7.test.js).
// Remediation 8: these H2 tests check the register-context rules (country, court seat), not subject evidence; the hand-made
// blocks also carry the scope a reading records (no other organisation, no competing claim). Subject evidence itself is
// tested on real texts in test/org-remediation8.test.js.
const evidenced = (idb) => ({ ...Object.fromEntries(Object.entries(idb).map(([k, v]) => [k, k === "legalName" ? { ...v, subject: true, basis: "label" } : k === "registrationNumber" ? { ...v, owned: !!idb.legalName } : ["country", "registeredOffice"].includes(k) ? { ...v, attached: true } : v])), scope: { others: 0, claims: 0 } });
const fieldsOf = (idb, extra) => ({ _identity: evidenced(idb), ...extra });
const found = (value) => ({ value, evidence: "x", confidence: "high", found: true });
await t("H2: MB in the identity block, RS and Niš only in the extracted fields: not a match", () => {
  const sid = sourceIdentity(fieldsOf({ registrationNumber: q("28123456", "matični broj 28123456") }, { country: found("RS"), city: found("Niš") }));
  assert.deepEqual(sid.fallback.sort(), ["country", "registeredOffice"]);
  const r = resolveIdentity(pI({ name: "Alfa d.o.o.", legalName: "Alfa d.o.o.", registrationNumber: "28123456", country: "RS", city: "Niš" }), sid);
  assert.notEqual(r.status, "match"); assert.ok(r.reasons.some((x) => x.code === "registration_context_missing"), JSON.stringify(r.reasons));
});
await t("H2: HRB and DE in the identity block, München only in the extracted fields: not a match", () => {
  const sid = sourceIdentity(fieldsOf({ registrationNumber: q("HRB 1234", "HRB 1234"), country: q("DE", "Amtsgericht") }, { city: found("München") }));
  const r = resolveIdentity(pI({ name: "Beta GmbH", legalName: "Beta GmbH", registrationNumber: "HRB 1234", country: "DE", registeredOffice: "München" }), sid);
  assert.notEqual(r.status, "match"); assert.ok(r.reasons.some((x) => x.code === "registration_context_missing"));
});
await t("H2: explicit country and court seat in the identity block still match; missing, different country and different court do not", () => {
  const pid = pI({ name: "Beta GmbH", legalName: "Beta GmbH", registrationNumber: "HRB 1234", country: "DE", registeredOffice: "München" });
  // Remediation 5 (F8): a number establishes identity only when its quote ties it to the source's own legal name. The
  // source here is the renamed company (another legal name, same register entry), so only the registration can match.
  const blk = (o) => sourceIdentity(fieldsOf({ legalName: q("Beta Holding GmbH", "Beta Holding GmbH"), registrationNumber: q("HRB 1234", "Beta Holding GmbH, HRB 1234"), ...o }, {}));
  assert.equal(resolveIdentity(pid, blk({ country: q("DE", "x"), registeredOffice: q("München", "Sitz München") })).status, "match");
  assert.notEqual(resolveIdentity(pid, blk({ registeredOffice: q("München", "Sitz München") })).status, "match", "missing country");
  assert.equal(resolveIdentity(pid, blk({ country: q("AT", "x"), registeredOffice: q("München", "x") })).status, "mismatch", "different country");
  assert.equal(resolveIdentity(pid, blk({ country: q("DE", "x"), registeredOffice: q("Berlin", "Sitz Berlin") })).status, "mismatch", "different court seat");
  const rs = pI({ name: "Alfa d.o.o.", legalName: "Alfa d.o.o.", registrationNumber: "28123456", country: "RS" });
  assert.equal(resolveIdentity(rs, sourceIdentity(fieldsOf({ legalName: q("Alfa Plus d.o.o.", "Alfa Plus d.o.o."), registrationNumber: q("MB 28123456", "Alfa Plus d.o.o., MB 28123456"), country: q("RS", "x") }, {}))).status, "match", "Serbian MB with the country in the block");
  assert.equal(resolveIdentity(rs, sourceIdentity(fieldsOf({ registrationNumber: q("28123456", "x"), country: q("HR", "x") }, {}))).status, "mismatch");
});
await t("H2: through the API, a statute whose identity block has only the MB (country from the text) is held back", async () => {
  const org = await orgWith("Alfa d.o.o.", { legalName: "Alfa d.o.o.", registrationNumber: "28123456", country: "RS", city: "Niš" });
  const { result } = await upload(org, [{ text: "Društvo je upisano pod matičnim brojem 28123456. Društvo posluje u Nišu i ima 14 zaposlenih u proizvodnji i prodaji.",
    identity: { registrationNumber: q("28123456", "matičnim brojem 28123456") },
    fields: { country: { value: "RS", evidence: "Društvo posluje u Nišu", confidence: "medium" }, city: { value: "Niš", evidence: "Društvo posluje u Nišu", confidence: "high" }, employees: { value: 14, evidence: "ima 14 zaposlenih", confidence: "high" } } }], "alfa-mb");
  assert.notEqual(result.identity.status, "match", JSON.stringify(result.identity));
  assert.equal((await get(org)).profile.employees, undefined);
});

// ======================================================================== M1 Project Generator input
const OK = (src = "manual") => ({ source: src, status: "user_confirmed", trust: "member_declared" });   // Remediation 12: the trust key
const UNV = (src = "document") => ({ source: src, status: "unverified", evidence: "x" });
const PROJECT = "Climate change education workshops for young people and teachers in secondary schools, environmental awareness and green skills.";
const base = { name: "Udruženje X", orgType: "ngo", country: "RS", activityAreas: ["environment", "education"], _meta: { orgType: OK(), country: OK(), activityAreas: OK() } };
const synth = (o) => ({ id: "SYN-" + Math.random().toString(36).slice(2, 7), title: "Climate education in schools", callTitle: "", programme: "TEST", programmeName: "Test",
  keywords: ["climate change", "education", "schools", "young people"], description: "Projects on climate change education for young people, teachers and schools, environmental awareness and green skills.",
  conditions: "", sectors: ["environment", "education"], applicants: ["organisation", "ngo"], partnership: "unspecified",
  eligibility: { RS: ["Y", 0] }, reasons: [""], funding: { maxPerGrant: 100000 }, nextDeadline: "2027-05-05", ...o });
const theme = (prof, c) => { const r = assess(prof, c, { now: NOW }); return { th: r.dims.objectives.text ?? r.dims.objectives.s, words: (r.dims.objectives.words || []).length, status: r.status }; };

await t("M1: the project text decides the theme whatever the status of the organisation's description (none, unverified, confirmed, different)", () => {
  const c = synth();
  const variants = {
    noRecord: base,
    unverified: { ...base, description: "Udruženje se bavi kulturom i muzikom.", _meta: { ...base._meta, description: UNV() } },
    confirmed: { ...base, description: "Udruženje se bavi kulturom i muzikom.", _meta: { ...base._meta, description: OK() } },
  };
  const got = Object.fromEntries(Object.entries(variants).map(([k, p]) => [k, theme(projectMatchInput(p, PROJECT), c)]));
  assert.ok(got.noRecord.th >= 0.3 && got.noRecord.words >= 2, JSON.stringify(got));
  assert.deepEqual(got.noRecord, got.unverified); assert.deepEqual(got.noRecord, got.confirmed);
  // the organisation's own description (about culture) does not decide the project's theme
  assert.equal(projectMatchInput(variants.confirmed, PROJECT).description, PROJECT);
});
await t("M1: unverified organisation facts stay out (type, lists, capacity); the profile's own free text and English copies are left out", () => {
  const p = { ...base, orgType: "sme", employees: 400, targetGroups: ["youth"], mission: "M", objectives: "O", expertise: "E", textEn: { description: "D", mission: "M" },
    _meta: { ...base._meta, orgType: UNV(), employees: UNV("web"), targetGroups: { source: "manual", verified: true, at: "2026-11-15T09:00:00.000Z" }, mission: OK(), objectives: OK(), expertise: OK() } };
  const x = projectMatchInput(p, PROJECT);
  assert.equal(x.orgType, undefined); assert.equal(x.employees, undefined); assert.equal(x.targetGroups, undefined, "legacy list stays out");
  for (const k of ["mission", "objectives", "expertise", "textEn"]) assert.equal(x[k], undefined, k);
  assert.deepEqual(x.activityAreas, ["environment", "education"]); assert.equal(x.country, "RS");
  // eligibility with an unverified organisation type equals eligibility with no type at all
  const restricted = synth({ applicants: ["public"], applicantNote: "Only public bodies." });
  const noType = { ...p }; delete noType.orgType;
  assert.equal(assess(x, restricted, { now: NOW }).status, assess(projectMatchInput(noType, PROJECT), restricted, { now: NOW }).status);
  // a trusted organisation type is used as before
  const trustedSme = projectMatchInput({ ...p, _meta: { ...p._meta, orgType: OK() } }, PROJECT);
  assert.equal(trustedSme.orgType, "sme");
});
await t("M1: the input is built from a copy: the stored profile, its description and its records are unchanged", () => {
  const p = JSON.parse(JSON.stringify({ ...base, _meta: { ...base._meta } }));
  const snap = JSON.stringify(p);
  projectMatchInput(p, PROJECT);
  assert.equal(JSON.stringify(p), snap);
  assert.equal(statusOf(p, "description"), "missing");
  assert.equal(trustedProfile(p).description, undefined, "the organisation's trusted profile has no description");
});
await t("M1: saving a project of one's own does not write its text into the organisation profile", async () => {
  const org = await orgWith("Udruženje Projekat", { orgType: "ngo", country: "RS" });
  const before = await get(org);
  const r = await call("POST", `/api/orgs/${org}/projects`, { cookie: owner, body: { input: { title: "Čista reka", description: PROJECT }, lang: "sr" } });
  assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.j));
  const after = await get(org);
  assert.equal(after.version, before.version); assert.equal(after.profile.description, undefined);
});
// Deterministic fixture (replaces the earlier test on site/data/list.json, whose open calls change with every data
// refresh): five calls on the project's theme and five on unrelated themes, built like synth() above.
const M1_CALLS = [
  ...["Climate education in schools", "Green skills for teachers", "Young people and climate change", "Environmental awareness in secondary schools", "School climate clubs"]
    .map((title, i) => synth({ id: "M1-ON-" + i, title, keywords: ["climate change", "education", "schools", "teachers", "young people", "green skills"] })),
  ...[["Music festivals", "Support for music festivals, orchestras and concert halls.", ["music", "festivals", "concerts"], ["culture"]],
      ["Hospital equipment", "Medical equipment for regional hospitals and clinics.", ["hospitals", "medical equipment"], ["health"]],
      ["Rail freight corridors", "Rail freight terminals and intermodal logistics corridors.", ["rail", "freight", "logistics"], ["transport"]],
      ["Dairy cooperatives", "Investment in milk processing and dairy cooperatives.", ["dairy", "milk", "cooperatives"], ["agriculture"]],
      ["Hotel renovation", "Renovation of hotels and tourist accommodation.", ["hotels", "tourism", "accommodation"], ["tourism"]]]
    .map(([title, description, keywords, sectors], i) => synth({ id: "M1-OFF-" + i, title, description, keywords, sectors })),
];
await t("M1 (audit scenario, fixed fixture): a profile without a description record, or with an unverified one, matches the same calls as one with a confirmed description", () => {
  const matched = (p) => M1_CALLS.filter((c) => { const r = assess(projectMatchInput(p, PROJECT), c, { now: NOW }); return (r.dims.objectives.text ?? r.dims.objectives.s) >= 0.3 && (r.dims.objectives.words || []).length >= 2; }).map((c) => c.id);
  // The second audit's profile: type and country confirmed, no areas of activity, so only the project's text can carry the theme.
  const audit = { name: "X", orgType: "ngo", country: "RS", _meta: { orgType: OK(), country: OK() } };
  const noRecord = matched(audit), confirmed = matched({ ...audit, description: "Organisation description.", _meta: { ...audit._meta, description: OK() } }),
    unverified = matched({ ...audit, description: "Organisation description.", _meta: { ...audit._meta, description: UNV() } });
  console.log(`     matching calls: no record ${noRecord.length}, confirmed description ${confirmed.length}, unverified description ${unverified.length}`);
  assert.ok(noRecord.length > 0 && noRecord.every((id) => id.startsWith("M1-ON-")), JSON.stringify(noRecord));
  assert.deepEqual(noRecord, confirmed); assert.deepEqual(unverified, confirmed);
});

console.log(`\n${pass} passed`);
