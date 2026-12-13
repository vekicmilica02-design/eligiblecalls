// node test/org-confirmation.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model)
// Confirmation of profile values: only POST /api/orgs/:id/profile/confirm confirms an unchanged value. A profile save
// (PUT) never reads the client's record for an unchanged value, so an old page, a stale copy of the profile or a forged
// record cannot confirm a value or replace a newer stored record. Synthetic organisations and data only.
// Remediation 12 conversion (docs/r12/test-changes.md section 3): the bulk route POST .../profile/confirm is removed
// (410); a member confirms one legacy value per request (POST .../profile/legacy-confirm with the value's hash). The
// fixture's two automatic-fill values are written as the removed automatic fill wrote them (test/r12/legacy-compat.mjs
// legacyFill): Remediation 12 has no automatic fill. Every assertion keeps its intent; changed expectations are marked.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { untrustedFields, statusOf } from "../site/org/schema.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-04T10:00:00Z");
let script = () => "{}";
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "500",
  AI: { run: async (model, input) => sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 40 } }]) },
};
async function call(method, path, { body, cookie, csrf = true } = {}) {
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.78" };
  if (csrf) h["x-requested-with"] = "eligiblecalls";
  h["x-ec-client"] = CLIENT_VERSION;   // Remediation 12 (IA-09): the current page version
  if (cookie) h.cookie = cookie;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, now: NOW, fetchImpl: fetch });
  const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; }
  return { status: r.status, j };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const r = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env, now: NOW, fetchImpl: fetch });
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await signIn("confirm-owner@example.org");
const editor = await signIn("confirm-editor@example.org");
const viewer = await signIn("confirm-viewer@example.org");
const stranger = await signIn("confirm-stranger@example.org");
const idOf = (email) => env.DB._db.prepare("SELECT id FROM users WHERE email = ?").get(email).id;
const get = async (org, cookie = owner) => (await call("GET", `/api/orgs/${org}`, { cookie })).j;
const put = (org, profile, baseVersion, cookie = owner, extra = {}) => call("PUT", `/api/orgs/${org}/profile`, { cookie, body: { profile, ...(baseVersion === undefined ? {} : { baseVersion }), ...extra } });
const tick = () => { NOW += 60000; };
const compat = legacyCompat({ env, call, cookie: owner, now: () => NOW });
// One request per legacy value (the removed route took a list): confirmed lists the fields the server confirmed.
async function confirmFields(org, fields, baseVersion, cookie = owner, csrf = true) {
  const view = await call("GET", `/api/orgs/${org}/claims`, { cookie: owner });
  const confirmed = []; let last = null, v = baseVersion;
  for (const f of fields) {
    const l = ((view.j && view.j.legacy) || []).find((x) => x.field === f);
    const body = { field: f, valueHash: l ? l.hash : "0".repeat(64), ...(v === undefined ? {} : { baseVersion: v }) };
    last = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie, body, csrf });
    if (last.status === 200) { confirmed.push(f); v = last.j.version; }
    else if (fields.length === 1) return last;
  }
  return { status: 200, j: { confirmed, version: v } };
}

// An organisation whose statute filled two values through the real extraction and apply routes (identity matched):
// employees and targetGroups are stored unverified, with their source and quote. City and type are typed by the owner.
// Remediation 7 (A6-1): the title is renamed with the organisation too (genitive "Udruženja …"), so the statute's title
// and its "Naziv:" field name the same organisation; before, the title kept "Udruženja Proba" for other names, and only the
// opening-position rule made those statutes match.
// Remediation 9 (A7-4): the last sentence used to read "Ciljne grupe su mladi i nastavnici.", a follow-on sentence with no
// subject of its own, which the earlier attribution made the organisation's. It now has no positive evidence, so the
// fixture states the target groups as a field entry of the statute's own block; what the tests check is unchanged.
const STATUTE = "Statut Udruženja Proba. Naziv: Udruženje Proba. Sedište: Kraljevo. Udruženje ima 7 zaposlenih. Ciljne grupe: mladi i nastavnici.";
async function fixture(name = "Udruženje Proba") {
  const org = (await call("POST", "/api/orgs", { cookie: owner, body: { name } })).j.id;
  for (const [email, role] of [["confirm-editor@example.org", "editor"], ["confirm-viewer@example.org", "viewer"]]) await call("POST", `/api/orgs/${org}/members`, { cookie: owner, body: { email, role } });
  let cur = await get(org);
  let r = await put(org, { ...cur.profile, legalName: name, orgType: "ngo", country: "RS", city: "Kraljevo" }, cur.version);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  // Remediation 12: the values the statute's automatic fill wrote (the removed route), with their source and quote
  tick();
  compat.legacyFill(org, { employees: 7, targetGroups: ["youth", "teachers"] }, { sourceName: "Statut Proba.pdf",
    extraMeta: { employees: { evidence: "Udruženje ima 7 zaposlenih.", confidence: "high" }, targetGroups: { evidence: "Ciljne grupe: mladi i nastavnici.", confidence: "high" } } });
  cur = await get(org);
  assert.equal(statusOf(cur.profile, "employees"), "unverified"); assert.equal(statusOf(cur.profile, "targetGroups"), "unverified");
  assert.equal(statusOf(cur.profile, "city"), "user_confirmed");
  return { org, cur };
}
const LEGACY = { source: "manual", verified: true, at: "2026-11-14T10:02:00.000Z" };   // what the old production form writes
const valuesOnly = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith("_")));

