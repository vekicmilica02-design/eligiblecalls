// node test/org-r12.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model that records requests)
// Remediation 12 API tests: trust on save (A-02, IA-06, IA-09), member actions one at a time (R-01 to R-08, P0 to P15,
// IA-07), decisions bound to readings (R-D6, IA-04), the model gate (G1, G2, X1 to X5), assistant claims and their basis
// (A-09), removed bulk routes, deletion. Synthetic data only. Local SQLite is not D1: see docs/r12/d1-lab.md.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION, APV, GATE_POLICY } from "../src/org/policy.js";
import { profileBlock, ideaForModel } from "../src/org/ideas.js";
import { complete } from "../src/org/ai.js";
import { gateProfile, sealMessages } from "../src/org/modelgate.js";
import { statusOf } from "../site/org/schema.js";
import { valueHash } from "../site/org/canon.js";
import { FIELD } from "../site/org/schema.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
export const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-08T10:00:00Z");
let script = () => "{}";
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "5000", MAX_ORGS_PER_USER: "500", ORG_ASSIST_PER_DAY: "5000",
  ADMIN_EMAILS: "r12-admin@example.org",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const fetchImpl = async () => new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
async function call(method, path, { body, cookie, client = CLIENT_VERSION } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.12", "x-requested-with": "eligiblecalls" };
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
const owner = await signIn("r12-owner@example.org");
const viewer = await signIn("r12-viewer@example.org");
const other = await signIn("r12-other@example.org");
const admin = await signIn("r12-admin@example.org");
const db = env.DB._db;
const get = async (org, cookie = owner) => (await call("GET", `/api/orgs/${org}`, { cookie })).j;
const q = (value, evidence) => ({ value, evidence });

const NAME = "Udruženje Zeleni Most";
const HEAD = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.\n\n";
const S_EMP = "Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.";
const S_YEAR = "Udruženje Zeleni Most je osnovano 2014. godine u Kraljevu.";
const S_OTHER = "Udruženje Plavi Talas ima 40 volontera u Nišu.";
const TEXT = HEAD + S_EMP + " " + S_YEAR + "\n\n" + S_OTHER + "\n";
const ID = { legalName: q(NAME, "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") };
const FIELDS = { employees: q(8, S_EMP), yearEstablished: q(2014, S_YEAR), volunteers: q(40, S_OTHER) };

async function newOrg(extra = {}) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name: NAME } });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  const org = r.j.id;
  const cur = await get(org);
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { legalName: NAME, registrationNumber: "28123456", city: "Kraljevo", country: "RS", orgType: "ngo", ...extra }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  await call("POST", `/api/orgs/${org}/members`, { cookie: owner, body: { email: "r12-viewer@example.org", role: "viewer" } });
  return org;
}
async function extract(org, hash = "zm-" + Math.random().toString(16).slice(2, 10), text = TEXT, fields = FIELDS) {
  script = () => JSON.stringify({ identity: ID, fields });
  const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text, part: 1, parts: 1, fresh: true, sourceHash: hash } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  return { run: x.j.id, hash };
}
const decide = (org, run, decision = "same", cookie = owner) => call("POST", `/api/orgs/${org}/extractions/${run}/identity`, { cookie, body: { decision } });
const claims = async (org) => (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j;
const claimOf = async (org, run, field) => (await claims(org)).claims.find((c) => c.originId === run && c.field === field);
const confirmClaim = async (org, run, field, extra = {}, cookie = owner) => {
  const c = await claimOf(org, run, field);
  const cur = await get(org);
  return call("POST", `/api/orgs/${org}/claims/confirm`, { cookie, body: { origin: "run", originId: run, field, valueHash: c ? c.hash || "0".repeat(64) : "0".repeat(64), baseVersion: cur.version, ...extra } });
};
const tableCount = (t, where = "1=1", ...a) => db.prepare(`SELECT count(*) AS n FROM ${t} WHERE ${where}`).get(...a).n;
// A stored version written by code without Remediation 12 (a legacy value): the record has no trust key.
function writeLegacy(org, change, meta, note = "automatic fill: x.pdf") {
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  const p = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version).profile);
  const next = { ...p, ...change, _meta: { ...p._meta, ...meta } };
  delete next._schema;
  db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, 'x', ?, ?)").run(org, o.profile_version + 1, JSON.stringify(next), JSON.stringify(Object.keys(change)), note, NOW);
  db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, org);
}

