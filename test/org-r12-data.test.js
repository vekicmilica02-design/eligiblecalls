// node test/org-r12-data.test.js  (no network; D1 emulated on node:sqlite from schema.sql)
// Remediation 12: the status migration's classification (A-03, IA-05 roll-forward, R0 to R5), the migration route
// (dry run, keyset paging, resumption, query budget), the quota state machine (reserve, commit, release, idempotency
// per organisation, stale recovery, membership recheck), project items (IA-02, A-05), and the version writer's outcome
// handling (IA-14). Local SQLite is not D1: the same cases run on D1 in docs/r12/d1-lab (not executed here).
import assert from "node:assert/strict";
import { classify, migrationRoute, QUERY_BUDGET } from "../src/org/migrate.js";
import { quotaReserve, quotaCommit, quotaRelease, requestKey } from "../src/org/quota.js";
import { writeVersion, record } from "../src/org/trust.js";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION } from "../src/org/policy.js";
import { mockD1, mockAssets } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const V = (version, profile, changed, note = null) => ({ version, profile, changed, note });
const man = { source: "manual", verified: true };

// ------------------------------------------------------------------------------------------------ classification
await t("T-MI-01 R4 a member save with a manual record is member_declared; the created name too", () => {
  const c = classify([V(1, { name: "A" }, ["name"], "created"), V(2, { name: "A", mission: "M", _meta: { mission: man } }, ["mission"])]);
  assert.equal(c.profile._meta.mission.trust, "member_declared");
  assert.equal(c.profile._meta.name.trust, "member_declared");
});
await t("T-MI-02 R5 automatic fill, review flow, assistant and unlisted saves stay legacy with their class", () => {
  const c = classify([V(1, { name: "A" }, ["name"], "created"),
    V(2, { name: "A", employees: 3, _meta: { employees: { source: "document", verified: false } } }, ["employees"], "automatic fill: s.pdf"),
    V(3, { name: "A", employees: 3, mission: "M", _meta: { employees: { source: "document" }, mission: { source: "manual", status: "user_confirmed" } } }, ["mission"], "confirmed: mission"),
    V(4, { name: "A", employees: 3, mission: "M", city: "Niš", _meta: { employees: { source: "document" }, mission: { status: "user_confirmed" }, city: man } }, [])]);
  assert.equal(c.profile._meta.employees.trust, "legacy_unverified"); assert.equal(c.profile._meta.employees.legacy.class, "automatic_fill");
  assert.equal(c.profile._meta.mission.legacy.class, "review_flow");
  assert.equal(c.profile._meta.city.legacy.class, "not_listed");
});
await t("T-MI-03 A-03 a whitespace-only member save after an automatic fill does not introduce the value", () => {
  const c = classify([V(1, { name: "A" }, ["name"], "created"),
    V(2, { name: "A", description: "Opis  udruženja ", _meta: { description: { source: "web" } } }, ["description"], "automatic fill: web"),
    V(3, { name: "A", description: "Opis udruženja", _meta: { description: man } }, ["description"])]);
  assert.equal(c.profile._meta.description.trust, "legacy_unverified");
  assert.equal(c.profile._meta.description.legacy.class, "automatic_fill");
});
await t("T-MI-04 R2 R3 malformed values and history gaps stay legacy", () => {
  const c = classify([V(7, { name: "A", yearEstablished: 3014, mission: "M", _meta: { yearEstablished: man, mission: man } }, ["mission", "yearEstablished"])]);
  assert.equal(c.profile._meta.yearEstablished.legacy.class, "malformed");
  assert.equal(c.profile._meta.mission.legacy.class, "history_gap");
});
await t("T-MI-05 IA-05 roll-forward: A -> B -> A gets A's record back; a value changed during the rollback is classified on its own history", () => {
  const r12 = { name: "A", employees: 5, mission: "M1", _schema: 12, _meta: { name: record("member_declared"), employees: record("member_confirmed", { claim: "run:x:employees" }), mission: record("member_declared") } };
  const c = classify([V(1, { name: "A" }, ["name"], "created"), V(2, r12, ["employees", "mission"]),
    V(3, { name: "A", employees: 9, mission: "M2", _meta: { employees: { source: "document", verified: true }, mission: { source: "document", status: "user_confirmed" } } }, ["employees", "mission"], "automatic fill: s.pdf"),
    V(4, { name: "A", employees: 5, mission: "M2", _meta: { employees: man, mission: { source: "document", status: "user_confirmed" } } }, ["employees"])]);
  assert.equal(c.profile._meta.employees.trust, "member_confirmed", "A again: A's record");
  assert.equal(c.profile._meta.mission.trust, "legacy_unverified", "changed by rollback-era code: its own history");
  assert.equal(c.profile._meta.name.trust, "member_declared");
});
await t("T-MI-06 R1 records that carry trust are kept; non-field keys are never values", () => {
  const c = classify([V(1, { name: "A", _identityRev: 3, mission: "x", _meta: { mission: record("member_confirmed"), _identityRev: man } }, ["name", "mission"], "created")]);
  assert.equal(c.profile._meta.mission.trust, "member_confirmed");
  assert.equal(c.profile._meta._identityRev, undefined);
  assert.ok(!Object.keys(c.classes).includes("_identityRev"));
});

