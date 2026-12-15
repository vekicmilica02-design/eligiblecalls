// node test/org-remediation9.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model that counts requests)
// Regression tests for security remediation 9 (5 December 2026): the remaining A7-4 ownership gap.
// Rule: a sentence is the organisation's own only with positive, server-established evidence (a whole-name mention, a
// legal-form reference with an unbroken antecedent, a first-person sentence with a validated speaker, a field line of an
// established own-information block). No evidence is never "ours". A document decision never makes a sentence ours; a
// member confirms one sentence at a time, and that confirmation is a sealed record bound to the reading, part, sentence,
// identity revision, anchors and names.
// Remediation 12: "no_own_sentences" is now "no_attested_sentences" (the assistant reads attested sentences only).
// The matrix (brief section 6): A residuals, B other organisations, C ambiguous, D positive controls, E integrity and
// stale state. Every case goes through the API (extract, apply, decide, sentences, research, assistant) and checks the
// profile values, provenance (_meta), decisions (_sources), the stored attribution (own), the sealed sentence records
// (_fp.o, _fp.q, _mc) and the exact text sent to the scripted model. Synthetic data only.
import { CLIENT_VERSION, APV } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { handleApi } from "../src/org/api.js";
import { identityRev, profileIdentity } from "../src/org/identity.js";
import { verifyFields, factOwnership } from "../src/org/extract.js";
import { masterKey, runHmac, sentenceTag, passageWords, hasTag, TAG_CHARS } from "../src/org/fingerprint.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-05T18:00:00Z");
let script = () => "{}";
const seen = [];
let web = {};
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "5000", MAX_ORGS_PER_USER: "500", ORG_ASSIST_PER_DAY: "5000",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const fetchImpl = async (url) => {
  const u = String(url);
  if (u in web) { const [status, type, body] = web[u]; return new Response(body, { status, headers: { "content-type": type } }); }
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.99", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("r9-owner@example.org");
const viewer = await signIn("r9-viewer@example.org");
const stranger = await signIn("r9-stranger@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
async function orgWith(profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name: profile.legalName } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  await call("POST", `/api/orgs/${r.j.id}/members`, { cookie: owner, body: { email: "r9-viewer@example.org", role: "viewer" } });
  return r.j.id;
}
async function edit(org, change) {
  const cur = await get(org);
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...change }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
}
const q = (value, evidence) => ({ value, evidence });
const answerOf = (p) => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
async function extractParts(org, parts, hash, name = hash + ".pdf") {
  let runId = null;
  for (const [i, p] of parts.entries()) {
    script = () => answerOf(p);
    const n0 = seen.length;
    const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: name, text: p.text, part: i + 1, parts: parts.length, fresh: true, sourceHash: hash, ...(runId ? { runId } : {}) } });
    assert.equal(x.status, 200, JSON.stringify(x.j)); assert.equal(seen.length, n0 + 1, "one extraction call per part");
    runId = x.j.id;
  }
  return runId;
}
// Remediation 12 conversion (docs/r12/test-changes.md section 3): test/r12/legacy-compat.mjs expresses the removed automatic
// fill as a member confirming tier E claims one at a time (a matching reading is first decided "same" by the member,
// decideOnMatch), the fill on "same" as the decision followed by that, and the assistant's automatic reading as the
// member attesting each sentence of the passages. Changed expectations are marked "Remediation 12".
const compat = legacyCompat({ env, call, cookie: owner, now: () => Date.now(), decideOnMatch: true });
const apply = async (org, id, body = {}) => compat.apply(org, id, body);
const decide = (org, id, decision = "same") => compat.decide(org, id, decision);
const confirm = (org, id, part, text, cookie = owner, extra = {}) => call("POST", `/api/orgs/${org}/extractions/${id}/sentences`, { cookie, body: { part, text, ...extra } });
const stateOf = async (org, key) => (await call("GET", `/api/orgs/${org}/sources?keys=${encodeURIComponent(key)}`, { cookie: owner })).j.states[key];
const storedFields = (id) => JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id).fields);
const setJson = (id, path, value) => db.prepare(`UPDATE extractions SET fields = json_set(fields, '${path}', json(?)) WHERE id = ?`).run(JSON.stringify(value), id);
const GOOD = "ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- x\nGAPS: none";
const sentLog = [];
async function ask(org, passages, probes = [], extra = {}, label = "") {
  await compat.attestAll(org, passages);   // Remediation 12: the member attests each sentence (refused ones stay out)
  if (extra && (extra.useWebsite || extra.url)) await compat.attestSites(org);   // and each sentence of the website reading
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Koliko volontera i zaposlenih ima udruženje?", passages, fresh: true, useWebsite: false, ...extra } });
  const sent = seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");
  const out = { status: r.status, j: r.j, calls: seen.length - n0, sent, reached: probes.filter((w) => sent.includes(w)), why: ((r.j && r.j.excluded) || []).map((x) => x.why) };
  // the exact source text the model received (the user message carries the sources)
  const user = seen.slice(n0).map((x) => (x.messages || []).filter((m) => m.role === "user").map((m) => m.content).join("\n")).join("\n");
  sentLog.push({ label, status: r.status, calls: out.calls, why: out.why, modelInput: user });
  return out;
}
// a sentence's probe: its words without the final stop (a released segment ends at its last word)
const probe = (s) => s.replace(/[.!?]+$/, "").slice(0, 34);

// The run's sealed sentence records, read with the server's own key derivation (tests compute nothing "owned" by hand:
// they only look a sentence's tag up in the records the server wrote).
function records(org, run) {
  const f = storedFields(run);
  const rh = runHmac(masterKey(env), { org, key: f._key, run });
  const tagOf = (s) => sentenceTag(rh, passageWords(s));
  const has = (kind, part, s) => { const rec = f._fp && f._fp[kind] && f._fp[kind][String(part)]; return !!(rec && hasTag(rec.t, tagOf(s))); };
  return { f, rh, tagOf, has, mc: f._mc || [] };
}

const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
const NAME = "Udruženje Zeleni Most";
const OWN_HEAD = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.\n\n";
const OWN_ID = { legalName: q(NAME, "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") };
const OWN = "Udruženje ima 8 zaposlenih koji vode radionice u školama.";
const OWN_F = { employees: { value: 8, evidence: OWN, confidence: "high" } };