// ---------------------------------------------------------------------------------------------------------- profile save
await t("T-PF-01 organisation set-up: the name is member_declared", async () => {
  const org = await newOrg();
  const p = (await get(org)).profile;
  assert.equal(p._meta.name.trust, "member_declared");
  assert.equal(statusOf(p, "name"), "user_confirmed");
  assert.equal(p._schema, 12);
});
await t("T-PF-02 IA-09 a write without the current page version is refused (409 client_outdated)", async () => {
  const org = await newOrg();
  const cur = await get(org);
  for (const client of [null, "r11"]) {
    const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, client, body: { profile: { description: "x" }, baseVersion: cur.version } });
    assert.equal(r.status, 409); assert.equal(r.j.error, "client_outdated");
  }
  assert.equal((await get(org)).version, cur.version);
});
await t("T-PF-03 a partial save changes only the named fields; a changed value is member_declared; request trust is ignored", async () => {
  const org = await newOrg({ description: "Radimo sa mladima." });
  const cur = await get(org);
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { mission: "Čiste reke." }, baseVersion: cur.version,
    _meta: { description: { trust: "registry_verified" } } } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const p = (await get(org)).profile;
  assert.equal(p.mission, "Čiste reke."); assert.equal(p._meta.mission.trust, "member_declared");
  assert.equal(p.description, "Radimo sa mladima."); assert.equal(p._meta.description.trust, "member_declared");
  assert.deepEqual(r.j.changed, ["mission"]);
});
await t("T-PF-04 A-02 spacing or list order only: no change, the record stays (a legacy value stays legacy)", async () => {
  const org = await newOrg();
  writeLegacy(org, { activityAreas: ["youth", "education"], description: "Radimo  sa mladima." }, { activityAreas: { source: "web", verified: false }, description: { source: "document" } });
  const cur = await get(org);
  assert.equal(cur.profile._meta.activityAreas.trust, undefined);
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { activityAreas: ["education", "youth"], description: "Radimo sa mladima. " }, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.deepEqual(r.j.changed, []);
  const p = (await get(org)).profile;
  assert.equal(statusOf(p, "activityAreas"), "unverified"); assert.equal(statusOf(p, "description"), "unverified");
  assert.equal(gateProfile(p).description, undefined, "a legacy value never reaches a model");
});
await t("T-PF-05 IA-06 an empty value clears only when named in clear", async () => {
  const org = await newOrg({ mission: "M" });
  let cur = await get(org);
  let r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { mission: "" }, baseVersion: cur.version } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "clear_not_explicit");
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: {}, clear: ["mission"], baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  cur = await get(org);
  assert.equal(cur.profile.mission, undefined); assert.equal(cur.profile._meta.mission, undefined);
});
await t("T-PF-06 D3 a legacy value changes only with replace", async () => {
  const org = await newOrg();
  writeLegacy(org, { employees: 9 }, { employees: { source: "document", verified: false } });
  const cur = await get(org);
  let r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: 12 }, baseVersion: cur.version } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "legacy_field_locked");
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: 12 }, replace: ["employees"], baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await get(org)).profile._meta.employees.trust, "member_declared");
});
await t("T-PF-07 a stale base version is refused and nothing is written", async () => {
  const org = await newOrg();
  const cur = await get(org);
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { mission: "x" }, baseVersion: cur.version - 1 } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "version_conflict");
  assert.equal((await get(org)).version, cur.version);
});

