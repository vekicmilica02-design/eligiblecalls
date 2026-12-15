// node test/org-remediation6.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model that counts requests)
// Regression tests for security remediation 6 (5 December 2026), findings A5-1 to A5-12 of the fifth independent audit:
//   A5-1  a quote from a member list, a founders entry, a partner or a handover clause never makes another organisation's
//         document ours (the source text around the quote is read; subject positions);
//   A5-2  a German court code in front of a Serbian-format number is not comparable when the source states no country;
//   A5-3, A5-10  identity anchors: full SHA-256 digest of canonical values (the audit's collision no longer works;
//         equivalent spellings are equal, different identities are not);
//   A5-4  the assistant's evidence check: budget and document cap before hashing (timings: the remediation 6 report);
//   A5-5  the page state says why a document cannot be used (key changed, key missing), never "usable" when refused;
//   A5-6  a part is reserved before the model is asked: concurrent duplicates are refused before the model;
//   A5-7  only the latest complete reading can be applied, decided or have parts approved;
//   A5-8  the fingerprint key format (base64url of 32 random bytes), fail closed;
//   A5-9  two Serbian register labels in front of one number are ambiguous;
//   A5-11 the identity revision: a decision never comes back after its anchors changed (A -> B -> A);
//   A5-12 passages across the boundary of two adjacent released parts.
// Every refusal is checked for its status and reason, for no value applied and no decision stored where that applies,
// and for no model call where the refusal is meant to come first. Synthetic data only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleApi } from "../src/org/api.js";
import { registrationOwned, nameQuotedAsOther, parseReg, compareReg, resolveIdentity, sourceIdentity, profileIdentity, identityConflicts, partStates, anchorsOf, anchorsCheck, anchorCanon, nextIdentityRev, identityRev } from "../src/org/identity.js";
import { decodeKey, masterKey, runHmac, partRecord, boundaryRecord, hasTag, passageTags } from "../src/org/fingerprint.js";
import { verifyIdentity } from "../src/org/extract.js";
import { subjectName, subjectNumber, plainQuote } from "../src/org/subject.js";
import { memberInput } from "../site/org/schema.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY, TEST_FINGERPRINT_KEY_2 } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-05T12:00:00Z");
let script = () => "{}";
let modelFails = false, modelDelay = 0;
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "2000", MAX_ORGS_PER_USER: "400", ORG_ASSIST_PER_DAY: "2000",
  AI: { run: async (model, input) => {
    seen.push(input);
    if (modelDelay) await new Promise((r) => setTimeout(r, modelDelay));
    if (modelFails) throw new Error("scripted model failure");
    return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]);
  } },
};
const fetchImpl = async () => new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
async function call(method, path, { body, cookie, e = env } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.96", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
  if (cookie) h.cookie = cookie;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env: e, now: NOW, fetchImpl });
  const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; }
  return { status: r.status, j, raw: x };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const r = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env, now: NOW, fetchImpl });
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await signIn("r6-owner@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
async function orgWith(name, profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  return r.j.id;
}
async function edit(org, change, extra = {}) {
  const cur = await get(org);
  const next = { ...cur.profile, ...change, ...extra };
  for (const [k, v] of Object.entries(change)) if (v === undefined) delete next[k];
  // Remediation 12 (IA-06): a removal is explicit (clear), a save names only what it changes
  const clear = Object.entries(change).filter(([, v]) => v === undefined).map(([k]) => k);
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: next, baseVersion: cur.version, ...(clear.length ? { clear } : {}) } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
}
const q = (value, evidence) => ({ value, evidence });
const answerOf = (p) => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
const sendPart = (org, p, { hash, part, parts, runId, e } = {}) => {
  script = () => answerOf(p);
  return call("POST", `/api/orgs/${org}/extract`, { cookie: owner, e, body: { sourceName: hash + ".pdf", text: p.text, part, parts, fresh: true, sourceHash: hash, ...(runId ? { runId } : {}) } });
};
async function extractParts(org, parts, hash, { total = parts.length, e } = {}) {
  let runId = null;
  for (const [i, p] of parts.entries()) {
    const x = await sendPart(org, p, { hash, part: i + 1, parts: total, runId, e });
    assert.equal(x.status, 200, JSON.stringify(x.j));
    runId = x.j.id;
  }
  return runId;
}
// Remediation 12 conversion (docs/r12/test-changes.md section 3): test/r12/legacy-compat.mjs expresses the removed automatic
// fill as a member confirming tier E claims one at a time (a matching reading is first decided "same" by the member,
// decideOnMatch), the fill on "same" as the decision followed by that, and the assistant's automatic reading as the
// member attesting each sentence of the passages. Changed expectations are marked "Remediation 12".
// Remediation 12 (review F-11): a profile built in a test is the member's own input (memberInput)
const asMember = (p) => (p && typeof p === "object" && !p._meta && !p._trusted ? memberInput({ ...p }) : p);
const aO = (p, ...a) => anchorsOf(asMember(p), ...a), pI = (p, ...a) => profileIdentity(asMember(p), ...a), iR = (p, ...a) => identityRev(asMember(p), ...a);
const compat = legacyCompat({ env, call, cookie: owner, now: () => Date.now(), decideOnMatch: true });
const apply = async (org, id, body = {}) => compat.apply(org, id, body);
const decide = (org, id, decision = "same") => compat.decide(org, id, decision);
const approve = (org, id, parts) => compat.approveParts(org, id, parts);
const sourcesOf = async (org) => (await get(org)).profile._sources || {};
const stateOf = async (org, hash, e) => (await call("GET", `/api/orgs/${org}/sources?keys=doc:${hash}`, { cookie: owner, e })).j.states["doc:" + hash];
const GOOD = "ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- x\nGAPS: none";
async function ask(org, passages, probes = [], e) {
  await compat.attestAll(org, passages);   // Remediation 12: the member attests each sentence (refused ones stay out)
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, e, body: { lang: "sr", question: "Koliko volontera i zaposlenih ima udruženje?", passages, fresh: true } });
  const sent = seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");
  return { status: r.status, j: r.j, calls: seen.length - n0, reached: probes.some((w) => sent.includes(w)), why: ((r.j && r.j.excluded) || []).map((x) => x.why) };
}
const refusedBeforeModel = (a, msg) => { assert.equal(a.calls, 0, (msg || "") + " no model call: " + JSON.stringify(a.j)); assert.equal(a.reached, false, msg); };
// A rejected document: blocked, not a match, nothing applied, no new profile version, no source decision stored, and the
// assistant does not use it.
async function assertRejected(org, id, hash, probe, msg) {
  const v0 = (await get(org)).version;
  const r = await apply(org, id);
  assert.equal(r.status, 200, msg + JSON.stringify(r.j));
  assert.equal(r.j.result.blocked, true, msg + " blocked: " + JSON.stringify(r.j.result.identity));
  assert.notEqual(r.j.result.identity.status, "match", msg);
  assert.deepEqual(r.j.result.filled, [], msg + " nothing applied");
  const after = await get(org);
  assert.equal(after.version, v0, msg + " no new profile version");
  assert.equal((after.profile._sources || {})["doc:" + hash], undefined, msg + " no matched source");
  const a = await ask(org, [{ source: hash + ".pdf", hash, text: probe }], [probe.slice(0, 30)]);
  assert.equal(a.status, 409, msg + " assistant"); refusedBeforeModel(a, msg);
  return r.j.result;
}
const CTX = { countries: new Set(["RS", "DE", "AT", "ME", "BA", "HR"]) };

const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
const ID_ZM = { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "Republika Srbija") };
// Remediation 7 (A6-1): part 1 carries the report title, the positive subject evidence an automatic match now needs.
const P1 = { text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.",
  identity: ID_ZM, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } };
const P2CORE = "Udruženje Plavi Talas, matični broj 28999999, sedište Čačak. Udruženje ima 77 volontera i partnere Grad Čačak i Fondaciju Sever. Plavi Talas sprovodi program Zelene ulice u dvanaest mesnih zajednica.";
const P2 = { text: "Deo 2. " + P2CORE, identity: { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas, matični broj 28999999"), registrationNumber: q("28999999", "Udruženje Plavi Talas, matični broj 28999999"), registeredOffice: q("Čačak", "sedište Čačak") },
  fields: { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera", confidence: "high" } } };
// Remediation 8 (A7-4): a part that disagrees on identity (another number) but states a fact of the organisation itself
// in its second paragraph; approving it releases that sentence (P2 states only another organisation's facts, which are
// never released as the organisation's own, approved or not). Used where a test needs an approved part the assistant reads.
// Remediation 12 Phase C (2026-12-11, audit F-02, architecture review RC4 and A10-6): the identity block of a part no
// longer widens the anchors (sourceAnchors removed), so "udruženje ima 31 volontera", whose context is the sentence with
// the other registration number 28555555, is no longer the organisation's own and cannot be released even in an approved
// part (asserted in test/org-r12-phase-c.test.js C-PC-J). The fact sentence now names the organisation, so the approved
// part still holds an own sentence and the release, revision and approval assertions below keep their positive control.
const P2O = { text: "Deo 2. Udruženje Zeleni Most, matični broj 28555555, sedište Kraljevo.\n\nU okviru programa Udruženje Zeleni Most ima 31 volontera koji vode radionice u školama i mesnim zajednicama.",
  identity: { registrationNumber: q("28555555", "matični broj 28555555") }, fields: { volunteers: { value: 31, evidence: "Udruženje Zeleni Most ima 31 volontera", confidence: "high" } } };
const P2T = "U okviru programa Udruženje Zeleni Most ima 31 volontera koji vode radionice u školama i mesnim zajednicama.";
const P3 = { text: "Deo 3. Udruženje organizuje letnji kamp za 120 dece svake godine na obali Zapadne Morave kod Kraljeva, uz pomoć volontera iz lokalnih škola i roditelja.", identity: {}, fields: {} };

// ======================================================================== A5-1
// The audit's two reproductions, word for word, and the cases the brief lists. Each row: source text, the model's
// identity block, and what must be kept.
const STATUT_PT = "Statut Udruženja Plavi Talas, Čačak. Članice mreže su: Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija; Udruženje Beli Breg. Udruženje Plavi Talas ima 77 volontera i radi u školama.";
const HANDOVER = "Udruženje Plavi Talas, matični broj 28999999, preuzima projekat od Udruženja Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu. Udruženje Plavi Talas ima 77 volontera i radi u školama.";
const ZM_ENTRY = (lead) => ({ legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), ...lead });
const REJECT = [
  ["audit reproduction 1 (member list)", STATUT_PT, ZM_ENTRY({ registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "Republika Srbija") })],
  ["audit reproduction 2 (handover)", HANDOVER, { legalName: q("Udruženje Zeleni Most", "Udruženja Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženja Zeleni Most, matični broj 28123456"), registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu") }],
  ["list after a header line, bullets", "Statut Udruženja Plavi Talas\n\nČlanice mreže:\n- Udruženje Zeleni Most, matični broj 28123456, Kraljevo\n- Udruženje Beli Breg, matični broj 28777777, Niš\n\nUdruženje Plavi Talas ima 77 volontera.", ZM_ENTRY({})],
  ["numbered list", "Statut Udruženja Plavi Talas\nOsnivači udruženja su:\n1. Udruženje Zeleni Most, matični broj 28123456\n2. Grad Čačak\nUdruženje ima 77 volontera.", ZM_ENTRY({})],
  ["list with • and no colon", "Izveštaj mreže Plavi Talas\n• Udruženje Zeleni Most, matični broj 28123456\n• Udruženje Beli Breg, matični broj 28777777\nMreža ima 77 volontera.", ZM_ENTRY({})],
  ["semicolon list in one sentence", "Odluka Udruženja Plavi Talas. Partneri su Udruženje Beli Breg, MB 28777777; Udruženje Zeleni Most, matični broj 28123456; Grad Čačak. Udruženje ima 77 volontera.", ZM_ENTRY({})],
  ["enumeration without a header", "Ugovor o saradnji. Udruženje Plavi Talas, matični broj 28999999, Udruženje Zeleni Most, matični broj 28123456 i Fondacija Sever zaključuju ovaj ugovor.", ZM_ENTRY({})],
  ["quote omits the relation clause (founders)", "Statut Udruženja Plavi Talas. Osnivač udruženja je Udruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu. Udruženje ima 77 volontera.", ZM_ENTRY({ registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu") })],
  ["beneficiary", "Ugovor o donaciji Fondacije Sever. Korisnik sredstava: Udruženje Zeleni Most, matični broj 28123456. Iznos donacije je 77.000 dinara.", ZM_ENTRY({})],
  ["Cyrillic member list", "Статут Удружења Плави Талас. Чланице мреже су: Удружење Зелени Мост, матични број 28123456, седиште Краљево; Удружење Бели Брег. Удружење има 77 волонтера.",
    { legalName: q("Udruženje Zeleni Most", "Удружење Зелени Мост, матични број 28123456"), registrationNumber: q("28123456", "Удружење Зелени Мост, матични број 28123456") }],
  ["Cyrillic handover", "Удружење Плави Талас преузима пројекат од Удружења Зелени Мост, матични број 28123456. Удружење има 77 волонтера.",
    { legalName: q("Udruženje Zeleni Most", "Удружења Зелени Мост, матични број 28123456"), registrationNumber: q("28123456", "Удружења Зелени Мост, матични број 28123456") }],
  ["English member list", "Annual report of the Blue Wave Association. Members of the network: Green Bridge Association, registration number 28123456; White Hill Association. The network has 77 volunteers.",
    { legalName: q("Green Bridge Association", "Green Bridge Association, registration number 28123456"), registrationNumber: q("28123456", "Green Bridge Association, registration number 28123456") }],
  ["English handover", "Blue Wave Association takes over the project from Green Bridge Association, registration number 28123456. Blue Wave has 77 volunteers.",
    { legalName: q("Green Bridge Association", "Green Bridge Association, registration number 28123456"), registrationNumber: q("28123456", "Green Bridge Association, registration number 28123456") }],
  ["German member list", "Satzung des Vereins Blaue Welle. Mitglieder des Netzwerks sind: Verein Grüne Brücke, Vereinsregister VR 28123456; Verein Weißer Hügel. Der Verein hat 77 Freiwillige.",
    { legalName: q("Verein Grüne Brücke", "Verein Grüne Brücke, Vereinsregister VR 28123456"), registrationNumber: q("VR 28123456", "Verein Grüne Brücke, Vereinsregister VR 28123456") }],
  ["German handover", "Der Verein Blaue Welle übernimmt das Projekt vom Verein Grüne Brücke, VR 28123456. Der Verein hat 77 Freiwillige.",
    { legalName: q("Verein Grüne Brücke", "Verein Grüne Brücke, VR 28123456"), registrationNumber: q("VR 28123456", "Verein Grüne Brücke, VR 28123456") }],
  ["former name", "Statut Udruženja Novi Most. Udruženje Novi Most (ranije: Udruženje Zeleni Most), matični broj 28555555. Udruženje ima 77 volontera.",
    { legalName: q("Udruženje Zeleni Most", "ranije: Udruženje Zeleni Most") }],
  ["labelled partner block", "Prijava projekta\n\nPodaci o partneru:\nNaziv: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\n\nUdruženje Plavi Talas ima 77 volontera.",
    { legalName: q("Udruženje Zeleni Most", "Naziv: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo") }],
];
await t("A5-1 helper: list and relation contexts never prove identity (all languages, punctuation, line breaks); nothing is kept as the subject", () => {
  for (const [name, text, idb] of REJECT) {
    const out = verifyIdentity({ identity: idb }, text, CTX, { part: 1 });
    assert.equal(out.legalName, undefined, name + ": legal name dropped: " + JSON.stringify(out));
    assert.ok(!out.registrationNumber || out.registrationNumber.owned === false, name + ": number not owned");
    const si = sourceIdentity({ _identity: out });
    const r = resolveIdentity(pI({ ...ZM, _meta: Object.fromEntries(Object.keys(ZM).map((k) => [k, { status: "user_confirmed", trust: "member_declared" }])) }), si);
    assert.notEqual(r.status, "match", name + ": " + JSON.stringify(r.reasons));
  }
  // seat and country only in the list are dropped
  const rep1 = verifyIdentity({ identity: REJECT[0][2] }, STATUT_PT, CTX);
  assert.equal(rep1.registeredOffice, undefined); assert.equal(rep1.country, undefined);
});
const KEEP = [
  ["valid statute", "STATUT UDRUŽENJA ZELENI MOST\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija (u daljem tekstu: Udruženje) je dobrovoljno udruženje. Udruženje ima 8 zaposlenih. Članice mreže su: Udruženje Beli Breg; Grad Kraljevo.",
    ZM_ENTRY({ registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu"), country: q("RS", "Republika Srbija") }), { owned: true, office: true, country: true }],
  // Remediation 7 (A6-1) changes this case: an applicant block ("Podaci o podnosiocu") is a relation context and a
  // generic "Naziv:" field is not own-legal-name evidence without a title naming the organisation; the case moved to the
  // assertions below (no longer the subject). Its replacement keeps the labelled own block: a legal-name field under a
  // neutral heading, next to a partner block.
  // Remediation 8 (A7-1) changes it again: another organisation's labelled block in the same document is competing
  // identity evidence whatever its heading, so the block next to a partner block is no longer the subject (asserted below);
  // the labelled own block is kept for a data sheet that names no other organisation.
  ["labelled own block", "Osnovni podaci o organizaciji\n\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo",
    { legalName: q("Udruženje Zeleni Most", "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo") }, { owned: true, office: true }],
  ["mid-sentence quote in the body", "Statut Udruženja Zeleni Most. Na osnovu odluke skupštine od 3. marta 2025. godine, Udruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, usvaja ovaj statut.",
    ZM_ENTRY({ registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu") }), { owned: true, office: true }],
  ["Cyrillic statute", "Статут Удружења Зелени Мост. Удружење Зелени Мост, матични број 28123456, са седиштем у Краљеву, има 8 запослених.",
    { legalName: q("Udruženje Zeleni Most", "Удружење Зелени Мост, матични број 28123456"), registrationNumber: q("28123456", "Удружење Зелени Мост, матични број 28123456") }, { owned: true }],
  ["bilingual labels", "Statut / Satzung. Naziv / Firma: Udruženje Zeleni Most. Sedište / Sitz: Kraljevo. Osnovano 2001.",
    { legalName: q("Udruženje Zeleni Most", "Naziv / Firma: Udruženje Zeleni Most."), registeredOffice: q("Kraljevo", "Sedište / Sitz: Kraljevo.") }, { office: true }],
];
await t("A5-1 helper: the subject's own declaration (title, opening, labelled block, mid-sentence body with a title) is kept, its number owned", () => {
  for (const [name, text, idb, want] of KEEP) {
    const out = verifyIdentity({ identity: idb }, text, CTX, { part: 1 });
    assert.ok(out.legalName && out.legalName.subject === true, name + ": " + JSON.stringify(out));
    if (want.owned !== undefined) assert.equal(out.registrationNumber.owned, want.owned, name + " owned");
    if (want.office) assert.ok(out.registeredOffice, name + " seat kept");
    if (want.country) assert.ok(out.country, name + " country kept");
  }
  // Remediation 7 (A6-1): the applicant block with a generic name field (formerly kept) is not the subject's evidence
  const appl = verifyIdentity({ identity: { legalName: q("Udruženje Zeleni Most", "Naziv: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo") } },
    "Prijava projekta\n\nPodaci o podnosiocu:\nNaziv: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\n\nPodaci o partneru:\nNaziv: Udruženje Plavi Talas\nMatični broj: 28999999", CTX, { part: 1 });
  assert.ok(!appl.legalName || appl.legalName.subject === false, "applicant block: " + JSON.stringify(appl));
  assert.ok(!appl.registrationNumber || appl.registrationNumber.owned === false);
  // Remediation 8 (A7-1): the same own block next to another organisation's labelled block (formerly kept): competing
  const both = verifyIdentity({ identity: { legalName: q("Udruženje Zeleni Most", "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456") } },
    "Osnovni podaci o organizaciji\n\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\n\nPodaci o partneru:\nNaziv: Udruženje Plavi Talas\nMatični broj: 28999999", CTX, { part: 1 });
  assert.equal(both.legalName.subject, false, JSON.stringify(both)); assert.equal(both.registrationNumber.owned, false); assert.ok(both.scope.claims >= 1);
  // similar names: "Zeleni Mostovi" is not "Zeleni Most"; a later sentence naming us is not the opening
  assert.equal(subjectName("Statut Udruženja Zeleni Mostovi. Udruženje Zeleni Most iz Niša je partner.", "Udruženje Zeleni Most iz Niša", "Udruženje Zeleni Most").ok, false);
  // Remediation 8 (A7-2) changes this case: a title is evidence only when the declaration under it names the organisation
  // (before: the title alone was); the same title with such a declaration still is.
  assert.equal(subjectName("Statut Udruženja Zeleni Most Novi Sad. Udruženje ima 8 članova.", "Statut Udruženja Zeleni Most Novi Sad", "Udruženje Zeleni Most Novi Sad").ok, false);
  assert.equal(subjectName("Statut Udruženja Zeleni Most Novi Sad. Udruženje Zeleni Most Novi Sad ima 8 zaposlenih.", "Statut Udruženja Zeleni Most Novi Sad", "Udruženje Zeleni Most Novi Sad").ok, true);
  // a part after the first has no opening: a plain name there is kept as not the subject (it can conflict, never establish)
  const later = verifyIdentity({ identity: ID_ZM }, "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija, nastavlja rad.", CTX, { part: 2 });
  assert.equal(later.legalName.subject, false); assert.equal(later.registrationNumber.owned, false);
  assert.ok(sourceIdentity({ _identity: later }).fallback.includes("legalName"));
  // the number of another organisation next to our name in a plain sentence is not ours
  assert.equal(subjectNumber("Statut Udruženja Zeleni Most. Udruženje Zeleni Most sarađuje sa Udruženjem Plavi Talas, MB 28999999.", "Udruženjem Plavi Talas, MB 28999999", "28999999", "Udruženje Zeleni Most"), false);
  assert.equal(plainQuote(STATUT_PT, "sedište Kraljevo"), false);
  // the quote-only helpers kept for runs stored before (no subject flags) are stricter too
  assert.equal(registrationOwned("formerly Zeleni Most Association, registration number 28123456", "Zeleni Most Association", "28123456"), false);
  assert.equal(nameQuotedAsOther("Ugovor između Udruženja Plavi Talas i Udruženja Zeleni Most", "Udruženje Zeleni Most"), true);
});
await t("A5-1 API: both audit reproductions and the listed cases: not a match, nothing applied, no matched source, assistant refuses before the model", async () => {
  const cases = [["a5-1-rep1", STATUT_PT, REJECT[0][2]], ["a5-1-rep2", HANDOVER, REJECT[1][2]], ["a5-1-osnivac", REJECT[7][1], REJECT[7][2]], ["a5-1-cir", REJECT[9][1], REJECT[9][2]], ["a5-1-lista", REJECT[2][1], REJECT[2][2]]];
  for (const [hash, text, identity] of cases) {
    const org = await orgWith("Udruženje Zeleni Most", ZM);
    const id = await extractParts(org, [{ text, identity, fields: { volunteers: { value: 77, evidence: text.includes("77 волонтера") ? "77 волонтера" : "77 volontera", confidence: "high" } } }], hash);
    const res = await assertRejected(org, id, hash, text.slice(0, 120), hash + ": ");
    assert.equal((await get(org)).profile.volunteers, undefined, hash);
    assert.equal(res.identity.decision, null, hash + " no decision stored");
  }
  // the controls: a valid statute and a renamed organisation
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const id = await extractParts(org, [{ text: KEEP[0][1], identity: KEEP[0][2], fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } }], "a5-1-statut");
  const ok = await apply(org, id);
  assert.equal(ok.j.result.identity.status, "match", JSON.stringify(ok.j.result.identity)); assert.deepEqual(ok.j.result.filled.map((f) => f.id), ["employees"]);
  const ren = "Statut Udruženja Novi Most. Udruženje Novi Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija (ranije: Udruženje Zeleni Most). Udruženje ima 8 zaposlenih.";
  const org2 = await orgWith("Udruženje Zeleni Most", ZM);
  const id2 = await extractParts(org2, [{ text: ren, identity: { legalName: q("Udruženje Novi Most", "Udruženje Novi Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Novi Most, matični broj 28123456"), country: q("RS", "Republika Srbija") }, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } }], "a5-1-novo-ime");
  const r2 = (await apply(org2, id2)).j.result;
  // Remediation 7 (A6-1) changes this case: the declaration sentence also names the former legal name ("ranije: …"), a
  // relation context, so the number in it is not owned by the subject and the source is not matched automatically
  // (before: "match" with name_changed_same_registration). Nothing is applied; a member decides. The renamed organisation
  // whose former name stands in a separate sentence still matches (test/org-remediation5.test.js "F8 positive").
  assert.notEqual(r2.identity.status, "match", JSON.stringify(r2.identity)); assert.equal(r2.blocked, true);
  assert.equal((await get(org2)).profile.employees, undefined); assert.equal(r2.identity.decision, null);
  // the same renamed statute where the model gives the former name as the legal name: dropped, not a match
  const org3 = await orgWith("Udruženje Zeleni Most", ZM);
  const id3 = await extractParts(org3, [{ text: ren, identity: { legalName: q("Udruženje Zeleni Most", "ranije: Udruženje Zeleni Most"), country: q("RS", "Republika Srbija") }, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } }], "a5-1-staro-ime");
  await assertRejected(org3, id3, "a5-1-staro-ime", ren.slice(0, 100), "former name: ");
});

// ======================================================================== A5-2, A5-9
await t("A5-2: a German court code in front of a number, no country, against a Serbian organisation: not comparable (profile, parts, legacy records)", async () => {
  for (const v of ["PR 66999999", "Reg. br. PR 66999999", "HRB 66999999", "VR 66999999"]) {
    assert.equal(compareReg("MB 66123456", v, { countryA: "RS", countryB: null }), "unknown", v);
    assert.equal(compareReg(v, "MB 66123456", { countryA: null, countryB: "RS" }), "unknown", v + " (reversed)");
    assert.equal(compareReg("66123456", v, { countryA: "RS" }), "unknown", v + " bare RS");
    assert.equal(compareReg("MB 66123456", v, {}), "unknown", v + " no countries, Serbian register on the other side");
    assert.equal(compareReg("HRB 1234", v, { countryA: "DE" }), v.startsWith("HRB") ? "different" : "other_register", v + " in Germany: compared");
  }
  // part conflicts: "Reg. br. PR 28999999" in another part conflicts with MB 28123456
  assert.deepEqual(identityConflicts({ registrationNumber: { value: "MB 28123456", also: [{ value: "Reg. br. PR 28999999" }] } }).map((x) => x.key), ["registrationNumber"]);
  // a legacy source decision whose recorded number is "PR 66999999" never matches the profile's MB
  const pid = pI({ legalName: "X", country: "RS", _meta: { legalName: { status: "user_confirmed", trust: "member_declared" }, country: { status: "user_confirmed", trust: "member_declared" } }, _sources: { "doc:old": { kind: "document", decision: "same", identity: { registrationNumber: "PR 66999999" } } } });
  assert.notEqual(resolveIdentity(pid, { legalName: "X", registrationNumber: "MB 66123456", country: "RS", block: true }).status, "match");
  // API: the audit's case
  const NAME = "Marko Marković preduzetnik Studio Alfa Niš";
  for (const reg of ["Reg. br. PR 66999999", "PR 66999999"]) {
    const org = await orgWith("Studio Alfa", { legalName: NAME, registrationNumber: "MB 66123456", city: "Niš", country: "RS", orgType: "sme" });
    const T = `Rešenje o upisu. ${NAME}, ${reg}, sedište Niš. Radnja ima 3 zaposlena i bavi se grafičkim dizajnom.`;
    const hash = "a5-2-" + reg.length;
    const id = await extractParts(org, [{ text: T, identity: { legalName: q(NAME, `${NAME}, ${reg}`), registrationNumber: q(reg, `${NAME}, ${reg}`), registeredOffice: q("Niš", "sedište Niš") }, fields: { employees: { value: 3, evidence: "Radnja ima 3 zaposlena", confidence: "high" } } }], hash);
    const res = await assertRejected(org, id, hash, T.slice(0, 90), reg + ": ");
    assert.ok(res.identity.reasons.some((r) => r.code === "registration_not_comparable"), JSON.stringify(res.identity.reasons));
    assert.equal((await get(org)).profile.employees, undefined);
  }
});
await t("A5-9: two Serbian register labels in front of one number are ambiguous (Latin, Cyrillic, brackets); never the same, never another register", () => {
  const forms = ["MB i PIB 28123456", "PIB/MB 101234567", "MB/PIB: 28123456", "matični broj i poreski identifikacioni broj 28123456", "МБ и ПИБ 28123456", "матични број и ПИБ 28123456", "(MB, PIB) 28123456", "PIB i matični broj: 101234567", "M.B. / P.I.B. 28123456"];
  for (const f of forms) {
    assert.equal(parseReg(f).ambiguous, true, f);
    for (const [ca, cb] of [["RS", "RS"], ["DE", "DE"], [null, null], ["RS", "DE"], [null, "RS"]]) {
      assert.equal(compareReg("MB 28123456", f, { countryA: ca, countryB: cb }), "unknown", `${f} ${ca}/${cb}`);
      assert.equal(compareReg("PIB 101234567", f, { countryA: ca, countryB: cb }), "unknown", `${f} PIB ${ca}/${cb}`);
    }
    const pid = pI({ ...ZM, _meta: Object.fromEntries(Object.keys(ZM).map((k) => [k, { status: "user_confirmed", trust: "member_declared" }])) });   // Remediation 12: the trust key
    const r = resolveIdentity(pid, { legalName: "Udruženje Zeleni Most", registrationNumber: f, country: "RS", registeredOffice: "Kraljevo", block: true, registrationOwned: true });
    assert.notEqual(r.status, "match", f); assert.ok(r.reasons.some((x) => x.code === "registration_not_comparable"), f);
    assert.deepEqual(identityConflicts({ registrationNumber: { value: "MB 28123456", also: [{ value: f }] }, country: { value: "RS" } }).map((x) => x.key), ["registrationNumber"], f + " parts");
    assert.equal(partStates({ _parts: { 1: { identity: { registrationNumber: { value: f } } } } }, pid)[1], "conflicting", f + " part state");
  }
  // one label stays one register
  assert.equal(parseReg("MB 28123456").register, "RS-MB"); assert.equal(parseReg("PIB 101234567").register, "RS-PIB");
});

// ======================================================================== A5-3, A5-10
const T6 = (p) => ({ ...p, _meta: Object.fromEntries(Object.keys(p).filter((k) => !k.startsWith("_")).map((k) => [k, { status: "user_confirmed", trust: "member_declared" }])) });   // Remediation 12: the trust key
await t("A5-3/A5-10 helper: anchors are a full SHA-256 digest of canonical values: equivalent spellings equal, different identities distinct", () => {
  const a = T6(ZM);
  assert.match(aO(a), /^a3:[0-9a-f]{2}[0-9a-f]{64}$/);
  const same = [{ registrationNumber: "MB 28.123.456" }, { registrationNumber: "28123456" }, { registrationNumber: "МБ 28 123 456" }, { city: "Краљево" }, { city: "KRALJEVO" }, { city: "  kraljevo " },
    { legalName: "UDRUŽENJE ZELENI MOST" }, { legalName: "Udruzenje Zeleni Most" }, { legalName: "Udruženje građana „Zeleni Most“" }, { legalName: "Удружење Зелени Мост" }, { country: "rs" }];
  for (const ch of same) { const b = T6({ ...ZM, ...ch }); assert.deepEqual(anchorsCheck(aO(a), b), { same: true, added: [] }, JSON.stringify(ch)); assert.equal(nextIdentityRev(a, b), 0, JSON.stringify(ch)); }
  const differ = [{ registrationNumber: "MB 28123457" }, { registrationNumber: "PIB 28123456" }, { city: "Valjevo" }, { legalName: "Fondacija Zeleni Most" }, { legalName: "Zeleni Most d.o.o." }, { legalName: "Udruženje Zeleni Most Novi" }, { country: "ME" },
    { legalName: "Udruženje Plavi Talas xpiqfo6" }];
  for (const ch of differ) { const b = T6({ ...ZM, ...ch }); assert.equal(anchorsCheck(aO(a), b).same, false, JSON.stringify(ch)); assert.equal(nextIdentityRev(a, b), 1, JSON.stringify(ch)); }
  // the audit's collision value against the old 32-bit scheme: the canonical forms differ, so the digests differ
  assert.notEqual(anchorCanon(T6({ ...ZM, legalName: "Udruženje Plavi Talas xpiqfo6" })).legalName, anchorCanon(a).legalName);
  // an anchor added later (no trusted value before) is reported, not a change; unverified values are not anchors
  assert.deepEqual(anchorsCheck(aO(T6({ legalName: ZM.legalName })), T6(ZM)), { same: true, added: ["registrationNumber", "city", "country"] });
  assert.equal(aO({ ...ZM, _meta: Object.fromEntries(Object.keys(ZM).map((k) => [k, { status: "unverified", source: "document" }])) }), aO({}), "unverified values are not anchors");
  assert.equal(anchorsCheck("a2:" + "0".repeat(48), a), null, "the old format is not read");
});
await t("A5-3 API: the audit's collision (\"Udruženje Plavi Talas xpiqfo6\") no longer keeps a decision current; equivalent spellings keep it", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  // Remediation 12 (closure 2026-12-09, replaces the R11 sentence confirmation): the plan carries one sentence that names
  // no organisation (unclear) and one that names the organisation (own). The R11 test released the unclear sentence by a
  // member's sentence confirmation (_mc), which Remediation 12 removed (POST .../sentences is 410 use_attest) and does not
  // replace: an unclear sentence is not attestable (D13). The anchors question this case protects (A5-3, A5-10: the
  // collision value voids the decision; equivalent spellings keep it) is checked on the member's attestation of the own
  // sentence, which is bound to the same identity revision, anchors and names as the R11 confirmation was.
  const U = "Radionice u školama, akcije čišćenja reke Ibar, javne tribine o klimi i letnji kamp za decu i mlade.";
  const OWNP = "Udruženje Zeleni Most vodi radionice u školama i akcije čišćenja reke Ibar.";
  const id = await extractParts(org, [{ text: "Plan rada za 2026. " + U + " " + OWNP, identity: {}, fields: {} }], "a5-3-plan");
  await apply(org, id); assert.equal((await decide(org, id)).status, 200);
  const unclear = [{ source: "plan.pdf", hash: "a5-3-plan", text: U }];
  const pass = [{ source: "plan.pdf", hash: "a5-3-plan", text: OWNP }];
  // Remediation 9 (A7-4): the decision alone releases no unattributed sentence
  assert.equal((await ask(org, unclear, ["Ibar"])).reached, false, "the decision alone releases no unattributed sentence");
  const old = await call("POST", `/api/orgs/${org}/extractions/${id}/sentences`, { cookie: owner, body: { part: 1, text: U } });
  assert.deepEqual([old.status, old.j.error], [410, "use_attest"], "the R11 sentence confirmation is removed");
  const nu = await call("POST", `/api/orgs/${org}/extractions/${id}/sentences/attest`, { cookie: owner, body: { part: 1, text: U } });
  assert.deepEqual([nu.status, nu.j.error], [409, "not_attestable"], "an unclear sentence is not attestable (D13)");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sentence_attestations WHERE org_id = ?").get(org).n, 0, "nothing attested by the refused requests");
  assert.equal((await ask(org, pass, ["Ibar"])).reached, true, "usable before (the member attested the own sentence)");
  assert.equal((await ask(org, unclear, ["javne tribine"])).reached, false, "the unclear sentence stays out after the own one is attested");
  // equivalent spellings: still usable, revision unchanged
  const rev0 = iR((await get(org)).profile);
  await edit(org, { registrationNumber: "MB 28.123.456", city: "Краљево" });
  assert.equal(iR((await get(org)).profile), rev0);
  assert.equal((await ask(org, pass, ["Ibar"])).reached, true, "equivalent spellings keep the decision");
  assert.equal((await stateOf(org, "a5-3-plan")).state, "usable");
  // the collision value: stale, refused before the model, page says so
  await edit(org, { legalName: "Udruženje Plavi Talas xpiqfo6" });
  const a = await ask(org, pass, ["Ibar"]);
  // Remediation 12 (changed expectation): the assistant names a decision that no longer applies "not_confirmed"
  assert.equal(a.status, 409); assert.ok(a.why.every((w) => ["identity_review", "not_confirmed"].includes(w)), JSON.stringify(a.why)); refusedBeforeModel(a, "collision value");
  assert.equal((await stateOf(org, "a5-3-plan")).state, "identity_review");
});

// ======================================================================== A5-11
await t("A5-11 API: A -> B -> A, A -> missing -> A, A -> new number -> old, A -> other legal form -> original, A -> other country -> original: never restored", async () => {
  const seqs = {
    "legal name": [{ legalName: "Udruženje Plavi Talas" }, { legalName: ZM.legalName }],
    "number removed": [{ registrationNumber: undefined }, { registrationNumber: ZM.registrationNumber }],
    "new number": [{ registrationNumber: "MB 28555555" }, { registrationNumber: ZM.registrationNumber }],
    "legal form": [{ legalName: "Fondacija Zeleni Most" }, { legalName: ZM.legalName }],
    "country": [{ country: "ME" }, { country: "RS" }],
  };
  for (const [name, [b, back]] of Object.entries(seqs)) {
    const hash = "a5-11-" + name.replace(/ /g, "-");
    const org = await orgWith("Udruženje Zeleni Most", ZM);
    const run = await extractParts(org, [P1, P2O, P3], hash);
    await apply(org, run); assert.equal((await decide(org, run)).status, 200);
    assert.equal((await approve(org, run, [2])).status, 200, name + " approval");
    const pass = (p) => [{ source: "m.pdf", hash, text: p.text }];
    assert.equal((await ask(org, pass(P2O), ["31 volontera"])).reached, true, name + ": approved part read");
    const rev0 = iR((await get(org)).profile);
    await edit(org, b);
    await edit(org, back);
    const p = (await get(org)).profile;
    assert.ok(iR(p) > rev0, name + ": revision rose");
    // the old decision and its approval are unusable, through every path
    for (const part of [P1, P2O]) { const a = await ask(org, pass(part), ["31 volontera", "8 zaposlenih"]); assert.equal(a.status, 409, name); assert.ok(a.why.every((w) => ["identity_review", "not_confirmed"].includes(w)), name + " " + JSON.stringify(a.why)); refusedBeforeModel(a, name); }
    assert.equal((await stateOf(org, hash)).state, "identity_review", name);
    const ap = await approve(org, run, [3]);
    assert.deepEqual([ap.status, ap.j.error], [409, "identity_review"], name + " approval refused");
    const v0 = (await get(org)).version;
    const re = (await apply(org, run)).j.result;
    assert.equal(re.blocked, true, name); assert.equal(re.identity.decisionState, "stale", name); assert.equal((await get(org)).version, v0, name + " nothing written");
    // a new decision binds to the current revision and reading, with no old approval
    assert.equal((await decide(org, run)).status, 200);
    const rec = (await sourcesOf(org))["doc:" + hash];
    assert.equal(rec.rev, iR((await get(org)).profile)); assert.equal(rec.run, run); assert.deepEqual(rec.conflict.approved, [], name + " no approval carried over");
    refusedBeforeModel(await ask(org, pass(P2O), ["31 volontera"]), name + " part 2 held again");
    assert.equal((await ask(org, pass(P1), ["8 zaposlenih"])).reached, true, name + " part 1 under the new decision");
  }
});
await t("A5-11 API: no client-supplied revision or decision is trusted", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const run = await extractParts(org, [P1], "a5-11-klijent");
  await apply(org, run);
  await edit(org, { city: "Valjevo" }); await edit(org, { city: "Kraljevo" });
  const p = (await get(org)).profile;
  const rev = iR(p);
  // the page sends an old revision, and a forged decision bound to the current revision
  await edit(org, { mission: "Zaštita reka." }, { _identityRev: 0, _sources: { "doc:a5-11-klijent": { kind: "document", decision: "same", run, rev, anchors: aO(p) } } });
  const p2 = (await get(org)).profile;
  assert.equal(iR(p2), rev, "revision kept by the server");
  assert.equal(p2._sources["doc:a5-11-klijent"].rev, 0, "the stored decision is untouched by the request");
  refusedBeforeModel(await ask(org, [{ source: "a.pdf", hash: "a5-11-klijent", text: P1.text }], ["8 zaposlenih"]), "forged decision");
});

// ======================================================================== A5-4 (behaviour; timings in test/bench-remediation6.mjs)
await t("A5-4: at most 6 documents and 16,000 characters are checked per request; the rest is refused and explained; duplicates are checked once", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const docs = [];
  for (let i = 0; i < 8; i++) {
    // Remediation 7 (A6-1): each document carries the report title (positive subject evidence)
    const text = `Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i dokument broj ${i} opisuje radionice o zaštiti reka u školama.`;
    const id = await extractParts(org, [{ ...P1, text }], "a5-4-d" + i); await apply(org, id); docs.push(text);
  }
  const a = await ask(org, docs.map((text, i) => ({ source: `d${i}.pdf`, hash: "a5-4-d" + i, text })), ["8 zaposlenih"]);
  assert.equal(a.status, 200, JSON.stringify(a.j)); assert.equal(a.calls, 1);
  assert.deepEqual(a.why, ["too_many_documents", "too_many_documents"]);
  assert.equal(a.j.sources.length, 6);
  // budget: passages beyond 16,000 characters are refused before they are hashed
  const long = Array.from({ length: 8 }, (_, i) => ({ source: "d0.pdf", hash: "a5-4-d0", text: (docs[0] + " ").repeat(14).slice(0, 2990) + i }));
  const b = await ask(org, long, []);
  assert.ok(b.why.includes("over_budget"), JSON.stringify(b.why));
  // duplicates are dropped before any check
  const c = await ask(org, Array.from({ length: 30 }, () => ({ source: "d1.pdf", hash: "a5-4-d1", text: docs[1] })), ["8 zaposlenih"]);
  assert.equal(c.status, 200); assert.deepEqual(c.why, []);
  // every passage refused: 409 before the model
  const d = await ask(org, docs.slice(0, 7).map((_, i) => ({ source: `d${i}.pdf`, hash: "a5-4-d" + i, text: "Izmišljen tekst o 900 volontera koji nikad nije pročitan na serveru u ovom dokumentu." })), ["900 volontera"]);
  assert.equal(d.status, 409); refusedBeforeModel(d, "all refused");
  assert.deepEqual([...new Set(d.why)].sort(), ["not_in_released_part", "too_many_documents"]); assert.equal(d.why.length, 7);
  // the fingerprints of older readings are removed once a newer reading is decided
  const id1 = await extractParts(org, [P1], "a5-4-ciscenje"); await apply(org, id1);
  const id2 = await extractParts(org, [P1], "a5-4-ciscenje"); await apply(org, id2);
  // Remediation 12 (closure 2026-12-09): the R11 fill matched the newer reading automatically and that decision removed
  // the older reading's fingerprints. A Remediation 12 decision is the member's (R-D6): until the member decides the newer
  // reading, the older one keeps its fingerprints and is not usable (newer_reading, below); the member's decision then
  // removes them (src/org/api.js saveSourceDecision -> src/org/doctrust.js dropOldFingerprints).
  assert.equal(db.prepare("SELECT json_type(fields, '$._fp') AS t FROM extractions WHERE id = ?").get(id1).t, "object", "kept until the newer reading is decided");
  const stale = await call("POST", `/api/orgs/${org}/extractions/${id1}/sentences/attest`, { cookie: owner, body: { part: 1, text: "Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama." } });
  assert.deepEqual([stale.status, stale.j.error], [409, "newer_reading"], "the older reading is not usable meanwhile");
  assert.equal((await call("POST", `/api/orgs/${org}/extractions/${id2}/identity`, { cookie: owner, body: { decision: "same" } })).status, 200);
  assert.equal(db.prepare("SELECT json_type(fields, '$._fp') AS t FROM extractions WHERE id = ?").get(id1).t, null, "old reading's fingerprints removed");
  assert.equal(db.prepare("SELECT json_type(fields, '$._fp') AS t FROM extractions WHERE id = ?").get(id2).t, "object");
});

// ======================================================================== A5-5, A5-8
await t("A5-8: the key format: base64url of 32 random bytes; weak, malformed, padded, spaced and repeated values are refused (no fallback)", async () => {
  const good = crypto.randomBytes(32).toString("base64url");
  assert.ok(decodeKey(good)); assert.ok(decodeKey(TEST_FINGERPRINT_KEY)); assert.ok(decodeKey(TEST_FINGERPRINT_KEY_2));
  const bad = ["a".repeat(32), "a".repeat(43), "A".repeat(43), " ".repeat(43), good + "=", good.slice(0, 42), good + "A", " " + good.slice(1), good.slice(0, 20) + " " + good.slice(21), good.replace(/[A-Za-z]/, "+"),
    good.replace(/[A-Za-z]/, "/"), Buffer.from("x".repeat(32)).toString("base64url"), Buffer.from(Array.from({ length: 32 }, (_, i) => i % 8)).toString("base64url"), "", null, undefined, 12345, "too-short"];
  for (const v of bad) { assert.equal(decodeKey(v), null, JSON.stringify(v)); assert.equal(masterKey({ ORG_FINGERPRINT_KEY: v }), null); }
  // a non-canonical last character (the 2 spare bits set) is refused
  const ALPH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", last = ALPH.indexOf(good[42]);
  assert.equal(last & 3, 0, "a canonical key ends in a character whose two spare bits are zero");
  assert.equal(decodeKey(good.slice(0, 42) + ALPH[last | 1]), null, "non-canonical last character");
  // a one-character change is a different key: readings made under the first are not checkable under the second
  const flip = good.slice(0, 10) + (good[10] === "A" ? "B" : "A") + good.slice(11);
  assert.ok(decodeKey(flip));
  const k1 = runHmac(masterKey({ ORG_FINGERPRINT_KEY: good }), { org: "o", key: "doc:x", run: "r" }), k2 = runHmac(masterKey({ ORG_FINGERPRINT_KEY: flip }), { org: "o", key: "doc:x", run: "r" });
  assert.notEqual(passageTags(k1, P1.text)[0], passageTags(k2, P1.text)[0]);
  // API: with a weak key nothing is fingerprinted, and the assistant refuses (fail closed)
  const weak = { ...env, ORG_FINGERPRINT_KEY: "a".repeat(43) };
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const id = await extractParts(org, [P1], "a5-8-slab", { e: weak });
  const f = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id).fields);
  assert.equal(f._fp, undefined); assert.equal(f._fpMissing, true);
  await apply(org, id, {});
  const a = await ask(org, [{ source: "s.pdf", hash: "a5-8-slab", text: P1.text }], ["8 zaposlenih"], weak);
  assert.equal(a.status, 409); refusedBeforeModel(a, "weak key"); assert.deepEqual(a.why, ["fingerprint_unavailable"]);
});
await t("A5-5: the page state under another key, without a key and with the right key matches what the assistant does", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const id = await extractParts(org, [P1, P3], "a5-5-kljuc");
  await apply(org, id);
  const pass = [{ source: "k.pdf", hash: "a5-5-kljuc", text: P1.text }];
  assert.equal((await stateOf(org, "a5-5-kljuc")).state, "usable"); assert.equal((await ask(org, pass, ["8 zaposlenih"])).reached, true);
  const key2 = { ...env, ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY_2 };
  assert.equal((await stateOf(org, "a5-5-kljuc", key2)).state, "fingerprint_invalid");
  const a = await ask(org, pass, ["8 zaposlenih"], key2); assert.deepEqual([a.status, a.why], [409, ["fingerprint_invalid"]]); refusedBeforeModel(a, "key 2");
  const none = { ...env }; delete none.ORG_FINGERPRINT_KEY;
  assert.equal((await stateOf(org, "a5-5-kljuc", none)).state, "fingerprint_unavailable");
  const b = await ask(org, pass, ["8 zaposlenih"], none); assert.deepEqual([b.status, b.why], [409, ["fingerprint_unavailable"]]); refusedBeforeModel(b, "no key");
  // a part whose seal does not hold: not usable on the page either
  const f = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id).fields), keep = JSON.stringify(f);
  f._fp.parts[2].m = "0".repeat(64); db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(JSON.stringify(f), id);
  assert.equal((await stateOf(org, "a5-5-kljuc")).state, "fingerprint_invalid");
  refusedBeforeModel(await ask(org, pass, ["8 zaposlenih"]), "broken seal");
  // tags altered under a valid seal: the digest check refuses them
  f._fp.parts[2].m = JSON.parse(keep)._fp.parts[2].m; f._fp.parts[1].t = f._fp.parts[1].t.slice(16) + f._fp.parts[1].t.slice(0, 16);
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(JSON.stringify(f), id);
  refusedBeforeModel(await ask(org, [{ source: "k.pdf", hash: "a5-5-kljuc", text: P1.text.slice(0, 60) + " izmena" }], ["izmena"]), "altered tags");
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(keep, id);
  assert.equal((await stateOf(org, "a5-5-kljuc")).state, "usable");
});

// ======================================================================== A5-6
await t("A5-6: concurrent requests for one part: one model call; failure releases the part; a stale reservation is taken over; replay refused", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  for (const n of [2, 3]) {
    const r1 = await sendPart(org, P1, { hash: "a5-6-par-" + n, part: 1, parts: 2 });
    const n0 = seen.length; modelDelay = 30;
    const out = await Promise.all(Array.from({ length: n }, (_, i) => sendPart(org, { ...P2, text: P2.text + " Kopija " + i + "." }, { hash: "a5-6-par-" + n, part: 2, parts: 2, runId: r1.j.id })));
    modelDelay = 0;
    assert.equal(seen.length - n0, 1, n + " concurrent requests: one model call");
    assert.deepEqual(out.map((x) => x.status).sort(), [200, ...Array(n - 1).fill(409)]);
    for (const x of out.filter((y) => y.status === 409)) assert.ok(["part_in_progress", "part_already_read"].includes(x.j.error), JSON.stringify(x.j));
    // replay of the stored part: refused before the model
    const n1 = seen.length;
    const rp = await sendPart(org, P2, { hash: "a5-6-par-" + n, part: 2, parts: 2, runId: r1.j.id });
    assert.deepEqual([rp.status, rp.j.error, seen.length - n1], [409, "part_already_read", 0]);
  }
  // the model fails: the reservation is released and a retry reads the part
  const r1 = await sendPart(org, P1, { hash: "a5-6-greska", part: 1, parts: 2 });
  modelFails = true;
  const bad = await sendPart(org, P2, { hash: "a5-6-greska", part: 2, parts: 2, runId: r1.j.id });
  modelFails = false;
  assert.ok(bad.status >= 500 || bad.status === 429, JSON.stringify(bad.j));
  assert.equal(db.prepare("SELECT json_type(fields, '$._res.\"2\"') AS t FROM extractions WHERE id = ?").get(r1.j.id).t, null, "released");
  assert.equal((await sendPart(org, P2, { hash: "a5-6-greska", part: 2, parts: 2, runId: r1.j.id })).status, 200, "retry");
  // a model answer that cannot be read: released too
  const r2 = await sendPart(org, P1, { hash: "a5-6-odgovor", part: 1, parts: 2 });
  script = () => "not json at all";
  const n2 = seen.length;
  const ba = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: "x.pdf", text: P2.text, part: 2, parts: 2, fresh: true, sourceHash: "a5-6-odgovor", runId: r2.j.id } });
  assert.equal(ba.status, 502); assert.ok(seen.length > n2);
  assert.equal((await sendPart(org, P2, { hash: "a5-6-odgovor", part: 2, parts: 2, runId: r2.j.id })).status, 200, "retry after a bad answer");
  // an interrupted request: a live reservation blocks before the model; a stale one is taken over
  const r3 = await sendPart(org, P1, { hash: "a5-6-prekid", part: 1, parts: 2 });
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$._res.\"2\"', json_object('tok', 'x', 'at', ?)) WHERE id = ?").run(NOW + 500, r3.j.id);
  const n3 = seen.length;
  const live = await sendPart(org, P2, { hash: "a5-6-prekid", part: 2, parts: 2, runId: r3.j.id });
  assert.deepEqual([live.status, live.j.error, seen.length - n3], [409, "part_in_progress", 0]);
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$._res.\"2\"', json_object('tok', 'x', 'at', ?)) WHERE id = ?").run(NOW - 400000, r3.j.id);
  assert.equal((await sendPart(org, P2, { hash: "a5-6-prekid", part: 2, parts: 2, runId: r3.j.id })).status, 200, "stale reservation taken over");
  // a reservation cannot be forged or seen: the token never leaves the server
  const list = (await call("GET", `/api/orgs/${org}/extractions`, { cookie: owner })).raw;
  assert.ok(!list.includes('"_res"') && !list.includes('"tok"'));
  // different organisations with the same document key, and different readings with the same part: independent
  const orgB = await orgWith("Udruženje Zeleni Most", ZM);
  const a1 = await sendPart(org, P1, { hash: "a5-6-isti", part: 1, parts: 2 }), b1 = await sendPart(orgB, P1, { hash: "a5-6-isti", part: 1, parts: 2 }), a2 = await sendPart(org, P1, { hash: "a5-6-isti", part: 1, parts: 2 });
  const n4 = seen.length; modelDelay = 20;
  const res = await Promise.all([sendPart(org, P2, { hash: "a5-6-isti", part: 2, parts: 2, runId: a1.j.id }), sendPart(orgB, P2, { hash: "a5-6-isti", part: 2, parts: 2, runId: b1.j.id }), sendPart(org, P2, { hash: "a5-6-isti", part: 2, parts: 2, runId: a2.j.id })]);
  modelDelay = 0;
  assert.deepEqual(res.map((x) => x.status), [200, 200, 200]); assert.equal(seen.length - n4, 3);
  // a run of another organisation named with this organisation's part: refused before the model
  const n5 = seen.length;
  const foreign = await sendPart(org, P3, { hash: "a5-6-isti", part: 2, parts: 2, runId: b1.j.id });
  assert.deepEqual([foreign.status, foreign.j.error, seen.length - n5], [409, "run_closed", 0]);
});

