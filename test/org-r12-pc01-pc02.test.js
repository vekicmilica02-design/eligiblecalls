// node test/org-r12-pc01-pc02.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model)
// Remediation 12, follow-up of the Phase C independent audit (11 December 2026):
//   PC-01  a _trusted key stored in a profile row was read as trust by site/org/schema.js statusOf, trustOf and
//          trustedProfile (matching, eligibility, facts pre-fill, page warnings). Trust now comes from the _meta records;
//          the only shortcut is the in-memory, non-enumerable marker (markedTrusted), and src/org/trust.js readProfile drops
//          a stored key.
//   PC-02  GET /sources showed a reading made under another attribution policy (APV) as usable; a website decided under
//          it showed as confirmed. src/org/doctrust.js evaluateRun and websiteState now report needs_reread.
// Cases PC01-01 to PC01-09 and PC02-01 to PC02-03 (the brief's letters are named in each title). Synthetic data only. Local SQLite is not D1.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION, APV } from "../src/org/policy.js";
import { gateProfile } from "../src/org/modelgate.js";
import { profileIdentity, identityAdmitted, anchorsOf } from "../src/org/identity.js";
import { namesDigest } from "../src/org/doctrust.js";
import { readProfile } from "../src/org/trust.js";
import * as schema from "../site/org/schema.js";
import { assess } from "../site/org/rules.js";
import { TEMPLATES, suggestFacts } from "../site/org/templates.js";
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
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.42", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("pc0102-owner@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
const q = (value, evidence) => ({ value, evidence });
const own = (o) => Object.prototype.hasOwnProperty.call(o, "_trusted");
const storedRow = (org) => JSON.parse(db.prepare("SELECT v.profile FROM profile_versions v JOIN organizations o ON o.id = v.org_id AND o.profile_version = v.version WHERE o.id = ?").get(org).profile);
function writeStored(org, profile) {
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, '[]', 'x', 'test', ?)").run(org, o.profile_version + 1, JSON.stringify(profile), NOW);
  db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, org);
  return o.profile_version + 1;
}
async function newOrg(name = "Udruženje Zeleni Most", profile = { legalName: "Udruženje Zeleni Most", registrationNumber: "28123456", city: "Kraljevo", country: "RS", orgType: "ngo" }) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name } });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  if (profile) { const cur = await get(r.j.id); assert.equal((await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile, baseVersion: cur.version } })).status, 200); }
  return r.j.id;
}

// ============================================================================================ PC-01
// The audit's profile (AUD/phase-c/tools/pc-trusted.mjs): admitted name and country; a partner's legal name and other
// legacy values; three values confirmed under APV 12 (not trusted since Phase C); one value from a website reading.
const MC12 = { source: "document", sourceName: "plavi.pdf", trust: "member_confirmed", status: "user_confirmed", verified: true, apv: 12, gp: "g12-12-2026-12-08-r12" };
const DECL = { source: "manual", trust: "member_declared", status: "user_confirmed", verified: true };
const BASEP = {
  name: "Udruženje Zeleni Most", country: "RS",
  legalName: "Udruženje Plavi Talas", orgType: "ngo", employees: 120, volunteers: 40, sectors: ["youth", "digital"], targetGroups: ["young_people"],
  previousProjects: "Plavi Talas EU project 2022", expertise: "Digital youth work (from the partner's statute)",
  _meta: { name: DECL, country: DECL, legalName: { source: "document" }, orgType: { source: "document" }, employees: MC12, volunteers: MC12, previousProjects: MC12, expertise: { source: "web" } },
};
const CALL = { id: "TEST-1", title: "Digital skills for young people", callTitle: "", programme: "CERV", programmeName: "CERV", keywords: ["digital skills", "youth"],
  description: "Projects that build digital skills of young people with fewer opportunities. Applicants must be non-governmental organisations.", conditions: "", sectors: ["youth", "digital"],
  applicants: ["ngo"], partnership: "unspecified", eligibility: { RS: ["Y", 0] }, reasons: [""], funding: { maxPerGrant: 200000 }, nextDeadline: "2027-03-05" };