// -------------------------------------------------------------------------------------------- readings and claims
await t("T-CL-01 a reading applies nothing; a decision applies nothing; values are pending claims", async () => {
  const org = await newOrg();
  const v0 = (await get(org)).version;
  const { run } = await extract(org);
  const d = await decide(org, run);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  const p = (await get(org)).profile;
  assert.equal(p.employees, undefined); assert.equal(p.yearEstablished, undefined);
  assert.equal((await get(org)).version, v0 + 1, "one version: the decision");
  const c = await claims(org);
  const emp = c.claims.find((x) => x.field === "employees");
  assert.equal(emp.state, "pending", JSON.stringify(emp)); assert.equal(emp.value, 8);
  const vol = c.claims.find((x) => x.field === "volunteers");
  assert.notEqual(vol.state, "pending", "another organisation's value is never pending: " + JSON.stringify(vol));
});
await t("T-CL-02 removed bulk routes: apply, Confirm all, the R11 sentence list, project confirm", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  let r = await call("POST", `/api/orgs/${org}/extractions/${run}/apply`, { cookie: owner, body: { take: ["employees"] } });
  assert.equal(r.status, 410);
  r = await call("POST", `/api/orgs/${org}/profile/confirm`, { cookie: owner, body: { fields: ["employees"], baseVersion: 1 } });
  assert.equal(r.status, 410);
  r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences`, { cookie: owner, body: { part: 1, text: S_EMP } });
  assert.equal(r.status, 410);
});
await t("T-CL-03 R-D6 without a member same decision a claim is not confirmable", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  const c = await claimOf(org, run, "employees");
  assert.equal(c.state, "decision_required");
  const r = await confirmClaim(org, run, "employees");
  assert.equal(r.status, 409); assert.equal(r.j.error, "decision_required");
  const d = await decide(org, run, "different");
  assert.equal(d.status, 200);
  assert.equal((await claimOf(org, run, "employees")).state, "decision_required");
});
await t("T-CL-04 R-01 one claim confirmed: member_confirmed, a claim record, idempotent retry", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const c = await claimOf(org, run, "employees");
  const cur = await get(org);
  const body = { origin: "run", originId: run, field: "employees", valueHash: c.hash, baseVersion: cur.version };
  let r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body });
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.trust, "member_confirmed");
  const p = (await get(org)).profile;
  assert.equal(p.employees, 8); assert.equal(p._meta.employees.trust, "member_confirmed");
  assert.equal(p._meta.employees.claim, `run:${run}:employees`);
  assert.equal(p.yearEstablished, undefined, "only the one claim");
  assert.equal(tableCount("claim_confirmations", "org_id = ?", org), 1);
  r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body });
  assert.equal(r.status, 200); assert.equal(r.j.state, "already_confirmed");
  assert.equal(tableCount("claim_confirmations", "org_id = ?", org), 1);
});
await t("T-CL-05 P2 P14 P15 body types, value hash and base version", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const c = await claimOf(org, run, "yearEstablished");
  const cur = await get(org);
  const base = { origin: "run", originId: run, field: "yearEstablished", valueHash: c.hash, baseVersion: cur.version };
  for (const bad of [{ ...base, fields: ["employees"] }, { ...base, baseVersion: "1" }, { ...base, field: ["yearEstablished"] }, { ...base, originId: run.toUpperCase() }]) {
    const r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  let r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { ...base, valueHash: "a".repeat(64) } });
  assert.equal(r.j.error, "value_changed");
  r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { ...base, baseVersion: cur.version - 1 } });
  assert.equal(r.j.error, "version_conflict");
  assert.equal((await get(org)).profile.yearEstablished, undefined);
});
await t("T-CL-06 P0 P3 viewer, stranger and another organisation's run", async () => {
  const org = await newOrg();
  const org2 = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  let r = await confirmClaim(org, run, "employees", {}, viewer);
  assert.equal(r.status, 403);
  r = await confirmClaim(org, run, "employees", {}, other);
  assert.equal(r.status, 404);
  const c = await claimOf(org, run, "employees");
  const cur2 = await get(org2);
  r = await call("POST", `/api/orgs/${org2}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: run, field: "employees", valueHash: c.hash, baseVersion: cur2.version } });
  assert.equal(r.status, 404, JSON.stringify(r.j));
  assert.equal((await get(org2)).profile.employees, undefined);
});
await t("T-CL-07 P10 another organisation's value is not confirmable", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const r = await confirmClaim(org, run, "volunteers");
  assert.equal(r.status, 409, JSON.stringify(r.j));
  assert.ok(["not_confirmable", "stale_claim"].includes(r.j.error), JSON.stringify(r.j));
  assert.equal((await get(org)).profile.volunteers, undefined);
});
await t("T-CL-08 P5 a newer reading makes the older reading's claims stale; its decision is not inherited", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  NOW += 5000;
  const r2 = await extract(org, hash);
  assert.notEqual(r2.run, run);
  const r = await confirmClaim(org, run, "employees");
  assert.equal(r.status, 409); assert.equal(r.j.error, "newer_reading");
  assert.equal((await claimOf(org, r2.run, "employees")).state, "decision_required");
});
await t("T-CL-09 P6 a reading without the current APV is stale", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  db.prepare("UPDATE extractions SET fields = json_remove(fields, '$._apv') WHERE id = ?").run(run);
  const r = await confirmClaim(org, run, "employees");
  assert.equal(r.status, 409); assert.equal(r.j.error, "stale_reading");
});
await t("T-CL-10 P12 an altered attribution fails its seal", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$.volunteers.own', 'subject') WHERE id = ?").run(run);
  const r = await confirmClaim(org, run, "volunteers");
  assert.equal(r.status, 409); assert.equal(r.j.error, "stale_claim");
});
await t("T-CL-11 a different value is replaced only with replace: true", async () => {
  const org = await newOrg({ employees: 3 });
  const { run } = await extract(org);
  await decide(org, run);
  let r = await confirmClaim(org, run, "employees");
  assert.equal(r.status, 409); assert.equal(r.j.error, "replace_required");
  r = await confirmClaim(org, run, "employees", { replace: true });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await get(org)).profile.employees, 8);
});
await t("T-CL-12 IA-04 F-10 a website decision needs a reading and is bound to it", async () => {
  const org = await newOrg();
  // review F-10: "same" for a website with no reading is refused (it used to be stored unbound and had no effect)
  const r = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "web", url: "https://zelenimost.example.org", decision: "same" } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "website_not_read");
  assert.equal(((await get(org)).profile._sources || {})["web:zelenimost.example.org"], undefined);
});

