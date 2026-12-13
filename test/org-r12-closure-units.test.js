// node test/org-r12-closure-units.test.js  (no network; D1 emulated on node:sqlite from schema.sql)
// Remediation 12 implementation closure, unit level: review F-08 (derived text keeps its origin), F-09 (Serbian ordinal
// dates do not split a sentence; attribution unchanged), F-12 (migration completion), F-13 (idempotency keys bound to
// organisation, operation, target and request). Local SQLite is not D1: the D1 lab runbook repeats F-12 and F-13 on D1.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { derivedFrom, similarity } from "../src/org/derived.js";
import { sentencePieces, ownSentences } from "../src/org/subject.js";
import { migrationRoute, QUERY_BUDGET, classify } from "../src/org/migrate.js";
import { quotaReserve, quotaCommit, requestKey } from "../src/org/quota.js";
import { record } from "../src/org/trust.js";
import { mockD1 } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

// ============================================================================================ F-08 derived text
const GEN = "Our organisation already trains 300 youth workers a year in river protection.";
const EDITS = {
  "one character": GEN + ".",
  "whitespace": GEN.replace(/ /g, "  "),
  "punctuation": GEN.replace(".", "!").replace("organisation", "organisation,"),
  "case": GEN.toUpperCase(),
  "word order": "In river protection, our organisation already trains 300 youth workers a year.",
  "partial (a few words removed)": "Our organisation trains 300 youth workers a year.",
  "mixed (spelling, order, one word added)": "our organization already trains 300 youth workers every year in river protection",
  "diacritics folded": "Our organisátion already trains 300 youth wórkers a year in river protection.",
};
for (const [label, text] of Object.entries(EDITS)) {
  await t(`C-F08-01 a ${label} edit of generated text is derived from it (keeps the generated origin)`, () => {
    assert.ok(derivedFrom(text, GEN), JSON.stringify(similarity(text, GEN)));
  });
}
await t("C-F08-02 negative: a rewrite in the member's own words is not derived; empty texts are not derived", () => {
  assert.equal(derivedFrom("We run weekend clean-ups with two schools in Kraljevo.", GEN), false);
  assert.equal(derivedFrom("", GEN), false);
  assert.equal(derivedFrom(GEN, ""), false);
});
await t("C-F08-03 the thresholds are the documented ones (jaccard 0.5, containment 0.8)", () => {
  const src = readFileSync(new URL("../src/org/derived.js", import.meta.url), "utf8");
  assert.match(src, /s\.jaccard >= 0\.5 \|\| s\.containment >= 0\.8/);
  // boundary: 4 of 5 generated words kept and 4 new words added: containment 0.8 (derived), jaccard 4/9
  assert.equal(derivedFrom("alpha beta gamma delta x1 x2 x3 x4", "alpha beta gamma delta epsilon"), true);
  // 3 of 5 kept with 3 new words: jaccard 3/8, containment 0.6 (not derived)
  assert.equal(derivedFrom("alpha beta gamma x1 x2 x3", "alpha beta gamma delta epsilon"), false);
});

