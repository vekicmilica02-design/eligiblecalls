// node test/org-remediation5.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model)
// Regression tests for security remediation 5 (5 December 2026), findings F1 to F8 of the fourth independent audit:
//   F1 registration labels read by position (a court code only directly in front of its number);
//   F2 the assistant uses only text the server read and recorded (never the unread rest of a long document);
//   F3 a document never read and checked cannot be marked as the organisation's own;
//   F4 altered, split or re-keyed held-back text is refused (an allowlist, not a blacklist);
//   F5 parts are bound to one run of one document; duplicates, foreign parts, replays and forged approvals are refused;
//   F6 keyed fingerprints (HMAC-SHA-256, server secret): the audit's 44-bit collision no longer works, fingerprints cannot be
//      computed without the key nor moved between organisations, runs, documents or parts; no key: refused;
//   F7 a decision applies only to its reading and the identity anchors it was made under;
//   F8 a registration number establishes identity only when its quote ties it to the source's own legal name.
// Every refusal is checked to happen before any model call (the scripted model counts its requests). Synthetic data only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleApi } from "../src/org/api.js";
import { parseReg, compareReg, resolveIdentity, sourceIdentity, profileIdentity, identityConflicts, registrationOwned } from "../src/org/identity.js";
// Remediation 6 (5 December 2026): partValid became partSealOk (seal over the digest of the tags; fingerprint version 3),
// and the anchors moved to src/org/identity.js (anchorsOf, anchorsCheck: full SHA-256 digest; identity revision).
import { Hmac, sha256, masterKey, runHmac, tagsOf, partRecord, partSealOk } from "../src/org/fingerprint.js";
import { anchorsOf, anchorsCheck } from "../src/org/identity.js";
import { pickPassages } from "../site/org/assist.js";
import { matchKey, scrub } from "../src/org/extract.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-05T08:00:00Z");
let script = () => "{}";
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "900", MAX_ORGS_PER_USER: "200", ORG_ASSIST_PER_DAY: "900",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const fetchImpl = async () => new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
async function call(method, path, { body, cookie, e = env } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.95", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("r5-owner@example.org");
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
async function edit(org, change) {
  const cur = await get(org);
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...change }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
}
const q = (value, evidence) => ({ value, evidence });
const sendPart = (org, p, { hash, part, parts, runId, e } = {}) => {
  script = () => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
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
// fill as a member confirming tier E claims one at a time, the fill on "same" as the decision followed by that, and the
// assistant's automatic reading as the member attesting the passage's sentences one at a time.
const compat = legacyCompat({ env, call, cookie: owner, now: () => Date.now(), decideOnMatch: true });
const apply = async (org, id, body = {}) => compat.apply(org, id, body);
const decide = (org, id, decision = "same") => compat.decide(org, id, decision);
const sourcesOf = async (org) => (await get(org)).profile._sources || {};
const GOOD = "ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- x\nGAPS: none";
// Ask the assistant; returns the response, whether the model was called and whether any probe string reached it.
async function ask(org, passages, probes = [], e) {
  script = () => GOOD;
  await compat.attestAll(org, passages);   // Remediation 12: the member attests each sentence (refused ones stay out)
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, e, body: { lang: "sr", question: "Koliko volontera i zaposlenih ima udruženje?", passages, fresh: true } });   // fresh: no stored answer, so every accepted request reaches the model
  const sent = seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");
  return { status: r.status, j: r.j, calls: seen.length - n0, reached: probes.some((w) => sent.includes(w)), why: ((r.j && r.j.excluded) || []).map((x) => x.why) };
}
// Remediation 12: where the removed reading path named why a passage was left out, the passage is now refused at
// attestation; these are the reasons the assistant then gives for the same passage
const NOT_SENT = new Set(["not_in_released_part", "not_attested", "no_attested_sentences", "passage_too_short"]);
const refusedBeforeModel = (a, msg) => { assert.equal(a.calls, 0, (msg || "") + " no model call: " + JSON.stringify(a.j)); assert.equal(a.reached, false); };

// Organisations and documents used by several tests.
const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
const ID_ZM = { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "sedište Kraljevo, Republika Srbija") };
// Remediation 7 (A6-1): part 1 carries the report title, the positive subject evidence an automatic match now needs.
const P1 = { text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.",
  identity: ID_ZM, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } };
