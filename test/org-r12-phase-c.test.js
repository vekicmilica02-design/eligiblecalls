// node test/org-r12-phase-c.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model that records requests)
// Remediation 12 Phase C (11 December 2026): independent audit findings F-01 (HIGH) and F-02 (MEDIUM), Revision 5 plan
// phase C, architecture review RC4 and A10-6. Attribution names, the names digest and the identity anchors come from
// admitted organisation values only; untrusted identity values, historical "matched" decisions, source decisions and the
// model's identity block widen nothing. Cases C-PC-A to C-PC-J (docs/r12/phase-c-design.md section 7). Synthetic data
// only. Local SQLite is not D1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION, APV, GATE_POLICY } from "../src/org/policy.js";
import { gateProfile, artifactAdmitted } from "../src/org/modelgate.js";
import { profileIdentity, identityAdmitted, ownNamesOf, documentDecision, anchorsOf } from "../src/org/identity.js";
import { namesDigest } from "../src/org/doctrust.js";
import { attributionAnchors, attributeText } from "../src/org/subject.js";
import * as subject from "../src/org/subject.js";
import { readProfile } from "../src/org/trust.js";
import { statusOf, trustOf, trustOfRecord, MIN_CLAIM_APV, memberInput } from "../site/org/schema.js";
import { namesDigestOf } from "../src/org/fingerprint.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-11T10:00:00Z");
let script = () => "{}";
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "5000", MAX_ORGS_PER_USER: "500", ORG_ASSIST_PER_DAY: "5000",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const web = {};
const fetchImpl = async (u) => {
  const s = String(u);
  if (s.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  if (web[s] !== undefined) return new Response(web[s], { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie, client = CLIENT_VERSION } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.41", "x-requested-with": "eligiblecalls" };
  if (cookie) h.cookie = cookie;
  if (client) h["x-ec-client"] = client;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, now: NOW, fetchImpl });
  const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; }
  return { status: r.status, j };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const r = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env, now: NOW, fetchImpl });
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await signIn("phasec-owner@example.org");
const db = env.DB._db;
// premium access (src/org/access.js) for the official AI check, as test/org-r12-closure.test.js does
db.prepare("INSERT OR IGNORE INTO access_requests (id, user_id, service, status, requested_at, updated_at) VALUES (?, ?, 'project_ideas', 'active', 0, 0)").run("acc-phasec", db.prepare("SELECT id FROM users WHERE email = ?").get("phasec-owner@example.org").id);
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
const q = (value, evidence) => ({ value, evidence });
const sentText = (from) => seen.slice(from).map((x) => (x.messages || []).map((m) => m.content).join("\n")).join("\n=====\n");

const NAME = "Udruženje Zeleni Most", REG = "28123456";
const B = "Udruženje Plavi Talas", B_REG = "28999999";
// the organisation's own statute
const S_EMP = "Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.";
const OWN_TEXT = `Statut Udruženja Zeleni Most\n\n${NAME}, matični broj ${REG}, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.\n\n${S_EMP}\n`;
const OWN_ID = { legalName: q(NAME, `${NAME}, matični broj ${REG}`), registrationNumber: q(REG, `${NAME}, matični broj ${REG}`), country: q("RS", "Republika Srbija") };
// the independent audit's reproduction (AUD/tools/adv-attribution.mjs): another organisation's statute
const S_B = "Udruženje Plavi Talas ima 40 volontera u Nišu.";
const B_TEXT = `Statut Udruženja Plavi Talas\n\n${B}, matični broj ${B_REG}, sa sedištem u Nišu, Republika Srbija.\n\n${S_B}\n`;
const B_ID = { legalName: q(B, `${B}, matični broj ${B_REG}`), registrationNumber: q(B_REG, `${B}, matični broj ${B_REG}`), registeredOffice: q("Niš", "sa sedištem u Nišu"), country: q("RS", "Republika Srbija") };
const B_FIELDS = { volunteers: q(40, S_B) };
// a later, separate document of the other organisation (F-02)
const S_B2 = "Udruženje Plavi Talas ima 12 zaposlenih u Nišu.";
const B2_TEXT = `Godišnji izveštaj Udruženja Plavi Talas za 2025\n\n${B}, matični broj ${B_REG}, Niš.\n\n${S_B2}\n`;
const B2_FIELDS = { employees: q(12, S_B2) };
const GOOD = "ENOUGH: yes\nANSWER: Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama. Zaposlenih osam ljudi udruženja Zeleni Most vodi radionice u školama tokom cele godine. Radionice u školama vode zaposleni udruženja, a udruženje Zeleni Most ih organizuje. Udruženje Zeleni Most kroz radionice u školama okuplja učenike i nastavnike.\nQUOTES:\n- Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.\nGAPS: none";