// ============================================================================================ F-09 Serbian ordinal dates
const one = (s) => sentencePieces(s).map((p) => (typeof p === "string" ? p : p.raw || p.text || "")).filter((x) => x.trim()).length;
await t("C-F09-01 an ordinal date followed by a lower-case word or a month name does not end a sentence (Latin, Cyrillic, other languages)", () => {
  for (const s of ["Udruženje Zeleni Most je osnovano 2014. godine u Kraljevu.", "Удружење Зелени Мост је основано 2014. године у Краљеву.",
    "Sednica je održana 12. marta 2020. godine u Nišu.", "Седница је одржана 12. марта 2020. године у Нишу.", "Skupština je održana 3. 5. 2021. godine.",
    "Udruga je osnovana 12. svibnja 2010. u Zagrebu.", "Der Verein wurde am 3. März 2015 in Wien gegründet.", "Statut je usvojen 1. januara 2015. godine i važi od tada."]) {
    assert.equal(one(s), 1, s + " -> " + JSON.stringify(sentencePieces(s)));
  }
});
await t("C-F09-02 negative: a year that ends a sentence still ends it (English and Serbian)", () => {
  assert.equal(one("The association was founded in 2014. It has 8 employees."), 2);
  assert.equal(one("Udruženje je osnovano 2014. Ima 8 zaposlenih."), 2);
  assert.equal(one("Osnovano je 2014.\nIma 8 zaposlenih."), 2, "a line break ends it");
});
await t("C-F09-03 segmentation does not change attribution: the date sentence keeps its status, another organisation's sentence stays other", () => {
  const names = ["Udruženje Zeleni Most"];
  const text = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most je osnovano 2014. godine u Kraljevu. Udruženje Plavi Talas je osnovano 1999. godine u Nišu.\n";
  const st = ownSentences(text, names).sentences.map((x) => [x.raw.trim(), x.status]);
  const ours = st.find((x) => x[0].startsWith("Udruženje Zeleni Most je osnovano"));
  const theirs = st.find((x) => x[0].startsWith("Udruženje Plavi Talas"));
  assert.ok(ours && ours[0].replace(/\.$/, "").endsWith("u Kraljevu"), JSON.stringify(st));
  assert.equal(ours[1], "subject", JSON.stringify(st));
  assert.ok(theirs && theirs[0].replace(/\.$/, "").endsWith("u Nišu"), JSON.stringify(st));
  assert.notEqual(theirs[1], "subject", JSON.stringify(st));
  const cyr = ownSentences("Статут Удружења Зелени Мост\n\nУдружење Зелени Мост је основано 2014. године у Краљеву.\n", ["Удружење Зелени Мост"]).sentences.map((x) => [x.raw.trim(), x.status]);
  assert.ok(cyr.some((x) => x[0].replace(/\.$/, "").endsWith("у Краљеву") && x[0].includes("2014.")), JSON.stringify(cyr));
});