const P2CORE = "Udruženje Plavi Talas, matični broj 28999999, sedište Čačak. Udruženje ima 77 volontera i partnere Grad Čačak i Fondaciju Sever. Plavi Talas sprovodi program Zelene ulice u dvanaest mesnih zajednica.";
const P2 = { text: "Deo 2. " + P2CORE, identity: { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas, matični broj 28999999"), registrationNumber: q("28999999", "Udruženje Plavi Talas, matični broj 28999999"), registeredOffice: q("Čačak", "sedište Čačak") },
  fields: { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera", confidence: "high" } } };
const P3 = { text: "Deo 3. Plavi Talas, matični broj 28999999, organizuje letnji kamp za 120 dece svake godine na obali Zapadne Morave kod Čačka uz podršku donatora iz inostranstva.",
  identity: { registrationNumber: q("28999999", "matični broj 28999999") }, fields: { targetGroups: { value: ["children"], evidence: "letnji kamp za 120 dece", confidence: "high" } } };
const PROBES = ["77 volontera", "Plavi Talas", "Плави", "Zelene ulice", "Fondaciju Sever", "PLAVI"];

// ======================================================================== F1
await t("F1 helpers: a court code counts only directly in front of its number; MB with a court code elsewhere stays MB or is ambiguous", () => {
  const reg = (v) => { const p = parseReg(v); return p.ambiguous ? "ambiguous" : p.register; };
  assert.equal(reg("MB 66123456 PR"), "RS-MB", "a trailing PR (entrepreneur) changes nothing");
  assert.equal(reg("MB PR 66999999"), "ambiguous", "MB label and a court code in front of the number");
  assert.equal(reg("MB 66999999 (PR)"), "RS-MB");
  assert.equal(reg("PR MB 66999999"), "RS-MB", "the MB label is directly in front of the number");
  assert.equal(reg("matični broj preduzetnika PR 66999999"), "ambiguous");
  assert.equal(reg("Studio Alfa PR, MB 66999999"), "RS-MB");
  assert.equal(reg("VR MB 66999999"), "RS-MB");
  assert.equal(reg("P.I.B. 101234567"), "RS-PIB");
  for (const [v, r] of [["HRB 1234", "DE-HRB"], ["Amtsgericht München HRB 1234", "DE-HRB"], ["HRB 1234 B", "DE-HRB"], ["HRB 1234 (Amtsgericht München)", "DE-HRB"], ["Registergericht Berlin, VR 9876", "DE-VR"], ["GnR 55", "DE-GNR"], ["PR 1234", "DE-PR"], ["HRA 777 (Amtsgericht Köln)", "DE-HRA"]]) assert.equal(reg(v), r, v);
  assert.equal(parseReg("HRB 1234 B").suffix, "B");
  // comparisons: a different MB is a conflict whatever words surround it; MB and PIB stay different registers
  const rs = { countryA: "RS", countryB: "RS" };
  assert.equal(compareReg("MB 66123456", "MB 66999999 PR", rs), "different");
  assert.equal(compareReg("MB 66123456 PR", "matični broj 66999999", rs), "different");
  assert.equal(compareReg("MB 66123456", "MB 66999999 (PR)", rs), "different");
  assert.equal(compareReg("MB 66123456", "PR MB 66999999", rs), "different");
  assert.equal(compareReg("MB 66123456", "MB PR 66999999", rs), "unknown", "ambiguous: never a match, never ignored");
  assert.equal(compareReg("MB 66123456", "matični broj preduzetnika PR 66999999", rs), "unknown");
  assert.equal(compareReg("MB 66123456", "PR 66999999", rs), "unknown", "a German court register stated for a Serbian organisation is not comparable");
  assert.equal(compareReg("MB 28123456", "PIB 101234567", rs), "other_register");
  assert.equal(compareReg("HRB 1234", "Amtsgericht München HRB 1234", { countryA: "DE", countryB: "DE" }), "same");
  assert.equal(compareReg("HRB 1234", "HRB 5678", { countryA: "DE", countryB: "DE" }), "different");
  assert.equal(compareReg("HRB 1234", "HRA 1234", { countryA: "DE", countryB: "DE" }), "other_register");
  assert.equal(compareReg("HRB 1234 B", "HRB 1234 B (Amtsgericht Berlin)", { countryA: "DE", countryB: "DE" }), "same");
  // unknown and ambiguous values never establish identity
  const pid = profileIdentity({ name: "Studio Alfa", legalName: "Marko Marković preduzetnik Studio Alfa Niš", registrationNumber: "MB 66123456", country: "RS", city: "Niš" });
  for (const v of ["MB PR 66999999", "matični broj preduzetnika PR 66999999", "PR 66999999", "VR 66999999"]) {
    const r = resolveIdentity(pid, sourceIdentity({ _identity: { legalName: q("Marko Marković preduzetnik Studio Alfa Niš", "Marko Marković preduzetnik Studio Alfa Niš"), registrationNumber: q(v, "Marko Marković preduzetnik Studio Alfa Niš, " + v), registeredOffice: q("Niš", "Niš"), country: q("RS", "Srbija") } }));
    assert.notEqual(r.status, "match", v + " " + JSON.stringify(r.reasons));
  }
  // the division check reads the register by position too
  const beta = profileIdentity({ name: "Beta GmbH", legalName: "Beta GmbH", registrationNumber: "HRB 1234", country: "DE", registeredOffice: "München" });
  const hra = resolveIdentity(beta, sourceIdentity({ _identity: { legalName: q("Beta GmbH", "Beta GmbH"), registrationNumber: q("Amtsgericht München HRA 1234", "Beta GmbH, Amtsgericht München HRA 1234"), registeredOffice: q("München", "München"), country: q("DE", "x") } }));
  assert.ok(hra.reasons.some((x) => x.code === "register_division_inconsistent"), JSON.stringify(hra.reasons));
});

await t("F1 API: the audit's case (profile 'MB 66123456 PR', another entity's MB 66999999, same name and seat) is a mismatch: nothing applied, not matched, assistant refuses", async () => {
  const org = await orgWith("Studio Alfa", { legalName: "Marko Marković preduzetnik Studio Alfa Niš", registrationNumber: "MB 66123456 PR", city: "Niš", country: "RS" });
  const T = "Rešenje. Marko Marković preduzetnik Studio Alfa Niš, matični broj 66999999, sedište Niš, Republika Srbija. Radnja ima 3 zaposlena.";
  const before = await get(org);
  const id = await extractParts(org, [{ text: T, identity: { legalName: q("Marko Marković preduzetnik Studio Alfa Niš", "Marko Marković preduzetnik Studio Alfa Niš, matični broj 66999999"), registrationNumber: q("matični broj 66999999", "Marko Marković preduzetnik Studio Alfa Niš, matični broj 66999999"), registeredOffice: q("Niš", "sedište Niš"), country: q("RS", "Republika Srbija") }, fields: { employees: { value: 3, evidence: "Radnja ima 3 zaposlena", confidence: "high" } } }], "f1-pr-profil");
  const r = (await apply(org, id)).j.result;
  assert.equal(r.identity.status, "mismatch"); assert.ok(r.identity.reasons.some((x) => x.code === "registration_differs"));
  const after = await get(org);
  assert.equal(after.profile.employees, undefined); assert.equal(after.version, before.version); assert.equal((after.profile._sources || {})["doc:f1-pr-profil"], undefined);
  refusedBeforeModel(await ask(org, [{ source: "x.pdf", hash: "f1-pr-profil", text: T }], ["3 zaposlena"]));
  // the source written "MB PR 66999999" (court code next to MB): ambiguous, never a match
  const id2 = await extractParts(org, [{ text: T.replace("matični broj 66999999", "MB PR 66999999"), identity: { legalName: q("Marko Marković preduzetnik Studio Alfa Niš", "Marko Marković preduzetnik Studio Alfa Niš, MB PR 66999999"), registrationNumber: q("MB PR 66999999", "Marko Marković preduzetnik Studio Alfa Niš, MB PR 66999999"), registeredOffice: q("Niš", "sedište Niš"), country: q("RS", "Republika Srbija") }, fields: { employees: { value: 3, evidence: "Radnja ima 3 zaposlena", confidence: "high" } } }], "f1-pr-izvor");
  const r2 = (await apply(org, id2)).j.result;
  assert.notEqual(r2.identity.status, "match"); assert.equal(r2.blocked, true); assert.equal((await get(org)).profile.employees, undefined);
});

await t("F1 document parts: a different MB written with a court code in another part is a conflict; that part is held back after 'same'", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  for (const [i, v] of ["MB PR 28999999", "MB 28999999 (PR)", "PR MB 28999999"].entries()) {
    const part2 = { text: "Deo 2. Udruženje Zeleni Most, " + v + ", sedište Kraljevo. Udruženje ima 77 volontera i partnere Grad Čačak i Fondaciju Sever.",
      identity: { registrationNumber: q(v, "Udruženje Zeleni Most, " + v) }, fields: { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera", confidence: "high" } } };
    const id = await extractParts(org, [P1, part2], "f1-delovi-" + i);
    const run = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id).fields);
    assert.deepEqual(identityConflicts(run._identity).map((x) => x.key), ["registrationNumber"], v);
    const r = (await apply(org, id)).j.result;
    assert.notEqual(r.identity.status, "match", v);
    const d = (await decide(org, id)).j.result;
    assert.deepEqual(d.held, [{ part: 2, state: "conflicting" }], v);
    assert.ok(!d.filled.some((f) => f.id === "volunteers"), v);
    const a = await ask(org, [{ source: "d.pdf", hash: "f1-delovi-" + i, text: part2.text }], ["77 volontera"]);
    assert.equal(a.reached, false, v); assert.equal(a.calls, 0, v);
  }
});

// ======================================================================== F2
// The page reads at most six parts; the key is the fingerprint of the whole text; the rest of the document is never read.
const LONG_PARTS = Array.from({ length: 6 }, (_, i) => ({ text: i ? `Deo ${i + 1}. Udruženje Zeleni Most sprovodi aktivnosti u Kraljevu: radionice ${i}, sajmove, akcije čišćenja obala i edukaciju dece o vodi, sa školama i mesnim zajednicama, tokom cele godine.` : P1.text,
  identity: i ? {} : ID_ZM, fields: i ? {} : P1.fields }));
const TAIL = "Prilog 3. Statut udruženja Plavi Talas. " + P2CORE;
await t("F2: the unread rest of a document longer than six parts never reaches the model; read parts do", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const id = await extractParts(org, LONG_PARTS, "f2-dugacak");
  const r = (await apply(org, id)).j.result;
  assert.equal(r.identity.status, "match");
  const okA = await ask(org, [{ source: "izvestaj.pdf", hash: "f2-dugacak", text: LONG_PARTS[3].text }], ["radionice 3"]);
  assert.equal(okA.status, 200, JSON.stringify(okA.j)); assert.equal(okA.calls, 1); assert.equal(okA.reached, true);
  const tail = await ask(org, [{ source: "izvestaj.pdf", hash: "f2-dugacak", text: TAIL }], PROBES);
  assert.deepEqual([tail.status, tail.why], [409, ["not_in_released_part"]]); refusedBeforeModel(tail, "tail");
  // read text and the tail in one passage, and both as separate passages: the tail is left out, never sent
  const mixed = await ask(org, [{ source: "izvestaj.pdf", hash: "f2-dugacak", text: LONG_PARTS[2].text + " " + TAIL }], PROBES);
  refusedBeforeModel(mixed, "mixed passage");
  const both = await ask(org, [{ source: "izvestaj.pdf", hash: "f2-dugacak", text: LONG_PARTS[2].text }, { source: "izvestaj.pdf", hash: "f2-dugacak", text: TAIL }], PROBES);
  assert.equal(both.status, 200); assert.equal(both.reached, false, "only the read part was sent"); assert.ok(both.why.includes("not_in_released_part"));
  // invented text under the document is refused too
  refusedBeforeModel(await ask(org, [{ source: "izvestaj.pdf", hash: "f2-dugacak", text: "Udruženje Zeleni Most ima 500 volontera u celoj Srbiji i sedište u Beogradu od 2001. godine." }], ["500 volontera"]));
  // the passage chooser cuts long paragraphs at a word boundary (the server accepts only whole words it read)
  const long = "reč ".repeat(900) + "kraj";
  const p = pickPassages([{ name: "a", text: long }], { question: "reč kraj", budget: 100000 });
  assert.ok(p.every((x) => !/\S$/.test(x.text) || long.includes(x.text + " ") || long.endsWith(x.text)), "no cut word");
});

// ======================================================================== F3
await t("F3: a document never read cannot be marked as the organisation's own (route, forged profile save, stored legacy decision); its text never reaches the model", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const nr = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "document", hash: "f3-neprocitan", name: "izvestaj.pdf", decision: "same" } });
  assert.deepEqual([nr.status, nr.j.error], [409, "document_not_read"]);
  assert.equal((await sourcesOf(org))["doc:f3-neprocitan"], undefined, "nothing stored");
  const passages = [{ source: "izvestaj.pdf", hash: "f3-neprocitan", text: P1.text }, { source: "izvestaj.pdf", hash: "f3-neprocitan", text: P2.text }];
  const a = await ask(org, passages, ["8 zaposlenih", ...PROBES]);
  assert.equal(a.status, 409); assert.ok(a.why.every((w) => ["not_confirmed", "not_read"].includes(w)), JSON.stringify(a.why)); refusedBeforeModel(a);   // Remediation 12: "not_read"
  // a profile save carrying a forged decision is ignored
  const cur = await get(org);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, _sources: { "doc:f3-neprocitan": { kind: "document", decision: "same", name: "x", run: "0123456789abcdef01234567", anchors: anchorsOf(cur.profile) } } }, baseVersion: cur.version } });
  assert.equal((await sourcesOf(org))["doc:f3-neprocitan"], undefined);
  refusedBeforeModel(await ask(org, passages, ["8 zaposlenih", ...PROBES]));
  // a decision stored before this change (no reading bound to it) gives nothing: the document must be read again
  const v = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org).profile_version;
  const row = db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, v);
  const prof = JSON.parse(row.profile); prof._sources = { ...(prof._sources || {}), "doc:f3-neprocitan": { kind: "document", decision: "same", name: "izvestaj.pdf", at: "2026-12-01T10:00:00Z", by: "x" } };
  db.prepare("UPDATE profile_versions SET profile = ? WHERE org_id = ? AND version = ?").run(JSON.stringify(prof), org, v);
  const legacy = await ask(org, passages, ["8 zaposlenih", ...PROBES]);
  assert.ok(legacy.why.every((w) => ["needs_reread", "not_read", "not_confirmed"].includes(w)), JSON.stringify(legacy.why)); refusedBeforeModel(legacy);   // Remediation 12: the server names the state "not_read"
  // the sources route tells the page the same
  const st = (await call("GET", `/api/orgs/${org}/sources?keys=doc:f3-neprocitan,doc:f3-nema`, { cookie: owner })).j.states;
  assert.deepEqual([st["doc:f3-neprocitan"].state, st["doc:f3-nema"].state], ["not_read", "not_read"]);
  // a document read but not identified (no identity stated): not usable until a member decides
  const id = await extractParts(org, [{ text: "Plan rada za 2026: radionice u školama, akcije čišćenja reke Ibar, javne tribine o klimi i letnji kamp za decu.", identity: {}, fields: {} }], "f3-plan");
  assert.equal((await apply(org, id)).j.result.blocked, true);
  const u = await ask(org, [{ source: "plan.pdf", hash: "f3-plan", text: "Plan rada za 2026: radionice u školama, akcije čišćenja reke Ibar, javne tribine o klimi i letnji kamp za decu." }], ["Ibar"]);
  refusedBeforeModel(u); assert.equal((await call("GET", `/api/orgs/${org}/sources?keys=doc:f3-plan`, { cookie: owner })).j.states["doc:f3-plan"].state, "undecided");
  // after reading, the sources route accepts the decision (bound to that reading) and the text is used
  const ok = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "document", hash: "f3-plan", name: "plan.pdf", decision: "same" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.j)); assert.equal((await sourcesOf(org))["doc:f3-plan"].run, id);
  // Remediation 9 (A7-4): this test used to expect the decision alone to release the plan sentence, which names no
  // organisation. That was the rule "the document is ours, so its sentences are ours". The decision now releases only
  // sentences with positive evidence (none here); a member confirms the one sentence, and then it is used.
  const PLAN = "Plan rada za 2026: radionice u školama, akcije čišćenja reke Ibar, javne tribine o klimi i letnji kamp za decu.";
  const held = await ask(org, [{ source: "plan.pdf", hash: "f3-plan", text: PLAN }], ["Ibar"]);
  refusedBeforeModel(held);
  // Remediation 12 (changed expectation, D13 stricter default): the R11 sentence confirmation is removed (410 use_attest);
  // a sentence that names no organisation is unclear (the reading's x record) and cannot be attested, so it never
  // reaches the model
  const conf = await call("POST", `/api/orgs/${org}/extractions/${id}/sentences`, { cookie: owner, body: { part: 1, text: PLAN } });
  assert.deepEqual([conf.status, conf.j.error], [410, "use_attest"]);
  const at = await call("POST", `/api/orgs/${org}/extractions/${id}/sentences/attest`, { cookie: owner, body: { part: 1, text: PLAN } });
  assert.deepEqual([at.status, at.j.error], [409, "not_attestable"]);
  const used = await ask(org, [{ source: "plan.pdf", hash: "f3-plan", text: PLAN }], ["Ibar"]);
  refusedBeforeModel(used, "an unclear sentence");
});

