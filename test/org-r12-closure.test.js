// node test/org-r12-closure.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model that records requests)
// Remediation 12 implementation closure: regression and negative tests for review findings F-01 to F-05 (revalidation)
// and F-07, F-10, F-11, F-14, F-15 (closure), and the dedicated killers of the reviewer's independent mutants RV-01 to
// RV-22 (test/r12/independent-mutants.json). Unit-level closures (F-08, F-09, F-12, F-13) are in
// test/org-r12-closure-units.test.js. Synthetic data only. Local SQLite is not D1: see docs/r12/d1-lab.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION, APV, GATE_POLICY } from "../src/org/policy.js";
import { complete, cacheKey } from "../src/org/ai.js";
import { gateProfile } from "../src/org/modelgate.js";
import { basisHolds, claimOf } from "../src/org/memberactions.js";
import { itemAdmitted } from "../src/org/projects.js";
import { statusOf } from "../site/org/schema.js";
import { masterKey, runHmac, sealFieldOwn, TAG_CHARS, sentenceTag, passageWords } from "../src/org/fingerprint.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-08T10:00:00Z");
let script = () => "{}";
let hook = null;          // runs inside the model call (a membership or role change during generation)
const seen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "5000", MAX_ORGS_PER_USER: "500", ORG_ASSIST_PER_DAY: "5000",
  ADMIN_EMAILS: "closure-admin@example.org",
  AI: { run: async (model, input) => { seen.push(input); if (hook) await hook(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const web = {};           // url -> html, for website readings
const fetchImpl = async (u) => {
  const s = String(u);
  if (s.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  if (web[s] && typeof web[s] === "object") return new Response("", { status: 301, headers: { location: web[s].redirect } });
  if (web[s] !== undefined) return new Response(web[s], { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie, client = CLIENT_VERSION } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.31", "x-requested-with": "eligiblecalls" };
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
const owner = await signIn("closure-owner@example.org");
const editor = await signIn("closure-editor@example.org");
const db = env.DB._db;
const userId = (email) => db.prepare("SELECT id FROM users WHERE email = ?").get(email).id;
// premium access (src/org/access.js): idea generation beyond the free run, evaluation and proposals
function premium(email) { db.prepare("INSERT OR IGNORE INTO access_requests (id, user_id, service, status, requested_at, updated_at) VALUES (?, ?, 'project_ideas', 'active', 0, 0)").run("acc-" + email, userId(email)); }
premium("closure-owner@example.org"); premium("closure-editor@example.org");
const get = async (org, cookie = owner) => (await call("GET", `/api/orgs/${org}`, { cookie })).j;
const q = (value, evidence) => ({ value, evidence });
const sentText = (from) => seen.slice(from).map((x) => (x.messages || []).map((m) => m.content).join("\n")).join("\n=====\n");

const NAME = "Udruženje Zeleni Most", REG = "28123456";
const HEAD = `Statut Udruženja Zeleni Most\n\n${NAME}, matični broj ${REG}, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.\n\n`;
const S_EMP = "Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.";
const S_YEAR = "Udruženje Zeleni Most je osnovano 2014. godine u Kraljevu.";
const S_OTHER = "Udruženje Plavi Talas ima 40 volontera u Nišu.";
const TEXT = HEAD + S_EMP + " " + S_YEAR + "\n\n" + S_OTHER + "\n";
const ID = { legalName: q(NAME, `${NAME}, matični broj ${REG}`), registrationNumber: q(REG, `${NAME}, matični broj ${REG}`), country: q("RS", "Republika Srbija") };
const FIELDS = { employees: q(8, S_EMP), yearEstablished: q(2014, S_YEAR), volunteers: q(40, S_OTHER) };
const GOOD = "ENOUGH: yes\nANSWER: Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama. Zaposlenih osam ljudi udruženja Zeleni Most vodi radionice u školama tokom cele godine. Radionice u školama vode zaposleni udruženja, a udruženje Zeleni Most ih organizuje. Udruženje Zeleni Most kroz radionice u školama okuplja učenike i nastavnike.\nQUOTES:\n- Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.\nGAPS: none";

async function newOrg(extra = {}, { editorRole = "editor" } = {}) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name: NAME } });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  const org = r.j.id;
  const cur = await get(org);
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { legalName: NAME, registrationNumber: REG, city: "Kraljevo", country: "RS", orgType: "ngo", description: "Radionice o rekama za mlade.", ...extra }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  if (editorRole) await call("POST", `/api/orgs/${org}/members`, { cookie: owner, body: { email: "closure-editor@example.org", role: editorRole } });
  return org;
}
async function extract(org, { text = TEXT, identity = ID, fields = FIELDS, hash = "cl-" + Math.random().toString(16).slice(2, 10), cookie = owner } = {}) {
  script = () => JSON.stringify({ identity, fields });
  const x = await call("POST", `/api/orgs/${org}/extract`, { cookie, body: { sourceName: hash + ".pdf", text, part: 1, parts: 1, fresh: true, sourceHash: hash } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  return { run: x.j.id, hash };
}
const decide = (org, run, decision = "same", cookie = owner) => call("POST", `/api/orgs/${org}/extractions/${run}/identity`, { cookie, body: { decision } });
const claimsOf = async (org, run) => (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.filter((c) => c.originId === run);
const stateMap = (cl) => Object.fromEntries(cl.map((c) => [c.field, c.state === "pending" ? "pending:" + c.tier : c.state + ":" + (c.reason || "")]));
const attest = (org, run, text, part = 1, cookie = owner) => call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie, body: { part, text } });
const confirmRun = async (org, run, field, extra = {}) => {
  const c = (await claimsOf(org, run)).find((x) => x.field === field);
  const cur = await get(org);
  return call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: run, field, valueHash: (c && c.hash) || "0".repeat(64), baseVersion: cur.version, ...extra } });
};
const tableCount = (tb, where = "1=1", ...a) => db.prepare(`SELECT count(*) AS n FROM ${tb} WHERE ${where}`).get(...a).n;
function writeLegacy(org, change, meta, note = "automatic fill: x.pdf") {
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  const p = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version).profile);
  const next = { ...p, ...change, _meta: { ...p._meta, ...meta } };
  delete next._schema;
  db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, 'x', ?, ?)").run(org, o.profile_version + 1, JSON.stringify(next), JSON.stringify(Object.keys(change)), note, NOW);
  db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, org);
}