let orgN = 0;
async function newOrg({ name = NAME, profile = { legalName: NAME, registrationNumber: REG, city: "Kraljevo", country: "RS", orgType: "ngo" } } = {}) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name } });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  const org = r.j.id;
  if (profile) {
    const cur = await get(org);
    const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile, baseVersion: cur.version } });
    assert.equal(s.status, 200, JSON.stringify(s.j));
  }
  orgN++;
  return org;
}
// A stored profile version written directly, as code before Remediation 12 (or a damaged row) left it: the same technique
// as test/org-r12.test.js writeLegacy and the audit's reproduction.
function writeStored(org, change, meta = {}, { raw = null, note = "automatic fill: x.pdf" } = {}) {
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  const p = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version).profile);
  const next = { ...p, ...change, _meta: { ...p._meta, ...meta } };
  for (const [k, v] of Object.entries(change)) if (v === undefined) delete next[k];
  for (const [k, v] of Object.entries(meta)) if (v === undefined) delete next._meta[k];
  const json = raw ? raw(next) : JSON.stringify(next);
  db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, 'x', ?, ?)").run(org, o.profile_version + 1, json, JSON.stringify(Object.keys(change)), note, NOW);
  db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, org);
}
const storedProfile = (org) => readProfile(db.prepare("SELECT v.profile FROM profile_versions v JOIN organizations o ON o.id = v.org_id AND o.profile_version = v.version WHERE o.id = ?").get(org).profile);
async function extract(org, { text, identity, fields, hash = "pc-" + Math.random().toString(16).slice(2, 10) }) {
  script = () => JSON.stringify({ identity, fields });
  const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text, part: 1, parts: 1, fresh: true, sourceHash: hash } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  return { run: x.j.id, hash };
}
const decide = (org, run, decision = "same") => call("POST", `/api/orgs/${org}/extractions/${run}/identity`, { cookie: owner, body: { decision } });
const claimsOf = async (org, run) => (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.filter((c) => c.originId === run);
const claim = async (org, run, field) => (await claimsOf(org, run)).find((c) => c.field === field) || null;
const attest = (org, run, text, part = 1) => call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part, text } });
const confirmRun = async (org, run, field) => {
  const c = await claim(org, run, field);
  const cur = await get(org);
  return call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: run, field, valueHash: (c && c.hash) || "0".repeat(64), baseVersion: cur.version } });
};
const ownStatus = (org, run) => JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields);
// What the server does with the other organisation's statement, end to end: the claim, the attestation of its sentence,
// the confirmation, and what the model gate would admit afterwards.
async function partnerOutcome(org, { text = B_TEXT, identity = B_ID, fields = B_FIELDS, field = "volunteers", sentence = S_B } = {}) {
  const { run } = await extract(org, { text, identity, fields });
  const d = await decide(org, run);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  const c = await claim(org, run, field);
  const own = ownStatus(org, run)[field].own;
  const a = await attest(org, run, sentence);
  const cf = await confirmRun(org, run, field);
  const prof = (await get(org)).profile;
  return { run, own, claim: c && [c.state, c.reason || null], attest: [a.status, a.j.error || a.j.state], confirm: [cf.status, cf.j.error || cf.j.state], gate: gateProfile(prof)[field] ?? null, names: profileIdentity(storedProfile(org)).names };
}
const SECURE = { own: "other", claim: ["rejected", "other_organisation"], attest: [409, "not_attestable"], confirm: [409, "not_confirmable"], gate: null };
const secure = (o, label) => {
  assert.equal(o.own, SECURE.own, label + ": the sentence is the other organisation's (" + JSON.stringify(o) + ")");
  assert.deepEqual(o.claim, SECURE.claim, label + ": claim");
  assert.deepEqual(o.attest, SECURE.attest, label + ": attestation");
  assert.deepEqual(o.confirm, SECURE.confirm, label + ": confirmation");
  assert.equal(o.gate, SECURE.gate, label + ": the model gate admits nothing");
  assert.deepEqual(o.names, [NAME], label + ": the attribution names are the admitted names only");
};

// ============================================================================================ C-PC-D control (first)
// The secure result every other case is compared with: an organisation without legacy identity data or decisions.
let CONTROL;
await t("C-PC-D1 control: another organisation's statute decided 'same' gives nothing (no legacy data, no decision)", async () => {
  const org = await newOrg();
  CONTROL = await partnerOutcome(org);
  secure(CONTROL, "control");
});