// ======================================================================== F4
const R = {};
await t("F4 set-up: a three-part document naming two organisations, decided 'same' (part 1 released), and a consistent document of the organisation", async () => {
  R.org = await orgWith("Udruženje Zeleni Most", ZM);
  R.run = await extractParts(R.org, [P1, P2, P3], "f4-mesoviti");
  await apply(R.org, R.run);
  const d = (await decide(R.org, R.run)).j.result;
  assert.deepEqual(d.held, [{ part: 2, state: "conflicting" }, { part: 3, state: "conflicting" }]);
  R.own = await extractParts(R.org, [{ ...P1, text: P1.text.replace("Deo 1.", "Godišnji izveštaj.") }], "f4-nas");
  assert.equal((await apply(R.org, R.own)).j.result.identity.status, "match");
});
await t("F4: altered, deleted, swapped or split held-back text is refused under the document and under another confirmed document", async () => {
  const words = P2CORE.split(" ");
  const variants = {
    "exact": P2CORE,
    "every fifth word changed": words.map((w, i) => (i % 5 === 4 ? w + "x" : w)).join(" "),
    "every fifth word deleted": words.filter((_, i) => i % 5 !== 4).join(" "),
    "adjacent words swapped": words.map((_, i) => words[i ^ 1] || words[i]).join(" "),
    "upper case, Cyrillic look-alikes and zero-width spaces": P2CORE.toUpperCase().replace(/O/g, "Ο").replace(/A/g, "A​"),
  };
  for (const [name, text] of Object.entries(variants)) {
    for (const hash of ["f4-mesoviti", "f4-nas"]) {
      const a = await ask(R.org, [{ source: hash + ".pdf", hash, text }], PROBES);
      assert.equal(a.status, 409, `${name} under ${hash}: ${JSON.stringify(a.j)}`); refusedBeforeModel(a, `${name} under ${hash}`);
    }
  }
  // split into four-word passages (each at least 20 characters): too short to check, refused
  const chunks = []; for (let i = 0; i < words.length; i += 4) chunks.push(words.slice(i, i + 4).join(" "));
  for (const hash of ["f4-mesoviti", "f4-nas"]) {
    const a = await ask(R.org, chunks.filter((c) => c.length >= 20).map((text) => ({ source: hash + ".pdf", hash, text })), PROBES);
    assert.equal(a.status, 409); refusedBeforeModel(a, "four-word passages under " + hash);
    assert.ok(a.why.every((w) => NOT_SENT.has(w)), JSON.stringify(a.why));   // Remediation 12: refused at attestation
  }
  // under a key that was never read, and under a web key name: refused
  refusedBeforeModel(await ask(R.org, [{ source: "x.pdf", hash: "f4-nikad", text: P2CORE }], PROBES));
  // the released part is still read (the check is not a blanket refusal)
  const ok = await ask(R.org, [{ source: "f4-mesoviti.pdf", hash: "f4-mesoviti", text: P1.text }], ["8 zaposlenih"]);
  assert.equal(ok.status, 200); assert.equal(ok.reached, true);
});