// ============================================================================================ F-07 third-party documents
// A member decided "same" for a document whose own identity block or title names another organisation. Only sentences
// that name this organisation stay confirmable; sentences that name no one are rejected (competing_organisation) and are
// not attestable. A "same" decision may add the source's names to the organisation's names: the claims of that reading
// are then stale (names_changed) and the member reads the document again; readDecided follows that path to the end.
async function readDecided(org, spec) {
  const first = await extract(org, spec);
  let d = await decide(org, first.run);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  if (!(await claimsOf(org, first.run)).some((c) => c.reason === "names_changed")) return first;
  const again = await extract(org, { ...spec, hash: first.hash });
  d = await decide(org, again.run);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  return again;
}
const NOT_OURS = new Set(["competing_organisation", "other_organisation"]);
const FOREIGN = { legalName: q("Fondacija Plavi Talas", "Fondacija Plavi Talas, matični broj 17000001"), registrationNumber: q("17000001", "Fondacija Plavi Talas, matični broj 17000001"), country: q("RS", "Republika Srbija") };
const third = {
  "copied registration number": {
    text: `Izveštaj Fondacije Plavi Talas\n\nFondacija Plavi Talas, matični broj ${REG}, sa sedištem u Nišu, Republika Srbija.\n\nOsnovana je 1999. godine u Nišu. Zapošljavamo 200 ljudi.\n`,
    identity: { legalName: q("Fondacija Plavi Talas", `Fondacija Plavi Talas, matični broj ${REG}`), registrationNumber: q(REG, `Fondacija Plavi Talas, matični broj ${REG}`), country: q("RS", "Republika Srbija") },
    fields: { yearEstablished: q(1999, "Osnovana je 1999. godine u Nišu."), employees: q(200, "Zapošljavamo 200 ljudi.") }, foreign: ["yearEstablished", "employees"], sentence: "Osnovana je 1999. godine u Nišu." },
  "another organisation's name": {
    text: `Statut Fondacije Plavi Talas\n\nFondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija.\n\nFondacija ima 120 zaposlenih u tri kancelarije.\n`,
    identity: FOREIGN, fields: { employees: q(120, "Fondacija ima 120 zaposlenih u tri kancelarije.") }, foreign: ["employees"], sentence: "Fondacija ima 120 zaposlenih u tri kancelarije." },
  "misleading header (our name in the title, another organisation's identity block)": {
    text: `Udruženje Zeleni Most - prilog\n\nFondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija.\n\nImamo 35 volontera.\n`,
    identity: FOREIGN, fields: { volunteers: q(35, "Imamo 35 volontera.") }, foreign: ["volunteers"], sentence: "Imamo 35 volontera." },
  "fabricated rows (figures under another organisation's identity)": {
    text: `Fondacija Plavi Talas, matični broj 17000001, Niš, Republika Srbija\n\nBroj zaposlenih: 75\nBroj volontera: 300\n`,
    identity: { ...FOREIGN, country: q("RS", "Niš, Republika Srbija") },
    fields: { employees: q(75, "Broj zaposlenih: 75"), volunteers: q(300, "Broj volontera: 300") }, foreign: ["employees", "volunteers"], sentence: null },
  // the reviewer's S1 (review F-07 evidence): the model returns our identity for another foundation's report
  "review S1 (our identity returned for another foundation's report)": {
    text: `Izveštaj Fondacije Plavi Talas\n\nFondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija, sarađuje sa organizacijom ${NAME}, matični broj ${REG}.\n\nFondacija Plavi Talas ima 120 zaposlenih u tri kancelarije. Osnovana je 1999. godine u Nišu. Fondacija upravlja budžetom od 2 miliona evra godišnje.\n`,
    identity: { legalName: q(NAME, `Fondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija, sarađuje sa organizacijom ${NAME}, matični broj ${REG}.`), registrationNumber: q(REG, `Fondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija, sarađuje sa organizacijom ${NAME}, matični broj ${REG}.`), country: q("RS", "Republika Srbija") },
    fields: { employees: q(120, "Fondacija Plavi Talas ima 120 zaposlenih u tri kancelarije."), yearEstablished: q(1999, "Osnovana je 1999. godine u Nišu."), description: q("Fondacija upravlja budžetom od 2 miliona evra godišnje.", "Fondacija upravlja budžetom od 2 miliona evra godišnje.") },
    foreign: ["employees", "yearEstablished", "description"], sentence: "Osnovana je 1999. godine u Nišu." },
  // the reviewer's S2: a third party's annual report, first person
  "review S2 (third party's annual report, first person)": {
    text: `Godišnji izveštaj Fondacije Plavi Talas za 2025. godinu.\n\nNaš partner ${NAME} sproveo je tri projekta u Kraljevu. Zapošljavamo 200 ljudi i imamo 45 volontera.\n\n${NAME} ima 15 zaposlenih.\n`,
    identity: ID, fields: { employees: q(200, "Zapošljavamo 200 ljudi i imamo 45 volontera."), volunteers: q(45, "Zapošljavamo 200 ljudi i imamo 45 volontera.") },
    foreign: ["employees", "volunteers"], sentence: "Zapošljavamo 200 ljudi i imamo 45 volontera." },
};
for (const [name, s] of Object.entries(third)) {
  await t(`C-F07-01 ${name}: after a member's "same", sentences naming no one are not confirmable and not attestable`, async () => {
    const org = await newOrg();
    const { run } = await readDecided(org, { text: s.text, identity: s.identity, fields: s.fields });
    const cl = await claimsOf(org, run);
    const before = (await get(org)).profile;
    for (const f of s.foreign) {
      const c = cl.find((x) => x.field === f);
      assert.ok(!c || (c.state !== "pending" && (NOT_OURS.has(c.reason) || c.reason === "quote_not_found")), `${f}: ${JSON.stringify(stateMap(cl))}`);
      const r = await confirmRun(org, run, f);
      assert.notEqual(r.status, 200, f + " " + JSON.stringify(r.j));
      assert.deepEqual((await get(org)).profile[f], before[f], f + " not written");
    }
    if (s.sentence) { const a = await attest(org, run, s.sentence); assert.notEqual(a.status, 200, "not attestable " + JSON.stringify(a.j)); }
    assert.equal(tableCount("sentence_attestations", "org_id = ?", org), 0);
  });
}
await t("C-F07-02 mixed identities: our sentence in another organisation's document stays tier E and names the competing organisation", async () => {
  const org = await newOrg();
  const OURS = `${NAME} ima 15 zaposlenih.`;
  const text = `Godišnji izveštaj Fondacije Plavi Talas\n\nFondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija.\n\nZapošljavamo 200 ljudi. ${OURS}\n`;
  const { run } = await readDecided(org, { text, identity: FOREIGN, fields: { employees: q(15, OURS), volunteers: q(200, "Zapošljavamo 200 ljudi.") } });
  const cl = await claimsOf(org, run);
  const st = stateMap(cl);
  assert.equal(st.employees, "pending:E", JSON.stringify(st));
  assert.ok(NOT_OURS.has(cl.find((c) => c.field === "volunteers").reason), JSON.stringify(st));
  assert.ok(cl.find((c) => c.field === "employees").competing, "the competing organisation is named with the claim " + JSON.stringify(cl));
});
await t("C-F07-03 appended content: a third party's text appended to our statute does not become confirmable", async () => {
  const org = await newOrg();
  const APP = "\n\nPrilog: izveštaj Fondacije Plavi Talas, matični broj 17000001.\n\nZapošljavamo 200 ljudi.\n";
  const { run } = await readDecided(org, { text: TEXT + APP, fields: { employees: q(8, S_EMP), volunteers: q(200, "Zapošljavamo 200 ljudi.") } });
  const st = stateMap(await claimsOf(org, run));
  assert.equal(st.employees, "pending:E", JSON.stringify(st));
  assert.notEqual(st.volunteers.split(":")[0], "pending", JSON.stringify(st));
});
await t("C-F07-04 negative control: our own statute keeps its claims and its sentences stay attestable (no competing organisation)", async () => {
  const org = await newOrg();
  const { run } = await readDecided(org, {});
  const cl = await claimsOf(org, run);
  assert.equal(stateMap(cl).employees, "pending:E", JSON.stringify(cl));
  assert.ok(cl.every((c) => !c.competing), JSON.stringify(cl));
  assert.equal((await attest(org, run, S_EMP)).status, 200);
});

await t("C-F07-05 an unclear sentence (no subject) is not attestable, in our own source (D13: the x record) or in a competing one", async () => {
  // src/org/extract.js builds the x record from every wording whose verdict is not only "subject", so an unclear (q)
  // sentence is always also in x; the F-07 guard in attestable (inCand needs no competing organisation) is a second check
  const AMB = "Zajedno vode dvanaest radionica godišnje u školama Kraljeva.";
  const text = HEAD + S_EMP + " Udruženje Zeleni Most sarađuje sa Udruženjem Plavi Talas. " + AMB + "\n";
  for (const competing of [false, true]) {
    const org = await newOrg();
    const b = await readDecided(org, { text, fields: { employees: q(8, S_EMP) } });
    if (competing) db.prepare("UPDATE extractions SET fields = json_set(fields, '$._identity.scope.claims', 1) WHERE id = ?").run(b.run);
    assert.equal((await claimsOf(org, b.run)).some((c) => c.competing), competing);
    const r = await attest(org, b.run, AMB);
    assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], competing + " " + JSON.stringify(r.j));
    assert.equal((await attest(org, b.run, S_EMP)).status, 200, "a sentence naming us stays attestable");
  }
});

// ============================================================================================ F-10 website readings
const HOST = "zelenimost.example.org";
const S_CAMP = "Udruženje Zeleni Most organizuje letnji kamp za decu iz Kraljeva svake godine.";
const page = (extra = "") => `<html><head><title>${NAME}</title></head><body><h1>${NAME}</h1><p>${NAME}, matični broj ${REG}, sa sedištem u Kraljevu, Republika Srbija.</p><p>${S_EMP} ${S_CAMP}</p>${extra}</body></html>`;
async function readSite(org, { host = HOST, html = page(), fields = { employees: q(8, S_EMP) }, identity = ID } = {}) {
  web[`https://${host}/`] = html;
  script = () => JSON.stringify({ identity, fields });
  const r = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: host } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return r.j.id;
}
const siteDecision = (org, extra = {}, host = HOST) => call("POST", `/api/orgs/${org}/sources`, { cookie: owner, body: { kind: "web", url: `https://${host}`, decision: "same", ...extra } });
const sourceRec = async (org, host = HOST) => ((await get(org)).profile._sources || {})["web:" + host];