// Everything the stored key used to change (the audit's control table, section 8.2), for one parsed profile.
const outcome = (p) => {
  const a = assess(p, CALL, { now: Date.parse("2026-12-11T12:00:00Z") });
  const s = suggestFacts({ tpl: TEMPLATES["HE-RIA-IA"], call: {}, idea: {}, profile: p });
  return {
    statusOf: Object.fromEntries(["legalName", "orgType", "employees", "volunteers", "expertise", "previousProjects", "name"].map((k) => [k, schema.statusOf(p, k)])),
    trustOf: Object.fromEntries(["legalName", "employees", "name"].map((k) => [k, schema.trustOf(p, k)])),
    trustedProfile: Object.keys(schema.trustedProfile(p)).sort(),
    untrusted: schema.untrustedFields(p), trustedIds: schema.trustedFieldIds(p), legacyReview: schema.legacyReviewFields(p),
    projectInput: Object.keys(schema.projectMatchInput(p, "A project about digital skills.")).sort(),
    assess: { status: a.status, score: a.score, checks: (a.checks || []).map((c) => c.id + ":" + c.result) },
    team: s.values.team || null, track: s.values.track || null,
    identity: [identityAdmitted(p, "legalName"), profileIdentity(p).names, namesDigest(p), anchorsOf(p)],
    gate: Object.keys(gateProfile(p)).sort(),
  };
};
const VARIANTS = { "true (B)": true, "a truthy string (C)": "true", "an object (D)": { trusted: true }, "the number 1": 1, "an array": [true] };
// the profile as the page holds it: parsed JSON, without the server's normalization
const parsedWith = (v) => JSON.parse(JSON.stringify({ ...BASEP, _trusted: v }));
const CONTROL = outcome(JSON.parse(JSON.stringify(BASEP)));