// ======================================================================== F5
await t("F5: parts are bound to one run of one document; every inconsistent request is refused before the model call", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const first = await sendPart(org, P1, { hash: "f5-dok-a", part: 1, parts: 3 });
  assert.equal(first.status, 200); const runA = first.j.id;
  const second = await sendPart(org, P2, { hash: "f5-dok-a", part: 2, parts: 3, runId: runA });
  assert.equal(second.status, 200);
  const refuse = async (name, p, opts, code) => {
    const n0 = seen.length;
    const r = await sendPart(org, p, opts);
    assert.deepEqual([r.status, r.j.error], [code[0], code[1]], name + " " + JSON.stringify(r.j));
    assert.equal(seen.length, n0, name + ": no model call");
  };
  const stored0 = db.prepare("SELECT fields FROM extractions WHERE id = ?").get(runA).fields;
  // 2. duplicate part number
  await refuse("duplicate part 2", { ...P2, text: P2.text + " Ponovo." }, { hash: "f5-dok-a", part: 2, parts: 3, runId: runA }, [409, "part_already_read"]);
  await refuse("part 1 with a run id", P1, { hash: "f5-dok-a", part: 1, parts: 3, runId: runA }, [409, "part_already_read"]);
  // 3. the run id with another document's fingerprint
  await refuse("another document's hash", P3, { hash: "f5-dok-b", part: 3, parts: 3, runId: runA }, [409, "run_other_document"]);
  // 4. a part of another document sent with the run id: another part count, a later part without a run, a malformed id
  await refuse("another part count", P3, { hash: "f5-dok-a", part: 3, parts: 4, runId: runA }, [409, "run_part_count"]);
  await refuse("a later part without a run", P3, { hash: "f5-dok-a", part: 3, parts: 3 }, [400, "bad_part"]);
  await refuse("malformed run id", P3, { hash: "f5-dok-a", part: 3, parts: 3, runId: "'; DROP TABLE" }, [400, "bad_run"]);
  await refuse("a run of another organisation", P3, { hash: "f5-dok-a", part: 3, parts: 3, runId: R.run }, [409, "run_closed"]);
  assert.equal(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(runA).fields, stored0, "the run is unchanged");
  // 5. a missing part: nothing can be applied, decided or approved, and the assistant has nothing
  assert.deepEqual([(await apply(org, runA)).status, (await apply(org, runA)).j.error], [409, "document_incomplete"]);
  assert.equal((await decide(org, runA)).status, 409);
  assert.equal((await call("POST", `/api/orgs/${org}/extractions/${runA}/parts`, { cookie: owner, body: { approve: [2] } })).status, 409);
  assert.equal((await sourcesOf(org))["doc:f5-dok-a"], undefined, "no decision stored");
  refusedBeforeModel(await ask(org, [{ source: "a.pdf", hash: "f5-dok-a", text: P1.text }], ["8 zaposlenih"]));
  // complete it; decide; 6. a replay after the decision is refused and changes nothing
  assert.equal((await sendPart(org, P3, { hash: "f5-dok-a", part: 3, parts: 3, runId: runA })).status, 200);
  await apply(org, runA); await decide(org, runA);
  const rec0 = JSON.stringify((await sourcesOf(org))["doc:f5-dok-a"]);
  // Remediation 12 (changed expectation): the part is refused as already read (the run is complete), before the model
  { const n0 = seen.length; const r = await sendPart(org, { ...P2, identity: ID_ZM }, { hash: "f5-dok-a", part: 2, parts: 3, runId: runA });
    assert.equal(r.status, 409); assert.ok(["run_closed", "part_already_read"].includes(r.j.error), JSON.stringify(r.j)); assert.equal(seen.length, n0, "no model call"); }
  assert.equal(JSON.stringify((await sourcesOf(org))["doc:f5-dok-a"]), rec0, "the decision is unchanged");
  // 7. forged approvals
  for (const bad of [[9], ["2"], [2.5], [-1], [1]]) assert.equal((await call("POST", `/api/orgs/${org}/extractions/${runA}/parts`, { cookie: owner, body: { approve: bad } })).status, 400, JSON.stringify(bad));
  const other = await extractParts(org, [P1, P2], "f5-dok-c");
  await apply(org, other);
  assert.equal((await call("POST", `/api/orgs/${org}/extractions/${other}/parts`, { cookie: owner, body: { approve: [2] } })).j.error, "not_decided", "approval on another run");
  assert.equal(JSON.stringify((await sourcesOf(org))["doc:f5-dok-a"]), rec0);
  // 1. one part declared as one of one when the document is longer: only that part's text is evidence
  const one = await extractParts(org, [P1], "f5-cela-datoteka", { total: 1 });
  assert.equal((await apply(org, one)).j.result.identity.status, "match");
  const p2 = await ask(org, [{ source: "c.pdf", hash: "f5-cela-datoteka", text: P2.text }], PROBES);
  assert.equal(p2.status, 409); refusedBeforeModel(p2, "unsent part");
  // two parts sent at the same time: one is stored, the other refused
  const r1 = await sendPart(org, P1, { hash: "f5-paralelno", part: 1, parts: 2 });
  const [x, y] = await Promise.all([sendPart(org, P2, { hash: "f5-paralelno", part: 2, parts: 2, runId: r1.j.id }), sendPart(org, { ...P2, text: P2.text + " Kopija." }, { hash: "f5-paralelno", part: 2, parts: 2, runId: r1.j.id })]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
});