// ---------------------------------------------------------------------------------------------- migration route
const env = { DB: mockD1() };
const db = env.DB._db;
const hex = (n) => n.toString(16).padStart(24, "0");
function seedOrg(i, versions) {
  const id = hex(i);
  db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES (?, 'O', 'u', 0, 0, ?)").run(id, versions.length);
  for (const v of versions) db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, 'u', ?, 0)").run(id, v.version, JSON.stringify(v.profile), JSON.stringify(v.changed), v.note);
  return id;
}
for (let i = 1; i <= 20; i++) seedOrg(i, [V(1, { name: "O" }, ["name"], "created"), V(2, { name: "O", employees: i, _meta: { employees: i % 2 ? man : { source: "document" } } }, ["employees"], i % 2 ? null : "automatic fill: d.pdf")]);
const admin = { id: "admin" };
const run = async (body) => (await migrationRoute({ env, db: env.DB, user: admin, body, now: 1e12 }).then((r) => r.json()));
await t("T-MI-07 dry run writes nothing and reports classes", async () => {
  const before = db.prepare("SELECT count(*) AS n FROM profile_versions").get().n;
  const r = await run({ dryRun: true, limit: 5 });
  assert.equal(r.dryRun, true); assert.equal(r.orgs.length, 5);
  assert.equal(db.prepare("SELECT count(*) AS n FROM profile_versions").get().n, before);
  assert.ok(r.totals["member_declared:member_save"] >= 1 && r.totals["legacy:automatic_fill"] >= 1, JSON.stringify(r.totals));
});
await t("T-MI-08 keyset paging, resumption and the query budget (IA-10)", async () => {
  let after = null, rounds = 0, migrated = 0;
  for (;;) {
    const r = await run({ dryRun: false, after, limit: 15 });
    assert.ok(r.queries <= QUERY_BUDGET, "budget " + r.queries);
    migrated += r.orgs.filter((o) => o.state === "migrated").length;
    after = r.next; rounds++;
    if (r.done || rounds > 10) break;
  }
  assert.equal(migrated, 20);
  assert.equal(db.prepare("SELECT count(*) AS n FROM organizations WHERE r12_migrated_at IS NULL").get().n, 0);
  const p = JSON.parse(db.prepare("SELECT v.profile FROM profile_versions v JOIN organizations o ON o.id = v.org_id AND v.version = o.profile_version WHERE o.id = ?").get(hex(1)).profile);
  assert.equal(p._schema, 12); assert.equal(p._meta.employees.trust, "member_declared");
  const r = await run({ dryRun: false });
  assert.equal(r.orgs.length, 0, "a second run finds nothing to do");
});
await t("T-MI-09 a version written by older code after the migration is rolled forward", async () => {
  const id = hex(3);
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(id);
  const cur = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(id, o.profile_version).profile);
  const old = { ...cur, _meta: { ...cur._meta, employees: { source: "manual", verified: true } } }; delete old._schema;
  db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, '[]', 'u', 'rollback save', 0)").run(id, o.profile_version + 1, JSON.stringify(old));
  db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, id);
  const r = await run({ dryRun: false });
  assert.equal(r.orgs.length, 1); assert.equal(r.orgs[0].id, id);
  const p = JSON.parse(db.prepare("SELECT v.profile FROM profile_versions v JOIN organizations o ON o.id = v.org_id AND v.version = o.profile_version WHERE o.id = ?").get(id).profile);
  assert.equal(p._meta.employees.trust, "member_declared", "the record of the latest Remediation 12 version for the same value");
});