// ============================================================================================ F-12 migration completion
const V = (version, profile, changed, note = null) => ({ version, profile, changed, note });
const man = { source: "manual", verified: true };
function migEnv() {
  const env = { DB: mockD1() };
  const db = env.DB._db;
  const hex = (n) => n.toString(16).padStart(24, "0");
  const seed = (i, versions, raw = null) => {
    const id = hex(i);
    db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES (?, 'O', 'u', 0, 0, ?)").run(id, versions.length);
    for (const v of versions) db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, 'u', ?, 0)").run(id, v.version, raw && v.version === versions.length ? raw : JSON.stringify(v.profile), JSON.stringify(v.changed), v.note);
    return id;
  };
  const legacyOrg = (i) => seed(i, [V(1, { name: "O" }, ["name"], "created"), V(2, { name: "O", employees: i, _meta: { employees: man } }, ["employees"])]);
  const run = async (body, dbo = env.DB) => (await migrationRoute({ env, db: dbo, user: { id: "admin" }, body, now: 1e12 + Math.floor(Math.random() * 1000) }).then((r) => r.json()));
  const left = () => db.prepare("SELECT count(*) AS n FROM organizations o LEFT JOIN profile_versions v ON v.org_id = o.id AND v.version = o.profile_version WHERE o.profile_version > 0 AND (o.r12_migrated_at IS NULL OR json_extract(v.profile, '$._schema') IS NOT 12)").get().n;
  return { env, db, hex, seed, legacyOrg, run, left };
}
await t("C-F12-01 pagination and partial batches: done only after the pass reaches the end and the reconciliation count is 0", async () => {
  const m = migEnv();
  for (let i = 1; i <= 9; i++) m.legacyOrg(i);
  let r = await m.run({ dryRun: false, limit: 4 });
  assert.deepEqual([r.done, r.passComplete, r.orgs.length], [false, false, 4]);
  r = await m.run({ dryRun: false, limit: 4, after: r.next });
  assert.equal(r.done, false);
  r = await m.run({ dryRun: false, limit: 4, after: r.next });
  assert.deepEqual([r.done, r.passComplete, r.remaining], [true, true, 0]);
  assert.equal(m.left(), 0);
});
await t("C-F12-02 an organisation created or rolled back below the cursor during a pass: the pass ends, done is false, a new pass handles it", async () => {
  const m = migEnv();
  for (let i = 2; i <= 6; i++) m.legacyOrg(i);
  let r = await m.run({ dryRun: false, limit: 3 });
  m.legacyOrg(1);   // below the cursor
  r = await m.run({ dryRun: false, limit: 3, after: r.next });
  assert.deepEqual([r.passComplete, r.done, r.remaining], [true, false, 1], JSON.stringify(r));
  r = await m.run({ dryRun: false, limit: 3 });
  assert.deepEqual([r.done, r.remaining], [true, 0]);
});
await t("C-F12-03 an organisation already written by Remediation 12 code is marked only: no empty version", async () => {
  const m = migEnv();
  const id = m.seed(1, [V(1, { name: "O", _schema: 12, _meta: { name: record("member_declared") } }, ["name"], "created")]);
  const r = await m.run({ dryRun: false });
  assert.equal(r.orgs[0].state, "marked", JSON.stringify(r));
  assert.equal(m.db.prepare("SELECT count(*) AS n FROM profile_versions WHERE org_id = ?").get(id).n, 1, "no version written");
  assert.ok(m.db.prepare("SELECT r12_migrated_at FROM organizations WHERE id = ?").get(id).r12_migrated_at);
  assert.equal(r.done, true);
});
await t("C-F12-04 skipped (current version row missing) and invalid (unreadable JSON) organisations keep done false", async () => {
  const m = migEnv();
  m.legacyOrg(1);
  const gap = m.legacyOrg(2);
  m.db.prepare("UPDATE organizations SET profile_version = 3 WHERE id = ?").run(gap);   // no version 3 stored
  const bad = m.seed(3, [V(1, { name: "O" }, ["name"], "created")], "{not json");
  let r = await m.run({ dryRun: false });
  const st = Object.fromEntries(r.orgs.map((o) => [o.id, o.state]));
  assert.equal(st[gap], "skipped");
  assert.equal(r.done, false, JSON.stringify(r));
  assert.ok(r.remaining >= 1);
  // an unreadable current version is reported, never replaced by an empty classified profile
  assert.equal(st[bad], "skipped"); assert.equal(r.orgs.find((o) => o.id === bad).why, "current_version_unreadable");
  assert.equal(m.db.prepare("SELECT count(*) AS n FROM profile_versions WHERE org_id = ?").get(bad).n, 1, "nothing written over it");
  r = await m.run({ dryRun: false });
  assert.equal(r.done, false, "a skipped organisation stays to be handled: " + JSON.stringify(r));
});
await t("C-F12-05 a failed write stops the run with done false; a retry from the cursor completes it (interrupted, failed, retry)", async () => {
  const m = migEnv();
  for (let i = 1; i <= 4; i++) m.legacyOrg(i);
  let n = 0;
  const flaky = { ...m.env.DB, prepare: m.env.DB.prepare, batch: async (l) => { if (++n === 2) throw new Error("D1_ERROR: SQLITE_CONSTRAINT"); return m.env.DB.batch(l); } };
  let r = await m.run({ dryRun: false }, flaky);
  assert.deepEqual([r.done, r.passComplete, r.remaining], [false, false, null], JSON.stringify(r));
  assert.equal(r.orgs.at(-1).state, "failed");
  r = await m.run({ dryRun: false, after: r.next });
  assert.equal(r.done, true, JSON.stringify(r));
  assert.equal(m.left(), 0);
});
await t("C-F12-06 a concurrent change between classification and write: the write is refused, nothing is marked, the next run handles it", async () => {
  const m = migEnv();
  const id = m.legacyOrg(1);
  let fired = false;
  const racing = { ...m.env.DB, batch: m.env.DB.batch, prepare: (sql) => {
    if (!fired && /^SELECT version, profile, changed, note FROM profile_versions/.test(sql)) {
      fired = true;   // a member saves while the migration reads the history
      m.db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, 3, '{\"name\":\"O\",\"employees\":2}', '[\"employees\"]', 'u', null, 0)").run(id);
      m.db.prepare("UPDATE organizations SET profile_version = 3 WHERE id = ?").run(id);
    }
    return m.env.DB.prepare(sql);
  } };
  let r = await m.run({ dryRun: false }, racing);
  assert.equal(r.done, false, JSON.stringify(r));
  assert.equal(m.db.prepare("SELECT r12_migrated_at FROM organizations WHERE id = ?").get(id).r12_migrated_at, null, "not marked");
  r = await m.run({ dryRun: false });
  assert.equal(r.done, true, JSON.stringify(r));
  const p = JSON.parse(m.db.prepare("SELECT v.profile FROM profile_versions v JOIN organizations o ON o.id = v.org_id AND v.version = o.profile_version WHERE o.id = ?").get(id).profile);
  assert.equal(p._schema, 12);
});
await t("C-F12-07 repeated runs: no duplicate versions, a dry run never reports done, the query budget holds", async () => {
  const m = migEnv();
  for (let i = 1; i <= 30; i++) m.legacyOrg(i);
  const dry = await m.run({ dryRun: true, limit: 50 });
  assert.equal(dry.done, false); assert.ok(dry.queries <= QUERY_BUDGET);
  let after = null, rounds = 0, r;
  do { r = await m.run({ dryRun: false, after, limit: 50 }); assert.ok(r.queries <= QUERY_BUDGET, "budget " + r.queries); after = r.next; rounds++; } while (!r.passComplete && rounds < 20);
  const versions = m.db.prepare("SELECT count(*) AS n FROM profile_versions").get().n;
  r = await m.run({ dryRun: false });
  assert.deepEqual([r.done, r.orgs.length], [true, 0]);
  assert.equal(m.db.prepare("SELECT count(*) AS n FROM profile_versions").get().n, versions, "a repeated run writes nothing");
});