// ======================================================================== F6
const OLD = {   // the fingerprint before this change: cyrb53 (seed 0), low 44 bits, 11 hex characters (audit 4, F6)
  h(str) { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0").slice(-11); },
  set(text) { const w = matchKey(scrub(text)).split(/[^a-z0-9]+/).filter(Boolean), s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(OLD.h(w.slice(i, i + 5).join(" "))); return s; },
};
const unpack = (s) => { const o = new Set(); for (let i = 0; i < s.length; i += 16) o.add(s.slice(i, i + 16)); return o; };
// The released part of audit 4's proof of concept (independent-audit-4/collide-gen.mjs, same generator and seed).
function auditPart1() {
  const syl = ["ra", "do", "vi", "ka", "ne", "lo", "mi", "sa", "pe", "tu", "go", "ri", "ve", "za", "ko", "li", "ma", "no", "se", "ti", "bra", "sto", "pre", "kla", "dru"];
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const word = () => { const n = 2 + Math.floor(rnd() * 2); let w = ""; for (let i = 0; i < n; i++) w += syl[Math.floor(rnd() * syl.length)]; return w; };
  let t = "Deo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo. Udruženje ima 8 zaposlenih. ";
  while (t.length < 13800) t += word() + (rnd() < 0.08 ? ". " : " ");
  return t;
}
await t("F6: HMAC-SHA-256 matches node:crypto (RFC 4231 vectors and random keys and messages)", () => {
  const hex = (b) => Buffer.from(b).toString("hex");
  const V = [["0b".repeat(20), "Hi There", "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"], ["4a656665", "what do ya want for nothing?", "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"],
    ["aa".repeat(131), "Test Using Larger Than Block-Size Key - Hash Key First", "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54"]];
  for (const [k, m, want] of V) assert.equal(hex(new Hmac(new Uint8Array(Buffer.from(k, "hex"))).mac(m)), want);
  for (let i = 0; i < 400; i++) {
    const k = crypto.randomBytes(i % 140), m = crypto.randomBytes((i * 13) % 260);
    assert.equal(hex(new Hmac(new Uint8Array(k)).mac(new Uint8Array(m))), crypto.createHmac("sha256", k).update(m).digest("hex"));
    assert.equal(hex(sha256(new Uint8Array(m))), crypto.createHash("sha256").update(m).digest("hex"));
    const h = new Hmac(new Uint8Array(k)), s = "w|" + crypto.randomBytes(1 + (i % 60)).toString("hex").slice(0, 1 + (i % 110));
    assert.equal(h.tag(s), crypto.createHmac("sha256", k).update(s).digest().subarray(0, 12).toString("base64url"), "fast path");
  }
});
await t("F6: the audit's 44-bit collision no longer passes; tags cannot be computed without the key, nor moved between organisations, runs, documents or parts; no key: refused", async () => {
  const big = auditPart1();
  const TOKEN = "q2du5a5v";
  assert.ok(OLD.set(big).has(OLD.h("plavi talas 77 volontera " + TOKEN)), "the audit's collision still holds for the old scheme (reproduced here)");
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const run = await extractParts(org, [{ text: big, identity: ID_ZM, fields: P1.fields }, P2], "f6-kolizija");
  await apply(org, run); await decide(org, run);
  const atk = await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: "Plavi Talas 77 volontera " + TOKEN }], ["77 volontera"]);
  assert.equal(atk.status, 409); refusedBeforeModel(atk, "collision passage");
  // an attacker without the key: the old scheme, a guessed key, the right construction with a guessed secret
  const stored = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields)._fp;
  assert.equal(stored.v, 3); assert.equal(stored.parts[1].t.length % 16, 0); assert.ok(stored.parts[1].t.length / 16 > 2000);   // remediation 6: version 3, no count field
  const tags = new Set(); for (let i = 0; i < stored.parts[1].t.length; i += 16) tags.add(stored.parts[1].t.slice(i, i + 16));
  for (const guess of ["", "eligiblecalls", "x".repeat(32), TEST_FINGERPRINT_KEY.slice(0, -1) + "2"]) {
    const rh = runHmac(new Hmac(guess), { org, key: "doc:f6-kolizija", run });
    assert.equal([...tagsOf(rh, big)].filter((x) => tags.has(x)).length, 0, "guessed key " + JSON.stringify(guess));
  }
  assert.equal([...OLD.set(big)].filter((x) => tags.has(x)).length, 0);
  // forged part record: the attacker's own tags with the attacker's seal are not accepted
  const forged = partRecord(runHmac(new Hmac("attacker"), { org, key: "doc:f6-kolizija", run }), { part: 2, of: 2, text: P2.text }).rec;
  const f = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields);
  const keep = JSON.stringify(f);
  f._fp.parts[2] = forged; f._fp.parts[1] = forged;
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(JSON.stringify(f), run);
  refusedBeforeModel(await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: P2.text }], PROBES), "forged part record");
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(keep, run);
  // the same text read by another organisation, and another run of this organisation: fingerprints differ entirely
  const org2 = await orgWith("Udruženje Zeleni Most", ZM);
  const run2 = await extractParts(org2, [{ text: big, identity: ID_ZM, fields: {} }, P2], "f6-kolizija");
  const fp2 = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run2).fields)._fp;
  assert.notEqual(fp2.parts[1].t, stored.parts[1].t);
  const run3 = await extractParts(org, [{ text: big, identity: ID_ZM, fields: {} }], "f6-druga-kopija");
  const fp3 = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run3).fields)._fp;
  assert.equal(new Set([...unpack(fp3.parts[1].t)].filter((x) => tags.has(x))).size, 0);
  // moved: org 2's fingerprints copied into org 1's run, part 1's record moved to part 2, and a run's record to another run
  const moved = (mut) => { const g = JSON.parse(keep); mut(g); db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(JSON.stringify(g), run); };
  moved((g) => { g._fp = fp2; });
  refusedBeforeModel(await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: big.slice(0, 600).replace(/\S+$/, "") }], ["Udruženje ima 8"]), "another organisation's fingerprints");
  moved((g) => { g._fp.parts[1] = JSON.parse(keep)._fp.parts[2]; g._fp.parts[2] = JSON.parse(keep)._fp.parts[1]; });
  refusedBeforeModel(await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: P2.text }], PROBES), "parts swapped");
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(keep, run);
  assert.equal(partSealOk(runHmac(masterKey(env), { org, key: "doc:f6-kolizija", run }), { part: 1, of: 2, rec: stored.parts[1] }), true);
  assert.equal(partSealOk(runHmac(masterKey(env), { org, key: "doc:f6-kolizija", run: run3 }), { part: 1, of: 2, rec: stored.parts[1] }), false, "another run");
  assert.equal(partSealOk(runHmac(masterKey(env), { org, key: "doc:other", run }), { part: 1, of: 2, rec: stored.parts[1] }), false, "another document");
  assert.equal(partSealOk(runHmac(masterKey(env), { org, key: "doc:f6-kolizija", run }), { part: 1, of: 3, rec: stored.parts[1] }), false, "another part count");
  // the released part is accepted (control)
  const ok = await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: "Deo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo. Udruženje ima 8 zaposlenih." }], ["8 zaposlenih"]);
  assert.equal(ok.status, 200, JSON.stringify(ok.j)); assert.equal(ok.reached, true);
  // no key: nothing is accepted (a run made with the key), nothing is fingerprinted (a run made without it)
  const noKey = { ...env }; delete noKey.ORG_FINGERPRINT_KEY;
  const k1 = await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: "Deo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo. Udruženje ima 8 zaposlenih." }], ["8 zaposlenih"], noKey);
  assert.deepEqual(k1.why, ["fingerprint_unavailable"]); refusedBeforeModel(k1, "no key");
  const shortKey = { ...env, ORG_FINGERPRINT_KEY: "too-short" };
  assert.deepEqual((await ask(org, [{ source: "c.pdf", hash: "f6-kolizija", text: P1.text }], [], shortKey)).why, ["fingerprint_unavailable"]);
  const r4 = await extractParts(org, [P1], "f6-bez-kljuca", { e: noKey });
  const f4 = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(r4).fields);
  assert.equal(f4._fp, undefined); assert.equal(f4._fpMissing, true);
  await apply(org, r4);
  refusedBeforeModel(await ask(org, [{ source: "b.pdf", hash: "f6-bez-kljuca", text: P1.text }], ["8 zaposlenih"]), "run read without the key");
  // the secret and the fingerprints never leave the server
  const out = [(await call("GET", `/api/orgs/${org}/extractions`, { cookie: owner })).raw, (await call("GET", `/api/orgs/${org}`, { cookie: owner })).raw, (await call("GET", `/api/orgs/${org}/sources?keys=doc:f6-kolizija`, { cookie: owner })).raw,
    (await sendPart(org, P1, { hash: "f6-odgovor", part: 1, parts: 1 })).raw].join("\n");
  assert.ok(!out.includes(TEST_FINGERPRINT_KEY) && !out.includes('"_fp"') && !out.includes(stored.parts[1].t.slice(0, 32)), "no secret, no fingerprint in any response");
});