await t("A. an old client sends {source: manual, verified: true} for an unchanged unverified automatic-fill value: it stays unverified", async () => {
  const { org, cur } = await fixture("Udruženje Proba A");
  tick();
  // The old production form: every record sent back, and the legacy stamp on the list (as the ordering defect did).
  const r = await put(org, { ...cur.profile, city: "Niš", targetGroups: ["teachers", "youth"], _meta: { ...cur.profile._meta, city: LEGACY, targetGroups: LEGACY } }, cur.version);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const p = (await get(org)).profile;
  assert.equal(statusOf(p, "targetGroups"), "unverified", "reordered list = unchanged value: not confirmed");
  assert.deepEqual(p._meta.targetGroups, cur.profile._meta.targetGroups, "stored record kept exactly");
  assert.equal(statusOf(p, "city"), "user_confirmed", "the changed city is the member's own entry");
  assert.equal(p._meta.city.confirmedBy, idOf("confirm-owner@example.org"));
});

await t("B. an old client sends a legacy manual/verified record for a value the server holds as unverified: the server keeps its record", async () => {
  const { org, cur } = await fixture("Udruženje Proba B");
  tick();
  for (const sent of [LEGACY, { source: "document", verified: true }, { verified: true }, { source: "manual", verified: true, status: "user_confirmed", confirmedBy: "someone", confirmedAt: "2026-01-01T00:00:00.000Z" }]) {
    const before = await get(org);
    const r = await put(org, { ...before.profile, _meta: { ...before.profile._meta, employees: sent } }, before.version);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const after = await get(org);
    assert.deepEqual(after.profile._meta.employees, cur.profile._meta.employees, "stored record unchanged for " + JSON.stringify(sent));
    assert.deepEqual(r.j.changed, [], "no value changed");
    // Remediation 12 (changed expectation): the first save on a version written before Remediation 12 writes its
    // roll-forward (the _schema 12 marker, src/org/trust.js); a save that changes nothing writes no version after that
    assert.equal(after.version, before.version + (before.profile._schema === 12 ? 0 : 1), "nothing changed, no new version");
  }
});

await t("C. a current client saves an unrelated field while the server holds newer provenance: the newer record survives", async () => {
  const { org } = await fixture("Udruženje Proba C");
  const drawn = await get(org);                        // the page draws the profile (employees unverified)
  tick();
  const c = await confirmFields(org, ["employees"], drawn.version, editor);
  assert.equal(c.status, 200, JSON.stringify(c.j));
  const newer = await get(org);
  assert.equal(statusOf(newer.profile, "employees"), "user_confirmed");
  tick();
  // The client rebuilt its save on the newer version (as the form does after a version conflict) but still holds the
  // old record for employees.
  const r = await put(org, { ...newer.profile, city: "Čačak", _meta: { ...drawn.profile._meta, city: { source: "manual", status: "user_confirmed" } } }, newer.version);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const p = (await get(org)).profile;
  assert.deepEqual(p._meta.employees, newer.profile._meta.employees, "the confirmation stored by the server is kept");
  assert.equal(p.city, "Čačak");
});