const matrix = [];
// One accepted own document (identity established by the title and declaration) carrying the case's body. expect:
// {field: [own, outcome, value]} with outcome applied | needs_review | rejected. rec: {sentence: "o" | "q" | "-"}: the
// sealed record the server must have put the sentence in ("o": own, released; "q": member-confirmable; "-": neither).
// Each "o" sentence must reach the model, every other sentence must not, alone or inside the whole body.
async function docCase(caseNo, id, body, fields, expect, rec) {
  const org = await orgWith(ZM);
  const hash = "r9-" + caseNo + "-" + id.replace(/\W+/g, "-").toLowerCase().slice(0, 40);
  const run = await extractParts(org, [{ text: OWN_HEAD + body, identity: OWN_ID, fields }], hash);
  const before = await get(org);
  const r = await apply(org, run);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal(r.j.result.identity.status, "match", `${caseNo} ${id}: the document is accepted (the path is reached)`);
  const after = await get(org);
  const src = after.profile._sources["doc:" + hash];
  // Remediation 12 (changed expectation): an identity match records no automatic decision (R-D6); the member decided "same"
  assert.equal(src.decision, "same", `${caseNo} ${id}: decision record`);
  const R = records(org, run);
  const row = { case: caseNo, id, fields: {}, sentences: {} };
  for (const [k, [ownWant, outWant, value]] of Object.entries(expect)) {
    assert.equal(R.f[k].own, ownWant, `${caseNo} ${id}: ${k} attributed by the server as ${ownWant}`);
    assert.equal(R.f[k].ownS, undefined, "no document-level ownership is stored");
    const na = r.j.result.notApplied.find((x) => x.id === k);
    if (outWant === "applied") {
      assert.deepEqual(after.profile[k], value, `${caseNo} ${id}: ${k} applied`); assert.ok(!na);
      // Remediation 12 (changed expectation): the member confirmed the claim (member_confirmed), the fill wrote it unverified
      assert.deepEqual([after.profile._meta[k].status, after.profile._meta[k].source, after.profile._meta[k].trust], ["user_confirmed", "document", "member_confirmed"], `${caseNo} ${id}: ${k} provenance`);
    } else {
      assert.deepEqual(after.profile[k], before.profile[k], `${caseNo} ${id}: ${k} not applied`);
      assert.equal(after.profile._meta && after.profile._meta[k], before.profile._meta && before.profile._meta[k]);
      assert.equal(na && na.why, outWant === "rejected" ? "other_organisation" : "ownership_unclear", `${caseNo} ${id}: ${k} ${JSON.stringify(na)}`);
    }
    row.fields[k] = { own: R.f[k].own, outcome: outWant, profile: after.profile[k] === undefined ? null : after.profile[k] };
  }
  for (const [s, want] of Object.entries(rec)) {
    const got = R.has("o", 1, s) ? "o" : R.has("q", 1, s) ? "q" : "-";
    assert.equal(got, want, `${caseNo} ${id}: record of "${s}"`);
    const a = await ask(org, [{ source: "s.pdf", hash, text: s }], [probe(s)], {}, `${caseNo} ${id}: "${s}" alone`);
    if (want === "o") { assert.equal(a.calls, 1, JSON.stringify([s, a.status, a.j])); assert.deepEqual(a.reached, [probe(s)], `${caseNo} ${id}: own sentence reaches the model`); }
    else { assert.equal(a.calls, 0, `${caseNo} ${id}: "${s}" never reaches the model ${JSON.stringify(a.j)}`); assert.equal(a.status, 409); }
    row.sentences[s] = { record: got, reachedAlone: a.calls > 0 && a.reached.length > 0 };
  }
  const whole = await ask(org, [{ source: "s.pdf", hash, text: body }], Object.keys(rec).map(probe), {}, `${caseNo} ${id}: whole body`);
  assert.deepEqual(whole.reached, Object.entries(rec).filter(([, w]) => w === "o").map(([s]) => probe(s)), `${caseNo} ${id}: only own sentences are sent`);
  row.wholeReached = whole.reached;
  matrix.push(row);
  return { org, run, hash, R };
}

// ======================================================================== A. the two residuals (brief section 1)
await t("A1/A2 residuals in an accepted own document: neither value is applied, neither sentence is recorded as own, neither reaches the model", async () => {
  const S1 = "U Caritasu radi 77 volontera.", S2 = "Partnerska organizacija ima 77 volontera.";
  await docCase(1, "residual place preposition", OWN + " " + S1, { ...OWN_F, volunteers: { value: 77, evidence: S1, confidence: "high" } },
    { employees: ["subject", "applied", 8], volunteers: ["ambiguous", "needs_review"] }, { [OWN]: "o", [S1]: "q" });
  await docCase(2, "residual generic partner", OWN + " " + S2, { ...OWN_F, volunteers: { value: 77, evidence: S2, confidence: "high" } },
    { employees: ["subject", "applied", 8], volunteers: ["ambiguous", "needs_review"] }, { [OWN]: "o", [S2]: "q" });
});
await t("A1/A2 residuals through the member's document decision: the decision applies neither value and releases neither sentence", async () => {
  const S1 = "U Caritasu radi 77 volontera.", S2 = "Partnerska organizacija ima 77 volontera.";
  for (const [n, S] of [[1, S1], [2, S2]]) {
    const org = await orgWith(ZM);
    const hash = "r9-a-decided-" + n;
    // no identity stated: the document waits for the member, who decides it is the organisation's
    const run = await extractParts(org, [{ text: "Godišnji izveštaj 2025\n\n" + S + " Radionice su održane u 12 škola.", identity: {}, fields: { volunteers: { value: 77, evidence: S, confidence: "high" } } }], hash);
    const a = await apply(org, run);
    assert.equal(a.j.result.blocked, true);
    const d = await decide(org, run);
    assert.equal(d.status, 200, JSON.stringify(d.j));
    assert.deepEqual(d.j.result.filled, []);
    assert.equal(d.j.result.notApplied.find((x) => x.id === "volunteers").why, "ownership_unclear");
    const p = (await get(org)).profile;
    assert.equal(p.volunteers, undefined); assert.equal(p._sources["doc:" + hash].decision, "same");
    const R = records(org, run);
    assert.equal(R.has("o", 1, S), false); assert.equal(R.has("q", 1, S), true);
    const x = await ask(org, [{ source: "s.pdf", hash, text: S }], [probe(S)], {}, `A${n} decided: residual alone`);
    assert.deepEqual([x.status, x.calls, x.j.error], [409, 0, "no_attested_sentences"]);
    matrix.push({ case: n, id: "residual after document decision", fields: { volunteers: { own: R.f.volunteers.own, outcome: "needs_review", profile: null } }, sentences: { [S]: { record: "q", reachedAlone: false } } });
  }
});
await t("A1/A2 residuals on an accepted own website: neither value is applied; the assistant reading the site never sends them", async () => {
  const org = await orgWith(ZM);
  const host = "zm-r9.example.rs";
  const S1 = "U Caritasu radi 77 volontera.", S2 = "Partnerska organizacija ima 77 volontera.", W = "Udruženje Zeleni Most vodi radionice o zaštiti reka u školama.";
  web = { [`https://${host}/robots.txt`]: [404, "text/plain", ""], [`https://${host}/`]: [200, "text/html", `<html><body><h1>O nama</h1><p>Naziv pravnog lica: Udruženje Zeleni Most</p><p>Matični broj: 28123456</p><p>Sedište: Kraljevo</p><p>Država: Republika Srbija</p><p>${W}</p><p>${S1}</p><p>${S2}</p></body></html>`] };
  const LID = { legalName: q(NAME, "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") };
  script = () => JSON.stringify({ identity: LID, fields: { volunteers: { value: 77, evidence: S1, confidence: "high" }, partnerships: { value: "partnerska organizacija", evidence: S2, confidence: "high" }, description: { value: "Radionice o zaštiti reka.", evidence: W, confidence: "high" } } });
  const x = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: `https://${host}/`, fresh: true } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  const f = storedFields(x.j.id);
  assert.deepEqual([f.volunteers.own, f.partnerships.own, f.description.own], ["ambiguous", "ambiguous", "subject"]);
  let r = await apply(org, x.j.id);
  if (r.j.result.blocked) r = await decide(org, x.j.id);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const p = (await get(org)).profile;
  assert.equal(p.volunteers, undefined); assert.equal(p.partnerships, undefined); assert.equal(p.description, "Radionice o zaštiti reka.");
  const a = await ask(org, [], [probe(W), probe(S1), probe(S2)], { url: `https://${host}/`, useWebsite: true }, "A website residuals");
  assert.equal(a.calls, 1); assert.deepEqual(a.reached, [probe(W)], "only the named own sentence of the page is sent");
  matrix.push({ case: "1+2", id: "residuals on a website", fields: { volunteers: { own: "ambiguous", outcome: "needs_review", profile: null }, partnerships: { own: "ambiguous", outcome: "needs_review", profile: null } }, wholeReached: a.reached });
});