// ============================================================================================ F-13 idempotency scope
const qdb = mockD1(), Q = qdb._db;
Q.prepare("INSERT INTO users (id, email, created_at, last_login_at, lang, terms_version, terms_at, idea_runs) VALUES ('u1', 'u1@example.org', 0, 0, 'en', 't', 0, 0), ('u2', 'u2@example.org', 0, 0, 'en', 't', 0, 0)").run();
for (const o of ["o1", "o2"]) {
  Q.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES (?, 'O', 'u1', 0, 0, 0)").run(o);
  Q.prepare("INSERT INTO org_members (org_id, user_id, role, added_by, created_at) VALUES (?, 'u1', 'owner', 'u1', 0), (?, 'u2', 'editor', 'u1', 0)").run(o, o);
}
const R = (over = {}) => quotaReserve(qdb, { op: "project", userId: "u1", orgId: "o1", clientKey: "key-11111111", targetId: "pA", requestHash: "h1", usesIdeaRun: false, freeRuns: 0, orgLimit: 50, now: 1000, ...over });
await t("C-F13-01 the uniqueness and lookup key is (user, operation, organisation:target:page key)", async () => {
  assert.equal(requestKey("o1", "key-11111111", "pA"), "o1:pA:key-11111111");
  assert.equal(requestKey("o1", "key-11111111"), "o1:-:key-11111111");
  // schema.sql (the mutation runner copies it) and, in the repository, the migration that creates the table
  // (comprehensive closure 2026-12-09: request_hash moved from the in-place edit of 0010 to the forward migration 0012)
  for (const [f, res] of [["../schema.sql", [/UNIQUE \(user_id, op, idem_key\)/, /request_hash TEXT NOT NULL/]], ["../migrations/0010_r12_quota.sql", [/UNIQUE \(user_id, op, idem_key\)/]], ["../migrations/0012_r12_closure_columns.sql", [/ADD COLUMN request_hash TEXT NOT NULL/]]]) {
    const u = new URL(f, import.meta.url);
    if (f.includes("migrations") && !existsSync(u)) continue;
    const sql = readFileSync(u, "utf8");
    for (const re of res) assert.match(sql, re, f);
  }
});
await t("C-F13-02 the same key for another organisation, project or operation is another request; the same key for the same request is the same", async () => {
  const a = await R();
  assert.equal(a.state, "reserved");
  await assert.rejects(() => R(), (e) => e.code === "already_running", "same request");
  const b = await R({ orgId: "o2" });
  assert.equal(b.state, "reserved"); assert.notEqual(a.id, b.id);
  const c = await R({ targetId: "pB" });
  assert.equal(c.state, "reserved"); assert.notEqual(a.id, c.id);
  const d = await R({ op: "ideas", targetId: null });
  assert.equal(d.state, "reserved");
  assert.ok(await quotaCommit(qdb, { id: a.id, orgId: "o1", userId: "u1", now: 1001 }));
  const again = await R();
  assert.deepEqual([again.state, again.id], ["committed", a.id], "the completed request is returned, not new work");
});
await t("C-F13-03 a key reused with another request body is refused (idempotency_key_reused) and never returns other work", async () => {
  await assert.rejects(() => R({ requestHash: "h2" }), (e) => e.code === "idempotency_key_reused");
  await assert.rejects(() => R({ requestHash: "" }), (e) => e.code === "idempotency_key_reused");
  // another user with the same key is another request (the key is per user)
  const u2 = await R({ userId: "u2" });
  assert.equal(u2.state, "reserved");
});
await t("C-F13-04 the pages keep their key until a definite answer (no new key per click)", () => {
  const app = readFileSync(new URL("../site/org/app.js", import.meta.url), "utf8");
  const pj = readFileSync(new URL("../site/org/projects.js", import.meta.url), "utf8");
  assert.match(app, /if \(!ST\.ideasKey \|\| ST\.ideasKey\.sig !== sig\) ST\.ideasKey = /);
  assert.match(app, /if \(e\.status && e\.status < 500\) ST\.ideasKey = null/);
  assert.match(pj, /if \(!ST\.devKey \|\| ST\.devKey\.sig !== sig\) ST\.devKey = /);
  assert.match(pj, /requestKey: ST\.devKey\.key/);
});

