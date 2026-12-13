// node test/org-r12-pcf.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model)
// Remediation 12, follow-up of the independent PC-01/PC-02 audit (11 December 2026), finding PCF-02: two rules of the
// website state the page shows (src/org/doctrust.js websiteState) were correct but not held by any test:
//   - the attribution policy version of the website reading must be exactly the number APV (13); the audit's mutant
//     PCF-M10 (a loose != comparison) reported a reading stored with "13" as usable;
//   - a decided website without a reading is never usable; the audit's mutant PCF-M12 reported a decided website whose
//     reading was deleted as usable.
// Every case compares the state shown to the page (GET /sources) with the server's own use of the reading (the
// assistant's website source, src/org/assistant.js sourceRun), so the page never shows usable where the server refuses.
// Cases PCF02-01 to PCF02-04. Synthetic data only. Local SQLite is not D1.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION, APV } from "../src/org/policy.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-11T12:00:00Z");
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
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.43", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("pcf-owner@example.org");
const db = env.DB._db;
const q = (value, evidence) => ({ value, evidence });
const IDB = { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") };
const S_VOL = "Udruženje Zeleni Most ima 25 volontera i vodi radionice u školama.";
let n = 0;
// An organisation with an admitted website, read once and decided "same" by the member under the current APV.
async function decidedSite() {
  n++;
  const host = `zelenimost-pcf${n}.example.org`, url = `https://${host}`, key = `web:${host}`;
  const r0 = await call("POST", "/api/orgs", { cookie: owner, body: { name: "Udruženje Zeleni Most" } });
  const org = r0.j.id;
  const v = (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j.version;
  assert.equal((await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { legalName: "Udruženje Zeleni Most", registrationNumber: "28123456", city: "Kraljevo", country: "RS", website: url }, baseVersion: v } })).status, 200);
  const run = await readSite(org, url);
  const d = await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "web", url, decision: "same", run } });
  assert.equal(d.status, 200, JSON.stringify(d.j));
  return { org, url, key, run };
}
async function readSite(org, url) {
  web[url + "/"] = `<html><head><title>Udruženje Zeleni Most</title></head><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most, matični broj 28123456, Kraljevo, Republika Srbija.</p><p>${S_VOL}</p></body></html>`;
  script = () => JSON.stringify({ identity: IDB, fields: { volunteers: q(25, "Udruženje Zeleni Most ima 25 volontera") } });
  const r = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return r.j.id;
}
const shown = async (s) => (await call("GET", `/api/orgs/${s.org}/sources?keys=${encodeURIComponent(s.key)}`, { cookie: owner })).j.states[s.key];
// The server's own verdict on the website reading: the reason the assistant gives for leaving the website out. A reading
// the server would use, with no sentence attested yet, gives no_attested_sentences.
async function used(s) {
  const n0 = seen.length;
  script = () => JSON.stringify({ answer: "x", citations: [] });
  const r = await call("POST", `/api/orgs/${s.org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [], fresh: true } });
  assert.equal(seen.length, n0, "no model request");
  assert.equal(r.status, 409, JSON.stringify(r.j));
  const w = ((r.j && r.j.excluded) || []).find((x) => x.kind === "web");
  assert.ok(w, "the website is reported: " + JSON.stringify(r.j));
  return w.why;
}
const setApv = (run, sql) => db.prepare(`UPDATE extractions SET fields = ${sql} WHERE id = ?`).run(run);

await t("PCF02-01 control: a website reading under the current APV, decided by the member, is usable and the server would use it", async () => {
  assert.equal(APV, 13);
  const s = await decidedSite();
  const st = await shown(s);
  assert.deepEqual([st.state, st.decision, st.run], ["usable", "same", s.run]);
  assert.equal(await used(s), "no_attested_sentences", "the server accepts the reading and waits only for attested sentences");
});

// A: every value other than the number 13 is not the current policy, as for documents (evaluateRun) and for the claims
// and attestation (memberactions.js runContext apvOk: fields._apv === APV).
const VARIANTS = {
  "the string \"13\"": "json_set(fields, '$._apv', '13')",
  "the string \" 13\"": "json_set(fields, '$._apv', ' 13')",
  "an array [13]": "json_set(fields, '$._apv', json('[13]'))",
  "an object": "json_set(fields, '$._apv', json('{\"v\":13}'))",
  "true": "json_set(fields, '$._apv', json('true'))",
  "null": "json_set(fields, '$._apv', json('null'))",
  "missing": "json_remove(fields, '$._apv')",
  "12 (stale)": "json_set(fields, '$._apv', 12)",
  "14 (future)": "json_set(fields, '$._apv', 14)",
  "13.5": "json_set(fields, '$._apv', 13.5)",
  "0": "json_set(fields, '$._apv', 0)",
  "\"abc\"": "json_set(fields, '$._apv', 'abc')",
};
for (const [label, sql] of Object.entries(VARIANTS)) {
  await t(`PCF02-02 (A, D) a decided website reading with APV ${label}: needs_reread on the page, and the server refuses it for the same reason`, async () => {
    const s = await decidedSite();
    setApv(s.run, sql);
    const st = await shown(s);
    assert.equal(st.state, "needs_reread", JSON.stringify(st));
    assert.equal(st.decision, undefined, "no decision shown");
    assert.equal(await used(s), "needs_reread");
    // C: the same stored reading back at the number 13 is usable again; the state follows the reading
    setApv(s.run, "json_set(fields, '$._apv', 13)");
    assert.equal((await shown(s)).state, "usable");
    assert.equal(await used(s), "no_attested_sentences");
  });
}

// B: a decided website without a reading is never usable.
await t("PCF02-03 (B, E) a decided website whose reading was deleted: not_read on the page, no decision; the server refuses it", async () => {
  const s = await decidedSite();
  assert.equal((await shown(s)).state, "usable");
  const del = await call("DELETE", `/api/orgs/${s.org}/extractions/${s.run}`, { cookie: owner });
  assert.equal(del.status, 200, JSON.stringify(del.j));
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM extractions WHERE org_id = ? AND kind = 'web'").get(s.org).c, 0, "no reading left");
  const prof = (await call("GET", `/api/orgs/${s.org}`, { cookie: owner })).j.profile;
  assert.equal(((prof._sources || {})[s.key] || {}).decision, "same", "the stored decision is still there");
  const st = await shown(s);
  assert.deepEqual(st, { state: "not_read" });
  assert.equal(await used(s), "not_read");
});
await t("PCF02-03 (B, E) a stored 'same' website decision that names a reading which never existed: not_read; the server refuses it", async () => {
  const r0 = await call("POST", "/api/orgs", { cookie: owner, body: { name: "Udruženje Zeleni Most" } });
  const org = r0.j.id, url = "https://zelenimost-noreading.example.org", key = "web:zelenimost-noreading.example.org";
  const v = (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j.version;
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { legalName: "Udruženje Zeleni Most", registrationNumber: "28123456", country: "RS", website: url }, baseVersion: v + 0 } });
  // the profile row as earlier code or a direct write could leave it: a decision without a reading
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  const cur = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version).profile);
  cur._sources = { ...(cur._sources || {}), [key]: { decision: "same", kind: "web", run: "run-that-never-existed", rev: cur._identityRev || 0, anchors: [] } };
  db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, '[]', 'x', 'test', ?)").run(org, o.profile_version + 1, JSON.stringify(cur), NOW);
  db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, org);
  const s = { org, url, key };
  assert.deepEqual(await shown(s), { state: "not_read" });
  assert.equal(await used(s), "not_read");
});
await t("PCF02-04 a decision bound to an older website reading is not carried to a newer reading: undecided; the server refuses the newer reading", async () => {
  const s = await decidedSite();
  const run2 = await readSite(s.org, s.url);
  assert.notEqual(run2, s.run);
  const st = await shown(s);
  assert.deepEqual([st.state, st.run, st.decision], ["undecided", run2, undefined]);
  assert.equal(await used(s), "not_confirmed");
  // C: the member decides the newer reading, which is then usable
  assert.equal((await call("POST", `/api/orgs/${s.org}/sources`, { cookie: owner, body: { kind: "web", url: s.url, decision: "same", run: run2 } })).status, 200);
  assert.deepEqual([(await shown(s)).state, (await shown(s)).run], ["usable", run2]);
});

console.log(`\n${pass} passed`);