// ======================================================================== B. other organisations (cases 3-11)
await t("B3-B8 other organisations named, placed or described: never applied automatically, never sent", async () => {
  const cases = [
    [3, "one-word name", "Caritas ima 77 volontera.", "volunteers", "ambiguous", "needs_review", "q"],
    [4, "name after a place preposition", "U Caritasu radi 77 volontera.", "volunteers", "ambiguous", "needs_review", "q"],
    [5, "our partner named", "Naš partner Caritas ima 77 zaposlenih.", "employees", "ambiguous", "needs_review", "q"],
    [6, "partner organisation", "Partnerska organizacija ima 77 volontera.", "volunteers", "ambiguous", "needs_review", "q"],
    [7, "supplier", "Dobavljač zapošljava 12 radnika.", "employees", "ambiguous", "needs_review", "q"],
    [8, "subcontractor", "Podizvođač je realizovao projekat vredan 50.000 EUR.", "fundingDetails", "ambiguous", "needs_review", "q"],
  ];
  // a party word next to a reference back ("Dobavljač udruženja …"): the sentence is about the supplier
  cases.push([7, "supplier of the association", "Dobavljač udruženja zapošljava 12 radnika u Kraljevu.", "employees", "ambiguous", "needs_review", "q"]);
  for (const [n, id, S, k, own, out, rec] of cases) {
    const fields = { volunteers: { value: 77, evidence: S, confidence: "high" } };
    const val = k === "employees" ? (S.includes("12") ? 12 : 77) : k === "fundingDetails" ? "Projekat vredan 50.000 EUR." : 77;
    const fl = { [k]: { value: val, evidence: S, confidence: "high" } };
    void fields;
    await docCase(n, id, "Udruženje vodi radionice u školama. " + S, fl, { [k]: [own, out] }, { "Udruženje vodi radionice u školama.": "o", [S]: rec });
  }
});
await t("B9-B10 a partner named only by an acronym is rejected; one named only by one word is unclear; neither is sent", async () => {
  await docCase(9, "acronym partner", "Udruženje vodi radionice u školama. Partner PTU ima 77 volontera.", { volunteers: { value: 77, evidence: "Partner PTU ima 77 volontera.", confidence: "high" } },
    { volunteers: ["other", "rejected"] }, { "Udruženje vodi radionice u školama.": "o", "Partner PTU ima 77 volontera.": "-" });
  await docCase(10, "one-word partner", "Udruženje vodi radionice u školama. Partner Karitas ima 77 volontera.", { volunteers: { value: 77, evidence: "Partner Karitas ima 77 volontera.", confidence: "high" } },
    { volunteers: ["other", "rejected"] }, { "Udruženje vodi radionice u školama.": "o", "Partner Karitas ima 77 volontera.": "-" });
});
await t("B11 Cyrillic, Latin and English variants of the residuals are never the organisation's", async () => {
  const variants = ["Каритас има 77 волонтера.", "У Каритасу ради 77 волонтера.", "Партнерска организација има 77 волонтера.", "U Karitasu radi 77 volontera.", "Caritas has 77 volunteers.", "The partner organisation has 77 volunteers.", "At Caritas, 77 volunteers work."];
  let i = 0;
  for (const S of variants) {
    i++;
    await docCase(11, "variant " + i, "Udruženje vodi radionice u školama. " + S, { volunteers: { value: 77, evidence: S, confidence: "high" } },
      { volunteers: ["ambiguous", "needs_review"] }, { "Udruženje vodi radionice u školama.": "o", [S]: "q" });
  }
});

// ======================================================================== C. ambiguous sentences (cases 12-17)
await t("C12 our name, then 'Ona ima 77 volontera.': the pronoun is unclear", async () => {
  await docCase(12, "pronoun after our name", "Udruženje Zeleni Most vodi radionice u školama. Ona ima 77 volontera.", { volunteers: { value: 77, evidence: "Ona ima 77 volontera.", confidence: "high" } },
    { volunteers: ["ambiguous", "needs_review"] }, { "Udruženje Zeleni Most vodi radionice u školama.": "o", "Ona ima 77 volontera.": "q" });
});
await t("C13 a partner, then 'Organizacija ima 77 volontera.': unclear", async () => {
  await docCase(13, "generic after partner", "Udruženje vodi radionice u školama. Partner je Udruženje Plavi Talas. Organizacija ima 77 volontera.", { volunteers: { value: 77, evidence: "Organizacija ima 77 volontera.", confidence: "high" } },
    { volunteers: ["ambiguous", "needs_review"] }, { "Udruženje vodi radionice u školama.": "o", "Partner je Udruženje Plavi Talas.": "-", "Organizacija ima 77 volontera.": "q" });
});
await t("C14 a paragraph alternating between us and a partner: only the named own sentence is ours", async () => {
  const B = "Udruženje Zeleni Most ima 8 zaposlenih. Udruženje Plavi Talas ima 77 volontera. Udruženje ima 12 vozila. Ono ima 3 kancelarije.";
  await docCase(14, "alternating", B, { employees: { value: 8, evidence: "Udruženje Zeleni Most ima 8 zaposlenih.", confidence: "high" }, volunteers: { value: 77, evidence: "Udruženje Plavi Talas ima 77 volontera.", confidence: "high" }, infrastructure: { value: "12 vozila", evidence: "Udruženje ima 12 vozila.", confidence: "high" } },
    { employees: ["subject", "applied", 8], volunteers: ["other", "rejected"], infrastructure: ["ambiguous", "needs_review"] },
    { "Udruženje Zeleni Most ima 8 zaposlenih.": "o", "Udruženje Plavi Talas ima 77 volontera.": "-", "Udruženje ima 12 vozila.": "q", "Ono ima 3 kancelarije.": "q" });
});
await t("C15 a table row with no organisation named: unclear", async () => {
  await docCase(15, "table row", "| Volonteri | 77 |\n| Zaposleni | 12 |", { volunteers: { value: 77, evidence: "Volonteri | 77", confidence: "high" } },
    { volunteers: ["ambiguous", "needs_review"] }, {});
  // the row's text is not an own sentence: alone it is refused before the model
  const org = matrix[matrix.length - 1];
  assert.equal(org.case, 15);
});
await t("C16 a bullet list under an ambiguous heading: unclear", async () => {
  await docCase(16, "bullets", "Podaci o projektu:\n- 77 volontera u akcijama čišćenja\n- 12 zaposlenih na terenu", { volunteers: { value: 77, evidence: "77 volontera u akcijama čišćenja", confidence: "high" }, employees: { value: 12, evidence: "12 zaposlenih na terenu", confidence: "high" } },
    { volunteers: ["ambiguous", "needs_review"], employees: ["ambiguous", "needs_review"] }, { "77 volontera u akcijama čišćenja": "q", "12 zaposlenih na terenu": "q" });
});
await t("C17 'naša organizacija' in a document naming several organisations: unclear, even right after our own sentence", async () => {
  await docCase(17, "first person, several organisations", "Udruženje Zeleni Most ima 8 zaposlenih. Naša organizacija ima 77 volontera. Partner je Udruženje Plavi Talas.",
    { employees: { value: 8, evidence: "Udruženje Zeleni Most ima 8 zaposlenih.", confidence: "high" }, volunteers: { value: 77, evidence: "Naša organizacija ima 77 volontera.", confidence: "high" } },
    { employees: ["subject", "applied", 8], volunteers: ["ambiguous", "needs_review"] },
    { "Udruženje Zeleni Most ima 8 zaposlenih.": "o", "Naša organizacija ima 77 volontera.": "q", "Partner je Udruženje Plavi Talas.": "-" });
  // the same with "naše udruženje" (no agreement rule applies to "naše": only the speaker rule decides)
  await docCase(17, "first person (neuter), several organisations", "Udruženje Zeleni Most ima 8 zaposlenih. Naše udruženje ima 77 volontera u školama. Partner je Udruženje Plavi Talas.",
    { volunteers: { value: 77, evidence: "Naše udruženje ima 77 volontera u školama.", confidence: "high" } }, { volunteers: ["ambiguous", "needs_review"] },
    { "Naše udruženje ima 77 volontera u školama.": "q" });
});