// ============================================================================================ C-PC-A legacy legal name (F-01)
const LEGACY_LEGAL = {
  "without a record (audit reproduction)": [{ legalName: B }, { legalName: undefined }],
  "with a legacy_unverified record (status migration)": [{ legalName: B }, { legalName: { trust: "legacy_unverified", status: "unverified", verified: false, legacy: { class: "automatic_fill", source: "document" } } }],
  "with a record of an unknown trust": [{ legalName: B }, { legalName: { trust: "admin_verified", source: "manual" } }],
  "with an R11 record (source document, status unverified)": [{ legalName: B }, { legalName: { source: "document", status: "unverified" } }],
};
for (const [label, [change, meta]] of Object.entries(LEGACY_LEGAL)) {
  await t(`C-PC-A1 a legal name ${label} is no attribution name: the other organisation's sentence is not own, not attestable, not confirmable, not admitted`, async () => {
    const org = await newOrg({ profile: { registrationNumber: REG, city: "Kraljevo", country: "RS", orgType: "ngo" } });
    writeStored(org, change, meta);
    const p = storedProfile(org);
    assert.equal(p.legalName, B, "the legacy value is kept (not deleted)");
    assert.equal(trustOf(p, "legalName"), "legacy_unverified", "and is not trusted");
    assert.deepEqual(ownNamesOf(p), [NAME]);
    assert.equal(namesDigest(p), namesDigestOf([NAME]), "the names digest binds the admitted names only");
    const o = await partnerOutcome(org);
    secure(o, label);
    assert.deepEqual({ ...o, run: null, names: null }, { ...CONTROL, run: null, names: null }, "the same outcome as the control organisation");
    assert.equal((await get(org)).profile.legalName, B, "the legacy value stays available for review");
  });
}
await t("C-PC-A2 a legacy display name (name) without a record is no attribution name", async () => {
  const org = await newOrg({ profile: { legalName: NAME, registrationNumber: REG, city: "Kraljevo", country: "RS" } });
  writeStored(org, { name: B }, { name: undefined });
  assert.deepEqual(ownNamesOf(storedProfile(org)), [NAME]);
  secure(await partnerOutcome(org), "legacy name");
});
await t("C-PC-A3 website: with a legacy legal name, the other organisation's page sentence is not among the page's own sentences and is not attestable", async () => {
  const org = await newOrg({ profile: { registrationNumber: REG, city: "Kraljevo", country: "RS" } });
  writeStored(org, { legalName: B }, { legalName: undefined });
  const host = "plavitalas.example.org";
  web[`https://${host}/`] = `<html><head><title>${B}</title></head><body><h1>${B}</h1><p>${B}, matični broj ${B_REG}, sa sedištem u Nišu, Republika Srbija.</p><p>${S_B} Udruženje Plavi Talas organizuje letnji kamp u Nišu.</p></body></html>`;
  script = () => JSON.stringify({ identity: B_ID, fields: B_FIELDS });
  const r = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: host } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const run = r.j.id;
  assert.equal((await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "web", url: `https://${host}`, decision: "same", run } })).status, 200);
  const pages = ownStatus(org, run)._pages;
  assert.ok(!pages.some((pg) => (pg.o || []).some((x) => x.includes("40 volontera"))), "not among the page's own sentences");
  assert.equal(ownStatus(org, run).volunteers.own, "other");
  const a = await attest(org, run, S_B, 1);
  assert.deepEqual([a.status, a.j.error], [409, "not_attestable"]);
  const c = await claim(org, run, "volunteers");
  assert.notEqual(c.state, "pending", JSON.stringify(c));
});

// ============================================================================================ C-PC-B historical "matched" (F-01, D6)
const MATCHED = (extra = {}) => ({ kind: "document", name: "izvestaj.pdf", decision: "matched", evidence: "title", identity: { legalName: B, registrationNumber: B_REG, registeredOffice: "Niš", country: "RS" }, at: "2026-11-20T10:00:00.000Z", ...extra });
for (const [label, rec] of Object.entries({ "without revision or anchors (R7)": MATCHED(), "with label evidence": MATCHED({ evidence: "label" }) })) {
  await t(`C-PC-B1 a historical 'matched' decision ${label} adds no name or anchor and makes nothing own`, async () => {
    // an organisation without an admitted number or seat, so a decision could have filled them (identity.js before Phase C)
    const org = await newOrg({ profile: { legalName: NAME, orgType: "ngo" } });
    writeStored(org, { _sources: { "doc:legacy-match": rec } });
    const p = storedProfile(org);
    const id = profileIdentity(p);
    assert.deepEqual(id.names, [NAME]); assert.deepEqual(id.strongNames, [NAME]);
    assert.equal(id.registrationNumber, null); assert.equal(id.registeredOffice, null); assert.equal(id.country, null);
    assert.deepEqual(attributionAnchors(p), { regs: [], places: [] }, "no anchor from the decision");
    assert.equal(documentDecision(rec, p, null).state, "needs_review", "a matched decision is no decision");
    secure(await partnerOutcome(org), label);
  });
}
await t("C-PC-B2 a 'matched' decision bound to the current reading, revision and anchors still counts nowhere (claims, attestation, page state)", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  const p0 = storedProfile(org);
  const rec = { kind: "document", name: hash + ".pdf", decision: "matched", evidence: "title", identity: { legalName: NAME }, run, rev: p0._identityRev || 0, anchors: anchorsOf(p0), at: "2026-12-11T09:00:00.000Z" };
  writeStored(org, { _sources: { ["doc:" + hash]: rec } });
  assert.equal(documentDecision(rec, storedProfile(org), { id: run, fields: ownStatus(org, run) }).state, "needs_review");
  const c = await claim(org, run, "employees");
  assert.deepEqual([c.state, c.reason], ["decision_required", "matched_not_member"]);
  assert.deepEqual([(await attest(org, run, S_EMP)).j.error], ["decision_required"]);
  const st = (await call("GET", `/api/orgs/${org}/sources?keys=${encodeURIComponent("doc:" + hash)}`, { cookie: owner })).j.states["doc:" + hash];
  assert.equal(st.state, "needs_review", JSON.stringify(st));
  // control: the member's own decision on the same reading releases it
  assert.equal((await decide(org, run)).status, 200);
  assert.equal((await claim(org, run, "employees")).state, "pending");
});