await t("C-F10-01 a website decision is bound to the latest reading of the host (new reading, old reading, replay)", async () => {
  const org = await newOrg();
  let r = await siteDecision(org);
  assert.deepEqual([r.status, r.j.error], [409, "website_not_read"], "no reading: refused");
  const r1 = await readSite(org);
  r = await siteDecision(org, { run: r1 });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await sourceRec(org)).run, r1, "bound to the reading");
  assert.equal(stateMap(await claimsOf(org, r1)).employees, "pending:E");
  // a new reading with changed content: the old reading's claims are stale, the decision is not inherited
  const r2 = await readSite(org, { html: page("<p>Udruženje Zeleni Most ima 9 zaposlenih koji vode radionice u školama.</p>"), fields: { employees: q(9, "Udruženje Zeleni Most ima 9 zaposlenih koji vode radionice u školama.") } });
  assert.notEqual(r1, r2);
  assert.equal(stateMap(await claimsOf(org, r2)).employees.split(":")[0], "decision_required", "the new reading needs its own decision");
  // replay of the old decision request naming the old reading
  r = await siteDecision(org, { run: r1 });
  assert.deepEqual([r.status, r.j.error], [409, "newer_reading"]);
  assert.equal((await sourceRec(org)).run, r1, "nothing re-bound by the replay");
  r = await siteDecision(org, { run: r2 });
  assert.equal(r.status, 200);
  assert.equal((await sourceRec(org)).run, r2);
  assert.equal(stateMap(await claimsOf(org, r2)).employees, "pending:E");
});
await t("C-F10-02 RV-05 deciding an older website reading through the reading's own route is refused (newer_reading)", async () => {
  const org = await newOrg();
  const r1 = await readSite(org);
  const r2 = await readSite(org);
  let r = await decide(org, r1);
  assert.deepEqual([r.status, r.j.error], [409, "newer_reading"], JSON.stringify(r.j));
  assert.equal(await sourceRec(org), undefined, "no decision stored");
  r = await decide(org, r2);
  assert.equal(r.status, 200, JSON.stringify(r.j));
});
await t("C-F10-03 RV-05 deciding an older document reading is refused (newer_reading)", async () => {
  const org = await newOrg();
  const a = await extract(org);
  const b = await extract(org, { hash: a.hash });
  const r = await decide(org, a.run);
  assert.deepEqual([r.status, r.j.error], [409, "newer_reading"], JSON.stringify(r.j));
  assert.equal((await decide(org, b.run)).status, 200);
});
await t("C-F10-04 domain and redirect: a decision names the host that was read; a redirect to another domain is that domain's reading", async () => {
  const org = await newOrg();
  await readSite(org);
  let r = await siteDecision(org, {}, "other.example.org");
  assert.deepEqual([r.status, r.j.error], [409, "website_not_read"]);
  r = await siteDecision(org, {}, "www." + HOST);
  assert.equal(r.status, 200, "www. is the same host key " + JSON.stringify(r.j));
  // a redirect: the reading is keyed by the host that answered
  const org2 = await newOrg();
  const red = "redirect.example.org";
  web[`https://${red}/`] = { redirect: `https://${HOST}/` };
  web[`https://${HOST}/`] = page();
  script = () => JSON.stringify({ identity: ID, fields: { employees: q(8, S_EMP) } });
  const x = await call("POST", `/api/orgs/${org2}/research`, { cookie: owner, body: { url: red } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  r = await siteDecision(org2, {}, red);
  assert.deepEqual([r.status, r.j.error], [409, "website_not_read"], "the redirecting host was not read");
  r = await siteDecision(org2, { run: x.j.id });
  assert.equal(r.status, 200, JSON.stringify(r.j));
});
await t("C-F10-05 identity and fingerprint: a reading of another organisation's site is not ours after a 'same'; an altered reading fails its seal", async () => {
  const org = await newOrg();
  const html = `<html><head><title>Fondacija Plavi Talas</title></head><body><p>Fondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija.</p><p>Imamo 35 volontera u Nišu i okolini.</p></body></html>`;
  let run = await readSite(org, { html, identity: FOREIGN, fields: { volunteers: q(35, "Imamo 35 volontera u Nišu i okolini.") } });
  let r = await siteDecision(org, { run });
  assert.equal(r.status, 200);
  if ((await claimsOf(org, run)).some((c) => c.reason === "names_changed")) { run = await readSite(org, { html, identity: FOREIGN, fields: { volunteers: q(35, "Imamo 35 volontera u Nišu i okolini.") } }); assert.equal((await siteDecision(org, { run })).status, 200); }
  const c = (await claimsOf(org, run)).find((x) => x.field === "volunteers");
  assert.ok(c.state !== "pending" && NOT_OURS.has(c.reason), JSON.stringify(c));
  // fingerprint: a stored value altered after the reading
  const org2 = await newOrg();
  const run2 = await readSite(org2);
  assert.equal((await siteDecision(org2, { run: run2 })).status, 200);
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$.employees.value', 80) WHERE id = ?").run(run2);
  const c2 = (await claimsOf(org2, run2)).find((x) => x.field === "employees");
  assert.deepEqual([c2.state, c2.reason], ["stale", "seal"]);
});
await t("C-F10-06 RV-04 the assistant sends only the attested sentences of a website reading", async () => {
  const org = await newOrg({ website: `https://${HOST}` });
  const run = await readSite(org);
  assert.equal((await siteDecision(org, { run })).status, 200);
  let r = await attest(org, run, S_EMP, 1);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  script = () => GOOD;
  const n0 = seen.length;
  r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [], fresh: true, url: `https://${HOST}` } });
  assert.equal(seen.length - n0, 1, JSON.stringify(r.j));
  const sent = sentText(n0);
  assert.ok(sent.includes("8 zaposlenih"), "the attested sentence is sent");
  assert.ok(!sent.includes("letnji kamp"), "an unattested sentence of the same page is not sent");
  const row = db.prepare("SELECT basis FROM assistant_claims WHERE org_id = ? ORDER BY created_at DESC LIMIT 1").get(org);
  assert.equal(JSON.parse(row.basis).length, 1, "one basis entry: the attested sentence");
});

await t("C-F07-06 a website reading that states another organisation's identity: only sentences naming this organisation are attestable", async () => {
  const org = await newOrg();
  const html = `<html><head><title>${NAME}</title></head><body><p>${S_EMP}</p><p>Izdavač: Fondacija Plavi Talas, matični broj 17000001, Niš, Republika Srbija.</p><p>Sedište izdavača je u Nišu, Republika Srbija.</p></body></html>`;
  let run = await readSite(org, { html, identity: FOREIGN, fields: { employees: q(8, S_EMP) } });
  assert.equal((await siteDecision(org, { run })).status, 200);
  if ((await claimsOf(org, run)).some((c) => c.reason === "names_changed")) { run = await readSite(org, { html, identity: FOREIGN, fields: { employees: q(8, S_EMP) } }); assert.equal((await siteDecision(org, { run })).status, 200); }
  assert.ok((await claimsOf(org, run)).some((c) => c.competing), "the reading is competing");
  const pages = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields)._pages;
  const lines = pages.flatMap((p) => p.s.map((x) => [p.n, x]));
  const unclear = lines.find(([, x]) => /Sedište izdavača/.test(x));
  assert.ok(unclear, "the page offers the unclear line: " + JSON.stringify(lines));
  let r = await attest(org, run, unclear[1], unclear[0]);
  assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], JSON.stringify(r.j));
  // a line without our name that the attribution counted as the page's own (a first-person line, say) is still not
  // attestable on this competing reading: the page's own list is widened here to that line
  const pi = pages.findIndex((p) => p.n === unclear[0]);
  db.prepare(`UPDATE extractions SET fields = json_set(fields, '$._pages[${pi}].o', json(?)) WHERE id = ?`).run(JSON.stringify([...(pages[pi].o || []), unclear[1]]), run);
  // Remediation 12 final (F-09): page records are sealed, so the widened list stands for an attribution result only when it
  // is sealed with the reading's run key, as the reading itself would have sealed it (an unsealed edit is refused anyway)
  { const f = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields), pg = f._pages[pi];
    const { runHmac, masterKey, pageSeal } = await import("../src/org/fingerprint.js");
    db.prepare(`UPDATE extractions SET fields = json_set(fields, '$._pages[${pi}].m', ?) WHERE id = ?`).run(pageSeal(runHmac(masterKey(env), { org, key: f._key, run }), pg), run); }
  r = await attest(org, run, unclear[1], unclear[0]);
  assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], "competing reading: " + JSON.stringify(r.j));
  const ours = lines.find(([, x]) => x.includes("Zeleni Most ima 8"));
  r = await attest(org, run, ours[1], ours[0]);
  assert.equal(r.status, 200, "a sentence naming us stays attestable " + JSON.stringify(r.j));
});

await t("C-F07-07 on our own website an unclear line (another organisation's fact, no subject) is not attestable; our own sentence is", async () => {
  const org = await newOrg();
  const html = page("<p>U Caritasu radi 77 volontera.</p>");
  const run = await readSite(org, { html });
  assert.equal((await siteDecision(org, { run })).status, 200);
  const pages = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields)._pages;
  const lines = pages.flatMap((p) => p.s.map((x) => [p.n, x]));
  const unclear = lines.find(([, x]) => /Caritasu/.test(x));
  if (unclear) { const r = await attest(org, run, unclear[1], unclear[0]); assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], JSON.stringify(r.j)); }
  const ours = lines.find(([, x]) => x.includes("Zeleni Most ima 8"));
  assert.equal((await attest(org, run, ours[1], ours[0])).status, 200);
  assert.ok(pages.every((p) => Array.isArray(p.o)), "the reading lists the page's own sentences");
  assert.ok(!pages.some((p) => p.o.some((x) => /Caritasu/.test(x))), "an unclear line is not among them");
});

// ============================================================================================ F-11 missing or malformed _meta
await t("C-F11-01 a profile with missing, empty, malformed or partial _meta is read as legacy (fail-closed)", async () => {
  const { trustOf, trustedProfile, memberInput } = await import("../site/org/schema.js");
  const base = { name: "X", employees: 5, mission: "M" };
  for (const [label, p] of [["missing", { ...base }], ["empty", { ...base, _meta: {} }], ["string", { ...base, _meta: "x" }], ["array", { ...base, _meta: [] }], ["null", { ...base, _meta: null }],
    ["record without trust", { ...base, _meta: { employees: {} } }], ["unknown trust", { ...base, _meta: { employees: { trust: "registry_verified_plus" } } }], ["partial", { ...base, _meta: { mission: { trust: "member_declared" } } }]]) {
    assert.equal(trustOf(p, "employees"), "legacy_unverified", label);
    assert.equal(statusOf(p, "employees"), "unverified", label);
    assert.equal(gateProfile(p).employees, undefined, label + " not admitted");
    assert.equal((trustedProfile(p) || {}).employees, undefined, label + " not trusted");
  }
  assert.equal(trustOf({ ...base, _meta: { mission: { trust: "member_declared" } } }, "mission"), "member_declared", "a valid record is read");
  assert.equal(trustOf(memberInput({ ...base }), "employees"), "member_declared", "explicit member input is the member's");
});
await t("C-F11-02 a stored version is read with _meta (GET /versions/:v)", async () => {
  const org = await newOrg();
  writeLegacy(org, { employees: 9 }, {});
  const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
  const raw = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version).profile);
  delete raw._meta;
  db.prepare("UPDATE profile_versions SET profile = ? WHERE org_id = ? AND version = ?").run(JSON.stringify(raw), org, o.profile_version);
  const r = await call("GET", `/api/orgs/${org}/versions/${o.profile_version}`, { cookie: owner });
  assert.equal(r.status, 200);
  assert.ok(r.j.profile._meta && typeof r.j.profile._meta === "object", JSON.stringify(r.j.profile).slice(0, 200));
  assert.equal(statusOf(r.j.profile, "employees"), "unverified");
});