await t("PC01-01 (brief A) the profile without _trusted: only the admitted name and country are trusted; the partner and legacy values are not used for matching or facts", () => {
  assert.deepEqual(CONTROL.trustedProfile, ["country", "name"]);
  assert.deepEqual(CONTROL.gate, ["country", "name"]);
  for (const k of ["legalName", "orgType", "employees", "volunteers", "expertise", "previousProjects"]) assert.equal(CONTROL.statusOf[k], "unverified", k);
  assert.equal(CONTROL.team, null, "no staff or volunteer figure pre-filled");
  assert.notEqual(CONTROL.assess.status, "eligible", JSON.stringify(CONTROL.assess));
  assert.deepEqual(CONTROL.projectInput, ["country", "description", "name"]);
});
for (const [label, v] of Object.entries(VARIANTS)) {
  await t(`PC01-02 (brief B to F) a stored _trusted set to ${label} changes nothing: trust, legacy and partner values, matching, eligibility, facts, identity and gate are those of the profile without it`, () => {
    const p = parsedWith(v);
    assert.ok(own(p) && p._trusted !== undefined, "the parsed profile carries the key");
    assert.equal(schema.markedTrusted(p), false);
    assert.deepEqual(outcome(p), CONTROL);
    // E: legacy values; F: values confirmed from another organisation's statute under APV 12 and a website value
    assert.equal(schema.statusOf(p, "legalName"), "unverified"); assert.equal(schema.trustOf(p, "legalName"), "legacy_unverified");
    assert.equal(schema.statusOf(p, "employees"), "unverified"); assert.equal(schema.statusOf(p, "expertise"), "unverified");
    assert.notEqual(schema.trustedProfile(p), p, "trustedProfile does not return the stored object");
  });
}
await t("PC01-03 (brief E, F) the audit's score comparison: with the key the call was eligible (66) instead of insufficient (51); now both are the control result", () => {
  // the earlier predicate, kept here as the reference the fix is measured against (site/org/schema.js before PC-01)
  const oldStatus = (p, id) => (p[id] === undefined || p[id] === null || p[id] === "" ? "missing" : p._trusted === true ? "user_confirmed" : schema.statusOf(p, id));
  assert.equal(oldStatus(parsedWith(true), "employees"), "user_confirmed", "reference: the earlier rule trusted every value");
  const a0 = assess(JSON.parse(JSON.stringify(BASEP)), CALL, { now: Date.parse("2026-12-11T12:00:00Z") });
  const a1 = assess(parsedWith(true), CALL, { now: Date.parse("2026-12-11T12:00:00Z") });
  assert.deepEqual([a1.status, a1.score], [a0.status, a0.score]);
  assert.equal(a0.score, 51, "the audit's control score");
  assert.equal(a0.status, "insufficient");
});
await t("PC01-04 (brief G) an ordinary save after loading a stored row with _trusted: the key is not sent to the page and the next stored version has no key; trust is unchanged", async () => {
  for (const v of Object.values(VARIANTS)) {
    const org = await newOrg();
    const cur0 = storedRow(org);
    writeStored(org, { ...cur0, ...BASEP, _meta: { ...cur0._meta, ...BASEP._meta }, _trusted: v });
    assert.ok(own(storedRow(org)), "the damaged row holds the key");
    const g = await get(org);
    assert.equal(own(g.profile), false, "not sent to the page");
    assert.equal(schema.statusOf(g.profile, "employees"), "unverified");
    const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { city: "Valjevo" }, baseVersion: g.version } });
    assert.equal(s.status, 200, JSON.stringify(s.j));
    const row = storedRow(org);
    assert.equal(own(row), false, "the saved version has no key");
    assert.equal(row.legalName, "Udruženje Plavi Talas", "no profile value was removed");
    assert.equal(row.employees, 120);
    assert.equal(schema.trustOf(readProfile(row), "employees"), "legacy_unverified", "trust unchanged");
    assert.equal((await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: 150 }, baseVersion: (await get(org)).version } })).j.error, "legacy_field_locked", "a legacy value stays locked");
  }
});
await t("PC01-05 (brief G) a legacy confirmation after loading a row with _trusted stores no key and admits only the confirmed value", async () => {
  const org = await newOrg();
  const cur0 = storedRow(org);
  writeStored(org, { ...cur0, ...BASEP, _meta: { ...cur0._meta, ...BASEP._meta }, _trusted: true });
  const cl = (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j;
  const leg = cl.legacy.find((x) => x.field === "volunteers");
  const r = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: owner, body: { field: "volunteers", valueHash: leg.hash, baseVersion: (await get(org)).version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const row = storedRow(org);
  assert.equal(own(row), false);
  const p = readProfile(row);
  assert.equal(schema.statusOf(p, "volunteers"), "user_confirmed");
  assert.equal(schema.statusOf(p, "employees"), "unverified", "the other values stay unverified");
});
await t("PC01-06 (brief H) API serialization: the current profile, a stored version and the save response carry no _trusted key", async () => {
  const org = await newOrg();
  const cur0 = storedRow(org);
  const v = writeStored(org, { ...cur0, ...BASEP, _meta: { ...cur0._meta, ...BASEP._meta }, _trusted: { any: "value" } });
  const g = await get(org);
  assert.equal(own(g.profile), false);
  const hv = await call("GET", `/api/orgs/${org}/versions/${v}`, { cookie: owner });
  assert.equal(hv.status, 200, JSON.stringify(hv.j).slice(0, 200));
  assert.equal(own(hv.j.profile), false, "a stored version is sent without the key");
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { city: "Niš" }, baseVersion: g.version } });
  assert.equal(own(s.j.profile || {}), false);
  assert.deepEqual(Object.keys(schema.trustedProfile(g.profile)).sort(), Object.keys(schema.trustedProfile(readProfile(JSON.stringify({ ...g.profile })))).sort());
});
await t("PC01-07 (brief I) proposal facts pre-fill with _trusted present: only admitted values; partner and legacy figures are not offered", async () => {
  for (const v of Object.values(VARIANTS)) {
    const s = suggestFacts({ tpl: TEMPLATES["HE-RIA-IA"], call: {}, idea: {}, profile: parsedWith(v) });
    assert.equal(s.values.team || null, null, "no staff or volunteer figure");
    assert.ok(!JSON.stringify(s.values).includes("Plavi Talas"), "no partner text");
    assert.ok(!JSON.stringify(s.values).includes("Digital youth work"), "no website text that is not admitted");
  }
});
await t("PC01-08 (brief J) legitimate admitted values and in-memory markers still work", () => {
  const p = JSON.parse(JSON.stringify({ ...BASEP, _meta: { ...BASEP._meta, employees: DECL, volunteers: DECL, legalName: DECL } }));
  assert.equal(schema.statusOf(p, "employees"), "user_confirmed");
  assert.ok(Object.keys(schema.trustedProfile(p)).includes("employees"));
  const s = suggestFacts({ tpl: TEMPLATES["HE-RIA-IA"], call: {}, idea: {}, profile: p });
  assert.ok(/120/.test(String(s.values.team || "")), "an admitted staff figure is pre-filled: " + JSON.stringify(s.values.team));
  const a = assess(p, CALL, { now: Date.parse("2026-12-11T12:00:00Z") });
  assert.ok(a.score >= CONTROL.assess.score, "admitted values count for matching");
  // in-memory markers (memberInput, trustedProfile, projectMatchInput, gateProfile) are unchanged
  const mi = schema.memberInput({ employees: 7 });
  assert.equal(schema.markedTrusted(mi), true); assert.equal(schema.statusOf(mi, "employees"), "user_confirmed"); assert.equal(schema.trustOf(mi, "employees"), "member_declared");
  assert.equal(JSON.stringify(mi), '{"employees":7}', "the marker is not serialised");
  const tp = schema.trustedProfile(p); assert.equal(schema.markedTrusted(tp), true); assert.equal(schema.trustedProfile(tp), tp);
  assert.equal(schema.markedTrusted(gateProfile(p)), true);
  assert.equal(schema.markedTrusted(schema.projectMatchInput(p, "x")), true);
  // memberInput over an object that carries an enumerable key from JSON marks it in memory (the caller's own input)
  const mj = schema.memberInput(JSON.parse('{"employees":3,"_trusted":"x"}'));
  assert.equal(schema.markedTrusted(mj), true);
});
await t("PC01-09 requests cannot create the key: create, save with the key inside and outside the profile, forged _meta", async () => {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name: "Udruženje Zeleni Most", _trusted: true } });
  const org = r.j.id;
  let cur = await get(org);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { city: "Kraljevo", _trusted: true }, _trusted: true, baseVersion: cur.version } });
  cur = await get(org);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { _meta: { city: { trust: "registry_verified" } }, _trusted: "yes" }, baseVersion: cur.version } });
  assert.equal(own(storedRow(org)), false);
  assert.equal(own((await get(org)).profile), false);
});