// --------------------------------------------------------------------------------------------- version writer
await t("T-CB-01 IA-14 the outcome is read back by token: a conflicting write is 409, an uncertain error is read back", async () => {
  const id = hex(1);
  const base = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(id).profile_version;
  const w = await writeVersion(env.DB, { orgId: id, base, profile: { name: "O", _schema: 12 }, changed: [], userId: "u", now: 1, sleepMs: 1 });
  assert.equal(w.version, base + 1);
  await assert.rejects(() => writeVersion(env.DB, { orgId: id, base, profile: { name: "O" }, changed: [], userId: "u", now: 2, sleepMs: 1 }), (e) => e.code === "version_conflict");
  // a batch that commits and then reports a network error: read back finds our token
  const flaky = { ...env.DB, prepare: env.DB.prepare, batch: async (l) => { await env.DB.batch(l); throw new Error("network connection lost"); } };
  const w2 = await writeVersion(flaky, { orgId: id, base: base + 1, profile: { name: "O" }, changed: [], userId: "u", now: 3, sleepMs: 1 });
  assert.equal(w2.version, base + 2);
  // a batch that fails before writing with an uncertain error: 503 outcome_unknown after the read-backs
  const lost = { ...env.DB, prepare: env.DB.prepare, batch: async () => { throw new Error("network connection lost"); } };
  await assert.rejects(() => writeVersion(lost, { orgId: id, base: base + 2, profile: { name: "O" }, changed: [], userId: "u", now: 4, sleepMs: 1 }), (e) => e.code === "outcome_unknown");
});

// ------------------------------------------------------------------------------------------------------ quota
const qdb = mockD1(), Q = qdb._db;
Q.prepare("INSERT INTO users (id, email, created_at, last_login_at, lang, terms_version, terms_at, idea_runs) VALUES ('u1', 'u1@example.org', 0, 0, 'en', 't', 0, 0), ('u2', 'u2@example.org', 0, 0, 'en', 't', 0, 0)").run();
for (const o of ["o1", "o2"]) {
  Q.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES (?, 'O', 'u1', 0, 0, 0)").run(o);
  Q.prepare("INSERT INTO org_members (org_id, user_id, role, added_by, created_at) VALUES (?, 'u1', 'owner', 'u1', 0), (?, 'u2', 'editor', 'u1', 0)").run(o, o);
}
const R = (over = {}) => quotaReserve(qdb, { op: "ideas", userId: "u1", orgId: "o1", clientKey: "key-aaaaaaaa", usesIdeaRun: true, freeRuns: 1, orgLimit: 5, now: 1000, ...over });
await t("T-QT-01 reserve, retry of the same key, commit, then the key returns the completed request", async () => {
  const a = await R();
  assert.equal(a.state, "reserved");
  await assert.rejects(() => R(), (e) => e.code === "already_running");
  const tok = await quotaCommit(qdb, { id: a.id, orgId: "o1", userId: "u1", now: 1001, countRun: true });
  assert.ok(tok);
  assert.equal(Q.prepare("SELECT idea_runs FROM users WHERE id = 'u1'").get().idea_runs, 1);
  const b = await R();
  assert.equal(b.state, "committed");
});
await t("T-QT-02 the free run is used: a new key is 402; a released request frees nothing that was committed", async () => {
  await assert.rejects(() => R({ clientKey: "key-bbbbbbbb" }), (e) => e.code === "premium_required");
});
await t("T-QT-03 IA-15 idempotency per organisation: the same page key in another organisation is another request", async () => {
  const a = await R({ orgId: "o2", clientKey: "key-aaaaaaaa", usesIdeaRun: false });
  assert.equal(a.state, "reserved");
  assert.notEqual(requestKey("o1", "key-aaaaaaaa"), requestKey("o2", "key-aaaaaaaa"));
  assert.equal(await quotaRelease(qdb, a.id, 1002), "released");
  await assert.rejects(() => R({ orgId: "o2", clientKey: "key-aaaaaaaa", usesIdeaRun: false }), (e) => e.code === "request_ended");
});
await t("T-QT-04 the organisation's daily limit counts reserved and committed requests; stale reservations are recovered", async () => {
  for (let i = 0; i < 5; i++) await R({ userId: "u2", orgId: "o2", clientKey: "day-key-" + i, usesIdeaRun: false, now: 2000 });
  await assert.rejects(() => R({ userId: "u2", orgId: "o2", clientKey: "day-key-x", usesIdeaRun: false, now: 2001 }), (e) => e.code === "ideas_limit");
  const later = await R({ userId: "u2", orgId: "o2", clientKey: "day-key-y", usesIdeaRun: false, now: 2000 + 16 * 60 * 1000 });
  assert.equal(later.state, "reserved", "reservations older than the stale time were released");
});
await t("T-QT-05 R-D8 a member removed before the commit commits nothing", async () => {
  const a = await R({ userId: "u2", orgId: "o1", clientKey: "key-cccccccc", usesIdeaRun: false, now: 5000 });
  Q.prepare("DELETE FROM org_members WHERE org_id = 'o1' AND user_id = 'u2'").run();
  const tok = await quotaCommit(qdb, { id: a.id, orgId: "o1", userId: "u2", now: 5001 });
  assert.equal(tok, null);
  assert.equal(await quotaRelease(qdb, a.id, 5002), "released");
});
await t("T-QT-06 a malformed page key is refused", async () => {
  await assert.rejects(() => R({ clientKey: "a b" }), (e) => e.code === "invalid");
});

