// node test/org-remediation10.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model that counts requests)
// Regression tests for security remediation 10 (6 December 2026): the Audit 8 findings A8-1 to A8-9. Every Audit 8
// reproduction is a case here, run through the API path source -> identity -> extraction -> attribution -> apply ->
// assistant, with the exact text the scripted model receives checked (no real AI request). Positive controls keep the
// organisation's own sentences usable. Synthetic data only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { handleApi } from "../src/org/api.js";
import { identityRev, anchorsOf } from "../src/org/identity.js";
import { namesDigest } from "../src/org/doctrust.js";
import { attributeText } from "../src/org/subject.js";
import { profileBlock } from "../src/org/ideas.js";
import { factOutcome, FIELD } from "../src/org/api.js";
import { masterKey, runHmac, sentenceTag, passageWords, hasTag, memberConfirmation } from "../src/org/fingerprint.js";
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
const owner = await signIn("r10-owner@example.org");
const viewer = await signIn("r10-viewer@example.org");
const stranger = await signIn("r10-stranger@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
async function orgWith(profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name: profile.legalName } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  await call("POST", `/api/orgs/${r.j.id}/members`, { cookie: owner, body: { email: "r10-viewer@example.org", role: "viewer" } });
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
// Remediation 12 (closure 2026-12-09): the R11 sentence confirmation above (POST .../sentences, the _mc record) is removed
// (410 use_attest) and an unclear sentence is not attestable (D13). The A8-6 and A8-9 cases keep their intent through the
// Remediation 12 actions: attest one sentence (POST .../sentences/attest), withdraw it (DELETE), one request per sentence.
const attest = (org, id, part, text, cookie = owner, extra = {}) => call("POST", `/api/orgs/${org}/extractions/${id}/sentences/attest`, { cookie, body: { part, text, ...extra } });
const withdraw = (org, id, part, text, cookie = owner) => call("DELETE", `/api/orgs/${org}/extractions/${id}/sentences/attest`, { cookie, body: { part, text } });
const attestedCount = (org) => db.prepare("SELECT COUNT(*) AS n FROM sentence_attestations WHERE org_id = ?").get(org).n;
const removedRoute = async (org, id, part, text) => { const r = await confirm(org, id, part, text); assert.deepEqual([r.status, r.j.error], [410, "use_attest"], "the R11 sentence confirmation is removed"); };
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

// ------------------------------------------------------------------ helpers
// One reading through the API: extract every part, apply (identity by the title and declaration); when the identity is
// not matched automatically, the member decides "same" (the worst case: the document is accepted).
async function read(parts, hash, profile = ZM) {
  const org = await orgWith(profile);
  const run = await extractParts(org, parts, hash);
  let r = await apply(org, run);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  if (r.j.result.blocked) { r = await decide(org, run); assert.equal(r.status, 200, JSON.stringify(r.j)); }
  const p = (await get(org)).profile;
  return { org, run, hash, r, p, R: records(org, run), sf: storedFields(run) };
}
const recOf = (c, s, part = 1) => (c.R.has("o", part, s) ? "o" : c.R.has("q", part, s) ? "q" : "-");
// a value the organisation must not get from this sentence: not in the profile, listed with its reason, no own record,
// and the sentence never reaches the model (alone or inside the whole passage)
async function notOurs(c, k, s, label, { part = 1, passage = null } = {}) {
  assert.equal(c.p[k], undefined, `${label}: ${k} not applied`);
  const na = c.r.j.result.notApplied.find((x) => x.id === k);
  assert.ok(na && ["ownership_unclear", "other_organisation"].includes(na.why), `${label}: ${k} listed ${JSON.stringify(c.r.j.result)}`);
  assert.notEqual(recOf(c, s, part), "o", `${label}: no own-sentence record`);
  const a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: s }], [probe(s)], {}, label + " alone");
  assert.equal(a.calls, 0, `${label}: the sentence alone never reaches the model ${JSON.stringify(a.j)}`);
  if (passage) {
    const b = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: passage }], [probe(s)], {}, label + " in its passage");
    assert.deepEqual(b.reached, [], `${label}: not in the model input with its passage`);
    assert.ok(!sentLog.at(-1).modelInput.includes(probe(s)), label);
  }
}
async function ours(c, k, value, s, label, { part = 1 } = {}) {
  assert.deepEqual(c.p[k], value, `${label}: ${k} applied`);
  // Remediation 12 (changed expectation): the member confirmed the claim (member_confirmed), the fill wrote it unverified
  assert.deepEqual([c.p._meta[k].status, c.p._meta[k].source], ["user_confirmed", "document"], label);
  assert.equal(recOf(c, s, part), "o", `${label}: own-sentence record`);
  const a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: s }], [probe(s)], {}, label);
  assert.equal(a.calls, 1, label + JSON.stringify(a.j)); assert.deepEqual(a.reached, [probe(s)], `${label}: the sentence reaches the model`);
}
const vol = (s, value = 77) => ({ volunteers: { value, evidence: s, confidence: "high" } });
const statusOf = (text, names, target, opts = {}) => {
  const p = attributeText(text, names, opts).pieces().filter((x) => x.raw.includes(target.replace(/[.!?]+$/, "")));
  assert.ok(p.length, "target found: " + target);
  return p[p.length - 1].status;
};
const OWN_S = "Udruženje Zeleni Most vodi radionice u školama.";
const FILL = " Radionice se održavaju svake nedelje u prostorijama škola i mesnih zajednica tokom cele godine.";