await t("T-CL-13 R-D6 an automatic (matched) decision is not a member decision", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const cur = await get(org);
  const key = Object.keys(cur.profile._sources)[0];
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  const row = db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version);
  const p = JSON.parse(row.profile); p._sources[key].decision = "matched"; p._sources[key].evidence = "title";
  db.prepare("UPDATE profile_versions SET profile = ? WHERE org_id = ? AND version = ?").run(JSON.stringify(p), org, o.profile_version);
  const c = await claimOf(org, run, "employees");
  assert.equal(c.state, "decision_required", JSON.stringify(c));
  const r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "decision_required");
});

// --------------------------------------------------------------------------------------------- legacy confirmation
await t("T-LG-01 R-02 one legacy value confirmed as typed becomes member_declared with its legacy class", async () => {
  const org = await newOrg();
  writeLegacy(org, { mission: "Čiste reke za sve." }, { mission: { source: "document", verified: false, legacyClass: "automatic_fill" } });
  const cur = await get(org);
  const view = await claims(org);
  const l = view.legacy.find((x) => x.field === "mission");
  assert.ok(l && l.confirmable, JSON.stringify(view.legacy));
  const r = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "mission", valueHash: l.hash, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const m = (await get(org)).profile._meta.mission;
  assert.equal(m.trust, "member_declared"); assert.equal(m.legacy.class, "automatic_fill");
});
await t("T-LG-02 IA-07 legacy confirmation: empty, not legacy and malformed values are refused", async () => {
  const org = await newOrg({ mission: "Naša misija." });
  writeLegacy(org, { yearEstablished: 3014 }, { yearEstablished: { source: "document" } });
  const cur = await get(org);
  const h = (f, v) => valueHash(FIELD[f], v);
  let r = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "objectives", valueHash: h("objectives", null), baseVersion: cur.version } });
  assert.equal(r.j.error, "not_confirmable"); assert.equal(r.j.reason, "empty");
  r = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "mission", valueHash: h("mission", "Naša misija."), baseVersion: cur.version } });
  assert.equal(r.j.error, "not_legacy");
  r = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "yearEstablished", valueHash: h("yearEstablished", 3014), baseVersion: cur.version } });
  assert.equal(r.j.error, "not_confirmable"); assert.equal(r.j.reason, "malformed");
  r = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: ["yearEstablished"], valueHash: h("yearEstablished", 3014), baseVersion: cur.version } });
  assert.equal(r.status, 400);
});

