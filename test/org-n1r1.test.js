// node test/org-n1r1.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model)
// Regression tests for the third independent audit (4 December 2026):
//   N1  registration numbers under different labels (MB, M.B., matični broj, mat. br., bare numbers) are compared as one
//       register, so a different number conflicts; unrelated registers (MB and PIB) and unknown labels never match;
//   R1  a document whose parts name different organisations is never released as a whole: after a member's "same"
//       decision only the parts that agree with the profile are applied and read by the assistant, each held-back part
//       needs its own approval, values from it keep that origin and are confirmed only on their own.
// Synthetic organisations and documents only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { compareReg, resolveIdentity, sourceIdentity, profileIdentity, identityConflicts } from "../src/org/identity.js";
import { statusOf, untrustedFields } from "../site/org/schema.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-04T21:00:00Z");
let script = () => "{}";
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "500", MAX_ORGS_PER_USER: "60",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 40 } }]); } },
};
const fetchImpl = async () => new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.82", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("n1r1-owner@example.org");
const db = env.DB._db;
const ownerId = db.prepare("SELECT id FROM users WHERE email = ?").get("n1r1-owner@example.org").id;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
async function orgWith(name, profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  return r.j.id;
}
const q = (value, evidence) => ({ value, evidence });
async function extractParts(org, parts, hash, total = parts.length) {
  let runId = null;
  for (const [i, p] of parts.entries()) {
    script = () => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
    const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text: p.text, part: i + 1, parts: total, fresh: true, sourceHash: hash, ...(runId ? { runId } : {}) } });
    assert.equal(x.status, 200, JSON.stringify(x.j));
    runId = x.j.id;
  }
  return runId;
}
// Remediation 12 conversion (docs/r12/test-changes.md section 3): test/r12/legacy-compat.mjs expresses the removed automatic
// fill (apply, and the fill of a "same" decision) as a member confirming tier E claims one at a time, and the assistant's
// automatic reading as the member attesting the passage's sentences one at a time. Changed expectations are marked.
const compat = legacyCompat({ env, call, cookie: owner, now: () => Date.now() });
const apply = async (org, id, body = {}) => compat.apply(org, id, body);
const sourcesOf = async (org) => (await get(org)).profile._sources || {};
const ask = async (org, passages) => { await compat.attestAll(org, passages); return call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Koliko volontera i zaposlenih ima udruženje?", passages } }); };

// ======================================================================== N1 helper level
await t("N1 helpers: equivalent Serbian MB labels are one register; different numbers under any of them conflict", () => {
  const same = [["MB 28123456", "Matični broj 28123456"], ["MB 28123456", "Mat. br. 28123456"], ["MB 28123456", "M.B. 28123456"], ["MB 28123456", "Матични број 28123456"],
    ["MB 28123456", "Matični broj udruženja: 28.123.456"], ["MB 28123456", "28123456"]];
  for (const [a, b] of same) assert.equal(compareReg(a, b), "same", `${a} / ${b}`);
  const diff = [["MB 28123456", "Matični broj 28999999"], ["MB 28123456", "28999999"], ["28123456", "MB 28999999"], ["M.B. 28123456", "mat. br. 28999999"]];
  for (const [a, b] of diff) assert.equal(compareReg(a, b), "different", `${a} / ${b}`);
});
await t("N1 helpers: MB and PIB are different registers (labelled, or inferred from the Serbian formats); unknown labels and other lengths are never comparable", () => {
  assert.equal(compareReg("MB 28123456", "PIB 101234567"), "other_register");
  assert.equal(compareReg("MB 28123456", "PIB 28123456"), "other_register", "not the same register merely because the digits are equal");
  assert.equal(compareReg("MB 28123456", "101234567"), "other_register", "a bare 9-digit number next to a Serbian MB is a PIB");
  assert.equal(compareReg("MB 28123456", "2812345"), "unknown", "7 digits: no Serbian format");
  assert.equal(compareReg("MB 28123456", "Reg. br. 28999999"), "unknown", "unsupported label");
  assert.equal(compareReg("MB 28123456", "MB 28123456, PIB 101234567"), "unknown", "two numbers in one value");
  assert.equal(compareReg("28123456", "28999999"), "unknown", "two bare numbers without a jurisdiction");
  assert.equal(compareReg("28123456", "28999999", { countryA: "RS", countryB: "RS" }), "different", "two bare 8-digit numbers in Serbia are MBs");
  assert.equal(compareReg("28123456", "28999999", { countryA: "HR", countryB: "HR" }), "unknown", "not assumed to be MBs outside Serbia");
});
await t("N1 helpers: German court registers keep their rules (same / different / other division / court letter)", () => {
  assert.equal(compareReg("HRB 1234", "Amtsgericht München HRB 1234"), "same");
  assert.equal(compareReg("HRB 1234", "HRB 5678"), "different");
  assert.equal(compareReg("HRB 1234", "HRA 1234"), "other_register");
  assert.equal(compareReg("HRB 1234", "HRB 1234 B"), "unknown", "a court letter on one side only is not assumed");
});

// ======================================================================== N1 through the API
const ALFA = { legalName: "Alfa d.o.o.", registrationNumber: "MB 28123456", country: "RS", city: "Niš" };
async function statute(profileReg, sourceReg, hash, { member = false } = {}) {
  const org = await orgWith("Alfa d.o.o.", { ...ALFA, registrationNumber: profileReg });
  const before = await get(org);
  // Remediation 7 (A6-1): the statute's title names the company ("Statut Alfa d.o.o."), the positive subject evidence an
  // automatic match now needs (before: "Statut." with no name).
  // Remediation 8 (A7-2): the title is confirmed by the declaration under it, and values are taken from that declaration
  // (before: everything on one line after the title, with a "Naziv:" field).
  const id = await extractParts(org, [{ text: `Statut Alfa d.o.o.\n\nAlfa d.o.o., ${sourceReg}, sedište Niš, Republika Srbija. Društvo ima 14 zaposlenih u proizvodnji i prodaji.`,
    identity: { legalName: q("Alfa d.o.o.", `Alfa d.o.o., ${sourceReg}`), registrationNumber: q(sourceReg, `Alfa d.o.o., ${sourceReg}`), registeredOffice: q("Niš", "sedište Niš"), country: q("RS", "Republika Srbija") },
    fields: { employees: { value: 14, evidence: "Društvo ima 14 zaposlenih", confidence: "high" } } }], hash);
  let r = (await apply(org, id)).j.result;
  // Remediation 12: an identity match is not a decision (R-D6); with member: true the member decides "same" and confirms
  // the tier E claim (the removed automatic fill did both)
  if (member && r.identity.status === "match") r = (await compat.decide(org, id)).j.result;
  const after = await get(org);
  const n0 = seen.length;
  const a = await ask(org, [{ source: hash + ".pdf", hash, text: "Društvo ima 14 zaposlenih u proizvodnji i prodaji." }]);
  return { status: r.identity.status, reasons: r.identity.reasons.map((x) => x.code), applied: after.profile.employees !== undefined, matched: ["matched", "same"].includes(((after.profile._sources || {})["doc:" + hash] || {}).decision), assistant: a.status, modelCalls: seen.length - n0, versionChanged: after.version !== before.version };
}
await t("N1 API: the same number under equivalent labels matches; it is applied, recorded as matched and usable by the assistant", async () => {
  for (const [i, src] of ["Matični broj 28123456", "Mat. br. 28123456", "M.B. 28123456"].entries()) {
    const r = await statute("MB 28123456", src, "n1-same-" + i, { member: true });
    assert.equal(r.status, "match", src + " " + JSON.stringify(r.reasons)); assert.equal(r.applied, true); assert.equal(r.matched, true);
    assert.equal(r.assistant, 502, "the assistant accepts the source and calls the model (scripted answer unusable)"); assert.equal(r.modelCalls, 1);
  }
});
await t("N1 API (audit 3): a different number under another label, or bare, is a mismatch: nothing applied, not matched, assistant refuses", async () => {
  for (const [i, [pr, src]] of [["MB 28123456", "Matični broj 28999999"], ["MB 28123456", "28999999"], ["28123456", "MB 28999999"], ["MB 28123456", "Mat. br. 28999999"]].entries()) {
    const r = await statute(pr, src, "n1-diff-" + i);
    assert.equal(r.status, "mismatch", `${pr} / ${src} ${JSON.stringify(r.reasons)}`); assert.ok(r.reasons.includes("registration_differs"));
    assert.equal(r.applied, false); assert.equal(r.matched, false); assert.equal(r.versionChanged, false);
    assert.equal(r.assistant, 409); assert.equal(r.modelCalls, 0);
  }
});
await t("N1 API: an unsupported label or a number of another length is never a match (unresolved, nothing applied)", async () => {
  for (const [i, src] of ["Reg. br. 28999999", "2899999"].entries()) {
    const r = await statute("MB 28123456", src, "n1-unk-" + i);
    assert.equal(r.status, "unresolved", src + " " + JSON.stringify(r.reasons)); assert.ok(r.reasons.includes("registration_not_comparable"));
    assert.equal(r.applied, false); assert.equal(r.matched, false); assert.equal(r.assistant, 409);
  }
  const pib = await statute("MB 28123456", "PIB 101234567", "n1-pib");
  assert.ok(!pib.reasons.includes("registration_differs") && !pib.reasons.includes("registration_not_comparable"), "MB and PIB: not a conflict");
  assert.equal(pib.status, "match", "name, legal form and seat agree; the PIB neither confirms nor contradicts");
});
await t("N1 API: across document parts, equivalent labels agree, and a different number under an equivalent label conflicts", async () => {
  const org = await orgWith("Alfa d.o.o.", ALFA);
  // Remediation 7 (A6-1): part 1 starts with the statute's title naming the company, with its number, seat and country on
  // the title line (positive subject evidence); before, "Deo 1. Alfa d.o.o., …" matched as the opening position.
  // Remediation 8 (A7-2): the number, seat and country stand in the declaration under the title (a value on the title line
  // is no longer attached).
  const P = (n, reg) => ({ text: n === 1 ? `Statut Alfa d.o.o.\n\nAlfa d.o.o., ${reg}, sedište Niš, Republika Srbija. Društvo posluje u Republici Srbiji i ima zaposlene u proizvodnji.` : `Deo ${n}. Alfa d.o.o., ${reg}, sedište Niš. Društvo posluje u Republici Srbiji i ima zaposlene u proizvodnji.`,
    identity: { legalName: q("Alfa d.o.o.", "Alfa d.o.o."), registrationNumber: q(reg, reg), registeredOffice: q("Niš", "sedište Niš"), country: q("RS", n === 1 ? "Niš, Republika Srbija" : "Republici Srbiji") } });
  const okId = await extractParts(org, [P(1, "MB 28123456"), P(2, "Matični broj 28123456"), P(3, "M.B. 28123456")], "n1-parts-same");
  const ok = (await apply(org, okId)).j.result;
  assert.equal(ok.identity.status, "match", JSON.stringify(ok.identity.reasons));
  const badId = await extractParts(org, [P(1, "MB 28123456"), P(2, "Matični broj 28999999")], "n1-parts-diff");
  const bad = (await apply(org, badId)).j.result;
  assert.notEqual(bad.identity.status, "match"); assert.ok(bad.identity.reasons.some((x) => x.code === "source_identity_inconsistent"));
  assert.equal(((await sourcesOf(org))["doc:n1-parts-diff"]), undefined, "not recorded as matched");
  // an old stored run (also as a string) with mixed labels
  assert.deepEqual(identityConflicts({ registrationNumber: { value: "MB 28123456", also: "Matični broj 28999999" } }).map((x) => x.key), ["registrationNumber"]);
  assert.deepEqual(identityConflicts({ registrationNumber: { value: "MB 28123456", also: [{ value: "PIB 101234567" }] } }), [], "MB and PIB in two parts: no conflict");
});

// ======================================================================== R1
const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
const R1_P1_BASE = { text: "Deo 1. Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.",
  identity: { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "matični broj 28123456"), registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "sedište Kraljevo") },
  fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } };
const R1_P2 = { text: "Deo 2. Udruženje Plavi Talas, matični broj 28999999, sedište Čačak. Udruženje ima 77 volontera i partnere Grad Čačak i Fondaciju Sever.",
  identity: { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas, matični broj 28999999"), registrationNumber: q("28999999", "matični broj 28999999"), registeredOffice: q("Čačak", "sedište Čačak") },
  fields: { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera", confidence: "high" }, partnerships: { value: "Grad Čačak i Fondacija Sever", evidence: "partnere Grad Čačak i Fondaciju Sever", confidence: "high" } } };
const R1_P3 = { text: "Deo 3. Plavi Talas, matični broj 28999999, organizuje letnji kamp za 120 dece svake godine na obali Zapadne Morave kod Čačka.",
  identity: { registrationNumber: q("28999999", "matični broj 28999999") },
  fields: { targetGroups: { value: ["children"], evidence: "letnji kamp za 120 dece", confidence: "high" } } };
const P2_PASSAGE = "Udruženje Plavi Talas, matični broj 28999999, sedište Čačak. Udruženje ima 77 volontera i partnere Grad Čačak i Fondaciju Sever.";
const R1_P1 = R1_P1_BASE;
const P1_PASSAGE = "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.";
const GOOD = "ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.\nGAPS: none";
const modelSaw = (n0) => seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");

let R1 = null;
await t("R1 (1): before a decision, nothing of a three-part document naming two organisations is applied or read by the assistant", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const v0 = (await get(org)).version;
  const runId = await extractParts(org, [R1_P1, R1_P2, R1_P3], "r1-dokument");
  const r = (await apply(org, runId)).j.result;
  assert.equal(r.blocked, true); assert.notEqual(r.identity.status, "match");
  assert.equal((await get(org)).version, v0);
  const n0 = seen.length;
  const a = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: P1_PASSAGE }]);
  assert.equal(a.status, 409); assert.equal(seen.length, n0);
  // the fingerprints of the parts never leave the server
  const list = (await call("GET", `/api/orgs/${org}/extractions`, { cookie: owner })).j.extractions;
  assert.ok(!JSON.stringify(list).includes('"sh"'), "no part fingerprints in the list");
  R1 = { org, runId };
});
await t("R1 (2, 3, 5): \"same\" releases only the part that agrees; part 2 and part 3 are held back, with a conflict record that persists", async () => {
  const { org, runId } = R1;
  const d = await compat.decide(org, runId);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  assert.deepEqual(d.j.result.filled.map((f) => f.id), ["employees"], "only part 1's value");
  assert.deepEqual(d.j.result.held, [{ part: 2, state: "conflicting" }, { part: 3, state: "conflicting" }]);
  const heldIds = d.j.result.notApplied.filter((x) => x.why === "conflicting_part").map((x) => x.id).sort();
  assert.deepEqual(heldIds, ["partnerships", "targetGroups", "volunteers"]);
  const p = (await get(org)).profile;
  assert.equal(p.volunteers, undefined); assert.equal(p.partnerships, undefined); assert.equal(p.targetGroups, undefined);
  // Remediation 12 (changed expectation): the member confirmed part 1's value as one claim (member_confirmed), where the
  // removed fill wrote it unverified
  assert.equal(statusOf(p, "employees"), "user_confirmed"); assert.equal(p._meta.employees.trust, "member_confirmed");
  const c = p._sources["doc:r1-dokument"].conflict;
  assert.equal(c.run, runId); assert.deepEqual(c.items.sort(), ["legalName", "registeredOffice", "registrationNumber"]);
  assert.deepEqual(c.parts, { 1: "agrees", 2: "conflicting", 3: "conflicting" }); assert.deepEqual(c.approved, []);
  // the record survives unrelated saves (cleanProfile / cleanSource on every write path)
  const cur = await get(org);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, mission: "Zaštita reka.", _sources: {} }, baseVersion: cur.version } });
  assert.deepEqual((await sourcesOf(org))["doc:r1-dokument"].conflict.parts, { 1: "agrees", 2: "conflicting", 3: "conflicting" });
  // "take" cannot pull a held-back value in
  const tk = await apply(org, runId, { take: ["volunteers"] });
  assert.equal((await get(org)).profile.volunteers, undefined, JSON.stringify(tk.j));
});
await t("R1 (3, 4): the assistant reads the released part; held-back text is refused under this source and under any other confirmed source", async () => {
  const { org } = R1;
  script = () => GOOD;
  let n0 = seen.length;
  const ok = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: P1_PASSAGE }]);
  assert.equal(ok.status, 200, JSON.stringify(ok.j)); assert.ok(modelSaw(n0).includes("8 zaposlenih"));
  n0 = seen.length;
  const mixed = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: P1_PASSAGE }, { source: "r1-dokument.pdf", hash: "r1-dokument", text: P2_PASSAGE }]);
  assert.equal(mixed.status, 200); assert.ok(!modelSaw(n0).includes("77 volontera") && !modelSaw(n0).includes("Plavi Talas"), "part 2 never sent");
  assert.ok(mixed.j.excluded.some((x) => x.why === "conflicting_part"));
  // a forged request: part 2's text under another document the member confirmed, and text the document does not contain
  await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "document", hash: "drugi-dokument", name: "drugi.pdf", decision: "same" } });
  n0 = seen.length;
  const forged = await ask(org, [{ source: "drugi.pdf", hash: "drugi-dokument", text: P2_PASSAGE }]);
  assert.equal(forged.status, 409, JSON.stringify(forged.j)); assert.equal(seen.length, n0, "no model call");
  const invented = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: "Udruženje Zeleni Most ima 500 volontera u celoj Srbiji i sedište u Beogradu od 2001. godine." }]);
  assert.equal(invented.status, 409); assert.ok(invented.j.excluded.some((x) => x.why === "not_in_released_part"));
});
await t("R1 (8): a forged or repeated \"same\" decision through the sources route does not release the document as a whole", async () => {
  const { org } = R1;
  const r = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "document", hash: "r1-dokument", name: "r1-dokument.pdf", decision: "same" } });
  assert.equal(r.status, 200);
  const c = (await sourcesOf(org))["doc:r1-dokument"].conflict;
  assert.deepEqual(c.parts, { 1: "agrees", 2: "conflicting", 3: "conflicting" }, "recomputed from the stored run, not from the request");
  // a PUT carrying a forged _sources record is ignored
  const cur = await get(org);
  const forged = { ...cur.profile._sources, "doc:r1-dokument": { kind: "document", decision: "same", name: "x" } };
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, _sources: forged }, baseVersion: cur.version } });
  assert.ok((await sourcesOf(org))["doc:r1-dokument"].conflict, "the record is kept");
  const n0 = seen.length;
  const a = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: P2_PASSAGE }]);
  assert.equal(a.status, 409); assert.equal(seen.length, n0);
});
await t("R1 (5, 6, 7): approving part 2 alone: its values enter unverified with their origin; Confirm all cannot include them; only an explicit single confirmation can", async () => {
  const { org, runId } = R1;
  const bad = await compat.approveParts(org, runId, [1]);
  assert.equal(bad.status, 400, "part 1 already agrees: nothing to approve");
  const a = await compat.approveParts(org, runId, [2]);
  assert.equal(a.status, 200, JSON.stringify(a.j));
  assert.deepEqual(a.j.result.held, [{ part: 3, state: "conflicting" }]);
  // Remediation 8/9 (A7-4) change this case. Approving the part releases it, but every sentence of part 2 is about
  // Udruženje Plavi Talas: "Udruženje ima 77 volontera i partnere Grad Čačak i Fondaciju Sever" follows the sentence naming
  // it and names only other organisations. Its volunteers and its partners are another organisation's facts: rejected,
  // never applied and never taken (Remediation 9: a relational value naming only other organisations is rejected too;
  // before: listed for "Use anyway"). The origin marker and the individual confirmation rules (R1 5-7) are checked below
  // on a value of the organisation's own.
  assert.deepEqual(a.j.result.notApplied.filter((x) => ["volunteers", "partnerships"].includes(x.id)).map((x) => [x.id, x.why]).sort(), [["partnerships", "other_organisation"], ["volunteers", "other_organisation"]]);
  assert.equal((await get(org)).profile.volunteers, undefined, "another organisation's volunteers are not applied");
  const took = await compat.apply(org, runId, { take: ["partnerships", "volunteers"] });
  assert.equal(took.status, 200, JSON.stringify(took.j));
  const p = (await get(org)).profile;
  assert.equal(p.volunteers, undefined, "a rejected value cannot be taken"); assert.equal(p.partnerships, undefined, "a rejected relational value cannot be taken");
  assert.equal(p.targetGroups, undefined, "part 3 still held back");
  assert.deepEqual(p._sources["doc:r1-dokument"].conflict.approved.map((x) => x.part), [2]);
  // R1 (5-7) on a value of the organisation's own: a part whose identity disagrees (another number) but whose fact is about
  // the organisation; approving the part applies it unverified with its origin; Confirm all refuses it; only an explicit
  // single confirmation with acknowledgement confirms it.
  const org2 = await orgWith("Udruženje Zeleni Most", ZM);
  const T1 = { ...R1_P1, text: "Statut Udruženja Zeleni Most\n" + R1_P1.text };
  const T2 = { text: "Deo 2. Udruženje Zeleni Most, matični broj 28555555, sedište Kraljevo.\n\nU okviru programa udruženje ima 31 volontera koji vode radionice u školama i mesnim zajednicama.",
    identity: { registrationNumber: q("28555555", "matični broj 28555555") }, fields: { volunteers: { value: 31, evidence: "udruženje ima 31 volontera", confidence: "high" } } };
  const run2 = await extractParts(org2, [T1, T2], "r1-sopstveni");
  await apply(org2, run2);
  assert.equal((await call("POST", `/api/orgs/${org2}/extractions/${run2}/identity`, { cookie: owner, body: { decision: "same" } })).status, 200);
  assert.equal((await get(org2)).profile.volunteers, undefined, "part 2 held back");
  // Remediation 12 (changed expectation): approving the part writes nothing; its value is one pending claim. The bulk
  // confirmation ("Confirm all") is removed (410); the member confirms the claim on its own, which records the part
  // it comes from
  const ap2 = await call("POST", `/api/orgs/${org2}/extractions/${run2}/parts`, { cookie: owner, body: { approve: [2] } });
  assert.equal(ap2.status, 200, JSON.stringify(ap2.j));
  assert.equal((await get(org2)).profile.volunteers, undefined, "approval applies nothing");
  const vc = (await call("GET", `/api/orgs/${org2}/claims`, { cookie: owner })).j.claims.find((c) => c.originId === run2 && c.field === "volunteers");
  assert.equal(vc.state, "pending", JSON.stringify(vc));
  const cur = await get(org2);
  const all = await call("POST", `/api/orgs/${org2}/profile/confirm`, { cookie: owner, body: { fields: untrustedFields(cur.profile), baseVersion: cur.version } });
  assert.equal(all.status, 410, "no bulk confirmation");
  const one = await call("POST", `/api/orgs/${org2}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: run2, field: "volunteers", valueHash: vc.hash, baseVersion: cur.version } });
  assert.equal(one.status, 200, JSON.stringify(one.j));
  const m2 = (await get(org2)).profile._meta.volunteers;
  assert.equal(m2.status, "user_confirmed"); assert.equal(m2.confirmedBy, ownerId); assert.deepEqual(m2.parts, [2], "the part it comes from is recorded");
  assert.equal(m2.source, "document"); assert.equal(m2.evidence, "udruženje ima 31 volontera");
  assert.equal((await get(org2)).profile.volunteers, 31);
  // the assistant: part 2 is released, but its sentences are about another organisation and are not sent
  // (remediation 8; before: part 2 was read by the model); part 3 is still held back
  script = () => GOOD;
  let n0 = seen.length;
  const a2 = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: P2_PASSAGE }]);
  // Remediation 12 (changed expectation): the server refuses to attest another organisation's sentences, so the passage
  // is excluded as not attested
  assert.ok(!modelSaw(n0).includes("77 volontera")); assert.ok(a2.j.excluded.some((x) => ["other_organisation", "not_attested"].includes(x.why)), JSON.stringify(a2.j));
  n0 = seen.length;
  const p3 = await ask(org, [{ source: "r1-dokument.pdf", hash: "r1-dokument", text: "Plavi Talas, matični broj 28999999, organizuje letnji kamp za 120 dece svake godine na obali Zapadne Morave kod Čačka." }]);
  assert.equal(p3.status, 409); assert.equal(seen.length, n0);
});
await t("R1 (10): a document whose upload stopped after part 1 of 3 cannot be applied as if it were whole", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const runId = await extractParts(org, [R1_P1], "r1-prekinuto", 3);
  const r = await apply(org, runId);
  assert.equal(r.status, 409); assert.equal(r.j.error, "document_incomplete"); assert.deepEqual([r.j.parts, r.j.read], [3, 1]);
  assert.equal((await get(org)).profile.employees, undefined);
});
await t("R1 (9): single-part documents, consistent multi-part documents and existing decisions behave as before", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  // Remediation 7 (A6-1): an automatic match now needs positive subject evidence (a document title or a labelled
  // own-name field). The parts read here carry the statute title; the assertions are unchanged.
  const R1_P1 = { ...R1_P1_BASE, text: "Statut Udruženja Zeleni Most\n" + R1_P1_BASE.text };
  const one = await extractParts(org, [R1_P1], "r1-jedan");
  const r1 = (await apply(org, one)).j.result;
  assert.equal(r1.identity.status, "match"); assert.equal(r1.held, undefined);
  const two = await extractParts(org, [R1_P1, { ...R1_P1, text: R1_P1.text.replace("Deo 1", "Deo 2").replace("8 zaposlenih", "8 zaposlenih stalno") }], "r1-dva");
  const r2 = (await apply(org, two)).j.result;
  assert.equal(r2.identity.status, "match"); assert.equal(r2.held, undefined);
  // Remediation 12 (changed expectation): an identity match records no decision (R-D6), so there is no record at all
  assert.equal(((await sourcesOf(org))["doc:r1-dva"] || {}).conflict, undefined, "no conflict record for a consistent document");
  // Remediation 5 (F3) reverses this case: a document that was never read cannot be marked as the organisation's own
  // (before: "usable as before"), and its text never reaches the model.
  script = () => GOOD;
  const n0 = seen.length;
  const dec = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "document", hash: "stari-dokument", name: "stari.pdf", decision: "same" } });
  assert.deepEqual([dec.status, dec.j.error], [409, "document_not_read"]);
  const a = await ask(org, [{ source: "stari.pdf", hash: "stari-dokument", text: "Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama i opštinama." }]);
  assert.equal(a.status, 409); assert.equal(seen.length, n0, "no model call");
  // the consistent two-part document read and matched above is usable as a whole once the member decided "same"
  assert.equal((await call("POST", `/api/orgs/${org}/extractions/${two}/identity`, { cookie: owner, body: { decision: "same" } })).status, 200);
  const b = await ask(org, [{ source: "r1-dva.pdf", hash: "r1-dva", text: R1_P1.text.replace("Deo 1", "Deo 2").replace("8 zaposlenih", "8 zaposlenih stalno") }]);
  assert.equal(b.status, 200, JSON.stringify(b.j)); assert.equal(seen.length, n0 + 1);
});
await t("R1 (9): a run stored before part records existed, whose parts disagree, is never used by the assistant and releases nothing", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const runId = await extractParts(org, [R1_P1], "r1-staro");
  // as stored before 4 Dec 2026: merged identity with "also", no _parts, no _of
  const f = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(runId).fields);
  delete f._parts; delete f._of; f._identity.registrationNumber.also = "28999999";
  f.volunteers = { value: 77, evidence: "77 volontera", confidence: "high", found: true };
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(JSON.stringify(f), runId);
  const d = await compat.decide(org, runId);
  assert.equal(d.status, 200);
  assert.deepEqual(d.j.result.filled, [], "nothing released: no part data");
  assert.equal((await sourcesOf(org))["doc:r1-staro"].conflict.legacy, true);
  const n0 = seen.length;
  const a = await ask(org, [{ source: "r1-staro.pdf", hash: "r1-staro", text: P1_PASSAGE }]);
  // Remediation 12 (changed expectation): the sentences of a run without part records cannot be attested, so the passage
  // is excluded as not attested
  assert.equal(a.status, 409); assert.ok(a.j.excluded.some((x) => ["conflicting_parts_unknown", "not_attested", "no_attested_sentences"].includes(x.why)), JSON.stringify(a.j)); assert.equal(seen.length, n0);
});

console.log(`\n${pass} passed`);