await t("D. a member explicitly confirms one unverified field: only that field becomes user_confirmed, with the member and the time", async () => {
  const { org, cur } = await fixture("Udruženje Proba D");
  tick();
  const r = await confirmFields(org, ["employees"], cur.version, editor);
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.deepEqual(r.j.confirmed, ["employees"]);
  const after = await get(org);
  assert.equal(after.version, cur.version + 1);
  const m = after.profile._meta.employees;
  assert.equal(m.status, "user_confirmed"); assert.equal(m.confirmedBy, idOf("confirm-editor@example.org")); assert.equal(m.confirmedAt, new Date(NOW).toISOString());
  // Remediation 12 (changed expectation): the member's confirmation is member_declared with the legacy class and the
  // source kept; the automatic fill's quote is not carried into the member's record
  assert.equal(m.trust, "member_declared"); assert.equal(m.source, "document"); assert.equal(m.sourceName, cur.profile._meta.employees.sourceName, "source kept");
  assert.deepEqual(after.profile._meta.targetGroups, cur.profile._meta.targetGroups, "the other unverified field is untouched");
  assert.deepEqual(valuesOnly(after.profile), valuesOnly(cur.profile), "no value changed");
  const v = (await call("GET", `/api/orgs/${org}/versions`, { cookie: owner })).j.versions[0];
  assert.match(String(v.note), /employees/, JSON.stringify(v)); assert.equal(v.by, "confirm-editor@example.org");   // Remediation 12 (changed expectation): the note names the confirmed field in its own wording
});

await t("E. a forged status or verified:true in a profile save does not confirm (only the confirmation action does)", async () => {
  const { org, cur } = await fixture("Udruženje Proba E");
  const forged = [
    { ...cur.profile._meta.employees, status: "user_confirmed" },
    { ...cur.profile._meta.employees, verified: true },
    { source: "manual", status: "user_confirmed", confirmedBy: idOf("confirm-owner@example.org"), confirmedAt: new Date(NOW).toISOString() },
    { source: "web", status: "independently_verified", verifiedBy: "registry" },
  ];
  for (const rec of forged) {
    tick();
    const before = await get(org);
    const r = await put(org, { ...before.profile, _meta: { ...before.profile._meta, employees: rec, targetGroups: rec } }, before.version);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const p = (await get(org)).profile;
    assert.equal(statusOf(p, "employees"), "unverified", JSON.stringify(rec)); assert.equal(statusOf(p, "targetGroups"), "unverified");
    assert.deepEqual(p._meta.employees, cur.profile._meta.employees);
  }
  assert.deepEqual(untrustedFields((await get(org)).profile).sort(), ["employees", "targetGroups"]);
});

await t("F. the confirmation action is refused without edit rights, without a session, without the site header, and without the version shown", async () => {
  const { org, cur } = await fixture("Udruženje Proba F");
  const hash = (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.legacy.find((x) => x.field === "employees").hash;
  const body = { field: "employees", valueHash: hash, baseVersion: cur.version };
  const lc = (b, opt = {}) => call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { body: b, ...opt });
  assert.equal((await lc(body, { cookie: viewer })).status, 403, "viewer");
  assert.equal((await lc(body, { cookie: stranger })).status, 404, "not a member");
  assert.equal((await lc(body)).status, 401, "no session");
  assert.equal((await lc(body, { cookie: editor, csrf: false })).status, 403, "no site header");
  assert.equal((await lc({ field: "employees", valueHash: hash }, { cookie: editor })).status, 400, "no version: the member must have been shown a version");
  assert.equal((await lc({ ...body, baseVersion: cur.version - 1 }, { cookie: editor })).j.error, "version_conflict", "an older version");
  // Remediation 12 (changed expectation): an unknown field is 404 no_claim (there is no such claim), not 400
  assert.equal((await lc({ ...body, field: "nonsense" }, { cookie: editor })).status, 404, "unknown field");
  assert.equal((await call("POST", `/api/orgs/${org}/profile/confirm`, { cookie: editor, body: { fields: ["employees"], baseVersion: cur.version } })).status, 410, "the bulk route is removed");
  const after = await get(org);
  assert.equal(after.version, cur.version); assert.equal(statusOf(after.profile, "employees"), "unverified");
});