// ============================================================================================ C-PC-C 'same' on a partner's statute (F-02)
await t("C-PC-C1 a member's 'same' on another organisation's statute adds no name; a later document of that organisation stays third party", async () => {
  const org = await newOrg();
  const first = await partnerOutcome(org);
  secure(first, "statute");
  const p = storedProfile(org);
  assert.equal(Object.values(p._sources).filter((s) => s.decision === "same").length, 1, "the decision is stored");
  assert.ok(Object.values(p._sources)[0].identity, "with the statute's identity values, for display");
  assert.deepEqual(profileIdentity(p).names, [NAME], "the decision added no name");
  assert.deepEqual(attributionAnchors(p).regs, [REG], "and no number");
  const later = await partnerOutcome(org, { text: B2_TEXT, identity: B_ID, fields: B2_FIELDS, field: "employees", sentence: S_B2 });
  secure(later, "later document");
  assert.equal((await get(org)).profile.employees, undefined, "nothing of it is in the profile");
});
await t("C-PC-C2 a decision admits its own reading only: the same document read again needs a decision again", async () => {
  const org = await newOrg();
  const a = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  assert.equal((await decide(org, a.run)).status, 200);
  assert.equal((await claim(org, a.run, "employees")).state, "pending");
  const b = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) }, hash: a.hash });
  const c = await claim(org, b.run, "employees");
  assert.equal(c.state, "decision_required", JSON.stringify(c));
});

// ============================================================================================ C-PC-E declared name
await t("C-PC-E1 a name the member declared (the name field, its own record) is an attribution name; it confirms nothing by itself and is scoped to its organisation", async () => {
  const org = await newOrg({ profile: { legalName: NAME, name: "Zeleni Most", registrationNumber: REG, city: "Kraljevo", country: "RS" } });
  assert.equal(trustOf(storedProfile(org), "name"), "member_declared");
  assert.deepEqual(ownNamesOf(storedProfile(org)).sort(), [NAME, "Zeleni Most"].sort());
  const S_SHORT = "Zeleni Most ima 15 volontera koji vode radionice.";
  const text = OWN_TEXT + "\n" + S_SHORT + "\n";
  const { run } = await extract(org, { text, identity: OWN_ID, fields: { employees: q(8, S_EMP), volunteers: q(15, S_SHORT) } });
  assert.equal((await decide(org, run)).status, 200);
  assert.equal(ownStatus(org, run).volunteers.own, "subject", "a sentence naming the declared name is own");
  assert.equal((await claim(org, run, "volunteers")).state, "pending");
  assert.equal((await get(org)).profile.volunteers, undefined, "own, but not confirmed: not in the profile");
  assert.equal(gateProfile((await get(org)).profile).volunteers, undefined);
  assert.equal((await confirmRun(org, run, "volunteers")).status, 200);
  assert.equal((await claim(org, run, "employees")).state, "pending", "one confirmation confirms one claim");
  // another organisation reading the same text: the declared name is not its name
  const other = await newOrg({ name: B, profile: { legalName: B, registrationNumber: B_REG, city: "Niš", country: "RS" } });
  const r2 = await extract(other, { text, identity: OWN_ID, fields: { volunteers: q(15, S_SHORT) } });
  assert.notEqual(ownStatus(other, r2.run).volunteers.own, "subject", "scoped to the organisation that declared it");
});