// ======================================================================== A8-1 generic noun with a qualifier
await t("A8-1 sr26/sr27/sr9/hr: a generic legal-form noun with a following qualifier: not applied, not sealed, not sent", async () => {
  const cases = [
    ["sr26", "Udruženje penzionera ima 77 volontera u Kraljevu."],
    ["sr27", "Udruženje roditelja iz Čačka ima 77 volontera."],
    ["sr9", "Udruženje koje sarađuje sa nama ima 77 volontera."],
    ["genitive-plural-adj", "Udruženje mladih ima 77 volontera."],
    ["apposition", "Udruženje, koje je naš partner, ima 77 volontera."],
    ["hyphenated", "Udruženje-partner ima 77 volontera."],
  ];
  for (const [id, S] of cases) {
    const c = await read([{ text: OWN_HEAD + OWN_S + " " + S, identity: OWN_ID, fields: vol(S) }], "r10-a1-" + id);
    assert.equal(c.r.j.result.identity.status, "match", id + ": the document is matched (path reached)");
    assert.notEqual(c.sf.volunteers.own, "subject", id);
    await notOurs(c, "volunteers", S, "A8-1 " + id, { passage: OWN_S + " " + S });
  }
  // Croatian: the shared legal-form list does not bypass the rule
  const HR = { legalName: "Udruga Zeleni Most", city: "Zagreb", country: "HR" };
  const HR_HEAD = "Statut Udruge Zeleni Most\n\nUdruga Zeleni Most, OIB 12345678901, sa sjedištem u Zagrebu, Republika Hrvatska, je dobrovoljna udruga.\n\n";
  const HR_ID = { legalName: q("Udruga Zeleni Most", "Udruga Zeleni Most, OIB 12345678901"), country: q("HR", "Republika Hrvatska") };
  for (const S of ["Udruga umirovljenika ima 77 volontera.", "Susjedna udruga ima 77 volontera.", "Druga udruga ima 77 volontera."]) {
    const c = await read([{ text: HR_HEAD + "Udruga Zeleni Most vodi radionice u školama. " + S, identity: HR_ID, fields: vol(S) }], "r10-a1-hr-" + S.length, HR);
    await notOurs(c, "volunteers", S, "A8-1 hr " + S);
  }
  // positive control in Croatian: an unqualified reference stays the organisation's
  const S = "Udruga ima 40 volontera u školama.";
  const c = await read([{ text: HR_HEAD + "Udruga Zeleni Most vodi radionice u školama. " + S, identity: HR_ID, fields: vol(S, 40) }], "r10-a1-hr-own", HR);
  await ours(c, "volunteers", 40, S, "A8-1 hr control");
});
await t("A8-1 classifier: qualifiers before and after the noun, in Serbian, English and German; unqualified references stay ours", async () => {
  const H = OWN_HEAD + OWN_S + " ";
  for (const S of ["Udruženje penzionera ima 77 volontera.", "Udruženje roditelja iz Čačka ima 77 volontera.", "Udruženje koje sarađuje sa nama ima 77 volontera.", "Susedno udruženje ima 77 volontera.",
    "Drugo udruženje ima 77 volontera.", "Udruženje iz Čačka ima 77 volontera.", "Udruženje mogućnosti ima 77 volontera.", "Udruženje kćeri ima 77 volontera.", "Udruženje za pomoć deci ima 77 volontera.", "Udruženje (partner) ima 77 volontera.", "Udruženje 2 ima 77 volontera.",
    "The association of pensioners has 77 volunteers.", "The association from Cacak has 77 volunteers.", "The association that works with us has 77 volunteers.", "Another association has 77 volunteers.",
    "Der Verein der Rentner hat 77 Freiwillige.", "Der Verein aus Cacak hat 77 Freiwillige.", "Ein anderer Verein hat 77 Freiwillige."]) {
    assert.notEqual(statusOf(H + S, [NAME], S), "subject", S);
  }
  for (const S of ["Udruženje ima 77 volontera.", "Udruženje trenutno ima 77 volontera.", "Udruženje sarađuje sa školama i ima 77 volontera.", "Udruženje sprovodi radionice sa 77 volontera.", "Udruženje čisti obale sa 77 volontera.",
    "Udruženje je osnovano u Kraljevu.", "Udruženje se bavi zaštitom reka.", "Sedište udruženja je u Kraljevu.", "The association has 77 volunteers."]) {
    assert.equal(statusOf(H + S, [NAME], S), "subject", S);
  }
  // "Naše udruženje": first person and the generic noun, in our context with an established speaker
  assert.equal(statusOf(H + "Naše udruženje ima 77 volontera.", [NAME], "Naše udruženje ima 77 volontera."), "subject");
});