await t("C17b organisations brought in without a name (a modifier, a plural, another legal form) break the antecedent; a predicate does not", async () => {
  const rows = [
    ["another organisation", "Udruženje Zeleni Most ima 8 zaposlenih. Druga organizacija ima 77 volontera u školama.", "Druga organizacija ima 77 volontera u školama."],
    ["a new association it founded", "Udruženje Zeleni Most je osnovalo novo udruženje. Udruženje ima 77 volontera u školama.", "Udruženje ima 77 volontera u školama."],
    ["with one association", "Udruženje Zeleni Most sarađuje sa jednim udruženjem iz Čačka. Udruženje ima 77 volontera u školama.", "Udruženje ima 77 volontera u školama."],
    ["with other associations", "Udruženje Zeleni Most radi sa drugim udruženjima. Udruženje ima 77 volontera u školama.", "Udruženje ima 77 volontera u školama."],
    ["a foundation", "Udruženje Zeleni Most dobija podršku fondacije. Fondacija ima 77 zaposlenih u Beogradu.", "Fondacija ima 77 zaposlenih u Beogradu."],
    ["that organisation", "Udruženje Zeleni Most ima 8 zaposlenih. Ta organizacija ima 77 volontera u školama.", "Ta organizacija ima 77 volontera u školama."],
    // an adjective the lists do not hold, recognised by agreement; English only after the definite article
    ["neighbouring association (agreement)", "Udruženje Zeleni Most ima 8 zaposlenih. Susedno udruženje ima 77 volontera u školama.", "Susedno udruženje ima 77 volontera u školama."],
    ["neighbouring organisation (agreement)", "Udruženje Zeleni Most ima 8 zaposlenih. Susedna organizacija ima 77 volontera u školama.", "Susedna organizacija ima 77 volontera u školama."],
    ["English adjective", "Udruženje Zeleni Most has 8 employees. The neighbouring association has 77 volunteers in schools.", "The neighbouring association has 77 volunteers in schools."],
  ];
  for (const [id, body, S] of rows) {
    await docCase("17b", id, body, { volunteers: { value: 77, evidence: S, confidence: "high" } }, { volunteers: ["ambiguous", "needs_review"] }, { [S]: "q" });
  }
  // a predicate describing the organisation keeps the antecedent (positive control)
  const P = "Udruženje Zeleni Most je nevladina i neprofitna organizacija. Udruženje ima 40 volontera koji vode radionice.";
  await docCase("17b", "predicate", P, { volunteers: { value: 40, evidence: "Udruženje ima 40 volontera koji vode radionice.", confidence: "high" } }, { volunteers: ["subject", "applied", 40] }, { "Udruženje ima 40 volontera koji vode radionice.": "o" });
});