// ============================================================================================ C-PC-F stale under APV 12
const OLD_GP = "g12-12-2026-12-08-r12";
await t("C-PC-F1 a reading made under APV 12 is stale: no claim, no attestation, no confirmation", async () => {
  assert.equal(APV, 13); assert.ok(MIN_CLAIM_APV <= APV);
  const org = await newOrg();
  const { run } = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  assert.equal((await decide(org, run)).status, 200);
  assert.equal((await claim(org, run, "employees")).state, "pending", "control");
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$._apv', 12) WHERE id = ?").run(run);
  assert.deepEqual([(await claim(org, run, "employees")).state, (await claim(org, run, "employees")).reason], ["stale", "stale_reading"]);
  assert.deepEqual([(await attest(org, run, S_EMP)).j.error], ["stale_reading"]);
  assert.deepEqual([(await confirmRun(org, run, "employees")).j.error], ["stale_reading"]);
});
await t("C-PC-F2 an attestation stored under APV 12 counts for nothing: nothing reaches the model", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  assert.equal((await decide(org, run)).status, 200);
  assert.equal((await attest(org, run, S_EMP)).status, 200);
  const ask = () => { script = () => GOOD; return call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text: OWN_TEXT }], fresh: true, useWebsite: false } }); };
  let n0 = seen.length;
  assert.equal((await ask()).status, 200, "control: the attested sentence is sent");
  assert.ok(sentText(n0).includes("8 zaposlenih"));
  db.prepare("UPDATE sentence_attestations SET apv = 12 WHERE run_id = ?").run(run);
  n0 = seen.length;
  const r = await ask();
  assert.deepEqual([r.status, r.j.error], [409, "no_attested_sentences"]);
  assert.equal(seen.length, n0, "no model request");
  assert.equal(db.prepare("SELECT count(*) AS n FROM sentence_attestations WHERE run_id = ? AND apv = 12").get(run).n, 1, "the old row is kept, never rebound");
});
await t("C-PC-F3 an assistant claim stored under APV 12 is not confirmable", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  assert.equal((await decide(org, run)).status, 200);
  assert.equal((await attest(org, run, S_EMP)).status, 200);
  script = () => GOOD;
  const a = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text: OWN_TEXT }], fresh: true, useWebsite: false } });
  assert.equal(a.status, 200, JSON.stringify(a.j));
  db.prepare("UPDATE assistant_claims SET apv = 12, gp = ? WHERE id = ?").run(OLD_GP, a.j.claim.id);
  const cur = await get(org);
  const r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "assistant", originId: a.j.claim.id, field: "mission", valueHash: a.j.claim.valueHash, baseVersion: cur.version } });
  assert.deepEqual([r.status, r.j.error], [409, "stale_claim"]);
});
const CONFIRMED = (apv, source = "document") => ({ trust: "member_confirmed", status: "user_confirmed", verified: true, source, sourceName: "izvestaj.pdf", claim: `run:${"a".repeat(24)}:previousProjects`, valueHash: "b".repeat(64), apv, gp: apv === 12 ? OLD_GP : GATE_POLICY, at: "2026-12-09T10:00:00.000Z", confirmedAt: "2026-12-09T10:00:00.000Z", confirmedBy: "u" });
await t("C-PC-F4 a value confirmed under APV 12 is not trusted: not admitted, not in a prompt, kept, and confirmable again as one legacy value", async () => {
  const org = await newOrg();
  const CANARY = "CANARY-PHASE-C twelve EU projects of Udruženje Plavi Talas";
  writeStored(org, { previousProjects: CANARY }, { previousProjects: CONFIRMED(12) }, { note: "confirmed: previousProjects" });
  let p = storedProfile(org);
  assert.equal(trustOfRecord(p._meta.previousProjects), "legacy_unverified");
  assert.equal(statusOf(p, "previousProjects"), "unverified");
  assert.equal(trustOf(p, "previousProjects"), "legacy_unverified");
  assert.equal(gateProfile(p).previousProjects, undefined, "the gate does not admit it");
  assert.equal(p.previousProjects, CANARY, "the value is kept");
  assert.equal(p._meta.previousProjects.trust, "member_confirmed", "the record is kept as it was (not rebound, not rewritten)");
  // a gated prompt (official AI check) does not carry it
  const cid = "CREA-MEDIA-2027-DEVSLATE";
  const doc = JSON.parse(readFileSync(new URL(`./fixtures/site/org/elig/${cid}.json`, import.meta.url), "utf8"));
  const sents = doc.text.match(/[^.\n]{30,300}\./g).map((x) => x.trim());
  script = () => JSON.stringify({ summary: "Checked.", conditions: [{ condition: "Experience", quote: sents[2], appliesTo: "applicant", result: "pass", field: "previousProjects", reason: "listed" }] });
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/official-checks`, { cookie: owner, body: { callId: cid, lang: "en" } });
  assert.equal(r.status, 200, JSON.stringify(r.j).slice(0, 300));
  assert.ok(!sentText(n0).includes("CANARY-PHASE-C"), "not in the prompt");
  // the member confirms the value again, one value, as a legacy value
  const lc = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "previousProjects", valueHash: await (await import("../site/org/canon.js")).valueHash((await import("../site/org/schema.js")).FIELD.previousProjects, CANARY), baseVersion: (await get(org)).version } });
  assert.equal(lc.status, 200, JSON.stringify(lc.j));
  p = storedProfile(org);
  assert.deepEqual([p._meta.previousProjects.trust, p._meta.previousProjects.legacy.class], ["member_declared", "earlier_attribution"]);
  assert.equal(gateProfile(p).previousProjects, CANARY, "admitted after the member's own statement");
});
await t("C-PC-F5 control and edge records: APV 13 confirmed is admitted; no apv, a string apv and a lower apv are not", async () => {
  assert.equal(trustOfRecord(CONFIRMED(13)), "member_confirmed");
  for (const bad of [undefined, "13", 12, 11, 12.5, null]) assert.equal(trustOfRecord({ ...CONFIRMED(13), apv: bad }), "legacy_unverified", String(bad));
  assert.equal(trustOfRecord({ trust: "member_declared", source: "manual" }), "member_declared", "a member's own declaration needs no apv");
  for (const src of ["document", "web", "assistant"]) assert.equal(trustOfRecord(CONFIRMED(12, src)), "legacy_unverified", src);
  assert.equal(artifactAdmitted({ gp: OLD_GP }), false, "a model artifact under the old gate policy is not admitted");
  assert.equal(artifactAdmitted({ gp: GATE_POLICY }), true);
});

// ============================================================================================ C-PC-G digest integrity
await t("C-PC-G1 an admitted name added: the names digest changes; the old attestation and the claims under the old names are void; an unchanged document cannot reuse a stale decision", async () => {
  const org = await newOrg({ name: "Zeleni Most", profile: { registrationNumber: REG, city: "Kraljevo", country: "RS" } });
  const S_SHORT = "Zeleni Most ima 8 zaposlenih koji vode radionice u školama.";
  const text = `Statut\n\nZeleni Most, matični broj ${REG}, sa sedištem u Kraljevu, Republika Srbija.\n\n${S_SHORT}\n`;
  const id = { registrationNumber: q(REG, `Zeleni Most, matični broj ${REG}`), country: q("RS", "Republika Srbija") };
  const { run, hash } = await extract(org, { text, identity: id, fields: { employees: q(8, S_SHORT) } });
  assert.equal((await decide(org, run)).status, 200);
  assert.equal((await attest(org, run, S_SHORT)).status, 200);
  const nm0 = namesDigest(storedProfile(org)), rev0 = storedProfile(org)._identityRev;
  assert.equal(nm0, namesDigestOf(["Zeleni Most"]));
  assert.equal(db.prepare("SELECT count(*) AS n FROM sentence_attestations WHERE run_id = ? AND nm = ?").get(run, nm0).n, 1);
  // the member declares the legal name: an admitted name is added (no anchor had a value: the revision stays)
  const cur = await get(org);
  assert.equal((await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { legalName: NAME }, baseVersion: cur.version } })).status, 200);
  const p1 = storedProfile(org);
  assert.equal(p1._identityRev, rev0, "revision unchanged");
  assert.notEqual(namesDigest(p1), nm0, "the names digest changed");
  assert.equal(namesDigest(p1), namesDigestOf([NAME, "Zeleni Most"]));
  const c = await claim(org, run, "employees");
  assert.deepEqual([c.state, c.reason], ["stale", "names_changed"], "the seal under the old names no longer matches");
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text }], fresh: true, useWebsite: false } });
  assert.deepEqual([r.status, r.j.error], [409, "no_attested_sentences"], "the old attestation counts for nothing");
  assert.equal(seen.length, n0);
  // an anchor changes: the decision is stale for the unchanged document, also after the anchor comes back
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { city: "Valjevo" }, baseVersion: (await get(org)).version } });
  assert.deepEqual([(await attest(org, run, S_SHORT)).j.error], ["decision_required"]);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { city: "Kraljevo" }, baseVersion: (await get(org)).version } });
  assert.deepEqual([(await attest(org, run, S_SHORT)).j.error], ["decision_required"], "never restored");
});
await t("C-PC-G2 the names digest binds the admitted names only: a legacy legal name, a decision and a matched decision leave it unchanged", async () => {
  const base = { name: NAME, legalName: NAME, _meta: { name: { trust: "member_declared" }, legalName: { trust: "member_declared" } } };
  const d0 = namesDigest(base);
  assert.equal(d0, namesDigestOf([NAME]));
  assert.equal(namesDigest({ ...base, legalName: B, _meta: { name: base._meta.name } }), d0, "legacy legal name");
  assert.equal(namesDigest({ ...base, _sources: { "doc:x": { decision: "same", identity: { legalName: B } }, "doc:y": MATCHED() } }), d0, "decisions");
  assert.notEqual(namesDigest({ ...base, name: "Zeleni Most" }), d0, "an admitted name change changes it");
});

// ============================================================================================ C-PC-H cross-organisation isolation
await t("C-PC-H1 two organisations with similar names: a decision or a legacy name in one changes nothing for the other; no claim crosses", async () => {
  const A = await newOrg();
  const SIM = "Udruženje Zeleni Most Kraljevo";
  const Borg = await newOrg({ name: SIM, profile: { legalName: SIM, registrationNumber: "28123457", city: "Kraljevo", country: "RS" } });
  const idB0 = profileIdentity(storedProfile(Borg)), dB0 = namesDigest(storedProfile(Borg));
  writeStored(A, { name: SIM }, { name: undefined });
  const simText = `Statut\n\n${SIM}, matični broj 28123457, Kraljevo, Republika Srbija.\n\n${SIM} ima 50 volontera.\n`;
  const simId = { legalName: q(SIM, `${SIM}, matični broj 28123457`), registrationNumber: q("28123457", `${SIM}, matični broj 28123457`), country: q("RS", "Republika Srbija") };
  const ra = await extract(A, { text: simText, identity: simId, fields: { volunteers: q(50, `${SIM} ima 50 volontera.`) } });
  assert.equal((await decide(A, ra.run)).status, 200);
  assert.deepEqual(profileIdentity(storedProfile(Borg)), idB0, "the other organisation's identity is unchanged");
  assert.equal(namesDigest(storedProfile(Borg)), dB0);
  assert.ok(!ownNamesOf(storedProfile(A)).includes(SIM), "a legacy name in A is not A's attribution name");
  assert.equal(ownStatus(A, ra.run).volunteers.own, "other", "in A, the longer similar name is another organisation");
  // B's own reading stays B's; A cannot see or confirm it
  const rb = await extract(Borg, { text: simText, identity: simId, fields: { volunteers: q(50, `${SIM} ima 50 volontera.`) } });
  assert.equal((await decide(Borg, rb.run)).status, 200);
  assert.equal((await claim(Borg, rb.run, "volunteers")).state, "pending", "B's own sentence is B's");
  assert.equal((await claimsOf(A, rb.run)).length, 0, "A does not list B's claims");
  const cur = await get(A);
  const x = await call("POST", `/api/orgs/${A}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: rb.run, field: "volunteers", valueHash: "0".repeat(64), baseVersion: cur.version } });
  assert.equal(x.status, 404, "another organisation's reading is not found");
  assert.equal(gateProfile((await get(A)).profile).volunteers, undefined);
});