await t("G. a stale baseVersion is refused and cannot restore old provenance; without baseVersion the stored records still win", async () => {
  const { org } = await fixture("Udruženje Proba G");
  const old = await get(org);
  tick();
  await confirmFields(org, ["employees"], old.version, editor);
  const confirmed = await get(org);
  tick();
  // An old tab: old version and old records (employees unverified in its copy).
  const r = await put(org, { ...old.profile, city: "Zrenjanin" }, old.version);
  assert.equal(r.status, 409); assert.equal(r.j.error, "version_conflict");
  assert.deepEqual(await get(org), confirmed, "nothing written");
  // A client that sends no baseVersion (allowed by the API): the old records it sends are ignored.
  const r2 = await put(org, { ...old.profile, city: "Zrenjanin" }, undefined);
  assert.equal(r2.status, 200, JSON.stringify(r2.j));
  const p = (await get(org)).profile;
  assert.deepEqual(p._meta.employees, confirmed.profile._meta.employees, "the confirmation is not undone by an old copy");
  assert.deepEqual(p._meta.targetGroups, confirmed.profile._meta.targetGroups);
});

await t("H. a genuine edit follows the policy: a new member entry, nothing inherited; an assistant answer stays unverified; a forged source on a changed value is ignored", async () => {
  const { org, cur } = await fixture("Udruženje Proba H");
  tick();
  await confirmFields(org, ["employees", "targetGroups"], cur.version, editor);
  let p = await get(org);
  assert.equal(p.profile._meta.employees.confirmedBy, idOf("confirm-editor@example.org"));
  tick();
  // The owner changes the number: a new record of the owner's, without the old quote or the editor's confirmation.
  let r = await put(org, { ...p.profile, employees: 9, _meta: { ...p.profile._meta, employees: { ...p.profile._meta.employees } } }, p.version);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  let m = (await get(org)).profile._meta.employees;
  assert.equal(m.source, "manual"); assert.equal(m.status, "user_confirmed"); assert.equal(m.confirmedBy, idOf("confirm-owner@example.org"));
  assert.equal(m.evidence, undefined); assert.equal(m.at, new Date(NOW).toISOString());
  tick();
  // An assistant answer replacing a confirmed value: unverified, not the earlier confirmation.
  p = await get(org);
  r = await put(org, { ...p.profile, targetGroups: ["youth", "teachers", "adults"], _meta: { ...p.profile._meta, targetGroups: { source: "assistant", status: "user_confirmed", sourceName: "statut.pdf", evidence: "x" } } }, p.version);
  m = (await get(org)).profile._meta.targetGroups;
  // Remediation 12 (changed expectation, as org-api "profile assistant"): a save cannot mark a value as the assistant's;
  // an assistant answer enters only as its own claim (src/org/memberactions.js). The saved value is the member's own
  // entry (member_declared), never the editor's earlier confirmation.
  assert.equal(m.source, "manual"); assert.equal(m.trust, "member_declared"); assert.equal(m.confirmedBy, idOf("confirm-owner@example.org"));
  assert.notEqual(m.confirmedBy, idOf("confirm-editor@example.org"));
  tick();
  // A changed value sent with a forged document record and quote: the member's own entry, no forged quote.
  p = await get(org);
  r = await put(org, { ...p.profile, city: "Sombor", _meta: { ...p.profile._meta, city: { source: "document", status: "independently_verified", evidence: "made up", sourceName: "fake.pdf" } } }, p.version);
  m = (await get(org)).profile._meta.city;
  assert.equal(m.source, "manual"); assert.equal(m.status, "user_confirmed"); assert.equal(m.evidence, undefined); assert.equal(m.sourceName, undefined);
});

await t("I. confirming one field leaves every other unverified field unverified", async () => {
  const { org, cur } = await fixture("Udruženje Proba I");
  assert.deepEqual(untrustedFields(cur.profile).sort(), ["employees", "targetGroups"]);
  tick();
  await confirmFields(org, ["targetGroups"], cur.version, owner);
  const p = (await get(org)).profile;
  assert.deepEqual(untrustedFields(p), ["employees"]);
  // Confirming a value that is already confirmed, or one without a record, changes nothing.
  const v = (await get(org)).version;
  const r = await confirmFields(org, ["targetGroups", "city", "name"], v, owner);
  assert.deepEqual(r.j.confirmed, []); assert.equal((await get(org)).version, v);
});

console.log(`\n${pass} passed`);