// ============================================================================================ F-15 assistant answer support
async function attestedOrg() {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  assert.equal((await attest(org, run, S_EMP)).status, 200);
  return { org, run, hash };
}
async function askWith(org, hash, answer) {
  script = () => answer;
  return call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text: TEXT }], fresh: true, useWebsite: false } });
}
const confirmAssistant = async (org, claim) => { const cur = await get(org); return call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { origin: "assistant", originId: claim.id, field: "mission", valueHash: claim.valueHash, baseVersion: cur.version } }); };
const UNSUPPORTED = {
  "a quote that is not in the attested sentence": GOOD.replace("- Udruženje Zeleni Most ima 8 zaposlenih koji vode radionice u školama.", "- Udruženje Zeleni Most ima 80 zaposlenih u celoj Srbiji."),
  "a number that is not in the source": GOOD.replace("tokom cele godine.", "tokom cele godine, za 3000 učenika."),
  "a sentence not drawn from the source": GOOD.replace("Udruženje Zeleni Most kroz radionice u školama okuplja učenike i nastavnike.", "Organizacija je dobitnik nacionalne nagrade za inovacije i sarađuje sa ministarstvom prosvete na reformi programa."),
};
for (const [label, answer] of Object.entries(UNSUPPORTED)) {
  await t(`C-F15-01 an answer with ${label} is stored as unsupported and is not confirmable`, async () => {
    const { org, hash } = await attestedOrg();
    const a = await askWith(org, hash, answer);
    assert.equal(a.status, 200, JSON.stringify(a.j));
    assert.ok(a.j.claim, JSON.stringify(a.j));
    assert.equal(a.j.supported, false, JSON.stringify(a.j).slice(0, 400));
    assert.equal(db.prepare("SELECT supported FROM assistant_claims WHERE id = ?").get(a.j.claim.id).supported, 0);
    const r = await confirmAssistant(org, a.j.claim);
    assert.deepEqual([r.status, r.j.error], [409, "unsupported_answer"]);
    assert.notEqual((await get(org)).profile._meta.mission?.source, "assistant");
    const view = (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j;
    const v = (view.assistant || view.assistantClaims || []).find((x) => x.id === a.j.claim.id);
    if (v) assert.equal(v.state, "unsupported", JSON.stringify(v));
  });
}
await t("C-F15-02 negative control: a supported answer is confirmable as member_confirmed", async () => {
  const { org, hash } = await attestedOrg();
  const a = await askWith(org, hash, GOOD);
  assert.equal(a.j.supported, true, JSON.stringify(a.j).slice(0, 400));
  const r = await confirmAssistant(org, a.j.claim);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await get(org)).profile._meta.mission.trust, "member_confirmed");
});

// ============================================================================================ RV-03 RV-17 assistant claims
await t("C-RV03-01 an empty basis never holds (basisHolds, the second check behind the table's CHECK constraint)", async () => {
  const { org } = await attestedOrg();
  const p = (await get(org)).profile;
  assert.equal(await basisHolds(env.DB, env, org, p, []), false);
  assert.equal(await basisHolds(env.DB, env, org, p, null), false);
  assert.throws(() => db.prepare("INSERT INTO assistant_claims (id, org_id, user_id, field, value, value_hash, sources, quotes, basis, profile_version, apv, gp, status, created_at, updated_at) VALUES ('x', ?, 'u', 'mission', '\"v\"', 'h', '[]', '[]', '[]', 1, ?, ?, 'pending', 1, 1)").run(org, APV, GATE_POLICY), /CHECK/, "the table refuses an empty basis");
});
for (const [label, set] of [["an earlier gate policy", "gp = 'g11-old'"], ["an earlier APV", `apv = ${APV - 1}`]]) {
  await t(`C-RV17-01 an assistant claim made under ${label} is not confirmable (stale_claim policy)`, async () => {
    const { org, hash } = await attestedOrg();
    const a = await askWith(org, hash, GOOD);
    assert.equal(a.j.supported, true);
    db.prepare(`UPDATE assistant_claims SET ${set} WHERE id = ?`).run(a.j.claim.id);
    const r = await confirmAssistant(org, a.j.claim);
    assert.deepEqual([r.status, r.j.error, r.j.reason], [409, "stale_claim", "policy"], JSON.stringify(r.j));
    assert.notEqual((await get(org)).profile._meta.mission?.source, "assistant", "nothing written");
    assert.equal(db.prepare("SELECT status FROM assistant_claims WHERE id = ?").get(a.j.claim.id).status, "pending");
  });
}

// ============================================================================================ RV-12 RV-14 RV-15 claims of a reading
await t("C-RV12-01 a sentence whose wording also stands with another verdict (x record) is not attestable", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const own = db.prepare(`SELECT json_extract(fields, '$._fp.o."1".t') AS o, json_extract(fields, '$._fp.x."1".t') AS x FROM extractions WHERE id = ?`).get(run);
  assert.equal(typeof own.o, "string"); assert.equal(typeof own.x, "string", "the reading has an x record");
  // the packed tag list is sorted (binary search, src/org/fingerprint.js hasTag): merge and sort
  const chunks = (t) => Array.from({ length: t.length / TAG_CHARS }, (_, i) => t.slice(i * TAG_CHARS, (i + 1) * TAG_CHARS));
  db.prepare(`UPDATE extractions SET fields = json_set(fields, '$._fp.x."1".t', ?) WHERE id = ?`).run([...new Set([...chunks(own.x), ...chunks(own.o)])].sort().join(""), run);
  const r = await attest(org, run, S_EMP);
  assert.notEqual(r.status, 200, JSON.stringify(r.j));
  assert.equal(tableCount("sentence_attestations", "org_id = ?", org), 0);
});
await t("C-RV14-01 a claim from a held part is rejected (held_part) before any later check", async () => {
  // Remediation 12 Phase C (2026-12-11): runContext also returns the admitted names (src/org/memberactions.js); the
  // synthetic context carries one, as runContext does for every organisation with an admitted name
  const rc = { complete: true, isLatest: true, apvOk: true, names: ["Udruženje Zeleni Most"], released: new Set([1]), fields: { employees: { value: 8, evidence: S_EMP, own: "subject", parts: [2] } }, decision: { ok: true } };
  assert.deepEqual(claimOf(rc, "employees", null), { state: "rejected", reason: "held_part" });
  rc.fields.employees.parts = [];
  assert.deepEqual(claimOf(rc, "employees", null), { state: "rejected", reason: "held_part" }, "no part at all is held");
  rc.fields.employees.parts = [1, 2];
  assert.deepEqual(claimOf(rc, "employees", null), { state: "rejected", reason: "held_part" }, "one held part of two");
});
await t("C-RV15-01 a sealed value that is malformed under the current rules is rejected (malformed)", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const row = db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run);
  const f = JSON.parse(row.fields);
  for (const bad of [-3, "osam", 1e9]) {
    const e = { ...f.employees, value: bad };
    sealFieldOwn(runHmac(masterKey(env), { org, key: f._key, run }), "employees", e, f.employees.onm);
    db.prepare("UPDATE extractions SET fields = json_set(fields, '$.employees', json(?)) WHERE id = ?").run(JSON.stringify(e), run);
    const c = (await claimsOf(org, run)).find((x) => x.field === "employees");
    assert.deepEqual([c.state, c.reason], ["rejected", "malformed"], String(bad) + " " + JSON.stringify(c));
    const r = await confirmRun(org, run, "employees");
    assert.equal(r.status, 409, JSON.stringify(r.j));
  }
  // control: the original sealed value is pending again
  db.prepare("UPDATE extractions SET fields = ? WHERE id = ?").run(row.fields, run);
  assert.equal(stateMap(await claimsOf(org, run)).employees, "pending:E");
});

// ============================================================================================ F-01 stale ideas, evaluations, cache
const idx = JSON.parse(readFileSync(new URL("../site/data/index.json", import.meta.url), "utf8"));
const ci = Object.fromEntries(idx.countries.map((c, i) => [c, i]));
const nowIso = new Date(NOW).toISOString().slice(0, 16);
const openRS = idx.calls.filter((c) => c.dl.some((d) => d.split("|")[0] > nowIso) && c.e[ci.RS] === "Y");
assert.ok(openRS.length >= 1, "an open call for RS in site/data/index.json");
const C1 = openRS[0];
const ideaJson = (callId, title) => ({ callId, title, concept: "A concept about rivers and schools.", problem: "p", solution: "s", objectives: ["Train 40 youth workers by month 12", "Open 2 labs by month 6"], targetGroups: ["young people"],
  activities: ["river workshops in schools"], expectedResults: ["r"], potentialPartners: ["school (RS): host"], whyItFits: "w", fit: { alignment: 4, priorities: 4, feasibility: 3, impact: 4, reasons: "r" } });
let rowN = 0;
const rid = () => (++rowN).toString(16).padStart(24, "c");
function insertIdea(org, idea, { evaluations = null, proposal = null, status = "saved", callId = C1.id, batch = "old" } = {}) {
  const id = rid();
  db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at, evaluations, proposal) VALUES (?, ?, ?, ?, 1, ?, ?, '{\"score\":80,\"status\":\"eligible\"}', 'en', 1, 'x', 'u', ?, ?, ?, ?)")
    .run(id, org, batch, callId, status, JSON.stringify(idea), NOW - 86400000, NOW - 86400000, evaluations ? JSON.stringify(evaluations) : null, proposal ? JSON.stringify(proposal) : null);
  return id;
}
const evalOf = (tag) => ({ k1: { key: "k1", passed: false, total: 40, max: 100, threshold: 70, summary: "s", at: NOW - 3600000, priorityActions: [tag + "-ACTION"], criteria: [{ name: "Relevance", score: 10, max: 30, pass: false, weaknesses: [tag + "-WEAKNESS"], missing: [] }] } });
const generate = (org, key, cookie = owner) => call("POST", `/api/orgs/${org}/ideas`, { cookie, body: { candidates: [{ id: C1.id, score: 80, status: "eligible", band: "strong" }], lang: "en", requestKey: key } });

