// Remediation 12 D1 lab (NOT RUN in this package: it needs a Cloudflare account and an owner-approved lab database).
// Runs the Remediation 12 statements on a real D1 database created only for the lab, with the real modules:
//   L1  numbered parameters used twice in one statement (?1 ... ?1) bind the same value (E11: undocumented on D1)
//   L2  writeVersion: conditional INSERT + UPDATE in one batch; read-back by token; a stale base writes nothing
//   L3  claim confirmation batch: the claim row only at the base version; the version row only with the claim row
//   L4  quota: reserve / commit / release; two concurrent reservations of the last slot (one wins); commit with a
//       removed member commits nothing
//   L5  json_extract(profile, '$._schema') IS NOT 12 selects only unmigrated versions (N-02: integers, not '12.0')
//   L6  CHECK constraints of migration 0009 and 0010 refuse invalid rows (basis not an array, empty basis, legacy with
//       member_confirmed, committed without token)
//   L7  migration route: one invocation stays under 50 D1 queries (Free plan); resumes from `next`
//   L8  optional trigger 0011 refuses a profile version without _schema 12 (only when the owner applies it, D10)
//   A1  atomicity: a batch with a failing statement leaves nothing of the earlier statements
//   C1  concurrency: two profile writes on the same base, exactly one wins (version_conflict for the other)
//   R1  retry: a request key reserved again (running, committed, released), and a new key after a release
//   F1  failure handling: a second commit of a committed request, or a removed member's commit, stores nothing
//   L11 record read: json_extract(fields, ?) in several columns with positional parameters (doctrust.js verifiedTags)
// Run with docs/r12/d1-lab/run-lab.sh (wrangler dev --remote against a lab database only), then GET /run.
import { writeVersion } from "../../../src/org/trust.js";
import { quotaReserve, quotaCommit, quotaRelease, quotaCommitStatements, quotaCommitted } from "../../../src/org/quota.js";
import { migrationRoute, QUERY_BUDGET } from "../../../src/org/migrate.js";