// ======================================================================== A5-7
await t("A5-7: only the latest complete reading can be applied, decided or approved; a newer incomplete reading does not replace it; nothing transfers", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const old = await extractParts(org, [P1, P2O, P3], "a5-7-dok");
  await apply(org, old); await decide(org, old);
  // a newer incomplete reading: the older one stays usable and can be approved
  const inc = await sendPart(org, P1, { hash: "a5-7-dok", part: 1, parts: 3 });
  assert.equal(inc.status, 200);
  assert.equal((await approve(org, old, [2])).status, 200);
  assert.equal((await ask(org, [{ source: "d.pdf", hash: "a5-7-dok", text: P2T }], ["31 volontera"])).reached, true);
  // a newer complete reading: every path on the older one is refused, the assistant does not use it, nothing changes
  const nw = await extractParts(org, [P1, P2O, P3], "a5-7-dok");
  const v0 = (await get(org)).version, rec0 = JSON.stringify((await sourcesOf(org))["doc:a5-7-dok"]);
  for (const [name, r] of [["apply", await apply(org, old)], ["take", await apply(org, old, { take: ["volunteers"] })], ["identity", await decide(org, old)], ["parts", await approve(org, old, [3])]]) {
    assert.deepEqual([r.status, r.j.error, r.j.latest], [409, "newer_reading", nw], name);
  }
  assert.equal((await get(org)).version, v0); assert.equal(JSON.stringify((await sourcesOf(org))["doc:a5-7-dok"]), rec0);
  const a = await ask(org, [{ source: "d.pdf", hash: "a5-7-dok", text: P2T }], ["31 volontera"]);
  // Remediation 12 (closure 2026-12-09): the assistant reads the latest complete reading only, and names a reading without
  // a member decision "not_confirmed" (src/org/assistant.js sourceRun); the sources route below still says "undecided"
  assert.deepEqual([a.status, a.why], [409, ["not_confirmed"]]); refusedBeforeModel(a, "older reading");
  assert.equal((await stateOf(org, "a5-7-dok")).state, "undecided");
  // the newer reading decided: no approval transfers
  await apply(org, nw); await decide(org, nw);
  const rec = (await sourcesOf(org))["doc:a5-7-dok"];
  assert.equal(rec.run, nw); assert.deepEqual(rec.conflict.approved, []);
  refusedBeforeModel(await ask(org, [{ source: "d.pdf", hash: "a5-7-dok", text: P2T }], ["31 volontera"]), "part 2 not approved in the newer reading");
  // the POST /sources route decides the latest complete reading only
  const s = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "document", hash: "a5-7-dok", name: "d.pdf", decision: "same" } });
  assert.equal(s.status, 200); assert.equal((await sourcesOf(org))["doc:a5-7-dok"].run, nw);
});