// ------------------------------------------------------------------------------------------------------ model gate
await t("T-MG-01 G1 profileBlock carries admitted values only (no legacy value, no marker)", async () => {
  const org = await newOrg({ mission: "Admitted mission." });
  writeLegacy(org, { description: "CANARY-LEGACY-DESCRIPTION" }, { description: { source: "web", verified: true } });
  const p = (await get(org)).profile;
  const pb = profileBlock(p);
  assert.ok(pb.includes("Admitted mission."));
  assert.ok(!pb.includes("CANARY-LEGACY"), pb);
  assert.ok(!/UNCONFIRMED/.test(pb));
});
await t("T-MG-02 a gated agent's prompt not built by the gate is refused before any provider", async () => {
  const n0 = seen.length;
  await assert.rejects(() => complete({ env, userId: "u", messages: [{ role: "user", content: "x" }], agent: "ideas", now: NOW, fetchImpl }), (e) => e.code === "gate_bypass");
  await assert.rejects(() => complete({ env, userId: "u", messages: sealMessages([{ role: "user", content: "x" }]), agent: "newagent", now: NOW, fetchImpl }), (e) => e.code === "gate_unknown_agent");
  assert.equal(seen.length, n0);
});
await t("T-MG-03 X5 an idea without the current stamp is not model input", async () => {
  assert.throws(() => ideaForModel({ title: "old idea" }), (e) => e.code === "stale_artifact");
  assert.equal(ideaForModel({ title: "new", gp: GATE_POLICY }).title, "new");
});