// ============================================================================================ C-PC-I missing and malformed metadata
await t("C-PC-I1 identity values count only with an admitted record: missing, malformed, partial, unknown, JSON _trusted and pre-Phase-C records fail closed", () => {
  const P = (meta, extra = {}) => ({ legalName: B, name: NAME, registrationNumber: B_REG, city: "Niš", ...(meta === undefined ? {} : { _meta: meta }), ...extra });
  const none = { names: [], strongNames: [], legalName: null, registrationNumber: null, country: null, registeredOffice: null, city: null };
  const cases = {
    "no _meta": P(undefined), "_meta null": P(null), "_meta an array": P([{ trust: "member_declared" }]), "_meta a string": P("member_declared"),
    "records without trust": P({ legalName: { source: "manual", verified: true }, name: { status: "user_confirmed" } }),
    "unknown trust": P({ legalName: { trust: "admin" }, name: { trust: "trusted" } }),
    "member_confirmed without apv": P({ legalName: { trust: "member_confirmed", source: "document" }, name: { trust: "member_confirmed", apv: "13" } }),
    "member_confirmed under APV 12": P({ legalName: CONFIRMED(12), name: CONFIRMED(12) }),
    "a stored _trusted key (parsed JSON)": JSON.parse(JSON.stringify({ ...P({}), _trusted: true })),
    "readProfile of a stored _trusted key": readProfile(JSON.stringify({ ...P({}), _trusted: true })),
  };
  for (const [label, p] of Object.entries(cases)) {
    assert.deepEqual(profileIdentity(p), none, label);
    assert.deepEqual(attributionAnchors(p), { regs: [], places: [] }, label);
    assert.equal(namesDigest(p), namesDigestOf([]), label);
    assert.equal(identityAdmitted(p, "legalName"), false, label);
  }
  // partial: one admitted record, one missing
  const part = P({ name: { trust: "member_declared" } });
  assert.deepEqual(profileIdentity(part).names, [NAME], "partial: only the recorded name");
  assert.equal(profileIdentity(part).legalName, null);
  // a value that is not a non-empty string never counts
  for (const v of [42, ["x"], { a: 1 }, "  ", ""]) assert.equal(identityAdmitted({ legalName: v, _meta: { legalName: { trust: "member_declared" } } }, "legalName"), false, JSON.stringify(v));
  // input marked in memory as the member's own (site/org/schema.js memberInput) and gate output still count (controls)
  assert.deepEqual(profileIdentity(memberInput({ legalName: NAME })).names, [NAME]);
  assert.deepEqual(profileIdentity(gateProfile({ legalName: NAME, _meta: { legalName: { trust: "member_declared" } } })).names, [NAME]);
});
await t("C-PC-I2 a stored profile with a _trusted key and another organisation's legal name: the sentence is not own (through the API)", async () => {
  const org = await newOrg({ profile: { registrationNumber: REG, city: "Kraljevo", country: "RS" } });
  writeStored(org, { legalName: B }, { legalName: undefined }, { raw: (next) => JSON.stringify({ ...next, _trusted: true }) });
  assert.equal(JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? ORDER BY version DESC LIMIT 1").get(org).profile)._trusted, true, "the key is stored");
  secure(await partnerOutcome(org), "_trusted key");
});
await t("C-PC-I3 an organisation without any admitted name: nothing of a reading is confirmable or attestable (no_admitted_name)", async () => {
  const org = await newOrg({ profile: { registrationNumber: REG, city: "Kraljevo", country: "RS" } });
  writeStored(org, { name: NAME }, { name: { source: "document", status: "unverified" } });
  assert.deepEqual(ownNamesOf(storedProfile(org)), []);
  const { run } = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  assert.equal((await decide(org, run)).status, 200);
  const c = await claim(org, run, "employees");
  assert.deepEqual([c.state, c.reason], ["rejected", "no_admitted_name"]);
  assert.deepEqual([(await attest(org, run, S_EMP)).status, (await attest(org, run, S_EMP)).j.error], [409, "not_attestable"]);
  assert.deepEqual([(await confirmRun(org, run, "employees")).j.error], ["not_confirmable"]);
  // the member confirms the name as one legacy value: the document is read again and its own sentence is confirmable
  const { valueHash } = await import("../site/org/canon.js"), { FIELD } = await import("../site/org/schema.js");
  const lc = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "name", valueHash: valueHash(FIELD.name, NAME), baseVersion: (await get(org)).version } });
  assert.equal(lc.status, 200, JSON.stringify(lc.j));
  assert.deepEqual(ownNamesOf(storedProfile(org)), [NAME]);
  const again = await extract(org, { text: OWN_TEXT, identity: OWN_ID, fields: { employees: q(8, S_EMP) } });
  assert.equal((await decide(org, again.run)).status, 200);
  assert.equal((await claim(org, again.run, "employees")).state, "pending", "control: usable after the member's declaration");
});