// ============================================================================================ comprehensive closure (2026-12-09)
// C-CC-03: the converted browser journeys showed reason codes on the page as raw keys ("cl.reason.competing_organisation",
// "cl.reason.different"): every reason the claims view can give (src/org/memberactions.js claimOf, and the decision
// states of memberDecision and src/org/identity.js documentDecision) has an English and a Serbian text.
await t("C-CC-03 every claim reason the server can give has an English and a Serbian page text", () => {
  const ma = readFileSync(new URL("../src/org/memberactions.js", import.meta.url), "utf8");
  const idn = readFileSync(new URL("../src/org/identity.js", import.meta.url), "utf8");
  const claimOfSrc = ma.slice(ma.indexOf("export function claimOf"), ma.indexOf("// R-07: the review list"));
  const reasons = new Set([...claimOfSrc.matchAll(/reason: "([a-z_]+)"/g)].map((m) => m[1]));
  const md = ma.slice(ma.indexOf("export function memberDecision"), ma.indexOf("// Everything the server knows"));
  const states = (src) => [...src.matchAll(/state: ([^}\n]*)/g)].flatMap((m) => [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1])).filter((x) => x !== "ok" && x !== "matched" && x !== "same");
  for (const x of states(md)) reasons.add(x);
  for (const d of ["related", "different"]) reasons.add(d);   // rec.decision passed through as the state
  const d0 = idn.indexOf("export function documentDecision"), d1 = idn.indexOf("function decisionState");
  const dd = idn.slice(d0, idn.indexOf("\n}\n", d1));   // documentDecision and decisionState
  for (const x of states(dd)) reasons.add(x);
  assert.ok(reasons.has("competing_organisation") && reasons.has("other_run") && reasons.has("stale"), [...reasons].join(","));
  const app = readFileSync(new URL("../site/org/app.js", import.meta.url), "utf8");
  const blocks = [...app.matchAll(/\n {4}cl: \{[^\n]*(?:\n {6}(?!reason:)[^\n]*)*\n {6}reason: \{([^\n]*)\} \},/g)].map((m) => m[1]);
  assert.equal(blocks.length, 2, "an English and a Serbian claims block");
  for (const [i, b] of blocks.entries()) for (const r of reasons) assert.match(b, new RegExp("(^|[ ,{])" + r + ": \""), `${i ? "Serbian" : "English"}: ${r}`);
});