// ------------------------------------------------------------------------------- sentence attestation and assistant
// An answer of at least 40 words that the attested sentence supports (quotes found, every sentence mostly in the source's
// words, every number in it); review F-15 makes support a condition of confirmation.
const GOOD = "ENOUGH: yes\nANSWER: Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama. Zaposlenih osam ljudi udruženja Zeleni Most vodi radionice u školama tokom cele godine. Radionice u školama vode zaposleni udruženja, a udruženje Zeleni Most ih organizuje. Udruženje Zeleni Most kroz radionice u školama okuplja učenike i nastavnike.\nQUOTES:\n- Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.\nGAPS: none";
async function ask(org, hash, text, extra = {}) {
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "description", passages: [{ source: "s.pdf", hash, text }], fresh: true, useWebsite: false, ...extra } });
  const user = seen.slice(n0).map((x) => (x.messages || []).filter((m) => m.role === "user").map((m) => m.content).join("\n")).join("\n");
  return { r, calls: seen.length - n0, user };
}
await t("T-AS-01 G2 without an attested sentence no source text reaches a model", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  const a = await ask(org, hash, TEXT);
  assert.equal(a.calls, 0, JSON.stringify(a.r.j));
  assert.equal(a.r.status, 409); assert.equal(a.r.j.error, "no_attested_sentences");
});
await t("T-AS-02 R-03 one attested sentence reaches the model, nothing else of the passage; the answer is one pending claim with its basis", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  let r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_OTHER } });
  assert.equal(r.status, 409, "another organisation's sentence cannot be attested " + JSON.stringify(r.j));
  r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP + " " + S_YEAR } });
  assert.equal(r.status, 400, "one sentence per request");
  const a = await ask(org, hash, TEXT);
  assert.equal(a.calls, 1, JSON.stringify(a.r.j));
  assert.ok(a.user.includes("8 zaposlenih"), a.user);
  assert.ok(!a.user.includes("osnovano 2014"), "an unattested sentence of our own is not sent");
  assert.ok(!a.user.includes("Plavi Talas"), "another organisation's sentence is not sent");
  assert.ok(a.r.j.claim && a.r.j.claim.status === "pending", JSON.stringify(a.r.j));
  assert.equal((await get(org)).profile.description, undefined, "nothing written by the assistant");
  const row = db.prepare("SELECT basis, gp, apv FROM assistant_claims WHERE id = ?").get(a.r.j.claim.id);
  assert.equal(JSON.parse(row.basis).length, 1); assert.equal(row.gp, GATE_POLICY); assert.equal(row.apv, APV);
  // confirm the answer: one claim
  const cur = await get(org);
  r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "assistant", originId: a.r.j.claim.id, field: "description", valueHash: a.r.j.claim.valueHash, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const p = (await get(org)).profile;
  assert.equal(p._meta.description.trust, "member_confirmed"); assert.equal(p._meta.description.source, "assistant");
  assert.equal(db.prepare("SELECT status FROM assistant_claims WHERE id = ?").get(a.r.j.claim.id).status, "confirmed");
});
await t("T-AS-03 A-09 an answer whose basis is withdrawn or rebound is stale; R-04 withdrawal", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  const a = await ask(org, hash, TEXT);
  assert.ok(a.r.j.claim, JSON.stringify(a.r.j));
  const w = await call("DELETE", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  assert.equal(w.status, 200); assert.equal(w.j.state, "withdrawn");
  const cur = await get(org);
  const r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "assistant", originId: a.r.j.claim.id, field: "description", valueHash: a.r.j.claim.valueHash, baseVersion: cur.version } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "stale_claim");
  const b = await ask(org, hash, TEXT);
  assert.equal(b.calls, 0, "a withdrawn sentence is no longer sent");
});
await t("T-AS-04 an identity change voids attestations (no re-binding)", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  const cur = await get(org);
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { registrationNumber: "28123457" }, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const a = await ask(org, hash, TEXT);
  assert.equal(a.calls, 0, JSON.stringify(a.r.j));
});
await t("T-AS-05 R-08 dismiss one assistant answer", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  const a = await ask(org, hash, TEXT);
  let r = await call("POST", `/api/orgs/${org}/assistant-claims/${a.r.j.claim.id}/dismiss`, { cookie: owner, body: {} });
  assert.equal(r.status, 200); assert.equal(r.j.state, "dismissed");
  const cur = await get(org);
  r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "assistant", originId: a.r.j.claim.id, field: "description", valueHash: a.r.j.claim.valueHash, baseVersion: cur.version } });
  assert.equal(r.j.error, "not_pending");
});

await t("T-AS-06 R-D6 a sentence of an undecided reading cannot be attested", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  const r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "decision_required");
  assert.equal(tableCount("sentence_attestations", "org_id = ?", org), 0);
});
await t("T-PF-08 IA-01 the proposal facts pre-fill uses admitted values only", async () => {
  const { suggestFacts } = await import("../site/org/templates.js");
  const r = suggestFacts({ tpl: { key: "KA220", programme: "erasmus" }, call: null, idea: {}, rules: null,
    profile: { name: "X", employees: 5, expertise: "CANARY-LEGACY-EXPERTISE", previousProjects: "CANARY-LEGACY-PROJECTS", _meta: { employees: { trust: "member_declared" }, expertise: { source: "web", verified: true }, previousProjects: { source: "document" } } } });
  assert.equal(r.values.team, "Staff: 5");
  assert.ok(!JSON.stringify(r.values).includes("CANARY-LEGACY"), JSON.stringify(r.values));
});