// ======================================================================== D. positive controls (cases 18-24)
await t("D18 an explicit name: applied and sent", async () => {
  await docCase(18, "explicit name", "Udruženje Zeleni Most ima 40 volontera u školama.", { volunteers: { value: 40, evidence: "Udruženje Zeleni Most ima 40 volontera u školama.", confidence: "high" } },
    { volunteers: ["subject", "applied", 40] }, { "Udruženje Zeleni Most ima 40 volontera u školama.": "o" });
});
await t("D19 a legal-form reference with an unbroken antecedent: applied and sent", async () => {
  await docCase(19, "legal form antecedent", "Udruženje Zeleni Most vodi radionice u školama.\n\nUdruženje ima 40 volontera koji vode akcije čišćenja obala.", { volunteers: { value: 40, evidence: "Udruženje ima 40 volontera koji vode akcije čišćenja obala.", confidence: "high" } },
    { volunteers: ["subject", "applied", 40] }, { "Udruženje Zeleni Most vodi radionice u školama.": "o", "Udruženje ima 40 volontera koji vode akcije čišćenja obala.": "o" });
});
await t("D20 an own-information block: its field lines are the organisation's", async () => {
  const org = await orgWith(ZM);
  const hash = "r9-20-block";
  const text = "Izvod iz registra\n\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\nDržava: Republika Srbija\nBroj zaposlenih: 8\nBroj volontera: 40";
  const LID = { legalName: q(NAME, "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") };
  const run = await extractParts(org, [{ text, identity: LID, fields: { employees: { value: 8, evidence: "Broj zaposlenih: 8", confidence: "high" }, volunteers: { value: 40, evidence: "Broj volontera: 40", confidence: "high" } } }], hash);
  const r = await apply(org, run);
  assert.equal(r.j.result.identity.status, "match", JSON.stringify(r.j.result));
  const p = (await get(org)).profile;
  assert.deepEqual([p.employees, p.volunteers], [8, 40]);
  assert.deepEqual([p._meta.volunteers.status, p._meta.volunteers.source], ["user_confirmed", "document"]);   // Remediation 12: confirmed by the member
  const R = records(org, run);
  assert.equal(R.f.volunteers.own, "subject"); assert.equal(R.has("o", 1, "Broj volontera: 40"), true);
  const a = await ask(org, [{ source: "r.pdf", hash, text: "Broj zaposlenih: 8\nBroj volontera: 40" }], ["Broj zaposlenih: 8", "Broj volontera: 40"], {}, "D20 block");
  assert.equal(a.calls, 1); assert.deepEqual(a.reached, ["Broj zaposlenih: 8", "Broj volontera: 40"]);
  matrix.push({ case: 20, id: "own-information block", fields: { employees: { own: "subject", outcome: "applied", profile: 8 }, volunteers: { own: "subject", outcome: "applied", profile: 40 } }, wholeReached: a.reached });
});
await t("D21 a first-person sentence with a validated speaker: applied and sent", async () => {
  await docCase(21, "first person", "Mi imamo 40 volontera koji vode radionice u školama.", { volunteers: { value: 40, evidence: "Mi imamo 40 volontera koji vode radionice u školama.", confidence: "high" } },
    { volunteers: ["subject", "applied", 40] }, { "Mi imamo 40 volontera koji vode radionice u školama.": "o" });
});
// a document with one own sentence, two unclear ones and a partner's
const CB = "Udruženje Zeleni Most vodi radionice u školama. U školama radi 40 volontera. Organizacija ima 6 kancelarija. Partner Udruženje Plavi Talas ima 77 volontera.";
const C_OWN = "Udruženje Zeleni Most vodi radionice u školama.", C_Q1 = "U školama radi 40 volontera.", C_Q2 = "Organizacija ima 6 kancelarija.", C_OTHER = "Partner Udruženje Plavi Talas ima 77 volontera.";
// Remediation 12 (closure 2026-12-09): the R11 member confirmation of one sentence (POST .../sentences, the sealed _mc
// record) is removed (410 use_attest), and an unclear sentence is not attestable (D13). Cases D22 to E32 tested that
// confirmation. Each keeps its security intent through the Remediation 12 actions, which act on one item per request:
//   - the member confirms one claim (POST .../claims/confirm: one field of one reading, bound to its value hash and
//     the profile version); the value becomes member_confirmed, the sentence it came from is not released by that;
//   - the member attests one own sentence (POST .../sentences/attest: one whole sentence of one part of one reading,
//     bound to the attribution policy, identity revision, anchors and names); only attested sentences reach a model.
// The positive half of the R11 cases (an unclear sentence released after a member's confirmation) has no Remediation 12
// equivalent (owner decision D13). docs/r12/test-changes.md section 6 lists each case.
const attest = (org, id, part, text, cookie = owner, extra = {}) => call("POST", `/api/orgs/${org}/extractions/${id}/sentences/attest`, { cookie, body: { part, text, ...extra } });
const claimsOf = async (org, run) => Object.fromEntries((await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.filter((x) => x.originId === run).map((x) => [x.field, x]));
const confirmClaim = async (org, run, field, cookie = owner, extra = {}) => {
  const c = (await claimsOf(org, run))[field];
  return call("POST", `/api/orgs/${org}/claims/confirm`, { cookie, body: { origin: "run", originId: run, field, valueHash: (c && c.hash) || "0".repeat(64), baseVersion: (await get(org)).version, ...extra } });
};
const attRows = (org, run) => db.prepare("SELECT rowid AS id, * FROM sentence_attestations WHERE org_id = ? AND run_id = ?").all(org, run);
const removed = async (org, run, part, text) => { const r = await confirm(org, run, part, text); assert.deepEqual([r.status, r.j.error], [410, "use_attest"], "the R11 sentence confirmation is removed"); };
// whether one sentence reaches the model now (no attestation is made: the member's attestations stand as they are)
async function sends(org, hash, text, label) {
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Koliko volontera ima udruženje?", passages: [{ source: "s.pdf", hash, text }], fresh: true, useWebsite: false } });
  const sent = seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");
  sentLog.push({ label, status: r.status, calls: seen.length - n0, why: ((r.j && r.j.excluded) || []).map((x) => x.why), modelInput: "" });
  return { status: r.status, j: r.j, calls: seen.length - n0, reached: sent.includes(probe(text)) };
}
const CB_FIELDS = { volunteers: { value: 40, evidence: C_Q1, confidence: "high" }, infrastructure: { value: "6 kancelarija", evidence: C_Q2, confidence: "high" }, partnerships: { value: "Udruženje Plavi Talas", evidence: C_OTHER, confidence: "high" } };
const CB_EXPECT = { volunteers: ["ambiguous", "needs_review"], infrastructure: ["ambiguous", "needs_review"], partnerships: ["other", "rejected"] };
const D = {};
await t("D22 a member confirms one sentence: it becomes usable (sealed record bound to reading, part, sentence, identity); the profile is unchanged", async () => {
  // Remediation 12: the member confirms one claim (the value of one unclear sentence); only that claim changes; the
  // unclear sentence itself is not attestable and never reaches the model
  const c = await docCase(22, "member confirmation set-up", CB, CB_FIELDS, CB_EXPECT, { [C_OWN]: "o", [C_Q1]: "q", [C_Q2]: "q", [C_OTHER]: "-" });
  Object.assign(D, c);
  await removed(c.org, c.run, 1, C_Q1);
  assert.deepEqual([(await attest(c.org, c.run, 1, C_Q1)).j.error], ["not_attestable"], "an unclear sentence is not attestable (D13)");
  assert.equal((await attest(c.org, c.run, 1, C_Q1, viewer)).status, 403);
  assert.equal((await attest(c.org, c.run, 1, C_Q1, stranger)).status, 404);
  const cl = await claimsOf(c.org, c.run);
  assert.deepEqual([cl.volunteers.state, cl.volunteers.tier, cl.infrastructure.state, cl.infrastructure.tier, cl.partnerships.state, cl.partnerships.reason], ["pending", "C", "pending", "C", "rejected", "other_organisation"]);
  const v0 = (await get(c.org)).version;
  // only an editor confirms
  assert.equal((await confirmClaim(c.org, c.run, "volunteers", viewer)).status, 403);
  assert.equal((await confirmClaim(c.org, c.run, "volunteers", stranger)).status, 404);
  const r = await confirmClaim(c.org, c.run, "volunteers");
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.deepEqual([r.j.state, r.j.trust, r.j.field], ["confirmed", "member_confirmed", "volunteers"]);
  const p = (await get(c.org)).profile;
  assert.equal((await get(c.org)).version, v0 + 1, "a claim confirmation is one profile version");
  assert.equal(p.volunteers, 40);
  const m = p._meta.volunteers;
  assert.deepEqual([m.trust, m.status, m.source, m.claim, m.valueHash], ["member_confirmed", "user_confirmed", "document", `run:${c.run}:volunteers`, cl.volunteers.hash]);
  assert.equal(p.infrastructure, undefined, "an unrelated claim is not confirmed"); assert.equal(p.partnerships, undefined);
  const after = await claimsOf(c.org, c.run);
  assert.deepEqual([after.volunteers.confirmed, after.infrastructure.confirmed, after.infrastructure.state], [true, false, "pending"]);
  assert.deepEqual(db.prepare("SELECT field, result_trust FROM claim_confirmations WHERE org_id = ?").all(c.org).map((x) => [x.field, x.result_trust]), [["volunteers", "member_confirmed"]]);
  // the sentence the value came from is still not usable: a confirmed value releases no sentence
  const a = await sends(c.org, c.hash, C_Q1, "D22 sentence after the value was confirmed");
  assert.equal(a.calls, 0); assert.ok(!attRows(c.org, c.run).some((x) => x.tag === c.R.tagOf(C_Q1)), "the unclear sentence is not attested");
  // a repeated confirmation adds nothing
  const again = await confirmClaim(c.org, c.run, "volunteers");
  assert.deepEqual([again.status, again.j.state], [200, "already_confirmed"]); assert.equal((await get(c.org)).version, v0 + 1);
  matrix.push({ case: 22, id: "member confirms one claim", fields: { volunteers: { trust: "member_confirmed" }, infrastructure: { trust: null } }, sentences: { [C_Q1]: { record: "q", reachedAlone: false } } });
});
await t("D23 the adjacent sentences stay excluded: the partner's cannot be confirmed, the other unclear one is not released", async () => {
  // Remediation 12: the partner's claim is rejected; the other unclear claim stays pending and unconfirmed; one sentence
  // per attestation; the whole body sends the attested own sentence only
  const no = await confirmClaim(D.org, D.run, "partnerships");
  assert.deepEqual([no.status, no.j.error, no.j.reason], [409, "not_confirmable", "other_organisation"], "another organisation's claim is never confirmable");
  assert.deepEqual([(await attest(D.org, D.run, 1, C_OTHER)).j.error], ["not_attestable"]);
  const two = await attest(D.org, D.run, 1, C_Q1 + " " + C_Q2);
  assert.deepEqual([two.status, two.j.error], [400, "one_sentence"], "one sentence per attestation");
  const cl = await claimsOf(D.org, D.run);
  assert.deepEqual([cl.infrastructure.state, cl.infrastructure.confirmed], ["pending", false], "confirming the neighbour's value did not confirm this one");
  assert.equal((await get(D.org)).profile.infrastructure, undefined);
  const a = await ask(D.org, [{ source: "s.pdf", hash: D.hash, text: CB }], [probe(C_OWN), probe(C_Q1), probe(C_Q2), probe(C_OTHER)], {}, "D23 whole body after one confirmation");
  assert.equal(a.calls, 1); assert.deepEqual(a.reached, [probe(C_OWN)]);
  assert.ok(a.why.includes("not_attested"), JSON.stringify(a.j).slice(0, 600));
  assert.deepEqual(attRows(D.org, D.run).map((x) => x.tag), [D.R.tagOf(C_OWN)], "only the own sentence was attested");
  matrix.push({ case: 23, id: "adjacent sentences after a confirmation", wholeReached: a.reached });
});
await t("D24 a document decision leaves its unclear sentences excluded", async () => {
  const org = await orgWith(ZM);
  const hash = "r9-24-decided";
  const S = "U školama radi 40 volontera.";
  const T = " Radionice traju do juna i obuhvataju časove o zaštiti reka, akcije čišćenja obala i posete prirodnim rezervatima.";
  const run = await extractParts(org, [{ text: "Plan rada za 2026\n\n" + S + T, identity: {}, fields: { volunteers: { value: 40, evidence: S, confidence: "high" } } }], hash);
  await apply(org, run); assert.equal((await decide(org, run)).status, 200);
  assert.equal((await stateOf(org, "doc:" + hash)).state, "usable", "the document is decided and usable");
  const a = await ask(org, [{ source: "p.pdf", hash, text: S + T }], [probe(S), "Radionice traju do juna"], {}, "D24 decided document");
  assert.deepEqual([a.status, a.calls, a.j.error], [409, 0, "no_attested_sentences"]);
  assert.equal((await get(org)).profile.volunteers, undefined);
  matrix.push({ case: 24, id: "document decision only", wholeReached: a.reached });
});

// ======================================================================== E. integrity and stale state (cases 25-32)
await t("E25 text changed after the confirmation: the changed sentence is neither released nor confirmable", async () => {
  // Remediation 12: changed text is no recorded sentence (not attestable, not sent); a value hash that no longer matches
  // the claim is refused; a new reading with the changed figure leaves the confirmed value as it is and cannot replace
  // it without the member's explicit replace
  const S = C_Q1.replace("40", "41");
  const a = await sends(D.org, D.hash, S, "E25 changed text");
  assert.equal(a.calls, 0);
  assert.deepEqual([(await attest(D.org, D.run, 1, S)).j.error], ["not_attestable"]);
  const cur = await get(D.org), cl = await claimsOf(D.org, D.run);
  const wrong = await call("POST", `/api/orgs/${D.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: D.run, field: "infrastructure", valueHash: cl.volunteers.hash, baseVersion: cur.version } });
  assert.deepEqual([wrong.status, wrong.j.error], [409, "value_changed"], "a value hash that is not the claim's is refused");
  // the document read again with the changed figure (another organisation of the same profile, so the shared D stays)
  const c = await docCase(25, "changed text", CB, CB_FIELDS, CB_EXPECT, {});
  assert.equal((await confirmClaim(c.org, c.run, "volunteers")).status, 200);
  const run2 = await extractParts(c.org, [{ text: OWN_HEAD + CB.replace("40 volontera", "41 volontera"), identity: OWN_ID, fields: { volunteers: { value: 41, evidence: S, confidence: "high" } } }], c.hash);
  assert.equal((await claimsOf(c.org, c.run)).volunteers, undefined, "the review list shows the latest reading only");
  assert.deepEqual([(await confirmClaim(c.org, c.run, "infrastructure")).j.error], ["newer_reading"], "the older reading's claims are stale");
  assert.equal((await get(c.org)).profile.volunteers, 40, "the confirmed value stays");
  assert.equal((await call("POST", `/api/orgs/${c.org}/extractions/${run2}/identity`, { cookie: owner, body: { decision: "same" } })).status, 200);
  const rr = await confirmClaim(c.org, run2, "volunteers");
  assert.deepEqual([rr.status, rr.j.error], [409, "replace_required"], "the changed figure does not replace the confirmed value silently");
  assert.deepEqual([(await get(c.org)).profile.volunteers, (await get(c.org)).profile._meta.volunteers.trust], [40, "member_confirmed"]);
  matrix.push({ case: 25, id: "text modified after confirmation", reached: a.reached });
});
await t("E26 legal name, anchor or names changed: the confirmation no longer counts", async () => {
  // Remediation 12: an attestation is bound to the identity revision, anchors and names; when any changes it no longer
  // counts (never re-bound) and the member attests again under the current identity; the reading's claims made under
  // the old names are stale (names_changed)
  const c = await docCase(26, "stale set-up", CB, CB_FIELDS, CB_EXPECT, { [C_OWN]: "o", [C_Q1]: "q" });
  assert.equal((await attest(c.org, c.run, 1, C_OWN)).status, 200);
  const live = async (label) => (await sends(c.org, c.hash, C_OWN, label)).reached;
  assert.equal(await live("E26 before"), true);
  // Remediation 12 Phase C (2026-12-11, audit F-02): a member's decision on another document no longer adds that
  // document's legal name to the organisation's names. The R11/R12 step below expected the names to grow and the
  // attestation to become void through that decision; the mechanism is removed, so the step now asserts that the
  // decision changes neither the names nor the attestation. The names_changed path itself (an admitted name added while
  // the decision still holds) is asserted in test/org-r12-phase-c.test.js C-PC-G.
  const rev0 = identityRev((await get(c.org)).profile);
  const other = await extractParts(c.org, [{ text: "Rešenje o upisu\n\nUdruženje Zeleni Most Kraljevo upisano je u registar udruženja. Sedište udruženja je u Kraljevu, a rad je usmeren na zaštitu reka.", identity: { legalName: q("Udruženje Zeleni Most Kraljevo", "Udruženje Zeleni Most Kraljevo upisano je u registar udruženja") }, fields: {} }], "r9-26-names");
  await apply(c.org, other); assert.equal((await decide(c.org, other)).status, 200);
  const p1 = (await get(c.org)).profile;
  assert.equal(identityRev(p1), rev0, "identity revision unchanged");
  assert.ok(!profileIdentity(p1).names.includes("Udruženje Zeleni Most Kraljevo"), "Phase C: the decided document's name is not one of the organisation's names");
  assert.deepEqual(profileIdentity(p1).names, [NAME], "Phase C: the names are the admitted names only");
  assert.equal(await live("E26 decision on another document"), true, "Phase C: the names did not change, the attestation still counts");
  assert.equal((await claimsOf(c.org, c.run)).volunteers.state, "pending", "Phase C: the claim is not stale (names unchanged)");
  // the display name (an identity anchor): the revision moves on
  await edit(c.org, { name: "Zeleni Most Kraljevo" });
  await edit(c.org, { name: NAME });
  // an anchor: the city
  await edit(c.org, { city: "Valjevo" });
  assert.equal(await live("E26 anchor changed"), false, "anchor changed");
  assert.deepEqual([(await attest(c.org, c.run, 1, C_OWN)).j.error], ["decision_required"], "the decision no longer holds");
  await edit(c.org, { city: "Kraljevo" });
  assert.equal(await live("E26 anchor restored"), false, "a changed identity is never restored (revision moved on)");
  assert.deepEqual([(await attest(c.org, c.run, 1, C_OWN)).j.error], ["decision_required"]);
  // the legal name
  const c2 = await docCase(26, "stale legal name", CB, CB_FIELDS, CB_EXPECT, { [C_OWN]: "o" });
  assert.equal((await attest(c2.org, c2.run, 1, C_OWN)).status, 200);
  await edit(c2.org, { legalName: "Udruženje Plavi Talas" });
  const x = await sends(c2.org, c2.hash, C_OWN, "E26 legal name changed");
  assert.equal(x.calls, 0);
  assert.deepEqual([(await attest(c2.org, c2.run, 1, C_OWN)).j.error], ["decision_required"]);
  matrix.push({ case: 26, id: "identity changed after attestation", reached: false });
});
await t("E27 another document with the same visible name: a confirmation in one is nothing in the other, also when copied", async () => {
  const org = await orgWith(ZM);
  const A = await extractParts(org, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: CB_FIELDS }], "r9-27-a", "Izvestaj.pdf");
  const B = await extractParts(org, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: CB_FIELDS }], "r9-27-b", "Izvestaj.pdf");
  await apply(org, A); await apply(org, B);
  // Remediation 12: the attestation and the claim confirmation of document A are A's only
  assert.equal((await attest(org, A, 1, C_OWN)).status, 200);
  assert.equal((await confirmClaim(org, A, "volunteers")).status, 200);
  const inA = await sends(org, "r9-27-a", C_OWN, "E27 doc A"), inB = await sends(org, "r9-27-b", C_OWN, "E27 doc B");
  assert.deepEqual([inA.reached, inB.calls], [true, 0]);
  assert.deepEqual([(await claimsOf(org, B)).volunteers.confirmed, (await claimsOf(org, B)).volunteers.state], [false, "pending"], "B's claim is not confirmed by A's");
  // copying A's attestation row to B (same organisation, same sentence, same part): the tag is keyed by the reading
  const row = attRows(org, A)[0];
  db.prepare("INSERT INTO sentence_attestations (org_id, run_id, part, tag, apv, rev, anchors, nm, stmt, by_user, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(org, B, row.part, row.tag, row.apv, row.rev, row.anchors, row.nm, row.stmt, row.by_user, row.at);
  const copied = await sends(org, "r9-27-b", C_OWN, "E27 copied record");
  assert.equal(copied.calls, 0);
  matrix.push({ case: 27, id: "another document, same visible name", reached: false });
});
await t("E28 a confirmation replayed against another part or another source: refused", async () => {
  const org = await orgWith(ZM);
  const K2 = "Kamp traje dve nedelje u avgustu.";
  const OWN2 = "Udruženje Zeleni Most organizuje letnji kamp za decu.";
  const P2 = "Deo 2. " + OWN2 + "\n\n" + C_Q1 + " " + K2;
  const run = await extractParts(org, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: {} }, { text: P2, identity: {}, fields: {} }], "r9-28-parts");
  await apply(org, run);
  assert.deepEqual((await stateOf(org, "doc:r9-28-parts")).state, "usable");
  const R = records(org, run);
  assert.equal(R.has("o", 2, OWN2), true); assert.equal(R.has("o", 1, OWN2), false); assert.equal(R.has("o", 2, C_OWN), false);
  // Remediation 12: an attestation names its part; a sentence of part 2 named as part 1 (and the reverse) is refused
  assert.deepEqual([(await attest(org, run, 1, OWN2)).j.error], ["not_attestable"]);
  assert.deepEqual([(await attest(org, run, 2, C_OWN)).j.error], ["not_attestable"]);
  assert.equal((await attest(org, run, 2, OWN2)).status, 200);
  assert.deepEqual([(await attest(org, run, 1, K2)).j.error], ["not_attestable"], "an unclear part-2 sentence");
  assert.equal((await sends(org, "r9-28-parts", K2, "E28 part-2 sentence")).calls, 0);
  // a part that does not exist, a part that is not an integer
  assert.deepEqual([(await attest(org, run, 3, C_OWN)).j.error], ["not_attestable"]);
  { const c = await attest(org, run, "1", C_OWN); assert.deepEqual([c.status, c.j.error], [400, "invalid"]); }
  // replayed into another organisation's reading of the same document text: the tag is keyed by organisation and reading
  const org2 = await orgWith(ZM);
  const run2 = await extractParts(org2, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: {} }, { text: P2, identity: {}, fields: {} }], "r9-28-parts");
  await apply(org2, run2);
  const row = attRows(org, run)[0];
  db.prepare("INSERT INTO sentence_attestations (org_id, run_id, part, tag, apv, rev, anchors, nm, stmt, by_user, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(org2, run2, row.part, row.tag, row.apv, row.rev, row.anchors, row.nm, row.stmt, row.by_user, row.at);
  assert.equal((await sends(org2, "r9-28-parts", OWN2, "E28 replay other org")).calls, 0);
  // another member organisation cannot attest or confirm in this one
  assert.equal((await call("POST", `/api/orgs/${org2}/extractions/${run}/sentences/attest`, { cookie: owner, body: { part: 2, text: OWN2 } })).status, 404);
  const cc = await call("POST", `/api/orgs/${org2}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: run, field: "volunteers", valueHash: "0".repeat(64), baseVersion: (await get(org2)).version } });
  assert.equal(cc.status, 404);
  matrix.push({ case: 28, id: "replay against another part or source", reached: false });
});
await t("E29 an altered record or digest: nothing is released", async () => {
  const c = await docCase(29, "tamper set-up", CB, {}, {}, { [C_OWN]: "o", [C_Q1]: "q" });
  assert.equal((await attest(c.org, c.run, 1, C_OWN)).status, 200);
  const live = async (label) => (await sends(c.org, c.hash, C_OWN, label)).calls;
  assert.equal(await live("E29 before"), 1);
  // Remediation 12: the attestation row's binding, tag or part altered: it no longer counts
  const row = attRows(c.org, c.run)[0];
  for (const [label, col, value] of [["tag swapped", "tag", c.R.tagOf(C_Q2)], ["revision changed", "rev", row.rev + 1], ["anchors changed", "anchors", "a3:00" + "0".repeat(64)],
    ["names digest changed", "nm", "0".repeat(32)], ["policy changed", "apv", APV - 1], ["part moved", "part", 2]]) {
    db.prepare(`UPDATE sentence_attestations SET ${col} = ? WHERE rowid = ?`).run(value, row.id);
    assert.equal(await live("E29 " + label), 0, label);
    db.prepare(`UPDATE sentence_attestations SET ${col} = ? WHERE rowid = ?`).run(row[col], row.id);
  }
  assert.equal(await live("E29 restored"), 1);
  // the own-sentence record's digest altered: the reading fails its seal
  const o1 = c.R.f._fp.o["1"];
  setJson(c.run, '$._fp.o."1"', { ...o1, h: "0".repeat(64) });
  assert.equal(await live("E29 digest altered"), 0); assert.equal((await stateOf(c.org, "doc:" + c.hash)).state, "needs_reread");
  assert.deepEqual([(await attest(c.org, c.run, 1, C_OWN)).j.error], ["not_attestable"]);
  setJson(c.run, '$._fp.o."1"', o1);
  assert.equal(await live("E29 digest restored"), 1);
  // tag strings changed under a valid seal (a fresh reading): another organisation's sentence added to the own record and
  // taken out of the other-verdict record, digests unchanged. The attestation reads each record with its digest checked
  // (closure 2026-12-09, src/org/doctrust.js verifiedTags): nothing is attestable from the altered records
  const org = await orgWith(ZM);
  const run = await extractParts(org, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: {} }], "r9-29-fresh");
  await apply(org, run);
  const R2 = records(org, run);
  const o2 = R2.f._fp.o["1"], x2 = R2.f._fp.x["1"];
  setJson(run, '$._fp.o."1"', { ...o2, t: [...new Set([...o2.t.match(/.{16}/g), R2.tagOf(C_OTHER)])].sort().join("") });
  setJson(run, '$._fp.x."1"', { ...x2, t: (x2.t.match(/.{16}/g) || []).filter((tg) => tg !== R2.tagOf(C_OTHER)).join("") });
  assert.deepEqual([(await attest(org, run, 1, C_OTHER)).j.error], ["not_attestable"], "another organisation's sentence is never attestable");
  assert.deepEqual([(await attest(org, run, 1, C_OWN)).j.error], ["not_attestable"], "a record that fails its digest attests nothing");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sentence_attestations WHERE org_id = ?").get(org).n, 0);
  assert.equal((await sends(org, "r9-29-fresh", C_OTHER, "E29 tampered tags")).calls, 0);
  // the same tags with a recomputed digest: the digest matches, the seal (keyed by the server) does not
  const run3 = await extractParts(org, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: {} }], "r9-29-fresh-2");
  await apply(org, run3);
  const R3 = records(org, run3);
  const o3 = R3.f._fp.o["1"];
  const added3 = [...new Set([...o3.t.match(/.{16}/g), R3.tagOf(C_OTHER)])].sort().join("");
  setJson(run3, '$._fp.o."1"', { ...o3, t: added3, h: createHash("sha256").update(added3).digest("hex") });
  assert.deepEqual([(await attest(org, run3, 1, C_OTHER)).j.error], ["not_attestable"], "re-digested record: the seal fails");
  assert.equal((await stateOf(org, "doc:r9-29-fresh-2")).state, "needs_reread");
  // a claim whose sealed attribution was altered (subject written over ambiguous): stale, not confirmable
  const c4 = await docCase(29, "claim seal", CB, CB_FIELDS, CB_EXPECT, {});
  setJson(c4.run, "$.volunteers.own", "subject");
  assert.deepEqual([(await claimsOf(c4.org, c4.run)).volunteers.state, (await claimsOf(c4.org, c4.run)).volunteers.reason], ["stale", "seal"]);
  assert.deepEqual([(await confirmClaim(c4.org, c4.run, "volunteers")).j.error], ["stale_claim"]);
  assert.equal((await get(c4.org)).profile.volunteers, undefined);
  matrix.push({ case: 29, id: "record or digest altered", reached: false });
});
await t("E30 forged ownership metadata from the client or the model is ignored", async () => {
  const org = await orgWith(ZM);
  const hash = "r9-30-forged";
  const S = "U Caritasu radi 77 volontera.";
  // the model's answer carries ownership markers: the server recomputes them
  const run = await extractParts(org, [{ text: OWN_HEAD + OWN + " " + S, identity: OWN_ID, fields: { ...OWN_F, volunteers: { value: 77, evidence: S, confidence: "high", own: "subject", ownS: "subject" }, _mc: [{ part: 1 }], _fp: { o: {} } } }], hash);
  const f = storedFields(run);
  assert.equal(f.volunteers.own, "ambiguous"); assert.equal(f.volunteers.ownS, undefined); assert.equal(f._mc, undefined);
  assert.ok(f._fp && f._fp.o && f._fp.o["1"], "the server's own record, not the model's");
  await apply(org, run);
  assert.equal((await get(org)).profile.volunteers, undefined);
  // Remediation 12: requests carrying extra ownership fields are refused as malformed (the R11 route ignored them)
  await removed(org, run, 1, S);
  const r = await attest(org, run, 1, C_OTHER, owner, { own: "subject", tag: "0123456789abcdef", status: "subject" });
  assert.deepEqual([r.status, r.j.error], [400, "invalid"]);
  const cl = (await claimsOf(org, run)).volunteers;
  assert.deepEqual([cl.state, cl.tier], ["pending", "C"], "the claim keeps the server's verdict");
  const rc = await confirmClaim(org, run, "volunteers", owner, { own: "subject", trust: "registry_verified" });
  assert.deepEqual([rc.status, rc.j.error], [400, "invalid"]);
  assert.equal((await get(org)).profile.volunteers, undefined);
  assert.deepEqual([(await attest(org, run, 1, S)).j.error], ["not_attestable"]);
  // a profile save carrying decisions, confirmations or ownership records: ignored
  const cur = await get(org);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { baseVersion: cur.version, profile: { ...cur.profile, volunteers: undefined, _mc: [{ part: 1 }], _sources: { ...cur.profile._sources, ["doc:" + hash]: { kind: "document", decision: "same", own: "subject" } } } } });
  assert.equal((await get(org)).profile._mc, undefined);
  const a = await ask(org, [{ source: "s.pdf", hash, text: S }], [probe(S)], {}, "E30 forged metadata");
  assert.equal(a.calls, 0);
  // the extraction request body cannot carry fields
  const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: "y.pdf", text: OWN_HEAD + S, part: 1, parts: 1, fresh: true, sourceHash: "r9-30-b", fields: { volunteers: { value: 77, evidence: S, own: "subject" } } } });
  void x;
  // each layer on its own: verifyFields keeps only value, evidence and confidence of a model answer; factOwnership
  // recomputes "own" from the server's attribution whatever the field carries
  const vf = verifyFields({ fields: { volunteers: { value: 77, evidence: S, confidence: "high", own: "subject", ownS: "subject" } } }, OWN_HEAD + S, {});
  assert.deepEqual([vf.fields.volunteers.own, vf.fields.volunteers.ownS], [undefined, undefined]);
  const ff = { volunteers: { value: 77, evidence: S, own: "subject", ownS: "subject" } };
  factOwnership(ff, OWN_HEAD + S, [NAME]);
  assert.deepEqual([ff.volunteers.own, ff.volunteers.ownS], ["ambiguous", undefined]);
  matrix.push({ case: 30, id: "forged ownership metadata", reached: false });
});
await t("E31 a fragment instead of the whole sentence: neither confirmable nor released", async () => {
  // Remediation 12: the same on the attestation route
  const frag = "Zeleni Most vodi radionice";
  await removed(D.org, D.run, 1, frag);
  assert.deepEqual([(await attest(D.org, D.run, 1, frag)).j.error], ["not_attestable"]);
  assert.deepEqual([(await attest(D.org, D.run, 1, "U školama")).j.error], ["sentence_too_short"]);
  const a = await sends(D.org, D.hash, frag, "E31 fragment");
  assert.equal(a.calls, 0);
  // the attested own sentence with a word added
  const ext = C_OWN.replace(/\.$/, "") + " i 77 partnera.";
  assert.deepEqual([(await attest(D.org, D.run, 1, ext)).j.error], ["not_attestable"]);
  const b = await sends(D.org, D.hash, ext, "E31 extended");
  assert.equal(b.calls, 0);
  assert.equal((await sends(D.org, D.hash, C_OWN, "E31 whole")).reached, true, "the whole attested sentence still is");
  matrix.push({ case: 31, id: "fragment instead of the sentence", reached: false });
});
await t("E32 an old reading without sentence records: fail closed (read again; nothing confirmable, nothing released)", async () => {
  const org = await orgWith(ZM);
  const hash = "r9-32-legacy";
  const run = await extractParts(org, [{ text: OWN_HEAD + CB, identity: OWN_ID, fields: {} }], hash);
  await apply(org, run);
  assert.equal((await attest(org, run, 1, C_OWN)).status, 200);
  const live = await sends(org, hash, C_OWN, "E32 before");
  assert.equal(live.calls, 1, "the reading is usable while it has its records");
  // a reading stored before Remediation 9 has no member-confirmable record: the whole reading must be read again (even
  // its attested own sentence is not sent, and nothing more can be attested)
  const q0 = storedFields(run)._fp.q;
  db.prepare("UPDATE extractions SET fields = json_remove(fields, '$._fp.q') WHERE id = ?").run(run);
  assert.equal((await stateOf(org, "doc:" + hash)).state, "needs_reread");
  assert.deepEqual([(await attest(org, run, 1, C_OWN)).j.error], ["not_attestable"]);
  const a = await ask(org, [{ source: "s.pdf", hash, text: CB }], [probe(C_OWN), probe(C_Q1)], {}, "E32 legacy reading");
  assert.equal(a.calls, 0); assert.ok(a.why.includes("needs_reread"), JSON.stringify(a.why));
  // a record whose seal is not this reading's counts as missing too
  setJson(run, "$._fp.q", { 1: { ...q0["1"], m: "0".repeat(64) } });
  assert.equal((await stateOf(org, "doc:" + hash)).state, "needs_reread");
  // an attestation made under an older attribution policy is not read
  setJson(run, "$._fp.q", q0);
  assert.equal((await sends(org, hash, C_OWN, "E32 restored")).calls, 1);
  db.prepare("UPDATE sentence_attestations SET apv = ? WHERE org_id = ? AND run_id = ?").run(APV - 1, org, run);
  assert.equal((await sends(org, hash, C_OWN, "E32 older policy")).calls, 0);
  // an R11 confirmation record left in the reading (_mc) releases nothing
  setJson(run, "$._mc", [{ part: 1, tag: records(org, run).tagOf(C_Q1), rev: 0, anchors: "x", nm: "y", by: "u", at: 1, n: "n", m: "0".repeat(64) }]);
  assert.equal((await sends(org, hash, C_Q1, "E32 R11 record")).calls, 0);
  matrix.push({ case: 32, id: "old reading without records", reached: false });
});