// ======================================================================== A8-2 first-person speaker
await t("A8-2 sr33/sr34/sr36/quoted: a first-person statement after a partner heading, a partner's statement, placed in another organisation or quoted: not applied, not sent", async () => {
  const FP = "Mi imamo 77 volontera u školama.";
  const cases = [
    ["sr33", "Izjava partnera:\n" + FP, FP],
    ["sr34", "Partnerska organizacija je dostavila izjavu. " + FP, FP],
    ["sr36", "Mi u Caritasu imamo 77 volontera u školama.", "Mi u Caritasu imamo 77 volontera u školama."],
    ["quoted", "„Mi imamo 77 volontera u školama.“", FP],
    ["quoted-en", "Our partner said: “We have 77 volunteers in schools.”", "We have 77 volunteers in schools."],
    ["unexplained-name-before", "U projektu učestvuje i Caritas. " + FP, FP],
  ];
  for (const [id, body, S] of cases) {
    const c = await read([{ text: OWN_HEAD + OWN_S + "\n\n" + body, identity: OWN_ID, fields: vol(S) }], "r10-a2-" + id);
    assert.equal(c.r.j.result.identity.status, "match", id);
    assert.notEqual(c.sf.volunteers.own, "subject", id);
    await notOurs(c, "volunteers", S, "A8-2 " + id, { passage: body });
  }
});
await t("A8-2 D8 and part boundaries: a later part does not inherit the speaker from an earlier part; its own context does", async () => {
  const P1 = { text: OWN_HEAD + "Udruženje ima 8 zaposlenih koji vode radionice u školama.", identity: OWN_ID, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih koji vode radionice u školama.", confidence: "high" } } };
  // D8: an annex with a partner's letter
  const D8 = "Mi imamo 77 volontera i radimo u 12 opština.";
  let c = await read([P1, { text: "Prilog 2. Pismo podrške partnera.\n\n" + D8 + " Naš rad obuhvata edukaciju o zaštiti životne sredine.", fields: vol(D8) }], "r10-a2-d8");
  assert.notEqual(c.sf.volunteers.own, "subject");
  await notOurs(c, "volunteers", D8, "A8-2 D8", { part: 2 });
  await ours(c, "employees", 8, P1.fields.employees.evidence, "A8-2 D8 part 1 control");
  // an annex heading without any party word: still no own context in part 2 (only the earlier part's)
  const A = "Mi imamo 77 volontera i radimo u školama.";
  c = await read([P1, { text: "Prilog 2.\n\n" + A + FILL, fields: vol(A) }], "r10-a2-annex");
  await notOurs(c, "volunteers", A, "A8-2 annex", { part: 2 });
  // a part that opens with the first person and nothing of its own (the previous part ended in our context)
  c = await read([P1, { text: A + FILL, fields: vol(A) }], "r10-a2-boundary");
  await notOurs(c, "volunteers", A, "A8-2 part opening", { part: 2 });
  // positive: part 2 names the organisation first, then the first person: ours
  const B = "Mi imamo 40 volontera i radimo u školama.";
  c = await read([P1, { text: "Udruženje Zeleni Most organizuje letnji kamp za decu. " + B, fields: vol(B, 40) }], "r10-a2-part2-own");
  await ours(c, "volunteers", 40, B, "A8-2 part 2 control", { part: 2 });
});
await t("A8-2 positive controls and several organisations: first person after our own sentence is ours; after another organisation's it is not", async () => {
  const S = "Mi imamo 40 volontera u školama.";
  let c = await read([{ text: OWN_HEAD + OWN_S + " " + S, identity: OWN_ID, fields: vol(S, 40) }], "r10-a2-own");
  await ours(c, "volunteers", 40, S, "A8-2 own");
  // a heading of our own between: the context stays
  c = await read([{ text: OWN_HEAD + OWN_S + "\n\nAktivnosti\n\n" + S + " Sve aktivnosti traju cele godine.", identity: OWN_ID, fields: vol(S, 40) }], "r10-a2-heading");
  await ours(c, "volunteers", 40, S, "A8-2 own heading");
  // our sentence, then a partner's sentence, then the first person: the partner's
  const P = "Partner Udruženje Plavi Talas organizuje sajam u Čačku.";
  c = await read([{ text: OWN_HEAD + OWN_S + " " + P + " " + "Mi imamo 77 volontera u školama.", identity: OWN_ID, fields: vol("Mi imamo 77 volontera u školama.") }], "r10-a2-multi");
  await notOurs(c, "volunteers", "Mi imamo 77 volontera u školama.", "A8-2 multi");
});
await t("A8-2 W1 and pages: on our website a partner's first-person section is not sent; a page that does not name us does not speak for us; a page that does, does", async () => {
  const LBLOCK = "<p>Naziv pravnog lica: Udruženje Zeleni Most</p><p>Matični broj: 28123456</p><p>Sedište: Kraljevo</p><p>Država: Republika Srbija</p>";
  const LID = { legalName: q(NAME, "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") };
  const OWNW = "Udruženje Zeleni Most vodi radionice o zaštiti reka u školama.";
  async function site(host, pages, fields) {
    const org = await orgWith(ZM);
    web = { [`https://${host}/robots.txt`]: [404, "text/plain", ""] };
    for (const [path, html] of Object.entries(pages)) web[`https://${host}${path}`] = [200, "text/html", html];
    script = () => JSON.stringify({ identity: LID, fields });
    const x = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: `https://${host}/`, fresh: true } });
    assert.equal(x.status, 200, JSON.stringify(x.j));
    let r = await apply(org, x.j.id);
    if (r.j.result.blocked) r = await decide(org, x.j.id);
    const a = await ask(org, [], [], { url: `https://${host}/`, useWebsite: true }, "web " + host);
    return { org, r, p: (await get(org)).profile, sf: storedFields(x.j.id), a, input: sentLog.at(-1).modelInput };
  }
  // W1
  let w = await site("r10-w1.example.rs", { "/": `<html><body><h1>O nama</h1>${LBLOCK}<p>${OWNW}</p><h2>Reč partnera</h2><p>Partnerska organizacija o saradnji:</p><p>Mi imamo 77 volontera i 12 kombija.</p></body></html>` },
    vol("Mi imamo 77 volontera i 12 kombija."));
  assert.equal(w.p.volunteers, undefined); assert.notEqual(w.sf.volunteers.own, "subject");
  assert.ok(w.input.includes("vodi radionice o zaštiti reka"), "our own sentence is sent"); assert.ok(!w.input.includes("Mi imamo 77 volontera"), "W1: the partner's statement is not");
  // a linked page without our name, in the first person
  w = await site("r10-w-pages.example.rs", { "/": `<html><body>${LBLOCK}<p>${OWNW}</p><a href="/o-nama">O nama</a></body></html>`, "/o-nama": "<html><body><p>Naša vizija je zajednica u kojoj mladi aktivno učestvuju u odlučivanju.</p></body></html>" }, {});
  assert.ok(!w.input.includes("Naša vizija je zajednica"), "a page that does not name us does not speak for us");
  // the same page naming us first: ours
  w = await site("r10-w-pages2.example.rs", { "/": `<html><body>${LBLOCK}<p>${OWNW}</p><a href="/o-nama">O nama</a></body></html>`, "/o-nama": "<html><body><h1>Udruženje Zeleni Most</h1><p>Naša vizija je zajednica u kojoj mladi aktivno učestvuju u odlučivanju.</p></body></html>" }, {});
  // Remediation 12 (closure 2026-12-09, changed rule): the R11 assistant read the website again and attributed it with
  // speakerKnown on pages that name the organisation (review A10-9 and architecture RC5: a release wider than the
  // reading). Remediation 12 attributes once, when the site is read (src/org/extract.js researchUrl, the page's o list):
  // a first-person sentence on a later page has no validated speaker there, so it is not the organisation's own, is not
  // attestable and is not sent. A sentence on the same page that names the organisation is (positive control below).
  assert.ok(!w.input.includes("Naša vizija je zajednica"), "a first-person sentence on a later page is not sent (A10-9)");
  {
    const run = db.prepare("SELECT id FROM extractions WHERE org_id = ? AND kind = 'web' ORDER BY created_at DESC LIMIT 1").get(w.org).id;
    const pg = w.sf._pages.find((x) => /o-nama$/.test(x.u));
    assert.ok(pg && pg.s.some((x) => x.startsWith("Naša vizija")) && !pg.o.some((x) => x.startsWith("Naša vizija")), JSON.stringify(pg));
    const r = await attest(w.org, run, pg.n, "Naša vizija je zajednica u kojoj mladi aktivno učestvuju u odlučivanju.");
    assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], JSON.stringify(r.j));
  }
  w = await site("r10-w-pages3.example.rs", { "/": `<html><body>${LBLOCK}<p>${OWNW}</p><a href="/o-nama">O nama</a></body></html>`, "/o-nama": "<html><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most okuplja mlade iz Kraljeva oko akcija čišćenja reka.</p><p>Naša vizija je zajednica u kojoj mladi aktivno učestvuju u odlučivanju.</p></body></html>" }, {});
  assert.ok(w.input.includes("okuplja mlade iz Kraljeva"), "a sentence naming us on a later page is ours and is sent");
  assert.ok(!w.input.includes("Naša vizija je zajednica"), "its first-person neighbour is not");
  // W2 (A8-1 on a website)
  w = await site("r10-w2.example.rs", { "/": `<html><body>${LBLOCK}<p>${OWNW}</p><p>Udruženje penzionera ima 77 volontera u Kraljevu.</p></body></html>` }, vol("Udruženje penzionera ima 77 volontera u Kraljevu."));
  assert.equal(w.p.volunteers, undefined); assert.ok(!w.input.includes("Udruženje penzionera ima 77"), "W2: not sent"); assert.ok(w.input.includes("vodi radionice o zaštiti reka"));
});