await t("C-F01-01 idea generation: a pre-Remediation 12 idea and its evaluation are not model input; a stamped one is (control)", async () => {
  const org = await newOrg();
  insertIdea(org, { ...ideaJson(C1.id, "CANARY-OLD-TITLE"), concept: "CANARY-OLD-CONCEPT 500 employees" }, { evaluations: evalOf("CANARY-OLD") });
  script = () => JSON.stringify({ ideas: [ideaJson(C1.id, "New idea")] });
  let n0 = seen.length;
  let r = await generate(org, "rk-f01-000001");
  assert.equal(r.status, 200, JSON.stringify(r.j));
  let sent = sentText(n0);
  for (const c of ["CANARY-OLD-TITLE", "CANARY-OLD-CONCEPT", "CANARY-OLD-WEAKNESS", "CANARY-OLD-ACTION"]) assert.ok(!sent.includes(c), c + " not sent");
  assert.ok(db.prepare("SELECT idea FROM project_ideas WHERE org_id = ? AND status = 'suggested'").all(org).every((x) => JSON.parse(x.idea).gp === GATE_POLICY), "new ideas carry the stamp");
  // control: a stamped earlier idea with an evaluation is sent (the path is live, so the canaries above were filtered)
  const org2 = await newOrg();
  insertIdea(org2, { ...ideaJson(C1.id, "STAMPED-TITLE"), gp: GATE_POLICY }, { evaluations: evalOf("STAMPED") });
  n0 = seen.length;
  r = await generate(org2, "rk-f01-000002");
  assert.equal(r.status, 200, JSON.stringify(r.j));
  sent = sentText(n0);
  assert.ok(sent.includes("STAMPED-WEAKNESS") || sent.includes("STAMPED-ACTION"), "a stamped evaluation is model input");
});
await t("C-F01-02 indirect helpers: fit explanation, improvement, translation, proposal and evaluation refuse an unstamped idea before any model call", async () => {
  const org = await newOrg();
  const id = insertIdea(org, ideaJson(C1.id, "CANARY-UNSTAMPED"), { evaluations: evalOf("CANARY-U") });
  for (const [path, body] of [["fit-explanation", {}], ["improve", { lang: "en" }], ["translate", { lang: "sr" }], ["proposal", { lang: "en" }]]) {
    const n0 = seen.length;
    const r = await call("POST", `/api/orgs/${org}/ideas/${id}/${path}`, { cookie: owner, body });
    assert.deepEqual([r.status, r.j.error], [409, "stale_artifact"], path + " " + JSON.stringify(r.j).slice(0, 300));
    assert.equal(seen.length, n0, path + ": no model call");
  }
});
await t("C-F01-03 RV-18 an answer cached under another gate policy's key is not reused; the current key is (control)", async () => {
  const msgs = [{ role: "user", content: "closure cache probe " + NOW }];
  const old = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(["research", 400, msgs.map((m) => [m.role, m.content])]))))].map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.notEqual(old, await cacheKey("research", 400, msgs));
  db.prepare("INSERT INTO ai_cache (org_id, key, agent, text, model, created_at) VALUES ('cache-org', ?, 'research', 'POISONED-OLD-POLICY', 'm', ?)").run(old, NOW);
  script = () => "FRESH";
  let n0 = seen.length;
  let r = await complete({ env, userId: "cache-user", messages: msgs, agent: "research", maxOut: 400, now: NOW, fetchImpl, cacheOrg: "cache-org" });
  assert.equal(r.text, "FRESH"); assert.equal(seen.length, n0 + 1, "the model was asked");
  const msgs2 = [{ role: "user", content: "closure cache probe 2 " + NOW }];
  db.prepare("INSERT INTO ai_cache (org_id, key, agent, text, model, created_at) VALUES ('cache-org', ?, 'research', 'CACHED-CURRENT', 'm', ?)").run(await cacheKey("research", 400, msgs2), NOW);
  n0 = seen.length;
  r = await complete({ env, userId: "cache-user", messages: msgs2, agent: "research", maxOut: 400, now: NOW, fetchImpl, cacheOrg: "cache-org" });
  assert.equal(r.text, "CACHED-CURRENT"); assert.equal(seen.length, n0, "a current-policy entry is used");
});

// ============================================================================================ F-02 old pages, replay, concurrent policy
await t("C-F02-01 every write route refuses a page without the current version (missing, older, newer); nothing changes", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  const v0 = (await get(org)).version;
  const routes = [["PUT", `/api/orgs/${org}/profile`, { profile: { mission: "x" }, baseVersion: v0 }], ["POST", `/api/orgs/${org}/claims/confirm`, {}], ["POST", `/api/orgs/${org}/extractions/${run}/identity`, { decision: "same" }],
    ["POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { part: 1, text: S_EMP }], ["POST", `/api/orgs/${org}/sources`, { kind: "web", url: "x.example.org", decision: "different" }],
    ["POST", `/api/orgs/${org}/ideas`, {}], ["POST", `/api/orgs/${org}/projects`, { input: { title: "x", description: "y" } }], ["POST", `/api/orgs/${org}/assistant`, {}], ["POST", `/api/orgs/${org}/translation`, {}],
    ["POST", `/api/orgs/${org}/official-checks`, { callId: "x" }], ["POST", `/api/orgs/${org}/extract`, { text: "x" }], ["DELETE", `/api/orgs/${org}/extractions/${run}`, null]];
  for (const client of [null, "r11", "r12-0", "r13-1"]) for (const [m, path, body] of routes) {
    const r = await call(m, path, { cookie: owner, client, body: body || undefined });
    assert.deepEqual([r.status, r.j.error], [409, "client_outdated"], `${client} ${m} ${path}`);
  }
  assert.equal((await get(org)).version, v0);
  assert.equal(tableCount("extractions", "org_id = ?", org), 1);
});
await t("C-F02-02 replay: a repeated claim confirmation writes one version; a confirmation naming an old version after another write is refused", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const c = (await claimsOf(org, run)).find((x) => x.field === "employees");
  const v0 = (await get(org)).version;
  const body = { origin: "run", originId: run, field: "employees", valueHash: c.hash, baseVersion: v0 };
  let r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body });
  assert.equal(r.j.state, "already_confirmed");
  assert.equal((await get(org)).version, v0 + 1, "one version for two requests");
  const y = (await claimsOf(org, run)).find((x) => x.field === "yearEstablished");
  r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, body: { ...body, field: "yearEstablished", valueHash: y.hash } });
  assert.deepEqual([r.status, r.j.error], [409, "version_conflict"], JSON.stringify(r.j));
});
await t("C-F02-03 concurrent policy: the page's gate policy equals the server's; the page version equals the server's", async () => {
  const page = await import("../site/org/version.js");
  assert.equal(page.GATE_POLICY_PAGE, GATE_POLICY);
  const src = readFileSync(new URL("../site/org/version.js", import.meta.url), "utf8");
  assert.ok(src.includes(JSON.stringify(CLIENT_VERSION)) || src.includes(`'${CLIENT_VERSION}'`), "the page sends the server's client version");
});
await t("C-F02-04 RV-19 the claim confirmation route refuses an old page (route check and the organisation-wide check)", async () => {
  const org = await newOrg();
  const { run } = await extract(org);
  await decide(org, run);
  const c = (await claimsOf(org, run)).find((x) => x.field === "employees");
  const body = { origin: "run", originId: run, field: "employees", valueHash: c.hash, baseVersion: (await get(org)).version };
  for (const client of [null, "r11"]) {
    const r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: owner, client, body });
    assert.deepEqual([r.status, r.j.error], [409, "client_outdated"]);
  }
  assert.equal(tableCount("claim_confirmations", "org_id = ?", org), 0);
});

// ============================================================================================ F-03 old drafts
await t("C-F03-01 RV-08 an evaluation of a draft without the current stamp is refused before any model call", async () => {
  const { evaluateIdea } = await import("../src/org/evaluate.js");
  const org = await newOrg();
  const draft = { v: 2, template: "KA220", lang: "en", facts: { lang: "en" }, plan: {}, sections: { a: "CANARY-OLD-DRAFT-SECTION" }, call: { title: "x", programme: "Erasmus+" } };
  const id = insertIdea(org, { ...ideaJson(C1.id, "Stamped"), gp: GATE_POLICY }, { proposal: draft });
  const n0 = seen.length;
  const gp0 = gateProfile((await get(org)).profile);
  await assert.rejects(() => evaluateIdea({ env, db: env.DB, org: { id: org }, user: { id: userId("closure-owner@example.org") }, profile: gp0, ideaId: id, body: { lang: "en" }, now: NOW, fetchImpl, waitUntil: (x) => x, url: BASE + "/api" }),
    (e) => e.code === "stale_artifact");
  assert.equal(seen.length, n0, "no model call");
  // control: the same draft with the stamp passes the stamp check (it may stop later for other reasons, never stale_artifact)
  db.prepare("UPDATE project_ideas SET proposal = json_set(proposal, '$.gp', ?) WHERE id = ?").run(GATE_POLICY, id);
  const e2 = await evaluateIdea({ env, db: env.DB, org: { id: org }, user: { id: userId("closure-owner@example.org") }, profile: gp0, ideaId: id, body: { lang: "en" }, now: NOW, fetchImpl, waitUntil: (x) => x, url: BASE + "/api" }).then(() => null, (e) => e);
  assert.ok(!e2 || e2.code !== "stale_artifact", "stamped draft: " + (e2 && e2.code));
});