// ======================================================================== F7
const STALE_OUTCOMES = {};
// Remediation 6 (A5-11) changes one expectation here: changing an anchor back no longer restores the old decision (the
// identity revision is sticky); the document is decided again. Before: "changing it back restores it".
await t("F7: a changed legal name, registration number, legal form, seat or country stops the old decision from releasing anything; changing it back does not restore it", async () => {
  const changes = { "legal name": { legalName: "Udruženje Novi Talas" }, "registration number": { registrationNumber: "MB 28555555" }, "legal form": { legalName: "Fondacija Zeleni Most" }, "seat": { city: "Valjevo" }, "country": { country: "ME" } };
  for (const [name, ch] of Object.entries(changes)) {
    const org = await orgWith("Udruženje Zeleni Most", ZM);
    const id = await extractParts(org, [P1], "f7-" + name.replace(/ /g, "-"));
    assert.equal((await apply(org, id)).j.result.identity.status, "match");
    const pass = [{ source: "s.pdf", hash: "f7-" + name.replace(/ /g, "-"), text: P1.text }];
    assert.equal((await ask(org, pass, ["8 zaposlenih"])).reached, true, name + ": usable before");
    const before = Object.fromEntries(Object.keys(ch).map((k) => [k, ZM[k]]));
    await edit(org, ch);
    const a = await ask(org, pass, ["8 zaposlenih"]);
    // Remediation 12 (changed expectation): the assistant names a decision that no longer applies "not_confirmed"; the
    // sources route below still names its state identity_review
    assert.equal(a.status, 409, name); assert.ok(a.why.every((w) => ["identity_review", "not_confirmed"].includes(w)), name + " " + JSON.stringify(a.why)); refusedBeforeModel(a, name);
    assert.equal((await call("GET", `/api/orgs/${org}/sources?keys=doc:${"f7-" + name.replace(/ /g, "-")}`, { cookie: owner })).j.states["doc:f7-" + name.replace(/ /g, "-")].state, "identity_review");
    await edit(org, before);
    const back = await ask(org, pass, ["8 zaposlenih"]);
    assert.equal(back.status, 409, name + " back (sticky revision): " + JSON.stringify(back.j)); assert.ok(back.why.every((w) => ["identity_review", "not_confirmed"].includes(w)), JSON.stringify(back.why)); refusedBeforeModel(back, name + " back");
    // changed again, then filled from again (an explicit request): decided anew under the current anchors, never by the
    // old decision: either blocked as stale, or (when the document matches under the new anchors: the same registration
    // number after a rename or a new legal form while the display name keeps the old form) a new server decision bound to
    // the current anchors.
    await edit(org, ch);
    const re = (await apply(org, id)).j.result;
    const rec = (await sourcesOf(org))["doc:f7-" + name.replace(/ /g, "-")];
    if (re.blocked) { assert.equal(re.identity.decisionState, "stale", name); refusedBeforeModel(await ask(org, pass, ["8 zaposlenih"]), name + " after re-apply"); }
    else { assert.equal(re.identity.status, "match", name); assert.equal(rec.anchors, anchorsOf((await get(org)).profile), name + ": the new decision carries the current anchors"); }
    STALE_OUTCOMES[name] = re.blocked ? "blocked (stale)" : "matched again under the new anchors";
  }
});
await t("F7: a document whose parts disagree: after an anchor change no part is released, approvals stop, and a new decision keeps no old approval", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  // Remediation 8 (A7-4): part 2 disagrees on identity (another number) but states a fact of the organisation itself in
  // its second paragraph, so approving it releases a sentence the assistant may use (P2 states only another
  // organisation's facts, which are never released as the organisation's own, approved or not).
  // Remediation 12 Phase C (2026-12-11, audit F-02, architecture review RC4 and A10-6): the identity block of a part no
  // longer widens the anchors (sourceAnchors removed), so "udruženje ima 31 volontera", whose context is the sentence with
  // the other registration number 28555555, is no longer the organisation's own and cannot be released even in an approved
  // part (asserted in test/org-r12-phase-c.test.js C-PC-J). The fact sentence now names the organisation, so the approved
  // part still holds an own sentence and the release, revision and approval assertions below keep their positive control.
  const P2O = { text: "Deo 2. Udruženje Zeleni Most, matični broj 28555555, sedište Kraljevo.\n\nU okviru programa Udruženje Zeleni Most ima 31 volontera koji vode radionice u školama i mesnim zajednicama.",
    identity: { registrationNumber: q("28555555", "matični broj 28555555") }, fields: {} };
  const P2T = "U okviru programa Udruženje Zeleni Most ima 31 volontera koji vode radionice u školama i mesnim zajednicama.";
  const run = await extractParts(org, [P1, P2O, P3], "f7-mesoviti");
  await apply(org, run); await decide(org, run);
  assert.equal((await call("POST", `/api/orgs/${org}/extractions/${run}/parts`, { cookie: owner, body: { approve: [2] } })).status, 200);
  assert.equal((await ask(org, [{ source: "m.pdf", hash: "f7-mesoviti", text: P2T }], ["31 volontera"])).reached, true, "approved part read");
  await edit(org, { city: "Valjevo" });
  for (const p of [P1.text, P2T, P3.text]) refusedBeforeModel(await ask(org, [{ source: "m.pdf", hash: "f7-mesoviti", text: p }], ["8 zaposlenih", "31 volontera", "letnji kamp"]));
  const ap = await call("POST", `/api/orgs/${org}/extractions/${run}/parts`, { cookie: owner, body: { approve: [3] } });
  assert.deepEqual([ap.status, ap.j.error], [409, "identity_review"]);
  // the anchors changed back: remediation 6 (A5-11): the decision and its approval stay unusable (sticky revision)
  await edit(org, { city: "Kraljevo" });
  refusedBeforeModel(await ask(org, [{ source: "m.pdf", hash: "f7-mesoviti", text: P2T }], ["31 volontera"]), "approved part not read again after A -> B -> A");
  refusedBeforeModel(await ask(org, [{ source: "m.pdf", hash: "f7-mesoviti", text: P3.text }], ["letnji kamp"]), "part 3 never approved");
  // a new decision under other anchors: computed again, no approval carried over
  await edit(org, { city: "Valjevo" }); await decide(org, run);
  const rec2 = (await sourcesOf(org))["doc:f7-mesoviti"];
  assert.deepEqual(rec2.conflict.approved, [], "a decision made under other anchors keeps no approval");
  refusedBeforeModel(await ask(org, [{ source: "m.pdf", hash: "f7-mesoviti", text: P2T }], ["31 volontera"]), "part 2 held again");
});
await t("F7: re-reading a document never inherits the decision; a newer reading is used only once decided; an added trusted anchor that agrees keeps it", async () => {
  const org = await orgWith("Udruženje Zeleni Most", { ...ZM, city: undefined, registeredOffice: undefined });
  const T = { text: "Godišnji izveštaj 2025. Udruženje Zeleni Most, matični broj 28123456, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.", identity: { legalName: ID_ZM.legalName, registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") }, fields: P1.fields };
  const id = await extractParts(org, [{ ...T, identity: {} }], "f7-ponovo");
  await apply(org, id); await decide(org, id);
  const pass = [{ source: "r.pdf", hash: "f7-ponovo", text: T.text }];
  assert.equal((await ask(org, pass, ["8 zaposlenih"])).reached, true);
  // read again, this time the identity does not resolve on its own: the new reading waits for a decision; nothing is used
  const id2 = await extractParts(org, [{ ...T, identity: { legalName: q("Udruženje Zeleni Most Kraljevo", "Udruženje Zeleni Most") } }], "f7-ponovo");
  const r2 = (await apply(org, id2)).j.result;
  assert.equal(r2.blocked, true); assert.equal(r2.identity.decisionState, "other_run");
  refusedBeforeModel(await ask(org, pass, ["8 zaposlenih"]), "newer reading undecided");
  await decide(org, id2);
  assert.equal((await ask(org, pass, ["8 zaposlenih"])).reached, true, "decided again");
  // an anchor added (a city confirmed) that does not contradict the document: still usable
  await edit(org, { city: "Kraljevo" });
  assert.equal((await ask(org, pass, ["8 zaposlenih"])).reached, true, "an added anchor that agrees");
  const ch = anchorsCheck((await sourcesOf(org))["doc:f7-ponovo"].anchors, (await get(org)).profile);
  assert.deepEqual(ch, { same: true, added: ["city"] });
});

// ======================================================================== F8
await t("F8 helpers: a number establishes identity only when its own quote ties it to the source's own legal name", () => {
  const cases = [
    ["Udruženje Zeleni Most, matični broj 28123456", "Udruženje Zeleni Most", "28123456", true],
    ["Udruženje Zeleni Most, sa sedištem u Kraljevu, matični broj 28123456", "Udruženje Zeleni Most", "28123456", true],
    ["Udruženje Zeleni Most (MB 28123456)", "Udruženje Zeleni Most", "28123456", true],
    ["Alfa Plus d.o.o., MB 21234567", "Alfa Plus d.o.o.", "21234567", true],
    ["Siemens Energy AG, Amtsgericht München HRB 252528", "Siemens Energy AG", "HRB 252528", true],
    ["MB 28123456", "Udruženje Plavi Talas", "28123456", false],
    ["Udruženje Plavi Talas, sa partnerom Udruženjem Zeleni Most, MB 28123456", "Udruženje Plavi Talas", "28123456", false],
    ["Udruženje Zeleni Most i Udruženje Plavi Talas, MB 28999999", "Udruženje Zeleni Most", "28999999", false],
    ["Udruženje Zeleni Most, član mreže Udruženje Plavi Talas, MB 28999999", "Udruženje Zeleni Most", "28999999", false],
    ["Udruženje Plavi Talas, Zeleni Most, MB 28123456", "Udruženje Plavi Talas", "28123456", false],
    ["Partneri projekta: Udruženje Zeleni Most (MB 28123456)", "Udruženje Plavi Talas", "28123456", false],
  ];
  for (const [quote, name, num, want] of cases) assert.equal(registrationOwned(quote, name, num), want, quote);
});
await t("F8 API: another association's statute naming us as a partner with our MB: the number does not identify it; nothing applied, assistant refuses", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const T = "Statut. Udruženje Plavi Talas, sa partnerom Udruženjem Zeleni Most, MB 28123456. Udruženje Plavi Talas ima 77 volontera i radi u školama.";
  const id = await extractParts(org, [{ text: T, identity: { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas, sa partnerom"), registrationNumber: q("MB 28123456", "Udruženje Plavi Talas, sa partnerom Udruženjem Zeleni Most, MB 28123456"), country: q("RS", "Udruženje Plavi Talas, sa partnerom Udruženjem Zeleni Most") },
    fields: { volunteers: { value: 77, evidence: "Udruženje Plavi Talas ima 77 volontera", confidence: "high" } } }], "f8-partner");
  const r = (await apply(org, id)).j.result;
  assert.notEqual(r.identity.status, "match", JSON.stringify(r.identity.reasons));
  assert.ok(r.identity.reasons.some((x) => x.code === "registration_owner_unclear"), JSON.stringify(r.identity.reasons));
  assert.ok(!r.identity.reasons.some((x) => x.code === "name_changed_same_registration"));
  assert.equal((await get(org)).profile.volunteers, undefined); assert.equal((await sourcesOf(org))["doc:f8-partner"], undefined);
  refusedBeforeModel(await ask(org, [{ source: "s.pdf", hash: "f8-partner", text: T }], ["77 volontera"]));
  // the model gives our name as the source's, quoting the partner mention: the name is not the source's own
  const id2 = await extractParts(org, [{ text: T, identity: { legalName: q("Udruženje Zeleni Most", "sa partnerom Udruženjem Zeleni Most, MB 28123456"), registrationNumber: q("MB 28123456", "sa partnerom Udruženjem Zeleni Most, MB 28123456") },
    fields: { volunteers: { value: 77, evidence: "Udruženje Plavi Talas ima 77 volontera", confidence: "high" } } }], "f8-partner-ime");
  const stored = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id2).fields)._identity;
  assert.equal(stored.legalName, undefined, "a name quoted as a partner is not stored as the source's name");
  const r2 = (await apply(org, id2)).j.result;
  assert.notEqual(r2.identity.status, "match"); assert.equal((await get(org)).profile.volunteers, undefined);
});
await t("F8 positive: a renamed organisation whose own document ties the number to its new name, and a plain statute, still match", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  // Remediation 8 (A7-2): the statute's title names the organisation and the declaration under it carries the number
  // (before: "Statut." and the declaration on one line, the number taken from the title line).
  const T = "Statut Udruženja Novi Most\n\nUdruženje Novi Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje je do 2025. godine poslovalo pod nazivom Udruženje Zeleni Most i ima 9 zaposlenih.";
  const id = await extractParts(org, [{ text: T, identity: { legalName: q("Udruženje Novi Most", "Udruženje Novi Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Novi Most, matični broj 28123456"), registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "Republika Srbija") },
    fields: { employees: { value: 9, evidence: "ima 9 zaposlenih", confidence: "high" } } }], "f8-novo-ime");
  const r = (await apply(org, id)).j.result;
  assert.equal(r.identity.status, "match", JSON.stringify(r.identity.reasons)); assert.ok(r.identity.reasons.some((x) => x.code === "name_changed_same_registration"));
  // Remediation 12 (changed expectation): the member's decision records the new name with the organisation's names, so
  // this reading's claim is stale (names_changed) until the document is read again; before, the fill wrote it at once
  const emp = (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.find((c) => c.originId === id && c.field === "employees");
  assert.ok((await get(org)).profile.employees === 9 || (emp && emp.reason === "names_changed"), JSON.stringify(emp));
  const id2 = await extractParts(org, [P1], "f8-statut");
  assert.equal((await apply(org, id2)).j.result.identity.status, "match");
});

console.log("F7 re-apply after each change:", JSON.stringify(STALE_OUTCOMES));
console.log(`\n${pass} passed`);