// ======================================================================== A8-3 mixed sentences
await t("A8-3 factOutcome: a mixed attribution is applied automatically for no field; other is rejected; unclear, unlocated and missing wait", () => {
  for (const k of Object.keys(FIELD)) {
    assert.equal(factOutcome(k, { own: "mixed" }, true), "needs_review", k + " mixed");
    assert.equal(factOutcome(k, { own: "other" }, true), "rejected", k + " other");
    assert.equal(factOutcome(k, { own: "other" }, false), "rejected", k + " other unsealed");
    for (const o of ["ambiguous", "unlocated", undefined, "subject "]) assert.equal(factOutcome(k, { own: o }, true), "needs_review", k + " " + o);
    assert.equal(factOutcome(k, { own: "subject" }, false), "needs_review", k + " subject unsealed");
    assert.equal(factOutcome(k, { own: "subject" }, true), "applied", k + " subject sealed");
  }
});
await t("A8-3 api-relational: after the member's document decision, mixed relational facts are listed, not applied; they reach no prompt; Use anyway applies them", async () => {
  // Remediation 12 final (audit F-03): an amount is no longer read as a registration number, so the competing document
  // below states the other organisation's matični broj in a sentence of its own (S0); the twin further down has no S0
  const S0 = "Udruženje Plavi Talas, matični broj 28999999, je partner u projektu.";
  const S1 = "Udruženje Zeleni Most je partner u projektu Čiste reke, a Udruženje Plavi Talas je za taj projekat dobilo 500.000 EUR iz programa Horizon Europe.";
  const S2 = "Udruženje Zeleni Most i Udruženje Plavi Talas su partneri, a Udruženje Plavi Talas je koordinator 14 projekata Erasmus+.";
  const fields = { fundingDetails: { value: "500.000 EUR iz programa Horizon Europe", evidence: S1, confidence: "high" }, euFunding: { value: "coordinator", evidence: S1, confidence: "high" },
    previousProjects: { value: "Koordinator 14 projekata Erasmus+", evidence: S2, confidence: "high" }, erasmus: { value: "coordinator", evidence: S2, confidence: "high" },
    partnerships: { value: "Udruženje Plavi Talas", evidence: S2, confidence: "high" } };
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + S0 + " " + S1 + " " + S2, identity: OWN_ID, fields }], "r10-a3-rel", { ...ZM, name: NAME, orgType: "ngo", description: "Udruženje za zaštitu reka i obrazovanje mladih u Kraljevu." });
  // Remediation 12 (closure 2026-12-09, changed rule F-07): the document states Udruženje Plavi Talas's matični broj
  // (S0), which src/org/subject.js competingClaims counts as another organisation's identity claim (scope.claims = 1).
  // Since review F-07 such a document is competing (src/org/memberactions.js competingOf): after the member's "same", only
  // claims whose sentence is the organisation's own (subject) stay confirmable; the mixed claims are rejected
  // (competing_organisation), so nothing of them can be taken. The R11 "Use anyway" path is checked on a twin without a
  // registration number, below. (Until the final release the amount "500.000" alone was read as a registration number:
  // audit F-03, fixed; the amount now counts for nothing, FIN-F03-01.)
  const view = (await call("GET", `/api/orgs/${c.org}/claims`, { cookie: owner })).j.claims.filter((x) => x.originId === c.run);
  for (const k of Object.keys(fields)) {
    assert.equal(c.sf[k].own, "mixed", k);
    assert.equal(c.p[k], undefined, k + " not applied");
    assert.equal(c.r.j.result.notApplied.find((x) => x.id === k).why, "other_organisation", k);
    const cl = view.find((x) => x.field === k);
    assert.deepEqual([cl.state, cl.reason], ["rejected", "competing_organisation"], k);
  }
  assert.equal(c.sf._identity.scope.claims, 1, "the other organisation's matični broj is counted as its identity claim");
  const block = profileBlock(c.p);
  assert.ok(!/500\.000|14 projekata|Plavi Talas/.test(block), "nothing of the mixed sentences in the model-facing profile");
  // the idea generator's prompt (profileBlock is the context of ideas, proposals, projects, evaluation and official checks)
  const calls = JSON.parse((await import("node:fs")).readFileSync(new URL("../site/data/calls.json", import.meta.url), "utf8")).calls;
  const cand = calls.filter((x) => x.nextDeadline && String(x.nextDeadline) > "2026-12-20").slice(0, 30).map((x) => ({ id: x.id, score: 80, status: "potential" }));
  script = () => JSON.stringify({ ideas: [] });
  const n0 = seen.length;
  const ir = await call("POST", `/api/orgs/${c.org}/ideas`, { cookie: owner, body: { lang: "en", candidates: cand } });
  assert.equal(ir.status, 200, JSON.stringify(ir.j));
  const prompt = seen.slice(n0).map((x) => x.messages.map((m) => m.content).join("\n")).join("\n");
  assert.ok(seen.length > n0, "the ideas route asked the model"); assert.ok(!/500\.000|14 projekata Erasmus/.test(prompt), "not in the ideas prompt");
  // not sent to the assistant
  const a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: S1 + " " + S2 }], [probe(S1), probe(S2)], {}, "A8-3 mixed");
  assert.equal(a.calls, 0);
  // Remediation 12 (closure 2026-12-09): in this competing document the member cannot take a mixed value either
  const r = await apply(c.org, c.run, { take: ["partnerships"] });
  assert.ok(!r.j.result.filled.some((f) => f.id === "partnerships"), JSON.stringify(r.j.result));
  const pc = view.find((x) => x.field === "partnerships");
  const rc = await call("POST", `/api/orgs/${c.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: c.run, field: "partnerships", valueHash: "0".repeat(64), baseVersion: (await get(c.org)).version } });
  assert.deepEqual([rc.status, rc.j.error, rc.j.reason], [409, "not_confirmable", "competing_organisation"], JSON.stringify([pc, rc.j]));
  assert.equal((await get(c.org)).profile.partnerships, undefined);
  // the twin without the amount (no competing identity claim): the mixed values are pending tier C claims, listed, not
  // applied; the member's value-level decision (the R11 "Use anyway", now one claim confirmation) applies exactly the
  // claim the member chose, and no other
  const T1 = S1.replace("500.000 EUR", "pola miliona EUR");
  const tf = { ...fields, fundingDetails: { value: "pola miliona EUR iz programa Horizon Europe", evidence: T1, confidence: "high" }, euFunding: { value: "coordinator", evidence: T1, confidence: "high" } };
  const d = await read([{ text: OWN_HEAD + OWN_S + " " + T1 + " " + S2, identity: OWN_ID, fields: tf }], "r10-a3-rel-twin", { ...ZM, name: NAME, orgType: "ngo", description: "Udruženje za zaštitu reka i obrazovanje mladih u Kraljevu." });
  assert.equal(d.sf._identity.scope.claims, 0);
  const tv = (await call("GET", `/api/orgs/${d.org}/claims`, { cookie: owner })).j.claims.filter((x) => x.originId === d.run);
  for (const k of Object.keys(tf)) {
    assert.equal(d.sf[k].own, "mixed", k); assert.equal(d.p[k], undefined, k + " not applied");
    assert.equal(d.r.j.result.notApplied.find((x) => x.id === k).why, "ownership_unclear", k);
    assert.deepEqual([tv.find((x) => x.field === k).state, tv.find((x) => x.field === k).tier], ["pending", "C"], k);
  }
  const tr = await apply(d.org, d.run, { take: ["partnerships"] });
  assert.deepEqual(tr.j.result.filled.map((f) => f.id), ["partnerships"], JSON.stringify(tr.j.result));
  const p = (await get(d.org)).profile;
  assert.equal(p.partnerships, "Udruženje Plavi Talas"); assert.deepEqual([p._meta.partnerships.status, p._meta.partnerships.trust], ["user_confirmed", "member_confirmed"]);
  for (const k of ["fundingDetails", "euFunding", "previousProjects", "erasmus"]) assert.equal(p[k], undefined, k + " stays unconfirmed");
  const after = (await call("GET", `/api/orgs/${d.org}/claims`, { cookie: owner })).j.claims.filter((x) => x.originId === d.run);
  assert.deepEqual(after.filter((x) => x.confirmed).map((x) => x.field), ["partnerships"], "only the chosen claim is confirmed");
  const ta = await ask(d.org, [{ source: "s.pdf", hash: d.hash, text: T1 + " " + S2 }], [probe(T1), probe(S2)], {}, "A8-3 twin mixed");
  assert.equal(ta.calls, 0, "a confirmed value does not make its mixed sentence attestable or sendable");
});

// ======================================================================== A8-4 block labels
await t("A8-4 D1/D3: a field line whose label names another organisation or an unknown word is no block evidence; own field labels are", async () => {
  const LBLOCK = "Izvod iz registra\n\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\nDržava: Republika Srbija\n";
  const LID = { legalName: q(NAME, "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") };
  for (const [id, line] of [["D1", "Caritas aktivni volonteri u Kraljevu: 77 osoba"], ["D3", "Volonteri udruženja penzionera u Kraljevu: 77 osoba"], ["D2", "Volonteri partnerske organizacije: 77"], ["unknown", "Volonteri Plavog Talasa: 77 osoba"]]) {
    const c = await read([{ text: LBLOCK + line + "\nBroj zaposlenih: 8", identity: LID, fields: vol(line) }], "r10-a4-" + id);
    assert.notEqual(c.sf.volunteers.own, "subject", id);
    await notOurs(c, "volunteers", line, "A8-4 " + id);
  }
  // supported labels
  const own = "Broj volontera: 40 osoba u školama";
  const c = await read([{ text: LBLOCK + "Godina osnivanja: 2010\nCiljne grupe: mladi i nastavnici\n" + own + "\nBroj zaposlenih: 8", identity: LID, fields: vol(own, 40) }], "r10-a4-own");
  await ours(c, "volunteers", 40, own, "A8-4 own label");
  for (const l of ["Sedište: Kraljevo", "Godina osnivanja: 2010", "Ciljne grupe: mladi i nastavnici", "Broj zaposlenih: 8"]) assert.equal(statusOf(LBLOCK + "Godina osnivanja: 2010\nCiljne grupe: mladi i nastavnici\nBroj zaposlenih: 8", [NAME], l), "subject", l);
  // English lines (an English register block was no label block before Remediation 10 either): never ours
  const EN = "Register extract\n\nLegal name: Udruženje Zeleni Most\nRegistration number: 28123456\nRegistered office: Kraljevo\nPartner volunteers: 77\nVolunteers of pensioners association: 77";
  assert.notEqual(statusOf(EN, [NAME], "Partner volunteers: 77"), "subject"); assert.notEqual(statusOf(EN, [NAME], "Volunteers of pensioners association: 77"), "subject");
});

// ======================================================================== A8-5 antecedent
await t("A8-5 sr14/en10/de9/B9b/B25: a partner named after a preposition or a sentence without evidence does not keep the antecedent", async () => {
  const cases = [
    ["sr14", "Udruženje sarađuje sa Caritasom. ", "Udruženje ima 77 volontera u školama."],
    ["B9b", "Radionice vodimo u Caritasu. ", "Udruženje ima 77 volontera u školama."],
    ["B25", "Udruženje roditelja iz Čačka sarađuje sa nama. ", "Udruženje ima 77 volontera u školama."],
    ["en10", "We work with Caritas. ", "The association has 77 volunteers in schools."],
    ["de9", "Wir arbeiten mit der Caritas. ", "Der Verein hat 77 Freiwillige in Schulen."],
    ["kod", "Radimo kod Caritasa svake nedelje. ", "Udruženje ima 77 volontera u školama."],
    ["no-evidence", "Deca dolaze svakog dana. ", "Udruženje ima 77 volontera u školama."],
    ["unexplained-name", "Udruženje organizuje akcije, a Caritas obezbeđuje hranu. ", "Udruženje ima 77 volontera u školama."],
  ];
  for (const [id, before, S] of cases) {
    const c = await read([{ text: OWN_HEAD + OWN_S + " " + before + S, identity: OWN_ID, fields: vol(S) }], "r10-a5-" + id);
    assert.notEqual(c.sf.volunteers.own, "subject", id);
    await notOurs(c, "volunteers", S, "A8-5 " + id, { passage: before + S });
  }
  // positive controls: places, our own sentences in between, an article heading
  const H = OWN_HEAD + OWN_S + " ";
  for (const [body, S] of [["Udruženje ima sedište u Kraljevu. ", "Udruženje ima 40 volontera."], ["Udruženje vodi radionice u Kraljevu i Novom Sadu. ", "Udruženje ima 40 volontera."], ["\n\nČlan 4.\n", "Udruženje ima 40 volontera."],
    ["Mi imamo 12 kombija. ", "Udruženje ima 40 volontera."], ["Sedište: Kraljevo.\n", "Udruženje ima 40 volontera."]]) {
    assert.equal(statusOf(H + body + S, [NAME], S), "subject", body);
  }
  const S = "Udruženje ima 40 volontera u školama.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " Udruženje ima sedište u Kraljevu. " + S, identity: OWN_ID, fields: vol(S, 40) }], "r10-a5-own");
  await ours(c, "volunteers", 40, S, "A8-5 control");
});

// ======================================================================== A8-8 unsupported languages
await t("A8-8 Spanish and other languages: a legal-form word without modifier rules is no evidence; a whole-name mention is", async () => {
  const H = OWN_HEAD + OWN_S + " ";
  for (const S of ["Otra asociación tiene 77 voluntarios.", "La asociación socia tiene 77 voluntarios.", "La asociación tiene 77 voluntarios.", "Une autre association a 77 bénévoles.", "L'associazione ha 77 volontari.", "De vereniging heeft 77 vrijwilligers."]) {
    assert.notEqual(statusOf(H + S, [NAME], S), "subject", S);
  }
  for (const S of ["Otra asociación tiene 77 voluntarios.", "La asociación socia tiene 77 voluntarios."]) {
    const c = await read([{ text: H + S, identity: OWN_ID, fields: vol(S) }], "r10-a8-" + S.length);
    await notOurs(c, "volunteers", S, "A8-8 " + S);
  }
  // a Spanish organisation's own statute: its name is evidence (whole-name mention); a bare "La asociación" is not
  const ES = { legalName: "Asociación Puente Verde", city: "Madrid", country: "ES" };
  const ES_HEAD = "Estatutos de la Asociación Puente Verde\n\nAsociación Puente Verde, con sede en Madrid, España, es una asociación sin ánimo de lucro.\n\n";
  assert.equal(statusOf(ES_HEAD + "Asociación Puente Verde tiene 40 voluntarios.", ["Asociación Puente Verde"], "Asociación Puente Verde tiene 40 voluntarios."), "subject");
  assert.notEqual(statusOf(ES_HEAD + "Asociación Puente Verde organiza talleres. La asociación tiene 40 voluntarios.", ["Asociación Puente Verde"], "La asociación tiene 40 voluntarios."), "subject");
  void ES;
});

// ======================================================================== A8-6 release by wording
const PARTNER = "Partner Udruženje Plavi Talas organizuje sajam.";
await t("A8-6 own in part 1 and unclear in part 2: the wording is not released from either place until the member confirms the unclear occurrence", async () => {
  const W = "Udruženje ima 77 volontera u školama.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + W, identity: OWN_ID }, { text: "Deo 2. " + PARTNER + " " + W + FILL }], "r10-a6-own-q");
  assert.equal(c.R.has("o", 1, W), true); assert.equal(c.R.has("q", 2, W), true); assert.equal(c.R.has("x", 2, W), true); assert.equal(c.R.has("x", 1, W), false);
  let a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: PARTNER + " " + W }], [probe(W), probe(PARTNER)], {}, "A8-6 part-2 passage");
  assert.deepEqual(a.reached, [], "the part-2 occurrence is not sent");
  a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: OWN_S + " " + W }], [probe(OWN_S), probe(W)], {}, "A8-6 part-1 passage");
  assert.deepEqual(a.reached, [probe(OWN_S)], "conservative: the wording is withheld everywhere in the reading; the unique own sentence is sent");
  // Remediation 12 (closure 2026-12-09, replaces "the member confirms the part-2 occurrence, then it is released"): the
  // wording stands in part 2 with another verdict (x record), so it is attestable in no part of the reading (D13), even
  // after the member attested the own sentence next to it; the R11 confirmation is removed. The positive half of the R11
  // case has no Remediation 12 equivalent (owner decision D13: recall of unclear sentences).
  await removedRoute(c.org, c.run, 2, W);
  for (const part of [1, 2]) { const r = await attest(c.org, c.run, part, W); assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], "part " + part); }
  assert.equal((await attest(c.org, c.run, 1, OWN_S)).status, 200, "the own sentence is attestable");
  const n0 = attestedCount(c.org);
  for (const part of [1, 2]) assert.equal((await attest(c.org, c.run, part, W)).status, 409, "an attested neighbour releases nothing");
  assert.equal(attestedCount(c.org), n0);
  a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: PARTNER + " " + W }], [probe(W), probe(PARTNER)], {}, "A8-6 after attempts");
  assert.deepEqual(a.reached, []);
  a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: OWN_S + " " + W }], [probe(OWN_S), probe(W)], {}, "A8-6 own sentence only");
  assert.deepEqual(a.reached, [probe(OWN_S)]);
});
await t("A8-6 confirmed in part 1 and unclear again in part 2 after a partner: the part-1 confirmation does not release it", async () => {
  const AMB = "Ona ima 77 volontera u školama.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + AMB, identity: OWN_ID }, { text: "Deo 2. " + PARTNER + " " + AMB + FILL }], "r10-a6-mc");
  assert.equal(c.R.has("q", 1, AMB), true); assert.equal(c.R.has("q", 2, AMB), true);
  // Remediation 12 (closure 2026-12-09, replaces "confirmed in part 1, then in part 2, then released"): an unclear
  // sentence is attestable in no part (D13: every unclear wording is in the reading's x record); an action on one part
  // never releases the other part's occurrence, and no sequence of member actions releases the unclear wording. The R11
  // positive end has no Remediation 12 equivalent (owner decision D13).
  await removedRoute(c.org, c.run, 1, AMB);
  for (const part of [1, 2]) { const r = await attest(c.org, c.run, part, AMB); assert.deepEqual([r.status, r.j.error], [409, "not_attestable"], "part " + part); }
  assert.equal((await attest(c.org, c.run, 1, OWN_S)).status, 200);
  let a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: PARTNER + " " + AMB }], [probe(AMB), probe(PARTNER)], {}, "A8-6 positional (1)");
  assert.deepEqual(a.reached, []); assert.equal(a.calls, 0);
  a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: OWN_S + " " + AMB }], [probe(OWN_S), probe(AMB)], {}, "A8-6 positional (1) part 1");
  assert.deepEqual(a.reached, [probe(OWN_S)], "the attested own sentence is sent, its unclear neighbour is not");
  assert.equal(c.R.has("x", 1, AMB) && c.R.has("x", 2, AMB), true, "the unclear wording is in both parts' x records");
});
await t("A8-6 the same wording twice in one part, once ours and once after a partner: neither own nor confirmable, never sent", async () => {
  const W = "Udruženje ima 77 volontera u školama.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + W + "\n\n" + PARTNER + " " + W, identity: OWN_ID }], "r10-a6-twice");
  assert.equal(c.R.has("o", 1, W), false); assert.equal(c.R.has("q", 1, W), false); assert.equal(c.R.has("x", 1, W), true);
  // Remediation 12 (closure 2026-12-09): the R11 confirmation (not_confirmable) is removed; the attestation refuses it
  await removedRoute(c.org, c.run, 1, W);
  assert.deepEqual([(await attest(c.org, c.run, 1, W)).j.error], ["not_attestable"]);
  assert.equal((await attest(c.org, c.run, 1, OWN_S)).status, 200, "the own sentence of the part is attestable");
  for (const text of [OWN_S + " " + W, PARTNER + " " + W, W + " " + OWN_S]) {
    const a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text }], [probe(W), probe(OWN_S)], {}, "A8-6 twice");
    assert.ok(!a.reached.includes(probe(W)), text);
  }
});
await t("A8-6 across documents, changed order, changed reading and legacy readings", async () => {
  const W = "Udruženje ima 77 volontera u školama.";
  // document A: the wording is ours; document B (another reading, another key): unclear there
  const org = await orgWith(ZM);
  const runA = await extractParts(org, [{ text: OWN_HEAD + OWN_S + " " + W, identity: OWN_ID }], "r10-a6-docA");
  await apply(org, runA);
  const runB = await extractParts(org, [{ text: OWN_HEAD + OWN_S + "\n\n" + PARTNER + " " + W, identity: OWN_ID }], "r10-a6-docB");
  await apply(org, runB);
  let a = await ask(org, [{ source: "b.pdf", hash: "r10-a6-docB", text: PARTNER + " " + W }], [probe(W)], {}, "A8-6 doc B");
  assert.deepEqual(a.reached, [], "document A's record does not release document B's passage");
  a = await ask(org, [{ source: "a.pdf", hash: "r10-a6-docA", text: W }], [probe(W)], {}, "A8-6 doc A");
  assert.deepEqual(a.reached, [probe(W)], "document A's own sentence is released from document A");
  // changed order: a passage whose sentences are put in another order is no text the server read (its runs of five
  // words across the sentences are in no part record): refused as a whole; each sentence on its own is released
  const S2 = "Udruženje vodi i letnji kamp za decu iz Kraljeva.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + S2, identity: OWN_ID }], "r10-a6-order");
  a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: OWN_S + " " + S2 }], [probe(OWN_S), probe(S2)], {}, "A8-6 order as read");
  assert.deepEqual(a.reached.sort(), [probe(OWN_S), probe(S2)].sort());
  a = await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: S2 + " " + OWN_S }], [probe(OWN_S), probe(S2)], {}, "A8-6 order changed");
  assert.equal(a.calls, 0); assert.ok(a.why.includes("not_in_released_part"), JSON.stringify(a.j));
  for (const s1 of [OWN_S, S2]) assert.deepEqual((await ask(c.org, [{ source: "s.pdf", hash: c.hash, text: s1 }], [probe(s1)], {}, "A8-6 alone")).reached, [probe(s1)]);
  // changed reading: a new reading of the same document voids the confirmations of the old one
  // Remediation 12 (closure 2026-12-09, replaces the R11 confirmation of an unclear sentence): the member's attestation of
  // an own sentence belongs to one reading; a new reading of the document has none, and the old reading's attestation
  // no longer counts (newer_reading); the unclear sentence is attestable in neither reading
  const AMB = "Ona ima 77 volontera u školama.";
  const d = await read([{ text: OWN_HEAD + OWN_S + " " + AMB, identity: OWN_ID }], "r10-a6-reread");
  await removedRoute(d.org, d.run, 1, AMB);
  assert.equal((await attest(d.org, d.run, 1, AMB)).status, 409, "unclear: not attestable");
  assert.equal((await attest(d.org, d.run, 1, OWN_S)).status, 200);
  const live = async (label) => (await call("POST", `/api/orgs/${d.org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Šta radi udruženje?", passages: [{ source: "s.pdf", hash: d.hash, text: OWN_S }], fresh: true, useWebsite: false } })).status === 200 ? label : null;
  script = () => GOOD;
  assert.equal(await live("attested"), "attested", "the attested own sentence is used");
  const run2 = await extractParts(d.org, [{ text: OWN_HEAD + OWN_S + " " + AMB, identity: OWN_ID }], d.hash);
  assert.equal(await live("new reading"), null, "the new reading has no attestation and no decision yet");
  assert.deepEqual([(await attest(d.org, d.run, 1, OWN_S)).j.error], ["newer_reading"], "the old reading is no longer attestable");
  await apply(d.org, run2);
  assert.equal(await live("decided, not attested"), null, "the new reading is decided but nothing of it is attested");
  assert.equal((await attest(d.org, run2, 1, AMB)).status, 409, "unclear in the new reading too");
  // a reading without the record of other verdicts (made before Remediation 10), or with a broken one: read again
  const e = await read([{ text: OWN_HEAD + OWN_S + " " + S2, identity: OWN_ID }], "r10-a6-legacy");
  const x1 = storedFields(e.run)._fp.x["1"];
  setJson(e.run, "$._fp.x", {});
  assert.equal((await stateOf(e.org, "doc:" + e.hash)).state, "needs_reread");
  setJson(e.run, "$._fp.x", { 1: { ...x1, h: x1.h.replace(/^./, (ch) => (ch === "0" ? "1" : "0")) } });
  assert.equal((await stateOf(e.org, "doc:" + e.hash)).state, "needs_reread");
  setJson(e.run, "$._fp.x", { 1: x1 });
  assert.equal((await stateOf(e.org, "doc:" + e.hash)).state, "usable");
});