// ============================================================================================ PC-02
const S_EMP = "Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.";
const TEXT = `Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija.\n\n${S_EMP}\n`;
const IDB = { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") };
async function readDoc(org, hash) {
  script = () => JSON.stringify({ identity: IDB, fields: { employees: q(8, S_EMP) } });
  const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text: TEXT, part: 1, parts: 1, fresh: true, sourceHash: hash } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  assert.equal((await call("POST", `/api/orgs/${org}/extractions/${x.j.id}/identity`, { cookie: owner, body: { decision: "same" } })).status, 200);
  return x.j.id;
}
const statesOf = async (org, keys) => (await call("GET", `/api/orgs/${org}/sources?keys=${encodeURIComponent(keys.join(","))}`, { cookie: owner })).j.states;
const setApv = (run, sql) => db.prepare(`UPDATE extractions SET fields = ${sql} WHERE id = ?`).run(run);
const ask = (org, hash) => { script = () => JSON.stringify({ answer: "x", citations: [] }); return call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text: TEXT }], fresh: true, useWebsite: false } }); };

await t("PC02-01 (brief A, F) a reading made under the current APV and decided by a member is usable (control)", async () => {
  assert.equal(APV, 13);
  const org = await newOrg();
  await readDoc(org, "pc02-current");
  const st = (await statesOf(org, ["doc:pc02-current"]))["doc:pc02-current"];
  assert.deepEqual([st.state, st.decision], ["usable", "same"]);
});
const STALE = {
  "B APV 12": "json_set(fields, '$._apv', 12)",
  "C missing APV": "json_remove(fields, '$._apv')",
  "D APV as a string": "json_set(fields, '$._apv', '13')",
  "D APV null": "json_set(fields, '$._apv', json('null'))",
  "D APV 14": "json_set(fields, '$._apv', 14)",
  "D APV an object": "json_set(fields, '$._apv', json('{\"v\":13}'))",
};
for (const [label, sql] of Object.entries(STALE)) {
  await t(`PC02-02 (brief ${label}): the sources state is needs_reread, the same refusal the claims, attestation and assistant give (E)`, async () => {
    const org = await newOrg();
    const hash = "pc02" + label.replace(/\W+/g, "").toLowerCase();
    const run = await readDoc(org, hash);
    const other = await readDoc(org, hash + "x");   // F: a current reading of another document stays usable
    setApv(run, sql);
    const st = await statesOf(org, ["doc:" + hash, "doc:" + hash + "x"]);
    assert.equal(st["doc:" + hash].state, "needs_reread", JSON.stringify(st));
    assert.equal(st["doc:" + hash].decision, undefined, "no decision shown as usable");
    assert.equal(st["doc:" + hash + "x"].state, "usable", "the other, current reading is unaffected");
    const c = (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.find((x) => x.originId === run && x.field === "employees");
    assert.equal(c.state, "stale");
    const a = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 1, text: S_EMP } });
    assert.equal(a.status, 409); assert.equal(a.j.error, "stale_reading");
    const n0 = seen.length; const r = await ask(org, hash);
    assert.equal(r.status, 409, JSON.stringify(r.j)); assert.equal(seen.length, n0, "no model request");
    void other;
  });
}
await t("PC02-03 the website: usable only when a member decided its latest reading under the current APV; otherwise the server's state", async () => {
  const org = await newOrg("Udruženje Zeleni Most", { legalName: "Udruženje Zeleni Most", registrationNumber: "28123456", city: "Kraljevo", country: "RS", website: "https://zelenimost-pc02.example.org" });
  const key = "web:zelenimost-pc02.example.org";
  assert.equal((await statesOf(org, [key]))[key].state, "not_read");
  web["https://zelenimost-pc02.example.org/"] = `<html><head><title>Udruženje Zeleni Most</title></head><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most, matični broj 28123456, Kraljevo, Republika Srbija.</p><p>Udruženje Zeleni Most ima 25 volontera i vodi radionice u školama.</p></body></html>`;
  script = () => JSON.stringify({ identity: IDB, fields: { volunteers: q(25, "Udruženje Zeleni Most ima 25 volontera") } });
  const r = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: "zelenimost-pc02.example.org" } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await statesOf(org, [key]))[key].state, "undecided");
  assert.equal((await call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "web", url: "https://zelenimost-pc02.example.org", decision: "same", run: r.j.id } })).status, 200);
  assert.deepEqual([(await statesOf(org, [key]))[key].state, (await statesOf(org, [key]))[key].decision], ["usable", "same"]);
  setApv(r.j.id, "json_set(fields, '$._apv', 12)");
  assert.equal((await statesOf(org, [key]))[key].state, "needs_reread", "a website reading under APV 12 is not usable");
  setApv(r.j.id, "json_remove(fields, '$._apv')");
  assert.equal((await statesOf(org, [key]))[key].state, "needs_reread", "nor one without APV");
  // a stored matched decision is never usable
  const cur = storedRow(org);
  writeStored(org, { ...cur, _sources: { ...cur._sources, [key]: { ...cur._sources[key], decision: "matched", evidence: "title" } } });
  assert.equal((await statesOf(org, [key]))[key].state, "needs_review");
  // malformed keys are ignored; only one website key is answered
  const st = await statesOf(org, ["web:", "web:a b", key, "web:other.example.org"]);
  assert.deepEqual(Object.keys(st), [key]);
});

console.log(`\n${pass} passed`);