// C-CC-05: the status migration promoted a list stamped {source: "manual", verified: true} by the earlier profile form to
// member_declared (trusted for matching and prompts); the legacy list rule (site/org/schema.js legacyReview) says such a
// list is not the member's until confirmed. Found while converting the legacy browser journey profile_legacy.
await t("C-CC-05 the status migration keeps the legacy list rule: an earlier-form list stamp is legacy, an explicit status or a manual stamp on another field is the member's", async () => {
  const STAMP = { source: "manual", verified: true, at: "2026-11-15T09:12:00.000Z" };
  const p = { name: "X", activityAreas: ["education"], targetGroups: ["youth"], partnerCountries: ["HR"], city: "Niš", mission: "M",
    _meta: { activityAreas: STAMP, targetGroups: { source: "manual", verified: true }, partnerCountries: { source: "manual", status: "user_confirmed", at: "x" }, city: STAMP, mission: STAMP } };
  const r = classify([{ version: 1, profile: { name: "X" }, changed: ["name"], note: "created" }, { version: 2, profile: p, changed: ["activityAreas", "targetGroups", "partnerCountries", "city", "mission"], note: null }]);
  assert.equal(r.classes.activityAreas, "legacy:earlier_form_list");
  assert.equal(r.classes.targetGroups, "legacy:earlier_form_list");
  assert.equal(r.profile._meta.activityAreas.trust, "legacy_unverified");
  const { legacyReview, legacyReviewFields } = await import("../site/org/schema.js");
  assert.equal(legacyReview(r.profile._meta.activityAreas, "activityAreas"), true, "the page keeps the earlier-form explanation after the migration");
  assert.deepEqual(legacyReviewFields(r.profile).sort(), ["activityAreas", "targetGroups"]);
  assert.equal(r.classes.partnerCountries, "member_declared:member_save", "an explicit status is the member's");
  assert.equal(r.classes.city, "member_declared:member_save", "a manual stamp on a non-list field is the member's");
  assert.equal(r.classes.mission, "member_declared:member_save");
});