await t("T-PF-09 review F-02 every organisation write needs the page version (claims, projects, proposals, assistant)", async () => {
  const org = await newOrg();
  for (const [m, path] of [["POST", `/api/orgs/${org}/claims/confirm`], ["POST", `/api/orgs/${org}/projects`], ["POST", `/api/orgs/${org}/assistant`], ["POST", `/api/orgs/${org}/ideas`], ["PATCH", `/api/orgs/${org}/ideas/aaaaaaaaaaaaaaaaaaaaaaaa/proposal`]]) {
    const r = await call(m, path, { cookie: owner, client: null, body: {} });
    assert.equal(r.j.error, "client_outdated", m + " " + path);
  }
});
await t("T-PF-10 review F-05 a legacy value is cleared only with replace", async () => {
  const org = await newOrg();
  writeLegacy(org, { city: "Niš" }, { city: { source: "document" } });
  const cur = await get(org);
  let r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: {}, clear: ["city"], baseVersion: cur.version } });
  assert.equal(r.status, 409); assert.equal(r.j.error, "legacy_field_locked");
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: {}, clear: ["city"], replace: ["city"], baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await get(org)).profile.city, undefined);
});
await t("T-MG-04 X5 a draft without the current stamp is not written further (stale_artifact)", async () => {
  const org = await newOrg();
  const { writeSection } = await import("../src/org/proposal.js");
  db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at, proposal) VALUES ('bbbbbbbbbbbbbbbbbbbbbbbb', ?, 'b', 'X', 1, 'saved', ?, '{}', 'en', 1, 'X', 'u', 1, 1, ?)")
    .run(org, JSON.stringify({ title: "t", gp: GATE_POLICY }), JSON.stringify({ v: 2, template: "KA220", lang: "en", facts: { lang: "en" }, plan: {}, sections: {} }));
  const n0 = seen.length;
  await assert.rejects(() => writeSection({ env, db: env.DB, org: { id: org }, user: { id: "u" }, profile: {}, ideaId: "bbbbbbbbbbbbbbbbbbbbbbbb", body: { key: "x" }, now: NOW, fetchImpl, waitUntil: (x) => x, url: BASE + "/api" }),
    (e) => e.code === "stale_artifact");
  assert.equal(seen.length, n0, "no model call");
});
await t("T-ID-01 IA-05 the identity revision never falls below the organisation's high-water mark", async () => {
  const org = await newOrg();
  db.prepare("UPDATE organizations SET identity_rev = 40 WHERE id = ?").run(org);
  const cur = await get(org);
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { legalName: "Udruženje Zeleni Most Kraljevo" }, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const p = (await get(org)).profile;
  assert.ok(p._identityRev >= 41, "identity revision " + p._identityRev);
  assert.ok(db.prepare("SELECT identity_rev FROM organizations WHERE id = ?").get(org).identity_rev >= 41);
});

// ------------------------------------------------------------------------------------- SA1, deletion and retention
await t("T-SA-01 R-05 R-06 SA1 changes no status and admits nothing", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  let r = await call("POST", `/api/orgs/${org}/sources/attest`, { cookie: owner, body: { kind: "document", ref: hash } });
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.level, "SA1");
  assert.equal((await claimOf(org, run, "employees")).state, "decision_required", "SA1 is not a decision");
  const a = await ask(org, hash, TEXT);
  assert.equal(a.calls, 0);
  r = await call("DELETE", `/api/orgs/${org}/sources/attest`, { cookie: owner, body: { kind: "document", ref: hash } });
  assert.equal(r.j.state, "withdrawn");
});
await t("T-DEL-01 deleting a reading deletes its attestations; deleting the organisation deletes every Remediation 12 row", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
  await confirmClaim(org, run, "employees");
  assert.equal(tableCount("sentence_attestations", "org_id = ?", org), 1);
  let r = await call("DELETE", `/api/orgs/${org}/extractions/${run}`, { cookie: owner });
  assert.equal(r.status, 200);
  assert.equal(tableCount("sentence_attestations", "org_id = ?", org), 0);
  assert.equal(tableCount("claim_confirmations", "org_id = ?", org), 1, "claim records stay with the organisation");
  r = await call("DELETE", `/api/orgs/${org}`, { cookie: owner });
  assert.equal(r.status, 200);
  for (const tb of ["claim_confirmations", "assistant_claims", "sentence_attestations", "source_attestations", "quota_requests"]) assert.equal(tableCount(tb, "org_id = ?", org), 0, tb);
});

console.log(`\n${pass} passed`);