// ======================================================================== A8-7 the stored attribution of a value
await t("A8-7 a value's attribution counts only with its seal: forged, unsealed, altered or stale attributions wait for the member", async () => {
  const OWNF = "Udruženje ima 8 zaposlenih koji vode radionice u školama.";
  const FOREIGN = "Partner Udruženje Plavi Talas ima 77 volontera.";
  const MIX = "Udruženje Zeleni Most i Udruženje Plavi Talas imaju 90 volontera.";
  const body = OWN_S + " " + OWNF + " " + FOREIGN;
  const fields = { employees: { value: 8, evidence: OWNF, confidence: "high" }, volunteers: { value: 77, evidence: FOREIGN, confidence: "high" } };
  async function variant(id, tamper, profileChange = null) {
    const org = await orgWith(ZM);
    const run = await extractParts(org, [{ text: OWN_HEAD + body, identity: OWN_ID, fields }], "r10-a7-" + id);
    if (tamper) tamper(run);
    if (profileChange) await edit(org, profileChange);
    const r = await apply(org, run);
    if (r.j.result.blocked) return { r: await decide(org, run), p: (await get(org)).profile };
    return { r, p: (await get(org)).profile };
  }
  // valid: the own value applied, the foreign one rejected
  let v = await variant("valid");
  assert.equal(v.p.employees, 8); assert.equal(v.p.volunteers, undefined);
  assert.equal(v.r.j.result.notApplied.find((x) => x.id === "volunteers").why, "other_organisation");
  // D5: a database writer marks the foreign value "subject"
  v = await variant("forged", (run) => setJson(run, "$.volunteers.own", "subject"));
  assert.equal(v.p.volunteers, undefined, "a forged subject is not applied"); assert.equal(v.r.j.result.notApplied.find((x) => x.id === "volunteers").why, "ownership_unclear");
  // the seal copied from the own value
  v = await variant("copied", (run) => { const f = storedFields(run); setJson(run, "$.volunteers", { ...f.volunteers, own: "subject", om: f.employees.om, onm: f.employees.onm }); });
  assert.equal(v.p.volunteers, undefined);
  // no seal (a reading made before the seal existed)
  v = await variant("unsealed", (run) => { setJson(run, "$.employees.om", null); });
  assert.equal(v.p.employees, undefined); assert.equal(v.r.j.result.notApplied.find((x) => x.id === "employees").why, "ownership_unclear");
  // the quote, the value or the parts changed under the seal
  v = await variant("quote", (run) => setJson(run, "$.employees.evidence", "Udruženje ima 80 zaposlenih"));
  assert.equal(v.p.employees, undefined);
  v = await variant("value", (run) => setJson(run, "$.employees.value", 80));
  assert.equal(v.p.employees, undefined);
  v = await variant("parts", (run) => setJson(run, "$.employees.parts", [2]));
  assert.equal(v.p.employees, undefined);
  // the organisation's names changed after the reading: its attribution is stale
  v = await variant("stale-names", null, { name: "Zeleni Most Kraljevo" });
  assert.equal(v.p.employees, undefined); assert.equal(v.r.j.result.notApplied.find((x) => x.id === "employees").why, "ownership_unclear");
  // a foreign value whose stored verdict is lowered to "mixed" or "ambiguous": waits, never applied
  v = await variant("lowered", (run) => setJson(run, "$.volunteers.own", "ambiguous"));
  assert.equal(v.p.volunteers, undefined);
  // a mixed quote: waits
  const org = await orgWith(ZM);
  const run = await extractParts(org, [{ text: OWN_HEAD + OWN_S + " " + MIX, identity: OWN_ID, fields: vol(MIX, 90) }], "r10-a7-mixed");
  const r = await apply(org, run);
  assert.equal(storedFields(run).volunteers.own, "mixed"); assert.equal((await get(org)).profile.volunteers, undefined); assert.equal(r.j.result.notApplied.find((x) => x.id === "volunteers").why, "ownership_unclear");
});
await t("A8-7 a list combined from two parts keeps the worse verdict; resealed only when both parts' seals hold", async () => {
  const org = await orgWith(ZM);
  const run = await extractParts(org, [
    { text: OWN_HEAD + "Udruženje radi sa mladima. Ciljne grupe udruženja su mladi.", identity: OWN_ID, fields: { targetGroups: { value: ["youth"], evidence: "Udruženje radi sa mladima.", confidence: "high" } } },
    { text: "Deo 2. " + PARTNER + " Ona radi sa nastavnicima." + FILL, fields: { targetGroups: { value: ["teachers"], evidence: "Ona radi sa nastavnicima.", confidence: "high" } } }], "r10-a7-merge");
  const f = storedFields(run);
  assert.deepEqual(f.targetGroups.value, ["youth", "teachers"]); assert.equal(f.targetGroups.own, "ambiguous", "the worse of subject and ambiguous");
  await apply(org, run);
  assert.equal((await get(org)).profile.targetGroups, undefined, "not applied automatically");
  // both parts the organisation's: the combined list is sealed again and applied
  const org2 = await orgWith(ZM);
  const run2 = await extractParts(org2, [
    { text: OWN_HEAD + "Udruženje radi sa mladima u školama. Ciljne grupe udruženja su mladi.", identity: OWN_ID, fields: { targetGroups: { value: ["youth"], evidence: "Udruženje radi sa mladima u školama.", confidence: "high" } } },
    { text: "Udruženje Zeleni Most radi i sa nastavnicima u školama." + FILL, fields: { targetGroups: { value: ["teachers"], evidence: "Udruženje Zeleni Most radi i sa nastavnicima u školama.", confidence: "high" } } }], "r10-a7-merge-own");
  const f2 = storedFields(run2);
  assert.equal(f2.targetGroups.own, "subject"); assert.equal(typeof f2.targetGroups.om, "string");
  await apply(org2, run2);
  assert.deepEqual((await get(org2)).profile.targetGroups, ["youth", "teachers"]);
});