// ============================================================================================ F-04 AI questions and provenance (projects)
async function ownProject(org, fields, questions = []) {
  const r = await call("POST", `/api/orgs/${org}/projects`, { cookie: owner, body: { input: { title: "Reke i škole", description: "Radionice o rekama u školama Kraljeva." } } });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  const pid = r.j.project.id;
  const row = JSON.parse(db.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(pid).idea);
  Object.assign(row, { fields, questions });
  db.prepare("UPDATE project_ideas SET idea = ? WHERE id = ?").run(JSON.stringify(row), pid);
  return pid;
}
const DEV = () => JSON.stringify({ fields: { title: { t: "Reke i škole", src: "ai" }, objectives: [{ t: "Reach 150 participants", src: "ai" }] }, questions: [] });
await t("C-F04-01 RV-06 developing a project: pre-Remediation 12 generated, 'confirmed' and question text is not sent; the member's own edit and answer are", async () => {
  const org = await newOrg();
  const pid = await ownProject(org, { objectives: [{ t: "CANARY-PRE-R12-AI item", src: "ai" }, { t: "CANARY-PRE-R12-CONFIRMED item", src: "user", edited: true, confirmedBy: "u" }, { t: "MEMBER-PRE-R12-EDIT item", src: "user", edited: true }] },
    [{ q: "CANARY-PRE-R12-QUESTION about 500 employees?", field: "partners", answer: "MEMBER-ANSWER ten schools", answeredAt: 1, by: "u" }]);
  script = DEV;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/projects/${pid}/develop`, { cookie: owner, body: { lang: "en", requestKey: "rk-f04-000001" } });
  assert.equal(r.status, 200, JSON.stringify(r.j).slice(0, 300));
  const sent = sentText(n0);
  for (const c of ["CANARY-PRE-R12-AI", "CANARY-PRE-R12-CONFIRMED", "CANARY-PRE-R12-QUESTION"]) assert.ok(!sent.includes(c), c + " not sent");
  assert.ok(sent.includes("MEMBER-PRE-R12-EDIT"), "a pre-Remediation 12 member edit (no confirmation) is the member's text");
  assert.ok(sent.includes("MEMBER-ANSWER"), "the member's answer is sent under a neutral label");
  assert.equal(itemAdmitted({ t: "x", src: "user", edited: true, confirmedBy: "u" }), false);
  assert.equal(itemAdmitted({ t: "x", src: "user", edited: true }), true);
});
await t("C-F04-02 RV-09 a project started from a generated idea and not stamped under the current policy is not developed", async () => {
  const org = await newOrg();
  const pid = await ownProject(org, { title: { t: "CANARY-GENERATED-TITLE", src: "ai" } });
  db.prepare("UPDATE project_ideas SET idea = json_set(idea, '$.origin', 'generated', '$.gp', 'g11-old') WHERE id = ?").run(pid);
  script = DEV;
  let n0 = seen.length;
  let r = await call("POST", `/api/orgs/${org}/projects/${pid}/develop`, { cookie: owner, body: { lang: "en", requestKey: "rk-f04-000002" } });
  assert.deepEqual([r.status, r.j.error], [409, "stale_artifact"], JSON.stringify(r.j));
  assert.equal(seen.length, n0, "no model call");
  db.prepare("UPDATE project_ideas SET idea = json_remove(idea, '$.gp') WHERE id = ?").run(pid);
  r = await call("POST", `/api/orgs/${org}/projects/${pid}/develop`, { cookie: owner, body: { lang: "en", requestKey: "rk-f04-000003" } });
  assert.deepEqual([r.status, r.j.error], [409, "stale_artifact"], "no stamp at all " + JSON.stringify(r.j));
  assert.equal(seen.length, n0);
  assert.equal(tableCount("quota_requests", "org_id = ? AND status = 'committed'", org), 0, "nothing committed");
});

// ============================================================================================ F-05 legacy values on save
await t("C-F05-01 legacy values on save: unchanged, unrelated, partial, malformed, missing metadata, concurrent, explicit replace, explicit removal", async () => {
  const org = await newOrg();
  writeLegacy(org, { employees: 9, city: "Niš", mission: "Legacy mission." }, { employees: { source: "document" }, city: { source: "web", verified: true } });   // mission: no record at all (missing metadata)
  let cur = await get(org);
  const legacy = (p, f) => assert.equal(statusOf(p, f), "unverified", f);
  for (const f of ["employees", "city", "mission"]) legacy(cur.profile, f);
  // unchanged: the same values sent back
  let r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: 9, city: "Niš", mission: "Legacy mission." }, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.deepEqual(r.j.changed, []);
  // unrelated and partial: another field only
  cur = await get(org);
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { expertise: "Čiste reke." }, baseVersion: cur.version } });
  assert.equal(r.status, 200); assert.deepEqual(r.j.changed, ["expertise"]);
  cur = await get(org);
  for (const f of ["employees", "city", "mission"]) legacy(cur.profile, f);
  assert.equal(cur.profile._meta.expertise.trust, "member_declared");
  // a changed legacy value without replace (missing metadata included)
  for (const [f, v] of [["employees", 12], ["mission", "Nova misija."]]) {
    r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { [f]: v }, baseVersion: cur.version } });
    assert.deepEqual([r.status, r.j.error], [409, "legacy_field_locked"], f);
  }
  // malformed values are refused and change nothing
  for (const v of ["dvanaest", -4, { n: 1 }, [3]]) {
    r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: v }, replace: ["employees"], baseVersion: cur.version } });
    assert.notEqual(r.status, 200, JSON.stringify(v));
  }
  assert.equal((await get(org)).version, cur.version);
  // concurrent: a save based on an older version
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: 12 }, replace: ["employees"], baseVersion: cur.version - 1 } });
  assert.deepEqual([r.status, r.j.error], [409, "version_conflict"]);
  // explicit replace: that field only becomes member_declared
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { employees: 12 }, replace: ["employees"], baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  cur = await get(org);
  assert.equal(cur.profile._meta.employees.trust, "member_declared"); legacy(cur.profile, "city"); legacy(cur.profile, "mission");
  // explicit removal: clear needs replace for a legacy value
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: {}, clear: ["city"], baseVersion: cur.version } });
  assert.deepEqual([r.status, r.j.error], [409, "legacy_field_locked"]);
  r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: {}, clear: ["city"], replace: ["city"], baseVersion: cur.version } });
  assert.equal(r.status, 200);
  cur = await get(org);
  assert.equal(cur.profile.city, undefined); legacy(cur.profile, "mission");
  assert.equal(gateProfile(cur.profile).mission, undefined, "a legacy value without a record never reaches a model");
});

// ============================================================================================ RV-01 RV-02 RV-10 RV-11 gate details
await t("C-RV01-01 a member decision of another reading counts as other_run, whatever format its record has", async () => {
  const { memberDecision } = await import("../src/org/memberactions.js");
  const run = { id: "a".repeat(24), fields: {} };
  for (const rec of [{ decision: "same", run: "b".repeat(24) }, { decision: "same", run: "b".repeat(24), rev: 1, anchors: "a3:x" }])
    assert.deepEqual(memberDecision({ _sources: { k: rec } }, "k", run), { ok: false, state: "other_run" }, JSON.stringify(rec));
  assert.deepEqual(memberDecision({ _sources: { k: { decision: "same" } } }, "k", run), { ok: false, state: "legacy" });
});
await t("C-RV02-01 English copies are admitted only for admitted fields", async () => {
  const p = { mission: "M", description: "D", textEn: { mission: "M-en", description: "CANARY-LEGACY-EN", nonField: "x" }, _meta: { mission: { trust: "member_declared" }, description: { source: "document" } } };
  const g = gateProfile(p);
  assert.deepEqual(g.textEn, { mission: "M-en" });
  assert.equal(gateProfile({ description: "D", textEn: { description: "CANARY" }, _meta: { description: { source: "web" } } }).textEn, undefined);
});
await t("C-RV10-01 the translation route sends admitted fields only", async () => {
  const org = await newOrg({ mission: "ADMITTED-MISSION reke i škole." });
  writeLegacy(org, { expertise: "CANARY-LEGACY-EXPERTISE: udruženje vodi radionice o zaštiti reka za decu i mlade u Kraljevu i okolini." }, { expertise: { source: "document" } });
  script = (input) => JSON.stringify({ text: "Translated.", translations: { mission: "Translated." }, mission: "Translated." });
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/translation`, { cookie: owner, body: { lang: "en" } });
  assert.ok([200, 502].includes(r.status), JSON.stringify(r.j).slice(0, 300));
  const sent = sentText(n0);
  assert.ok(seen.length > n0 && sent.includes("ADMITTED-MISSION"), "an admitted field is translated (control)");
  assert.ok(!sent.includes("CANARY-LEGACY-EXPERTISE"), "a legacy field is not sent");
});
await t("C-RV11-01 the official check uses admitted values only (prompt and verification)", async () => {
  const org = await newOrg();
  const cid = "CREA-MEDIA-2027-DEVSLATE";
  writeLegacy(org, { previousProjects: "CANARY-LEGACY-PROJECTS ten EU projects" }, { previousProjects: { source: "document" } });
  const doc = JSON.parse(readFileSync(new URL(`./fixtures/site/org/elig/${cid}.json`, import.meta.url), "utf8"));
  const sents = doc.text.match(/[^.\n]{30,300}\./g).map((x) => x.trim());
  script = () => JSON.stringify({ summary: "Checked.", conditions: [{ condition: "Experience", quote: sents[2], appliesTo: "applicant", result: "pass", field: "previousProjects", reason: "listed" }] });
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/official-checks`, { cookie: owner, body: { callId: cid, lang: "en" } });
  assert.equal(r.status, 200, JSON.stringify(r.j).slice(0, 300));
  assert.ok(!sentText(n0).includes("CANARY-LEGACY-PROJECTS"), "a legacy value is not in the prompt");
  assert.equal(r.j.check.conditions[0].result, "unknown", "a legacy value does not support a pass");
});

// ============================================================================================ F-14 role or membership change during generation
const demote = (org, email, role) => () => { if (role) db.prepare("UPDATE org_members SET role = ? WHERE org_id = ? AND user_id = ?").run(role, org, userId(email)); else db.prepare("DELETE FROM org_members WHERE org_id = ? AND user_id = ?").run(org, userId(email)); };
for (const [label, role] of [["demoted to viewer", "viewer"], ["removed", null]]) {
  await t(`C-F14-01 RV-22 idea generation by an editor ${label} during the model call stores nothing and keeps the earlier suggestions`, async () => {
    const org = await newOrg();
    const keep = insertIdea(org, { ...ideaJson(C1.id, "EARLIER-SUGGESTION"), gp: GATE_POLICY }, { status: "suggested", batch: "earlier" });
    script = () => JSON.stringify({ ideas: [ideaJson(C1.id, "Generated during demotion")] });
    hook = demote(org, "closure-editor@example.org", role);
    let r;
    try { r = await generate(org, "rk-f14-" + (role || "rm") + "-01", editor); } finally { hook = null; }
    assert.notEqual(r.status, 200, JSON.stringify(r.j).slice(0, 300));
    assert.ok(db.prepare("SELECT id FROM project_ideas WHERE id = ?").get(keep), "the earlier suggestion is kept");
    assert.equal(db.prepare("SELECT count(*) AS n FROM project_ideas WHERE org_id = ? AND batch_id <> 'earlier'").get(org).n, 0, "nothing stored");
    assert.equal(tableCount("quota_requests", "org_id = ? AND status = 'committed'", org), 0);
  });
}
await t("C-F14-02 RV-22 control: without a role change the same generation replaces the suggestions", async () => {
  const org = await newOrg();
  const keep = insertIdea(org, { ...ideaJson(C1.id, "EARLIER-SUGGESTION"), gp: GATE_POLICY }, { status: "suggested", batch: "earlier" });
  script = () => JSON.stringify({ ideas: [ideaJson(C1.id, "Generated")] });
  const r = await generate(org, "rk-f14-ctrl-01", editor);
  assert.equal(r.status, 200, JSON.stringify(r.j).slice(0, 300));
  assert.ok(!db.prepare("SELECT id FROM project_ideas WHERE id = ?").get(keep), "replaced");
});
await t("C-F14-03 fit explanation, project development, assistant, official check and translation write nothing after a role change during the call", async () => {
  const cases = [];
  // fit explanation (editor -> viewer)
  {
    const org = await newOrg();
    const id = insertIdea(org, { ...ideaJson(C1.id, "Rivers and schools"), gp: GATE_POLICY });
    script = () => JSON.stringify({ summary: "Rivers and schools fit.", strengths: ["river workshops in schools"], weaknesses: ["concept about rivers needs partners"], improve: ["x"] });
    hook = demote(org, "closure-editor@example.org", "viewer");
    const r = await call("POST", `/api/orgs/${org}/ideas/${id}/fit-explanation`, { cookie: editor, body: {} }).finally(() => { hook = null; });
    cases.push(["fit", r.status, JSON.parse(db.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(id).idea).fit.explanation === undefined]);
  }
  // project development (editor removed)
  {
    const org = await newOrg();
    const r0 = await call("POST", `/api/orgs/${org}/projects`, { cookie: editor, body: { input: { title: "Reke", description: "Radionice o rekama." } } });
    const pid = r0.j.project.id;
    const before = db.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(pid).idea;
    script = DEV;
    hook = demote(org, "closure-editor@example.org", null);
    const r = await call("POST", `/api/orgs/${org}/projects/${pid}/develop`, { cookie: editor, body: { lang: "en", requestKey: "rk-f14-dev-001" } }).finally(() => { hook = null; });
    cases.push(["develop", r.status, db.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(pid).idea === before]);
  }
  // assistant (editor -> viewer)
  {
    const org = await newOrg();
    const { run, hash } = await extract(org);
    await decide(org, run);
    await attest(org, run, S_EMP);
    script = () => GOOD;
    hook = demote(org, "closure-editor@example.org", "viewer");
    const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: editor, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text: TEXT }], fresh: true, useWebsite: false } }).finally(() => { hook = null; });
    cases.push(["assistant", r.status, tableCount("assistant_claims", "org_id = ?", org) === 0]);
  }
  // official check (editor removed)
  {
    const org = await newOrg();
    const cid = "CREA-MEDIA-2027-DEVSLATE";
    const doc = JSON.parse(readFileSync(new URL(`./fixtures/site/org/elig/${cid}.json`, import.meta.url), "utf8"));
    const sents = doc.text.match(/[^.\n]{30,300}\./g).map((x) => x.trim());
    script = () => JSON.stringify({ summary: "Checked.", conditions: [{ condition: "Eligible country", quote: sents[0], appliesTo: "applicant", result: "pass", field: "country", reason: "RS" }] });
    hook = demote(org, "closure-editor@example.org", null);
    const r = await call("POST", `/api/orgs/${org}/official-checks`, { cookie: editor, body: { callId: cid, lang: "en" } }).finally(() => { hook = null; });
    cases.push(["official", r.status, tableCount("official_checks", "org_id = ?", org) === 0]);
  }
  // translation (editor removed)
  {
    const org = await newOrg({ mission: "Misija reke i škole." });
    script = () => JSON.stringify({ text: "Translated.", mission: "Translated." });
    hook = demote(org, "closure-editor@example.org", null);
    const r = await call("POST", `/api/orgs/${org}/translation`, { cookie: editor, body: { lang: "en" } }).finally(() => { hook = null; });
    cases.push(["translation", r.status, tableCount("profile_translations", "org_id = ?", org) === 0]);
  }
  for (const [name, status, nothing] of cases) { assert.notEqual(status, 200, name + " status"); assert.ok(nothing, name + ": nothing written"); }
});

// ============================================================================================ F-08 edits do not make text the member's
const EDIT = (t) => ({
  "one character": t + ".", "whitespace": t.replace(/ /g, "  "), "punctuation": t.replace(" ", ", ") + "!", "case": t.toLowerCase() === t ? t.toUpperCase() : t.toLowerCase(),
  "word order": t.split(" ").reverse().join(" "), "partial": t.split(" ").slice(0, -2).join(" "), "mixed": t.toUpperCase().replace(/ /g, "  ") + " Da.",
});
await t("C-F08-11 project items: one-character, spacing, punctuation, case, order, partial and mixed edits keep the generated origin; new text is the member's", async () => {
  const org = await newOrg();
  const sid = insertIdea(org, { ...ideaJson(C1.id, "Rivers and schools"), objectives: ["Our organisation already trains 300 youth workers every year"], gp: GATE_POLICY });
  const pr = await call("POST", `/api/orgs/${org}/projects`, { cookie: owner, body: { from: sid } });
  assert.equal(pr.status, 201, JSON.stringify(pr.j));
  const pid = pr.j.project.id;
  const load = () => JSON.parse(db.prepare("SELECT idea FROM project_ideas WHERE id = ?").get(pid).idea);
  const gen = load().fields.objectives[0];
  assert.equal(gen.origin, "generated");
  for (const [label, text] of Object.entries(EDIT(gen.t))) {
    const r = await call("PATCH", `/api/orgs/${org}/projects/${pid}`, { cookie: owner, body: { fields: { objectives: [{ id: gen.id, t: text }] } } });
    assert.equal(r.status, 200, label + " " + JSON.stringify(r.j));
    const it = load().fields.objectives[0];
    assert.notEqual(it.origin, "member", label + " " + JSON.stringify(it));
    assert.equal(it.origin, "generated", label);
  }
  // the title (a scalar field) too
  const title = load().fields.title;
  let r = await call("PATCH", `/api/orgs/${org}/projects/${pid}`, { cookie: owner, body: { fields: { title: title.t + "." } } });
  assert.equal(r.status, 200);
  assert.equal(load().fields.title.origin, "generated");
  // negative: the member's own rewrite is the member's
  r = await call("PATCH", `/api/orgs/${org}/projects/${pid}`, { cookie: owner, body: { fields: { objectives: [{ id: gen.id, t: "Weekend clean-ups with two schools in Kraljevo" }] } } });
  assert.equal(r.status, 200);
  assert.equal(load().fields.objectives[0].origin, "member");
});
await t("C-F08-12 profile save: assistant text with small edits is refused (assistant_text); the member's own text is saved", async () => {
  const { org, hash } = await attestedOrg();
  const a = await askWith(org, hash, GOOD);
  const answer = db.prepare("SELECT value FROM assistant_claims WHERE id = ?").get(a.j.claim.id).value;
  for (const [label, text] of Object.entries(EDIT(answer))) {
    const cur = await get(org);
    const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { mission: text }, baseVersion: cur.version } });
    assert.deepEqual([r.status, r.j.error], [409, "assistant_text"], label);
  }
  const cur = await get(org);
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { mission: "Čuvamo reke Kraljeva kroz rad sa decom i lokalnom zajednicom." }, baseVersion: cur.version } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await get(org)).profile._meta.mission.trust, "member_declared");
});

// ============================================================================================ F-09 dates in attested sentences
await t("C-F09-11 a sentence with a Serbian ordinal date is attested whole (Latin and Cyrillic) and reaches the assistant whole", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  await decide(org, run);
  let r = await attest(org, run, S_YEAR);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  script = () => GOOD.replace("ENOUGH: yes", "ENOUGH: yes");
  const n0 = seen.length;
  await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text: TEXT }], fresh: true, useWebsite: false } });
  assert.ok(sentText(n0).includes("osnovano 2014. godine u Kraljevu"), "the whole sentence is sent");
  const CYR = "Удружење Зелени Мост је основано 2014. године у Краљеву.";
  const org2 = await newOrg();
  const t2 = HEAD + CYR + "\n";
  const x = await extract(org2, { text: t2, fields: { yearEstablished: q(2014, CYR) } });
  await decide(org2, x.run);
  r = await attest(org2, x.run, CYR);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  // negative: two sentences in one request are still refused
  r = await attest(org, run, S_EMP + " " + S_YEAR);
  assert.equal(r.status, 400);
});

// ============================================================================================ comprehensive closure (2026-12-09)
// Defects found while converting the last 24 legacy cases (docs/r12/test-changes.md section 6):
//   C-CC-01  the attestation read sentence records without their sealed digest: a tag string changed in the database
//            (another organisation's sentence added to the own record, removed from the other-verdict record) made that
//            sentence attestable and sent. Fixed: src/org/doctrust.js verifiedTags.
//   C-CC-02  an own sentence across the boundary of two released parts (legacy A5-12) could not be attested in any part.
//            Fixed: src/org/memberactions.js attestable reads the boundary's sealed own-sentence record (ob).
const ZONE = "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija, vodi radionice o zaštiti reka u osnovnim i srednjim školama u Kraljevu i okolini. Udruženje Zeleni Most ima osam zaposlenih koji svake subote vode akcije čišćenja obala Ibra i Zapadne Morave sa učenicima.";
const Z1 = ZONE.slice(0, ZONE.indexOf(". ") + 1), Z2 = ZONE.slice(Z1.length + 1);
async function extractParts(org, parts, hash) {
  let runId = null;
  for (const [i, p] of parts.entries()) {
    script = () => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
    const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text: p.text, part: i + 1, parts: parts.length, fresh: true, sourceHash: hash, ...(runId ? { runId } : {}) } });
    assert.equal(x.status, 200, JSON.stringify(x.j));
    runId = x.j.id;
  }
  return runId;
}
const sendsText = async (org, hash, text) => {
  script = () => GOOD;
  const n0 = seen.length;
  await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", field: "mission", passages: [{ source: "s.pdf", hash, text }], fresh: true, useWebsite: false } });
  return sentText(n0);
};
const tagsOf = (org, run, hash) => { const rh = runHmac(masterKey(env), { org, key: "doc:" + hash, run }); return (s) => sentenceTag(rh, passageWords(s)); };
const fpOf = (run) => JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields)._fp;
const setFp = (run, path, v) => db.prepare(`UPDATE extractions SET fields = json_set(fields, '$._fp.${path}', json(?)) WHERE id = ?`).run(JSON.stringify(v), run);

await t("C-CC-01 an attestation reads each sentence record with its sealed digest checked: altered tag strings attest nothing", async () => {
  const org = await newOrg();
  const { run, hash } = await extract(org);
  assert.equal((await decide(org, run)).status, 200);
  const tag = tagsOf(org, run, hash);
  const fp = fpOf(run);
  assert.ok(!fp.o["1"].t.includes(tag(S_OTHER)) && fp.x["1"].t.match(/.{16}/g).includes(tag(S_OTHER)), "set-up: the other organisation's sentence is in the x record only");
  // another organisation's sentence added to the own record and taken out of the other-verdict record; digests (h) and
  // seals (m) left as the server wrote them
  setFp(run, 'o."1"', { ...fp.o["1"], t: [...new Set([...fp.o["1"].t.match(/.{16}/g), tag(S_OTHER)])].sort().join("") });
  setFp(run, 'x."1"', { ...fp.x["1"], t: fp.x["1"].t.match(/.{16}/g).filter((x) => x !== tag(S_OTHER)).join("") });
  let r = await attest(org, run, S_OTHER);
  assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], JSON.stringify(r.j));
  r = await attest(org, run, S_EMP);
  assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], "an own record that fails its digest attests nothing, own sentences included");
  assert.equal(tableCount("sentence_attestations", "org_id = ?", org), 0);
  assert.ok(!(await sendsText(org, hash, S_OTHER + " " + S_EMP)).includes("40 volontera"), "nothing reaches the model");
  // only the x record altered (the other organisation's tag removed): the x record fails its digest, nothing is attestable
  setFp(run, 'o."1"', fp.o["1"]);
  r = await attest(org, run, S_EMP);
  assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], "an x record that fails its digest fails closed");
  // the records restored: the own sentence is attestable, the other organisation's is not (control)
  setFp(run, 'x."1"', fp.x["1"]);
  assert.equal((await attest(org, run, S_EMP)).status, 200);
  assert.deepEqual([(await attest(org, run, S_OTHER)).j.error], ["not_attestable"]);
});
await t("C-CC-02 an own sentence across a released part boundary is attested under the part it starts in; held parts, other parts and altered boundary records refuse", async () => {
  const org = await newOrg();
  const cut = 120, hash = "cc-boundary";
  assert.ok(cut < Z1.length);
  const run = await extractParts(org, [{ text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. " + ZONE.slice(0, cut), identity: ID }, { text: ZONE.slice(cut) }], hash);
  assert.equal((await decide(org, run)).status, 200);
  const st = (await call("GET", `/api/orgs/${org}/sources?keys=doc:${hash}`, { cookie: owner })).j.states["doc:" + hash];
  assert.deepEqual([st.state, st.boundaries], ["usable", [1]]);
  const fp = fpOf(run), tag = tagsOf(org, run, hash);
  assert.ok(fp.ob["1"].t.match(/.{16}/g).includes(tag(Z1)), "set-up: the crossing sentence is in the boundary's own record");
  assert.deepEqual([(await attest(org, run, Z1, 2)).j.error], ["not_attestable"], "not under the part it ends in");
  assert.equal((await attest(org, run, Z1, 1)).status, 200, "under the part it starts in");
  assert.ok((await sendsText(org, hash, Z1)).includes("vodi radionice o zaštiti reka u osnovnim i srednjim školama"), "the whole crossing sentence is sent");
  assert.equal((await attest(org, run, Z2, 2)).status, 200, "the next sentence, inside part 2");
  // the boundary record's tag string altered (digest unchanged): refused
  const org2 = await newOrg();
  const run2 = await extractParts(org2, [{ text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. " + ZONE.slice(0, cut), identity: ID }, { text: ZONE.slice(cut) }], hash);
  assert.equal((await decide(org2, run2)).status, 200);
  const ob2 = fpOf(run2).ob["1"];
  setFp(run2, 'ob."1"', { ...ob2, t: ob2.t.split("").reverse().join("") });
  assert.deepEqual([(await attest(org2, run2, Z1, 1)).j.error], ["not_attestable"]);
  setFp(run2, 'ob."1"', ob2);
  assert.equal((await attest(org2, run2, Z1, 1)).status, 200, "restored");
  // part 2 states another registration number: it is held until the member approves it; until then the boundary is not
  // released and the crossing sentence is not attestable
  const org3 = await newOrg();
  const run3 = await extractParts(org3, [{ text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. " + ZONE.slice(0, cut), identity: ID },
    { text: ZONE.slice(cut) + " Fondacija Plavi Talas, matični broj 17000001.", identity: { registrationNumber: q("17000001", "Fondacija Plavi Talas, matični broj 17000001") } }], "cc-boundary-held");
  assert.equal((await decide(org3, run3)).status, 200);
  const st3 = (await call("GET", `/api/orgs/${org3}/sources?keys=doc:cc-boundary-held`, { cookie: owner })).j.states["doc:cc-boundary-held"];
  assert.deepEqual([st3.released, st3.boundaries], [[1], []], JSON.stringify(st3));
  assert.ok(fpOf(run3).ob["1"].t.length > 0, "set-up: the boundary record holds the crossing sentence");
  assert.deepEqual([(await attest(org3, run3, ZONE.slice(0, ZONE.indexOf(". ") + 1), 1)).j.error], ["not_attestable"], "held part: the boundary is not released");
  assert.equal(tableCount("sentence_attestations", "org_id = ?", org3), 0);
  // a sentence across the boundary that is not the organisation's (it names another organisation): not in the record
  const org4 = await newOrg();
  const OTHERX = "Udruženje Plavi Talas iz Niša vodi radionice o zaštiti reka u osnovnim i srednjim školama u Nišu i okolini svake godine.";
  const run4 = await extractParts(org4, [{ text: "Izveštaj o radu Udruženja Zeleni Most za 2025\nDeo 1. " + S_EMP + " " + OTHERX.slice(0, 60), identity: ID }, { text: OTHERX.slice(60) + " " + S_YEAR }], "cc-boundary-other");
  assert.equal((await decide(org4, run4)).status, 200);
  assert.deepEqual([(await attest(org4, run4, OTHERX, 1)).j.error], ["not_attestable"]);
  assert.equal((await attest(org4, run4, S_EMP, 1)).status, 200, "control");
});

await t("C-CC-04 the documents list states what each source says about its identity and why it is not identified as the organisation; it decides and changes nothing", async () => {
  // (legacy browser journey profile_identity: the R11 page showed this from the result of the removed fill)
  const org = await newOrg();
  const own = await extract(org);
  const foreign = await extract(org, { text: "Statut Fondacije Plavi Talas\n\nFondacija Plavi Talas, matični broj 17000001, sa sedištem u Nišu, Republika Srbija.\n\nFondacija ima 120 zaposlenih.\n", identity: FOREIGN, fields: { employees: q(120, "Fondacija ima 120 zaposlenih.") } });
  const v0 = (await get(org)).version;
  const list = async (cookie = owner) => Object.fromEntries((await call("GET", `/api/orgs/${org}/extractions`, { cookie })).j.extractions.map((x) => [x.id, x.identity]));
  let l = await list();
  assert.equal(l[own.run].status, "match");
  assert.equal(l[own.run].source.legalName, NAME);
  assert.equal(l[foreign.run].source.legalName, "Fondacija Plavi Talas");
  assert.notEqual(l[foreign.run].status, "match");
  assert.ok(l[foreign.run].reasons.some((x) => x.code === "registration_differs" && x.source === "17000001" && x.profile === REG), JSON.stringify(l[foreign.run].reasons));
  // another member reads the same; nothing was decided or written
  assert.deepEqual((await list(editor))[foreign.run], l[foreign.run]);
  assert.equal((await get(org)).version, v0);
  assert.equal(((await get(org)).profile._sources || {})["doc:" + own.hash], undefined, "no decision is recorded by the list");
  assert.equal(tableCount("claim_confirmations", "org_id = ?", org), 0);
  l = await list();
  // whether the member's decision applies to the reading now: none before, ok after, stale after an identity change
  assert.equal(l[own.run].decision, "none");
  assert.equal((await decide(org, own.run)).status, 200);
  assert.equal((await list())[own.run].decision, "ok");
  const c0 = await get(org);
  assert.equal((await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { city: "Valjevo" }, baseVersion: c0.version } })).status, 200);
  assert.equal((await list())[own.run].decision, "stale", "the page offers the decision again");
  // the comparison follows the current profile
  const cur = await get(org);
  assert.equal((await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { registrationNumber: "17000001" }, baseVersion: cur.version } })).status, 200);
  l = await list();
  assert.ok(l[own.run].reasons.some((x) => x.code === "registration_differs"), "our statute now differs from the changed profile");
});

console.log(`\n${pass} passed`);