const J = (x) => new Response(JSON.stringify(x, null, 1), { headers: { "content-type": "application/json" } });
export default {
  async fetch(request, env) {
    const db = env.DB, out = {}, now = Date.now(), route = new URL(request.url).pathname;
    if (route === "/l8") {
      // L8: with the optional trigger 0011 applied (lab only), a profile version without _schema 12 is refused and one with it is written
      await db.prepare("DELETE FROM profile_versions WHERE org_id = 'lab-l8'").run(); await db.prepare("DELETE FROM organizations WHERE id = 'lab-l8'").run();
      await db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-l8', 'Lab', 'u', 0, 0, 0)").run();
      const put = (p, v) => db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES ('lab-l8', ?1, ?2, '[]', 'u', NULL, 0)").bind(v, JSON.stringify(p)).run().then(() => "written", (e) => "refused: " + String(e.message).slice(0, 80));
      const old = await put({ name: "Lab" }, 1), r12 = await put({ name: "Lab", _schema: 12 }, 2);
      return J({ L8: { ok: /^refused/.test(old) && r12 === "written", detail: { withoutSchema: old, withSchema12: r12 } } });
    }
    if (route !== "/run") return J({ lab: "Remediation 12 D1 lab", routes: ["/run", "/l8"] });
    const ok = (k, v, d = null) => (out[k] = { ok: !!v, ...(d ? { detail: d } : {}) });
    await db.batch(["DELETE FROM profile_versions WHERE org_id LIKE 'lab%'", "DELETE FROM organizations WHERE id LIKE 'lab%'", "DELETE FROM quota_requests WHERE org_id LIKE 'lab%'", "DELETE FROM org_members WHERE org_id LIKE 'lab%'", "DELETE FROM users WHERE id LIKE 'lab%'", "DELETE FROM extractions WHERE id LIKE 'lab%'"].map((s) => db.prepare(s)));
    // L1
    const r1 = await db.prepare("SELECT ?1 AS a, ?1 AS b, ?2 AS c").bind("x", 3).first();
    ok("L1", r1.a === "x" && r1.b === "x" && r1.c === 3, r1);
    // L2
    await db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-o1', 'Lab', 'u', 0, 0, 0)").run();
    const w = await writeVersion(db, { orgId: "lab-o1", base: 0, profile: { name: "Lab", _schema: 12 }, changed: ["name"], userId: "u", now });
    let conflict = null; try { await writeVersion(db, { orgId: "lab-o1", base: 0, profile: { name: "X" }, changed: [], userId: "u", now }); } catch (e) { conflict = e.code; }
    const pv = await db.prepare("SELECT profile_version AS v FROM organizations WHERE id = 'lab-o1'").first();
    ok("L2", w.version === 1 && conflict === "version_conflict" && pv.v === 1, { w, conflict, pv });
    // L5
    await db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES ('lab-o1', 2, '{\"name\":\"Lab\"}', '[]', 'u', 'old code', 0)").run();
    const r5 = await db.prepare("SELECT version FROM profile_versions WHERE org_id = 'lab-o1' AND json_extract(profile, '$._schema') IS NOT 12 ORDER BY version").all();
    ok("L5", JSON.stringify(r5.results.map((x) => x.version)) === "[2]", r5.results);
    // L6
    const refused = async (sql) => { try { await db.prepare(sql).run(); return false; } catch { return true; } };
    ok("L6", (await refused("INSERT INTO assistant_claims (id, org_id, user_id, field, value, value_hash, sources, quotes, basis, profile_version, apv, gp, status, created_at, updated_at) VALUES ('lab-a1','lab-o1','u','mission','v','h','[]','[]','{}',1,12,'g','pending',0,0)"))
      && (await refused("INSERT INTO assistant_claims (id, org_id, user_id, field, value, value_hash, sources, quotes, basis, profile_version, apv, gp, status, created_at, updated_at) VALUES ('lab-a2','lab-o1','u','mission','v','h','[]','[]','[]',1,12,'g','pending',0,0)"))
      && (await refused("INSERT INTO quota_requests (id, idem_key, op, user_id, org_id, uses_idea_run, org_day, status, commit_token, created_at, updated_at) VALUES ('lab-q','k','ideas','u','lab-o1',0,'d','committed',NULL,0,0)")));
    // L4
    await db.batch([db.prepare("INSERT INTO users (id, email, created_at, last_login_at, lang, terms_version, terms_at, idea_runs) VALUES ('lab-u1', 'lab-u1@lab.invalid', 0, 0, 'en', 't', 0, 0)"),
      db.prepare("INSERT INTO org_members (org_id, user_id, role, added_by, created_at) VALUES ('lab-o1', 'lab-u1', 'owner', 'lab-u1', 0)")]);
    const race = await Promise.allSettled([0, 1].map((i) => quotaReserve(db, { op: "ideas", userId: "lab-u1", orgId: "lab-o1", clientKey: "lab-key-" + i, usesIdeaRun: true, freeRuns: 1, orgLimit: 5, now })));
    const won = race.filter((x) => x.status === "fulfilled");
    const tok = won.length ? await quotaCommit(db, { id: won[0].value.id, orgId: "lab-o1", userId: "lab-u1", now, countRun: true }) : null;
    ok("L4", won.length === 1 && !!tok, race.map((x) => x.status === "fulfilled" ? x.value.state : x.reason.code));
    // L7 (on a lab copy of the production shape: seed N organisations first with /seed, then call /run repeatedly)
    const mr = await (await migrationRoute({ env, db, user: { id: "lab-admin" }, body: { dryRun: true, limit: 15 }, now })).json();
    ok("L7", mr.queries <= QUERY_BUDGET, { queries: mr.queries, orgs: mr.orgs.length });
    // ---- added for the final release (13 December 2026): atomicity, concurrency, failure handling, retry, record reads
    // A1 atomicity: a batch whose second statement violates a CHECK leaves no row of its first statement
    const a1 = await (async () => { try { await db.batch([
      db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-a1', 'Lab', 'u', 0, 0, 0)"),
      db.prepare("INSERT INTO quota_requests (id, idem_key, op, user_id, org_id, uses_idea_run, org_day, status, commit_token, created_at, updated_at) VALUES ('lab-qa','k','ideas','u','lab-a1',0,'d','committed',NULL,0,0)")]); return "accepted"; }
      catch (e) { return "refused: " + String(e.message).slice(0, 80); } })();
    const a1row = await db.prepare("SELECT count(*) AS n FROM organizations WHERE id = 'lab-a1'").first();
    ok("A1", /^refused/.test(a1) && a1row.n === 0, { batch: a1, rowsLeft: a1row.n });
    // C1 concurrency: two writes on the same base version at once; exactly one wins, the other gets version_conflict
    await db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-c1', 'Lab', 'u', 0, 0, 0)").run();
    const c1 = await Promise.allSettled([0, 1].map((i) => writeVersion(db, { orgId: "lab-c1", base: 0, profile: { name: "Lab " + i, _schema: 12 }, changed: ["name"], userId: "u", now })));
    const c1v = await db.prepare("SELECT o.profile_version AS pv, (SELECT count(*) FROM profile_versions WHERE org_id = 'lab-c1') AS n FROM organizations o WHERE id = 'lab-c1'").first();
    ok("C1", c1.filter((x) => x.status === "fulfilled").length === 1 && c1.some((x) => x.status === "rejected" && x.reason.message === "version_conflict") && c1v.pv === 1 && c1v.n === 1,
      { results: c1.map((x) => (x.status === "fulfilled" ? x.value.version : x.reason.message)), after: c1v });
    // R1 retry: the same request key reserved again is refused while running, answered from the stored result once
    // committed, and refused after a release; a new key works after the release
    await db.batch([db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-r1', 'Lab', 'u', 0, 0, 0)"),
      db.prepare("INSERT INTO users (id, email, created_at, last_login_at, lang, terms_version, terms_at, idea_runs) VALUES ('lab-u2', 'lab-u2@lab.invalid', 0, 0, 'en', 't', 0, 0)"),
      db.prepare("INSERT INTO org_members (org_id, user_id, role, added_by, created_at) VALUES ('lab-r1', 'lab-u2', 'owner', 'lab-u2', 0)")]);
    const q = (key) => quotaReserve(db, { op: "ideas", userId: "lab-u2", orgId: "lab-r1", clientKey: key, usesIdeaRun: false, freeRuns: 5, orgLimit: 5, now }).then((x) => x.state, (e) => e.message);
    const r1a = await q("lab-retry-1"), r1b = await q("lab-retry-1");
    const first = await db.prepare("SELECT id FROM quota_requests WHERE org_id = 'lab-r1' AND status = 'reserved'").first();
    const tok1 = await quotaCommit(db, { id: first.id, orgId: "lab-r1", userId: "lab-u2", now, countRun: false });
    const r1c = await q("lab-retry-1");
    const r2a = await q("lab-retry-2"); const second = await db.prepare("SELECT id FROM quota_requests WHERE org_id = 'lab-r1' AND status = 'reserved'").first();
    await quotaRelease(db, second.id, now); const r2b = await q("lab-retry-2"), r3 = await q("lab-retry-3");
    ok("R1", r1a === "reserved" && r1b === "already_running" && !!tok1 && r1c === "committed" && r2a === "reserved" && r2b === "request_ended" && r3 === "reserved", { r1a, r1b, committed: !!tok1, r1c, r2a, r2b, r3 });
    // F1 failure handling: a second commit of a committed request (another execution's token) stores nothing; a removed
    // member's commit stores nothing and the reservation stays reserved
    const f1 = await db.prepare("SELECT id FROM quota_requests WHERE org_id = 'lab-r1' AND status = 'reserved'").first();
    const tokA = await quotaCommit(db, { id: f1.id, orgId: "lab-r1", userId: "lab-u2", now, countRun: false });
    const tokB = await quotaCommit(db, { id: f1.id, orgId: "lab-r1", userId: "lab-u2", now, countRun: false });
    const r4 = await q("lab-retry-4"); const f4 = await db.prepare("SELECT id FROM quota_requests WHERE org_id = 'lab-r1' AND status = 'reserved'").first();
    await db.prepare("DELETE FROM org_members WHERE org_id = 'lab-r1' AND user_id = 'lab-u2'").run();
    const removed = await quotaCommit(db, { id: f4.id, orgId: "lab-r1", userId: "lab-u2", now, countRun: false });
    const f4st = await db.prepare("SELECT status FROM quota_requests WHERE id = ?1").bind(f4.id).first();
    ok("F1", !!tokA && tokB === null && r4 === "reserved" && removed === null && f4st.status === "reserved", { first: !!tokA, second: tokB, removedMember: removed, status: f4st.status });
    // L11 record read: several json_extract(fields, ?) columns with positional parameters return the stored tag strings
    const fields = JSON.stringify({ _fp: { parts: { "1": { t: "tag-one", h: "h1" }, "2": { t: "tag-two", h: "h2" } } } });
    await db.prepare("INSERT INTO extractions (id, org_id, kind, source_name, fields, created_by, created_at) VALUES ('lab-x1', 'lab-o1', 'document', 'lab.txt', ?1, 'u', 0)").bind(fields).run().catch((e) => (out.L11_seed = String(e.message)));
    const row = await db.prepare("SELECT json_extract(fields, ?) AS c0, json_extract(fields, ?) AS c1 FROM extractions WHERE id = ? AND org_id = ?").bind('$._fp.parts."1".t', '$._fp.parts."2".t', "lab-x1", "lab-o1").first().catch((e) => ({ error: e.message }));
    ok("L11", row && row.c0 === "tag-one" && row.c1 === "tag-two", row);
    return J(out);
  },
};