// ======================================================================== A8-9 the confirmation route
await t("A8-9 types: text must be a string and part an integer; arrays, objects, null and coercible values are refused", async () => {
  const AMB = "Ona ima 77 volontera u školama.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + AMB, identity: OWN_ID }], "r10-a9-types");
  // Remediation 12 (closure 2026-12-09): the same type rules on the route that replaced the R11 confirmation
  // (POST .../sentences/attest, src/org/memberactions.js ATTEST_BODY); the removed route answers 410 whatever it is sent
  await removedRoute(c.org, c.run, 1, AMB);
  for (const [part, text] of [[1, [OWN_S]], [1, { t: OWN_S }], [1, null], [1, 7], [1, true], ["1", OWN_S], [[1], OWN_S], [{ n: 1 }, OWN_S], [null, OWN_S], [1.5, OWN_S], [true, OWN_S]]) {
    const r = await attest(c.org, c.run, part, text);
    assert.deepEqual([r.status, r.j.error], [400, "invalid"], JSON.stringify([part, text]));
  }
  // a field the route does not take (the R11 remove flag; withdrawal is DELETE): refused
  const r = await attest(c.org, c.run, 1, OWN_S, owner, { remove: "yes" });
  assert.deepEqual([r.status, r.j.error], [400, "invalid"]);
  // malformed JSON
  NOW += 1000;
  const raw = await handleApi({ request: new Request(BASE + `/api/orgs/${c.org}/extractions/${c.run}/sentences/attest`, { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION, cookie: owner }, body: '{"part": 1, "text": ' }), env, now: NOW, fetchImpl });
  assert.equal(raw.status, 400);
  assert.equal(attestedCount(c.org), 0, "nothing was stored");
  assert.equal(storedFields(c.run)._mc, undefined, "no R11 record either");
  assert.equal((await attest(c.org, c.run, 1, OWN_S)).status, 200, "a well-formed request for an own sentence is attested");
  assert.deepEqual([(await attest(c.org, c.run, 1, AMB)).j.error], ["not_attestable"], "a well-formed request for an unclear sentence is refused (D13)");
  assert.equal(attestedCount(c.org), 1);
});
await t("A8-9 capacity: valid confirmations are kept; at the limit the answer says so; a member withdraws one to add another", async () => {
  // Remediation 12 (closure 2026-12-09, replaces the R11 confirmation list): the R11 limit of 400 confirmations existed
  // because the list was stored inside the reading's JSON (_mc). Attestations are rows of sentence_attestations, one per
  // own sentence of the reading (only own sentences are attestable), so their number is bounded by the reading and there
  // is no list limit to report (removed with the list). What the case protects stays: valid attestations are kept,
  // a member withdraws one (DELETE) and it releases nothing afterwards, withdrawing is safe to repeat, attesting again
  // restores it, and a viewer can neither attest nor withdraw.
  const A = "Udruženje Zeleni Most ima 77 volontera u školama.", B = "Udruženje Zeleni Most vodi 12 radionica svake godine.";
  const c = await read([{ text: OWN_HEAD + OWN_S + " " + A + " " + B, identity: OWN_ID }], "r10-a9-cap");
  await removedRoute(c.org, c.run, 1, A);
  assert.equal((await attest(c.org, c.run, 1, A)).status, 200);
  assert.equal((await attest(c.org, c.run, 1, B)).status, 200);
  assert.equal(attestedCount(c.org), 2);
  const send = async (text, label) => { script = () => GOOD; const n0 = seen.length; await call("POST", `/api/orgs/${c.org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Koliko volontera ima udruženje?", passages: [{ source: "s.pdf", hash: c.hash, text }], fresh: true, useWebsite: false } }); return seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("").includes(probe(text)); };
  assert.equal(await send(A, "A8-9 kept"), true, "the first attestation still releases its sentence");
  // the member withdraws one attestation: it releases nothing; the other stays
  let r = await withdraw(c.org, c.run, 1, A);
  assert.deepEqual([r.status, r.j.state], [200, "withdrawn"]);
  assert.equal(attestedCount(c.org), 1);
  assert.equal(await send(A, "A8-9 withdrawn"), false, "a withdrawn attestation releases nothing");
  assert.equal(await send(B, "A8-9 other kept"), true, "the other attestation is kept");
  r = await withdraw(c.org, c.run, 1, A);
  assert.deepEqual([r.status, r.j.state], [200, "withdrawn"], "withdrawing again changes nothing");
  assert.equal((await attest(c.org, c.run, 1, A)).status, 200, "attested again");
  assert.equal(await send(A, "A8-9 again"), true);
  // a viewer can neither withdraw nor attest
  assert.equal((await withdraw(c.org, c.run, 1, B, viewer)).status, 403);
  assert.equal((await attest(c.org, c.run, 1, B, viewer)).status, 403);
  assert.equal(attestedCount(c.org), 2);
});

// the exact text each assistant request sent to the model, for the report (R10_MODEL_INPUTS_OUT: a file path)
if (process.env.R10_MODEL_INPUTS_OUT) writeFileSync(process.env.R10_MODEL_INPUTS_OUT, JSON.stringify(sentLog, null, 1));
console.log(`\n${pass} passed`);