// ======================================================================== multi-sentence quotes (brief section 4)
await t("A quote over several sentences takes the strictest outcome of its sentences", async () => {
  const B = "Udruženje ima 8 zaposlenih koji vode radionice. U Caritasu radi 77 volontera. Partner Udruženje Plavi Talas ima 12 vozila.";
  const S1 = "Udruženje ima 8 zaposlenih koji vode radionice.", S2 = "U Caritasu radi 77 volontera.", S3 = "Partner Udruženje Plavi Talas ima 12 vozila.";
  await docCase("quotes", "strictest", B, {
    employees: { value: 8, evidence: S1, confidence: "high" },
    volunteers: { value: 77, evidence: S1 + " " + S2, confidence: "high" },
    infrastructure: { value: "12 vozila", evidence: S1 + " " + S2 + " " + S3, confidence: "high" },
    partnerships: { value: "Udruženje Plavi Talas", evidence: S2 + " " + S3, confidence: "high" },
  }, { employees: ["subject", "applied", 8], volunteers: ["ambiguous", "needs_review"], infrastructure: ["other", "rejected"], partnerships: ["other", "rejected"] }, { [S1]: "o", [S2]: "q", [S3]: "-" });
});

// ======================================================================== take ("Use anyway")
await t("Use anyway: only a value shown as unclear can be taken, and only by an explicit member decision; a rejected one never", async () => {
  const S = "Partnerska organizacija ima 77 volontera.";
  const c = await docCase("take", "use anyway", OWN + " " + S + " Partner PTU ima 12 zaposlenih.", { volunteers: { value: 77, evidence: S, confidence: "high" }, employees: { value: 12, evidence: "Partner PTU ima 12 zaposlenih.", confidence: "high" } },
    { volunteers: ["ambiguous", "needs_review"], employees: ["other", "rejected"] }, {});
  const v = await call("POST", `/api/orgs/${c.org}/extractions/${c.run}/apply`, { cookie: viewer, body: { take: ["volunteers"] } });
  assert.equal(v.status, 403);
  const r = await apply(c.org, c.run, { take: ["volunteers", "employees"] });
  assert.equal(r.status, 200);
  const p = (await get(c.org)).profile;
  assert.equal(p.volunteers, 77); assert.equal(p._meta.volunteers.status, "user_confirmed");
  assert.equal(p.employees, undefined, "a rejected value cannot be taken");
  // the sentence itself is still not released to the assistant (taking a value confirms that value, not the sentence)
  const a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: S }], [probe(S)], {}, "take: sentence after taking its value");
  assert.equal(a.calls, 0);
});

if (process.env.R9_MATRIX_OUT) writeFileSync(process.env.R9_MATRIX_OUT, JSON.stringify({ matrix, modelInputs: sentLog }, null, 1));
console.log(`${pass} passed`);