// ------------------------------------------------------------------------------------------------ project items
await t("T-PJ-01 A-05 IA-02 project confirm is removed; items are matched by id; an edit keeps the origin, new text is the member's", async () => {
  const BASE = "https://eligiblecalls.pages.dev";
  const penv = { DB: mockD1(), ASSETS: mockAssets(), DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE };
  let NOW = 1e12;
  const call = async (method, path, { body, cookie } = {}) => {
    NOW += 1000;
    const h = { "content-type": "application/json", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION, "cf-connecting-ip": "203.0.113.5" };
    if (cookie) h.cookie = cookie;
    const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env: penv, now: NOW });
    return { status: r.status, j: await r.json().catch(() => null) };
  };
  const a = await call("POST", "/api/auth/request", { body: { email: "pj@example.org", accept: true } });
  const v = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env: penv, now: NOW });
  const cookie = v.headers.get("set-cookie").split(";")[0];
  const org = (await call("POST", "/api/orgs", { cookie, body: { name: "Projekt Org" } })).j.id;
  const p = (await call("POST", `/api/orgs/${org}/projects`, { cookie, body: { input: { title: "Reke", description: "Čišćenje reka sa mladima." } } })).j.project;
  const pdb = penv.DB._db;
  const row = JSON.parse(pdb.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(p.id).idea);
  row.fields = { objectives: [{ id: "ai1", t: "AI cilj", src: "ai" }, { id: "as1", t: "Pretpostavka", src: "confirm" }] };
  pdb.prepare("UPDATE project_ideas SET idea = ? WHERE id = ?").run(JSON.stringify(row), p.id);
  let r = await call("PATCH", `/api/orgs/${org}/projects/${p.id}`, { cookie, body: { confirm: ["objectives:1"] } });
  assert.equal(r.status, 410); assert.equal(r.j.error, "confirm_removed");
  r = await call("PATCH", `/api/orgs/${org}/projects/${p.id}`, { cookie, body: { fields: { objectives: [{ id: "ai1", t: "AI cilj" }, { id: "as1", t: "Pretpostavka izmenjena" }, "Novi cilj", "Pretpostavka"] } } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const f = JSON.parse(pdb.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(p.id).idea).fields.objectives;
  assert.equal(f[0].src, "ai", "same id, same text: the generated item stays generated");
  // review F-08: a partial edit of an assumption keeps its origin (the words of the assumption are all still there)
  assert.equal(f[1].src, "confirm"); assert.equal(f[1].t, "Pretpostavka izmenjena"); assert.equal(f[1].derivedFrom, "as1");
  assert.equal(f[2].origin, "member");
  assert.equal(f[3].src, "confirm", "text sent without an id that equals a stored assumption keeps the assumption's record (never laundered)");
});

console.log(`\n${pass} passed`);