// C-CC-06: migrations 0009 and 0010 were edited in place after delivery (F-13, F-15 columns). They are restored to the
// delivered text (sha256 7a5bcfd0... and f55816d1...) and the columns are added by the forward migration 0012. The chain
// 0001..0010, 0012 builds the same Remediation 12 tables as schema.sql (node:sqlite: not a D1 result).
await t("C-CC-06 the migration chain 0001..0010 and 0012 builds the Remediation 12 tables as schema.sql does; 0009 and 0010 are the delivered text", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { createHash } = await import("node:crypto");
  const dir = new URL("../migrations/", import.meta.url);
  const sha = (f) => createHash("sha256").update(readFileSync(new URL(f, dir))).digest("hex");
  // the sha256 of 0009 and 0010 in the delivered Remediation 12 package (OUTPUTS/konkursi/remediation-12-implementation/r12-tree.tar.gz)
  const want = { "0009_r12_trust.sql": "7a5bcfd0c55e8341bebf0f15dc6390a74cf42c718f686323894a4283884c0a1f", "0010_r12_quota.sql": "f55816d1cfee52b71f0549f820498f500775f676a5208c06701ad4413b52434e" };
  for (const [f, h] of Object.entries(want)) assert.equal(sha(f), h, f + " is the delivered text");
  const chain = new DatabaseSync(":memory:"), ref = new DatabaseSync(":memory:");
  for (const f of ["0001_usage.sql", "0002_org.sql", "0003_ideas.sql", "0004_access.sql", "0005_reports.sql", "0006_official_checks.sql", "0007_profile_translations.sql", "0008_ai_cache.sql", "0009_r12_trust.sql", "0010_r12_quota.sql"]) chain.exec(readFileSync(new URL(f, dir), "utf8"));
  const cols = (db, t) => db.prepare(`SELECT name, type, "notnull" AS nn, dflt_value AS d FROM pragma_table_info('${t}') ORDER BY name`).all().map((x) => [x.name, x.type, x.nn, x.d]);
  // before 0012: the delivered chain lacks exactly the three closure columns
  assert.deepEqual(cols(chain, "assistant_claims").filter((x) => ["supported", "support"].includes(x[0])), []);
  assert.deepEqual(cols(chain, "quota_requests").filter((x) => x[0] === "request_hash"), []);
  chain.exec(readFileSync(new URL("0012_r12_closure_columns.sql", dir), "utf8"));
  ref.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  for (const tb of ["claim_confirmations", "assistant_claims", "sentence_attestations", "source_attestations", "quota_requests"]) assert.deepEqual(cols(chain, tb), cols(ref, tb), tb);
  for (const [tb, c] of [["organizations", ["identity_rev", "r12_migrated_at", "r12_batch"]], ["profile_versions", ["write_token"]]]) {
    const a = cols(chain, tb).filter((x) => c.includes(x[0])), b = cols(ref, tb).filter((x) => c.includes(x[0]));
    assert.deepEqual(a, b, tb); assert.equal(a.length, c.length, tb);
  }
  // the CHECK constraints of the added columns hold on the chain
  chain.exec("INSERT INTO quota_requests (id, idem_key, op, user_id, org_id, target_id, uses_idea_run, org_day, status, created_at, updated_at) VALUES ('q', 'k', 'ideas', 'u', 'o', NULL, 0, 'd', 'reserved', 0, 0)");
  assert.equal(chain.prepare("SELECT request_hash FROM quota_requests WHERE id = 'q'").get().request_hash, "");
  assert.throws(() => chain.exec(`INSERT INTO assistant_claims (id, org_id, user_id, field, value, value_hash, sources, quotes, basis, profile_version, apv, gp, status, supported, created_at, updated_at) VALUES ('a', 'o', 'u', 'f', 'v', 'h', '[]', '[]', '[1]', 1, 12, 'g', 'pending', 2, 0, 0)`), /CHECK/);
  // 0012 is not repeatable: a second run fails on the first existing column (the precheck in its header is required)
  assert.throws(() => chain.exec(readFileSync(new URL("0012_r12_closure_columns.sql", dir), "utf8")), /duplicate column/);
  const pre = chain.prepare("SELECT name FROM pragma_table_info('assistant_claims') WHERE name IN ('supported', 'support')").all().map((x) => x.name).sort();
  assert.deepEqual(pre, ["support", "supported"], "the documented precheck finds the columns");
});

console.log(`\n${pass} passed`);