// ======================================================================== A5-12
const SPLIT = "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija, vodi radionice o zaštiti reka u osnovnim i srednjim školama u Kraljevu i okolini. Udruženje ima 8 zaposlenih i četrdeset volontera koji svake subote čiste obale Ibra i Zapadne Morave zajedno sa učenicima i roditeljima. Letnji kamp za decu traje dve nedelje i održava se svake godine u avgustu na obali reke.";
// Remediation 7 (A6-1): part 1 carries the report title (positive subject evidence)
const B1 = { text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. " + SPLIT.slice(0, 120), identity: ID_ZM, fields: { employees: { value: 8, evidence: "Udruženje Zeleni Most, matični broj 28123456", confidence: "low" } } };
const B2 = { text: SPLIT.slice(120, 260), identity: {}, fields: {} };
const B3 = { text: SPLIT.slice(260), identity: {}, fields: {} };
await t("A5-12 helper: boundary records hold only the runs across the boundary; a word cut in two is joined", () => {
  const rh = runHmac(masterKey(env), { org: "o", key: "doc:b", run: "r" });
  const text = "jedan dva tri cetiri pet sest sedam osam devet deset jedanaest";
  const a = partRecord(rh, { part: 1, of: 2, text: text.slice(0, 30) }), b = partRecord(rh, { part: 2, of: 2, text: text.slice(30) });
  const bd = boundaryRecord(rh, { after: 1, of: 2, tail: a.edge.tail, head: b.edge.head, joined: /\w$/.test(text.slice(0, 30)) && /^\w/.test(text.slice(30)) });
  for (const tag of passageTags(rh, text)) assert.ok(hasTag(a.rec.t, tag) || hasTag(b.rec.t, tag) || hasTag(bd.t, tag), "every run of the whole text is covered");
  assert.ok(passageTags(rh, text).filter((tag) => hasTag(bd.t, tag)).length >= 1);
  assert.equal(passageTags(rh, "jedan dva tri cetiri izmisljena").filter((tag) => hasTag(bd.t, tag)).length, 0);
});
await t("A5-12 API: passages across released boundaries are accepted (also across two boundaries); held parts, other readings, other keys, stale decisions and incomplete readings refuse", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const run = await extractParts(org, [B1, B2, B3], "a5-12-tri");
  assert.equal((await apply(org, run)).j.result.identity.status, "match");
  const st = await stateOf(org, "a5-12-tri");
  assert.deepEqual([st.state, st.boundaries], ["usable", [1, 2]]);
  const whole = (a, b) => SPLIT.slice(SPLIT.indexOf(" ", a) + 1, SPLIT.lastIndexOf(" ", b));   // whole words only
  // Remediation 8 (A7-4): only whole sentences recorded as the organisation's own are released, so the passages are whole
  // sentences: the first crosses boundary 1, the first two cross boundaries 1 and 2. A cut fragment is left out (below).
  void whole;
  const S1 = SPLIT.slice(0, SPLIT.indexOf(". ") + 1), S2 = SPLIT.slice(S1.length + 1, SPLIT.indexOf(". ", S1.length + 1) + 1);
  const across1 = S1, across2 = S1 + " " + S2;
  assert.ok(across1.length > 130 && S2.length > 0 && SPLIT.indexOf(S2) + S2.length > 260, "S1 crosses boundary 1, S2 crosses boundary 2");
  for (const [name, text] of [["one boundary", across1], ["two boundaries", across2]]) {
    const a = await ask(org, [{ source: "t.pdf", hash: "a5-12-tri", text }], [text.slice(10, 40)]);
    assert.equal(a.status, 200, name + JSON.stringify(a.j)); assert.equal(a.reached, true, name);
  }
  // an altered word across the boundary is refused (Remediation 8: across2 holds the altered sentence)
  refusedBeforeModel(await ask(org, [{ source: "t.pdf", hash: "a5-12-tri", text: across2.replace("ima 8 zaposlenih", "ima 9 zaposlenih") }], ["9 zaposlenih"]), "altered");
  // another key: nothing, boundaries included
  const key2 = { ...env, ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY_2 };
  refusedBeforeModel(await ask(org, [{ source: "t.pdf", hash: "a5-12-tri", text: across1 }], [across1.slice(10, 40)], key2), "key 2");
  // stale decision: nothing
  await edit(org, { city: "Valjevo" });
  refusedBeforeModel(await ask(org, [{ source: "t.pdf", hash: "a5-12-tri", text: across1 }], [across1.slice(10, 40)]), "stale");
  await edit(org, { city: "Kraljevo" });
  // a new reading of other text under the same key: the old reading's boundary cannot be used under the new decision
  const other = await extractParts(org, [B1, { ...B2, text: "Drugačiji tekst drugog dela koji govori o sajmu volontera u Kraljevu i o tribinama o klimi za mlade iz cele opštine Kraljevo." }, B3], "a5-12-tri");
  await apply(org, other); await decide(org, other);
  refusedBeforeModel(await ask(org, [{ source: "t.pdf", hash: "a5-12-tri", text: across1 }], [across1.slice(10, 40)]), "other reading");
  // an incomplete reading never gives anything
  const org2 = await orgWith("Udruženje Zeleni Most", ZM);
  await extractParts(org2, [B1, B2], "a5-12-nepotpun", { total: 3 });
  refusedBeforeModel(await ask(org2, [{ source: "t.pdf", hash: "a5-12-nepotpun", text: across1 }], [across1.slice(10, 40)]), "incomplete");
  // released + held and held + released: no boundary; after approval the boundary is released.
  // Remediation 8 (A7-4): part 2 names another organisation in a sentence of its own (left out of the assistant's
  // context even after approval); the second sentence names the organisation itself, so it is its own and is released
  // across boundary 2 once both parts are approved. Parts are cut inside sentences 1 and 2.
  const org3 = await orgWith("Udruženje Zeleni Most", ZM);
  const S2Z = S2.replace(/^Udruženje ima/, "Udruženje Zeleni Most ima");
  const D3 = S1 + " Udruženje Plavi Talas je partner u akcijama čišćenja. " + S2Z + " Letnji kamp za decu traje dve nedelje.";
  const c1 = 120, c2 = D3.indexOf("volontera");
  assert.ok(c1 < S1.length && c2 > D3.indexOf(S2Z) && c2 < D3.indexOf(S2Z) + S2Z.length);
  const X1 = { ...B1, text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. " + D3.slice(0, c1) };
  const X2 = { ...B2, identity: { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas") }, text: D3.slice(c1, c2) };
  const X3 = { ...B3, text: D3.slice(c2) };
  const run3 = await extractParts(org3, [X1, X2, X3], "a5-12-mesoviti");
  await apply(org3, run3); await decide(org3, run3);
  const st3 = await stateOf(org3, "a5-12-mesoviti");
  assert.deepEqual([st3.released, st3.boundaries], [[1], []], "part 2 names another organisation, part 3 states nothing: both held");
  refusedBeforeModel(await ask(org3, [{ source: "m.pdf", hash: "a5-12-mesoviti", text: across1 }], [across1.slice(10, 40)]), "released + held");
  assert.equal((await approve(org3, run3, [2])).status, 200);
  assert.deepEqual((await stateOf(org3, "a5-12-mesoviti")).boundaries, [1]);
  assert.equal((await ask(org3, [{ source: "m.pdf", hash: "a5-12-mesoviti", text: across1 }], [across1.slice(10, 40)])).reached, true, "after approval of part 2");
  // the other organisation's sentence in the approved part is not sent as the organisation's own
  const pt = await ask(org3, [{ source: "m.pdf", hash: "a5-12-mesoviti", text: "Udruženje Plavi Talas je partner u akcijama čišćenja." }], ["Plavi Talas"]);
  assert.equal(pt.reached, false, "the other organisation's sentence is not sent");
  // Remediation 12 (closure 2026-12-09): the sentence is refused when the member tries to attest it, so the assistant
  // reports it as not attested (the R11 assistant classified it again and said other_organisation)
  const ptA = await call("POST", `/api/orgs/${org3}/extractions/${run3}/sentences/attest`, { cookie: owner, body: { part: 2, text: "Udruženje Plavi Talas je partner u akcijama čišćenja." } });
  assert.deepEqual([ptA.status, ptA.j.error], [409, "not_attestable"], JSON.stringify(ptA.j));
  assert.ok(JSON.stringify(pt.j).includes("not_attested"), JSON.stringify(pt.j));
  const h2 = S2Z;
  refusedBeforeModel(await ask(org3, [{ source: "m.pdf", hash: "a5-12-mesoviti", text: h2 }], [h2.slice(10, 40)]), "released + held (part 3 not approved)");
  assert.equal((await approve(org3, run3, [3])).status, 200);
  assert.deepEqual((await stateOf(org3, "a5-12-mesoviti")).boundaries, [1, 2]);
  assert.equal((await ask(org3, [{ source: "m.pdf", hash: "a5-12-mesoviti", text: h2 }], [h2.slice(10, 40)])).reached, true, "after approval of part 3");
  // held + released: part 1 held (approval cannot hold back an agreeing part, so a document whose first part names
  // another organisation): no boundary into it
  const org4 = await orgWith("Udruženje Zeleni Most", ZM);
  const Y1 = { ...B1, identity: { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas") }, text: "Udruženje Plavi Talas. " + SPLIT.slice(0, 120) };
  const run4 = await extractParts(org4, [Y1, { ...B2, identity: ID_ZM, text: B2.text + " Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija." }, B3], "a5-12-obrnuto");
  await apply(org4, run4); await decide(org4, run4);
  const st4 = await stateOf(org4, "a5-12-obrnuto");
  assert.ok(!st4.released.includes(1), JSON.stringify(st4)); assert.ok(!st4.boundaries.includes(1));
  refusedBeforeModel(await ask(org4, [{ source: "o.pdf", hash: "a5-12-obrnuto", text: across1 }], [across1.slice(10, 40)]), "held + released");
});

console.log(`\n${pass} passed`);