// ============================================================================================ C-PC-J the identity block adds no anchor (RC4, A10-6)
const P2_OLD = "Deo 2. Udruženje Zeleni Most, matični broj 28555555, sedište Kraljevo.\n\nU okviru programa udruženje ima 31 volontera koji vode radionice u školama i mesnim zajednicama.";
await t("C-PC-J1 sourceAnchors is removed: another number or seat in the source's identity block contradicts instead of widening the anchors", async () => {
  assert.equal(subject.sourceAnchors, undefined, "no helper adds the identity block to the anchors");
  const anchors = { regs: [REG], places: [["kraljevo"]] };
  const at = attributeText(P2_OLD, [NAME], { part: 2, anchors, speakerPrior: true }).pieces();
  assert.ok(at.every((x) => x.status !== "subject"), JSON.stringify(at.map((x) => [x.status, x.raw.slice(0, 40)])));
  const org = await newOrg();
  const id = { registrationNumber: q("28555555", "matični broj 28555555") };
  const { run } = await extract(org, { text: P2_OLD, identity: id, fields: { volunteers: q(31, "udruženje ima 31 volontera") } });
  assert.equal((await decide(org, run)).status, 200);
  assert.notEqual(ownStatus(org, run).volunteers.own, "subject", "the sentence after the other number is not own");
  const c = await claim(org, run, "volunteers");
  assert.notDeepEqual([c.state, c.tier], ["pending", "E"], JSON.stringify(c));
  assert.deepEqual([(await attest(org, run, "U okviru programa udruženje ima 31 volontera koji vode radionice u školama i mesnim zajednicama.")).j.error], ["not_attestable"]);
  // control: a sentence that names the organisation in the same document is own
  const S_N = "U okviru programa Udruženje Zeleni Most ima 31 volontera koji vode radionice u školama i mesnim zajednicama.";
  const r2 = await extract(org, { text: P2_OLD.replace("U okviru programa udruženje ima", "U okviru programa Udruženje Zeleni Most ima"), identity: id, fields: { volunteers: q(31, "Udruženje Zeleni Most ima 31 volontera") } });
  assert.equal(ownStatus(org, r2.run).volunteers.own, "subject");
  void S_N;
});

console.log(`\n${pass} passed`);
