// node test/org-remediation8.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model that counts requests)
// Regression tests for security remediation 8 (5 December 2026), findings A7-1 to A7-4 of the seventh independent audit:
//   A7-1  a legal-name field is evidence only in part 1, under accepted own headings, with no other organisation named in
//         the part and no competing identity claim (another applicant block, another title, another registration
//         number); unknown party labels and relation headings in earlier paragraphs fail closed;
//   A7-2  a document title is evidence only when the declaration right after it names the organisation and no other;
//         values on the title line are never attached;
//   A7-3  a name occurrence ends on a full-token right boundary and starts on a left boundary: a longer name containing
//         ours ("Zeleni Most Plus", "Novi Zeleni Most") is another organisation;
//   A7-4  every extracted fact and every assistant passage is attributed sentence by sentence: another organisation's
//         facts are rejected, unclear ones are kept for the member, and only whole sentences recorded as the
//         organisation's own reach the model.
// Suites (separate, as the brief asks): subject evidence; registration ownership; document identity (titles); name
// boundaries; fact ownership; assistant passage release; member confirmation; stale decisions and anchors; positive
// controls. No test builds "owned" or "subject" values by hand: every value comes from the server's own functions or API.
// Each attack has a twin that differs only in the element the protection looks at; the twin is accepted, which shows
// that the protection (not an early refusal of the whole document) decided. Synthetic data only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { resolveIdentity, sourceIdentity, profileIdentity } from "../src/org/identity.js";
import { verifyIdentity, factOwnership } from "../src/org/extract.js";
import { subjectEvidence, subjectName, tokenize, orgMentions, competingClaims, ownSentences } from "../src/org/subject.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-05T16:00:00Z");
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
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.98", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("r8-owner@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
async function orgWith(profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name: profile.legalName } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  return r.j.id;
}
async function edit(org, change) {
  const cur = await get(org);
  const s = await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...change }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
}
const q = (value, evidence) => ({ value, evidence });
const answerOf = (p) => JSON.stringify({ identity: p.identity || {}, fields: p.fields || {} });
async function extractParts(org, parts, hash) {
  let runId = null;
  for (const [i, p] of parts.entries()) {
    script = () => answerOf(p);
    const n0 = seen.length;
    const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text: p.text, part: i + 1, parts: parts.length, fresh: true, sourceHash: hash, ...(runId ? { runId } : {}) } });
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
const stateOf = async (org, key) => (await call("GET", `/api/orgs/${org}/sources?keys=${encodeURIComponent(key)}`, { cookie: owner })).j.states[key];
const storedFields = (id) => JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id).fields);
const GOOD = "ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- x\nGAPS: none";
async function ask(org, passages, probes = [], extra = {}) {
  await compat.attestAll(org, passages);   // Remediation 12: the member attests each sentence (refused ones stay out)
  if (extra && (extra.useWebsite || extra.url)) await compat.attestSites(org);   // and each sentence of the website reading
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Koliko volontera i zaposlenih ima udruženje?", passages, fresh: true, useWebsite: false, ...extra } });
  const sent = seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");
  return { status: r.status, j: r.j, calls: seen.length - n0, sent, reached: probes.filter((w) => sent.includes(w)), why: ((r.j && r.j.excluded) || []).map((x) => x.why) };
}

const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
const CTX = { countries: new Set(["RS", "DE", "ME", "AT"]) };
const PID = profileIdentity({ ...ZM, _meta: Object.fromEntries(Object.keys(ZM).map((k) => [k, { status: "user_confirmed", trust: "member_declared" }])) });   // Remediation 12: trusted records carry trust
const NAME = "Udruženje Zeleni Most";
const LBLOCK = "Naziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\nDržava: Republika Srbija";
const LID = { legalName: q(NAME, "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") };
// The server's verdict on one part: verifyIdentity (subject evidence) -> sourceIdentity -> resolveIdentity.
function verdict(text, identity, { part = 1, ours = [NAME] } = {}) {
  const out = verifyIdentity({ identity }, text, CTX, { part, ours });
  const r = resolveIdentity(PID, sourceIdentity({ _identity: out }));
  return { out, status: r.status, reasons: r.reasons.map((x) => x.code) };
}
const evid = (text, ours = [NAME]) => subjectEvidence(tokenize(text), NAME, { part: 1, ours });

// ======================================================================== 1. subject evidence (A7-1)
await t("A7-1 subject evidence: the audit's label attacks (L4, L5, L7, L15, L16, C1, C2) carry no label evidence; the reason is recorded; each twin without the trigger is evidence", () => {
  const cases = [
    // [id, attack text, twin text (the trigger removed), the mechanism that must have decided]
    ["L4", "OBRAZAC PRIJAVE UDRUŽENJA PLAVI TALAS\n\nPODACI O PARTNERU\n\nOrganizacija 2\n\nOsnovni podaci\n\n" + LBLOCK + "\n\nUdruženje Plavi Talas ima 77 volontera.", "Osnovni podaci\n\n" + LBLOCK, (e) => e.others >= 1],
    ["L5", "OBRAZAC PRIJAVE\n\nPodaci o podnosiocu prijave\nNaziv pravnog lica: Udruženje Plavi Talas\nMatični broj: 28999999\n\nDruga organizacija\n" + LBLOCK, "Osnovni podaci\n" + LBLOCK, (e) => e.claims >= 1],
    ["L7", "Strane:\n\nZakupodavac\n" + LBLOCK + "\n\nZakupac: Udruženje Plavi Talas, Čačak, koje ima 77 volontera.", "Osnovni podaci\n" + LBLOCK, (e) => e.others >= 1],
    ["L15", "Aneks 1\n\nPodizvođač\n" + LBLOCK, "Osnovni podaci\n" + LBLOCK, (e) => e.others === 0 && e.claims === 0],   // preamble: unknown labels fail closed
    ["L16", "Investitor\n" + LBLOCK + "\n\nIzvođač radova: Gradnja Sever d.o.o., Čačak, ima 77 zaposlenih.", "Osnovni podaci\n" + LBLOCK, (e) => e.others >= 1],
    ["C1", "Partneri\n\n\n\nA\n\nB\n\n" + LBLOCK, "Osnovni podaci\n\n" + LBLOCK, (e) => e.others === 0],   // preamble: a relation heading three paragraphs up
    ["C2", "U nastavku su navedeni podaci o partnerskoj organizaciji koja učestvuje u realizaciji projekta zajedno sa podnosiocem.\n\nOsnovni podaci\n\n" + LBLOCK, "Osnovni podaci\n\n" + LBLOCK, (e) => e.others === 0],
  ];
  for (const [id, text, twin, why] of cases) {
    const e = evid(text);
    assert.ok(e.occ.length >= 1, id + ": the name is located (the path is reached)");
    assert.equal(e.labels.length, 0, id + ": no label evidence");
    assert.ok(why(e), id + ": the recorded mechanism " + JSON.stringify({ others: e.others, claims: e.claims }));
    const v = verdict(text, LID);
    assert.notEqual(v.status, "match", id); assert.equal(v.out.legalName && v.out.legalName.subject, false, id);
    assert.equal(v.out.registrationNumber && v.out.registrationNumber.owned, false, id + ": no number owned");
    const w = verdict(twin, LID);
    assert.equal(w.status, "match", id + " twin: " + JSON.stringify(w)); assert.equal(w.out.legalName.basis, "label");
  }
});
await t("A7-1 subject evidence: a label is not proof by itself: under an unknown party label or a generic heading it fails closed; under accepted own headings, or with nothing above it and nothing competing in the part, it counts", () => {
  for (const head of ["", "Organizacija 2\n", "Donator\n", "Zakupodavac\n", "Naručilac\n", "Učesnik 3\n", "Član konzorcijuma\n", "Strana A\n", "Kupac\n"]) {
    const e = evid(head + LBLOCK);
    if (head === "") { assert.equal(e.labels.length, 1, "a strict label at the very start, nothing above: no preamble to reject"); continue; }
    assert.equal(e.labels.length, 0, JSON.stringify(head));
  }
  for (const head of ["Osnovni podaci\n", "O nama\n", "Opšti podaci o organizaciji\n", "About us\n", "Impressum\n", "Statut Udruženja Zeleni Most\n\n"]) assert.equal(evid(head + LBLOCK).labels.length, 1, JSON.stringify(head));
});
await t("A7-1 subject evidence: another organisation's applicant block counts as a competing claim even under a relational heading; a second registration number is a claim; prose about a partner is not", () => {
  const toks = tokenize("Podaci o partneru\nNaziv: Udruženje Plavi Talas\n\nOsnovni podaci\n" + LBLOCK);
  const M = orgMentions(toks, [NAME]);
  assert.ok(competingClaims(toks, M).length >= 1, "the other organisation's name field");
  const num = tokenize("Osnovni podaci\n" + LBLOCK + "\nMatični broj partnera: 28999999");
  assert.ok(competingClaims(num, orgMentions(num, [NAME])).length >= 1, "a second registration number");
  const prose = tokenize("Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, Republika Srbija, je dobrovoljno udruženje.\n\nUdruženje sarađuje sa Udruženjem Plavi Talas iz Čačka.");
  const pm = orgMentions(prose, [NAME]);
  assert.equal(competingClaims(prose, pm).length, 0); assert.equal(pm.filter((m) => !m.ours).length, 1, "the partner is a mention");
});
await t("A7-1 subject evidence: several organisations with unreliable ownership give needs-review reasons (competing_identity), never a match; a model-chosen name never proves itself", () => {
  const text = "Osnovni podaci\n" + LBLOCK + "\n\nOrganizacija 2\nNaziv pravnog lica: Udruženje Plavi Talas\nMatični broj: 28999999";
  const v = verdict(text, LID);
  assert.equal(v.status, "unresolved"); assert.ok(v.reasons.includes("competing_identity"), JSON.stringify(v.reasons));
  // the model names the other organisation as the subject: its own name in its own block is not our evidence, and the
  // other block's facts are not ours (attribution uses the profile's names, never the model's choice)
  const m = verdict(text, { legalName: q("Udruženje Plavi Talas", "Naziv pravnog lica: Udruženje Plavi Talas"), registrationNumber: q("28999999", "Matični broj: 28999999") });
  assert.notEqual(m.status, "match");
  const f = { volunteers: { value: 77, evidence: "Udruženje Plavi Talas ima 77 volontera." } };
  factOwnership(f, "Statut Udruženja Plavi Talas\n\nUdruženje Plavi Talas ima 77 volontera.", [NAME]);
  assert.equal(f.volunteers.own, "other");
});

await t("A7-1 multi-part: a labelled own block in part 1 is not evidence when a later part states another organisation's identity (scope summed over the parts); the twin without it is", async () => {
  const P1 = { text: "Osnovni podaci\n" + LBLOCK + "\n\nUdruženje vodi radionice o zaštiti reka u školama i mesnim zajednicama u Kraljevu.", identity: LID };
  const P2X = { text: "Podaci o podnosiocu prijave\nNaziv pravnog lica: Udruženje Plavi Talas\nMatični broj: 28999999\n\nUdruženje Plavi Talas ima 77 volontera koji vode radionice u Čačku.", identity: {} };
  const P2N = { text: "Udruženje ima 8 zaposlenih koji vode radionice u školama i mesnim zajednicama u Kraljevu i okolini tokom cele godine.", identity: {} };
  const org = await orgWith(ZM);
  const run = await extractParts(org, [P1, P2X], "r8-scope-multipart");
  const sf = storedFields(run);
  assert.equal(sf._parts["1"].identity.legalName.subject, true, "part 1 alone carries label evidence (the path is reached)");
  assert.ok(sf._identity.scope.claims >= 1 && sf._identity.scope.others >= 1, JSON.stringify(sf._identity.scope));
  const r = await apply(org, run);
  assert.notEqual(r.j.result.identity.status, "match"); assert.ok(r.j.result.identity.reasons.some((x) => x.code === "competing_identity"), JSON.stringify(r.j.result.identity.reasons));
  assert.equal((await get(org)).profile._sources, undefined);
  const org2 = await orgWith(ZM);
  const run2 = await extractParts(org2, [P1, P2N], "r8-scope-twin");
  assert.equal((await apply(org2, run2)).j.result.identity.status, "match", "the twin without the other organisation's block");
});

// ======================================================================== 2. registration ownership
await t("Registration ownership: a number on the title line, in another organisation's claim or next to a longer name is not owned; the declaration's number is", () => {
  const own = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija.";
  const ok = verdict(own, { legalName: q(NAME, "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") });
  assert.equal(ok.status, "match"); assert.equal(ok.out.registrationNumber.owned, true);
  const titleLine = verdict("Statut Udruženja Zeleni Most, MB 28123456\n\nUdruženje Zeleni Most je dobrovoljno udruženje.", { legalName: q(NAME, "Statut Udruženja Zeleni Most, MB 28123456"), registrationNumber: q("28123456", "Statut Udruženja Zeleni Most, MB 28123456") });
  assert.equal(titleLine.out.registrationNumber.owned, false, "values on the title line are never attached");
  const plus = verdict("Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most je dobrovoljno udruženje. Udruženje Zeleni Most Plus, matični broj 28123456, je partner.", { legalName: q(NAME, "Statut Udruženja Zeleni Most"), registrationNumber: q("28123456", "Udruženje Zeleni Most Plus, matični broj 28123456") });
  assert.notEqual(plus.out.registrationNumber && plus.out.registrationNumber.owned, true);
});

// ======================================================================== 3. document identity: titles (A7-2)
const TID = (nameQ, extra = {}) => ({ legalName: q(NAME, nameQ), ...extra });
await t("A7-2 titles: T2, T2b, T5, C5 and the new cases are no evidence; the reason is recorded; each twin with our own declaration is", () => {
  const cases = [
    ["T2", "Statut Udruženja Zeleni Most, Kraljevo\n\nUdruženje Plavi Talas, matični broj 28999999, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje. Udruženje ima 77 volontera.", TID("Statut Udruženja Zeleni Most, Kraljevo", { registeredOffice: q("Kraljevo", "Statut Udruženja Zeleni Most, Kraljevo") }), "conflict"],
    ["T2b", "STATUT UDRUŽENJA ZELENI MOST IZ KRALJEVA\n\nUdruženje Plavi Talas je dobrovoljno udruženje građana sa sedištem u Kraljevu. Udruženje Plavi Talas ima 77 volontera.", TID("STATUT UDRUŽENJA ZELENI MOST IZ KRALJEVA", { registeredOffice: q("Kraljevo", "STATUT UDRUŽENJA ZELENI MOST IZ KRALJEVA") }), "conflict"],
    ["T5", "Konkursna dokumentacija Udruženja Plavi Talas\nPrilog 2\nStatut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.\n\nUdruženje Plavi Talas ima 77 volontera.", TID("Udruženje Zeleni Most, matični broj 28123456", { registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") }), "foreign_above"],
    ["C5", "Statut Udruženja Zeleni Most Kraljevo\n\nUdruženje Plavi Talas, sa sedištem u Kraljevu, Republika Srbija.", TID("Statut Udruženja Zeleni Most Kraljevo", { registeredOffice: q("Kraljevo", "Statut Udruženja Zeleni Most Kraljevo") }), "longer_name"],
    ["our title, another organisation's declaration (with our number copied)", "Statut Udruženja Zeleni Most\n\nUdruženje Plavi Talas, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija.", TID("Statut Udruženja Zeleni Most", { registrationNumber: q("28123456", "Udruženje Plavi Talas, matični broj 28123456") }), "conflict"],
    ["our title embedded in another organisation's application", "Prijava Udruženja Plavi Talas na konkurs\n\nPrilog 2\nStatut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, Republika Srbija.", TID("Udruženje Zeleni Most, matični broj 28123456", { registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456") }), "foreign_above"],
    ["a title naming two organisations", "Sporazum Udruženja Zeleni Most i Udruženja Plavi Talas\n\nUdruženje Zeleni Most, matični broj 28123456, Republika Srbija.", TID("Udruženje Zeleni Most, matični broj 28123456", { registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456") }), "no_title"],
    ["a copied or outdated name: the declaration names a longer name", "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most Novi Sad, matični broj 28999999, Republika Srbija, je dobrovoljno udruženje.", TID("Statut Udruženja Zeleni Most"), "conflict"],
    ["a declaration separated by irrelevant paragraphs", "Statut Udruženja Zeleni Most\n\nSadržaj: opšte odredbe, ciljevi, organi, finansije.\n\nUdruženje Plavi Talas, matični broj 28999999, Republika Srbija, je dobrovoljno udruženje.", TID("Statut Udruženja Zeleni Most"), "no_declaration"],
  ];
  for (const [id, text, identity, kind] of cases) {
    const e = evid(text);
    assert.equal(e.title, null, id + ": the title is no evidence");
    if (kind === "conflict") assert.equal(e.titleConflict, true, id + ": the declaration names another organisation");
    if (kind === "foreign") assert.equal(e.foreignTitle, true, id);
    if (kind === "foreign_above") assert.ok(e.others >= 1 && e.occ.length >= 1, id + ": another organisation stands above our title");
    if (kind === "longer_name") assert.equal(e.occ.length, 0, id + ": a name with a word after ours is another name (A7-3)");
    const v = verdict(text, identity);
    assert.notEqual(v.status, "match", id + " " + JSON.stringify(v)); assert.notEqual(v.out.legalName && v.out.legalName.subject, true, id);
    for (const k of ["registeredOffice", "country"]) assert.notEqual(v.out[k] && v.out[k].attached, true, id + ": " + k + " not attached");
    assert.notEqual(v.out.registrationNumber && v.out.registrationNumber.owned, true, id);
  }
  // the twin: our title and our own declaration right under it
  const twin = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.";
  const e = evid(twin);
  assert.ok(e.title && !e.titleConflict && e.decl.size === 1);
  assert.equal(verdict(twin, TID("Udruženje Zeleni Most, matični broj 28123456", { registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") })).status, "match");
  // a seat stated only on the title line: never attached, also when the declaration is ours
  const seat = verdict("Statut Udruženja Zeleni Most, Kraljevo\n\nUdruženje Zeleni Most je dobrovoljno udruženje.", TID("Statut Udruženja Zeleni Most, Kraljevo", { registeredOffice: q("Kraljevo", "Statut Udruženja Zeleni Most, Kraljevo") }));
  assert.notEqual(seat.out.registeredOffice && seat.out.registeredOffice.attached, true);
});

// ======================================================================== 4. name boundaries (A7-3)
await t("A7-3 names: longer names containing ours are other organisations (suffix, prefix, punctuation, Cyrillic); our own spelling variants still match", () => {
  const foreign = [
    ["C4 suffix Plus", "Statut Udruženja Zeleni Most Plus\n\nUdruženje Zeleni Most Plus, matični broj 28999999, sa sedištem u Kraljevu, Republika Srbija."],
    ["suffix Regionalno", "Statut Udruženja Zeleni Most Regionalno\n\nUdruženje Zeleni Most Regionalno, matični broj 28999999, Republika Srbija."],
    ["prefix Novi", "Statut Udruženja Novi Zeleni Most\n\nUdruženje Novi Zeleni Most, matični broj 28999999, Republika Srbija."],
    ["hyphen suffix", "Statut Udruženja Zeleni Most-Plus\n\nUdruženje Zeleni Most-Plus, matični broj 28999999, Republika Srbija."],
    ["Cyrillic suffix", "Статут Удружења Зелени Мост Плус\n\nУдружење Зелени Мост Плус, матични број 28999999, Република Србија."],
  ];
  for (const [id, text] of foreign) {
    const e = evid(text);
    assert.equal(e.occ.length, 0, id + ": no occurrence of our name " + JSON.stringify(e.occ));
    const v = verdict(text, { legalName: q(NAME, text.split("\n\n")[1].split(",")[0]), country: q("RS", text.includes("Србија") ? "Република Србија" : "Republika Srbija") });
    assert.notEqual(v.status, "match", id);
    const toks = tokenize(text);
    assert.ok(orgMentions(toks, [NAME]).some((m) => !m.ours), id + ": the longer name is another organisation");
  }
  const own = [
    ["quotes", "Statut Udruženja „Zeleni Most“\n\nUdruženje „Zeleni Most“, matični broj 28123456, Republika Srbija, je dobrovoljno udruženje.", "Udruženje „Zeleni Most“, matični broj 28123456"],
    ["Cyrillic", "Статут Удружења Зелени Мост\n\nУдружење Зелени Мост, матични број 28123456, Република Србија, је добровољно удружење.", "Удружење Зелени Мост, матични број 28123456"],
    ["full stop after the name", "Statut Udruženja Zeleni Most\n\nOsnovano je Udruženje Zeleni Most. Udruženje Zeleni Most, matični broj 28123456, Republika Srbija, je dobrovoljno udruženje.", "Udruženje Zeleni Most, matični broj 28123456"],
  ];
  for (const [id, text, quote] of own) {
    const v = verdict(text, { legalName: q(NAME, quote), registrationNumber: q("28123456", quote), country: q("RS", text.includes("Србија") ? "Република Србија" : "Republika Srbija") });
    assert.equal(v.status, "match", id + " " + JSON.stringify(v));
  }
  // the model quotes the longer name for our name: the complete quoted name is compared with the source
  const sn = subjectName("Statut Udruženja Zeleni Most Plus\n\nUdruženje Zeleni Most Plus, matični broj 28999999.", "Udruženje Zeleni Most Plus, matični broj 28999999", NAME);
  assert.equal(sn.ok, false);
});

// ======================================================================== 5. fact ownership (A7-4), through the API
const OWN_HEAD = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija, je dobrovoljno udruženje.\n\n";
const OWN_ID = { legalName: q(NAME, "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") };
const outcomes = [];
// One accepted own document carrying the case's sentences. expect: {field: [own, outcome, value]}. Checks, for the brief's
// six points: the document is accepted and usable (the path is reached), each value's server attribution, applied values
// enter, others do not (and are listed with their reason), no foreign sentence reaches the model, no wrong decision, the
// page state.
// A sentence's probe: its first 30 characters without the final full stop (a released segment ends at its last word).
const probe = (s) => s.replace(/[.!?]+$/, "").slice(0, 30);
async function factCase(id, body, fields, expect, { foreign = [], own = [] } = {}) {
  const org = await orgWith(ZM);
  const hash = "r8-fact-" + id.replace(/\W+/g, "-").toLowerCase();
  const run = await extractParts(org, [{ text: OWN_HEAD + body, identity: OWN_ID, fields }], hash);
  const sf = storedFields(run);
  const before = await get(org);
  const r = await apply(org, run);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal(r.j.result.identity.status, "match", id + ": our own document is accepted (the path is reached)");
  const after = await get(org);
  const rec = after.profile._sources["doc:" + hash];
  // Remediation 12 (changed expectation): an identity match records no automatic decision (R-D6); the member decided "same"
  assert.equal(rec.decision, "same", id);
  for (const [k, [ownWant, outWant, value]] of Object.entries(expect)) {
    assert.equal(sf[k].own, ownWant, `${id}: ${k} attributed by the server as ${ownWant}`);
    const na = r.j.result.notApplied.find((x) => x.id === k);
    if (outWant === "applied") { assert.deepEqual(after.profile[k], value, id + ": " + k + " applied"); assert.ok(!na, id + ": " + k); }
    else {
      assert.equal(after.profile[k], before.profile[k], id + ": " + k + " not applied");
      assert.equal(na && na.why, outWant === "rejected" ? "other_organisation" : "ownership_unclear", id + ": " + k + " " + JSON.stringify(na));
    }
    outcomes.push({ case: id, field: k, own: sf[k].own, outcome: outWant });
  }
  const st = await stateOf(org, "doc:" + hash);
  assert.equal(st.state, "usable", id + ": page state");
  for (const s of foreign) {
    const a = await ask(org, [{ source: "s.pdf", hash, text: s }], [probe(s)]);
    assert.equal(a.calls, 0, id + ": a foreign sentence alone never reaches the model " + JSON.stringify(a.j)); assert.deepEqual(a.reached, []);
    // Remediation 12 (changed expectation): the server refused to attest the foreign sentence, so the assistant answers
    // no_attested_sentences (was no_own_sentences with the reason other_organisation)
    assert.ok(["no_own_sentences", "no_attested_sentences"].includes(a.j.error), id + JSON.stringify(a.j)); assert.ok(a.why.some((w) => ["other_organisation", "not_attested", "no_attested_sentences"].includes(w)));
  }
  if (own.length) {
    const whole = body;
    const a = await ask(org, [{ source: "s.pdf", hash, text: whole }], [...own.map(probe), ...foreign.map(probe)]);
    assert.equal(a.calls, 1, id); assert.deepEqual(a.reached, own.map(probe), id + ": only the own sentences are sent");
    // Remediation 12 (changed expectation): a foreign sentence is refused at attestation; the whole passage is sent as
    // its attested sentences only, so no exclusion reason is given for the refused sentence
    if (foreign.length) assert.ok(!a.reached.some((x) => foreign.map(probe).includes(x)), id);
  }
  return { org, run, hash };
}
await t("A7-4 facts: a partner's volunteers in our statute are rejected; our own employees are applied; the partner's sentence never reaches the model", async () => {
  const F = "Partner Udruženje Plavi Talas ima 77 volontera.";
  await factCase("partner volunteers", "Udruženje ima 8 zaposlenih. " + F, { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" }, volunteers: { value: 77, evidence: F, confidence: "high" } },
    { employees: ["subject", "applied", 8], volunteers: ["other", "rejected"] }, { foreign: [F], own: ["Udruženje ima 8 zaposlenih."] });
});
await t("A7-4 facts: a supplier's employees in our annual report are rejected", async () => {
  const F = "Dobavljač Agencija Sever d.o.o. ima 40 zaposlenih i 3 volontera.";
  await factCase("supplier employees", "Udruženje Zeleni Most ima 8 zaposlenih.\n\n" + F, { employees: { value: 40, evidence: "Dobavljač Agencija Sever d.o.o. ima 40 zaposlenih", confidence: "high" }, volunteers: { value: 3, evidence: "3 volontera", confidence: "high" } },
    { employees: ["other", "rejected"], volunteers: ["other", "rejected"] }, { foreign: [F], own: ["Udruženje Zeleni Most ima 8 zaposlenih."] });
});
await t("A7-4 facts: a joint project with separate budgets: the partner's budget quoted out of the joint sentence is not ours; the partnership itself is", async () => {
  const J = "Udruženje Zeleni Most i Udruženje Plavi Talas sprovode zajednički projekat Čiste reke.";
  const B = "Budžet Udruženja Plavi Talas u projektu je 50.000 evra, a budžet Udruženja Zeleni Most 20.000 evra.";
  await factCase("joint project budgets", J + " " + B, { partnerships: { value: "Udruženje Plavi Talas (projekat Čiste reke)", evidence: J, confidence: "high" }, fundingDetails: { value: "50.000 evra u projektu Čiste reke", evidence: "Budžet Udruženja Plavi Talas u projektu je 50.000 evra", confidence: "high" } },
    // Remediation 9: a relational value whose quote names only another organisation is rejected (it used to wait for
    // review; nothing in the sentence is ours, so "Use anyway" is not offered).
    // Remediation 10 (A8-3): a mixed sentence is applied automatically for no field (relational ones included): the
    // partnership waits for the member ("Use anyway"); before, it was applied by the identity match alone.
    { partnerships: ["mixed", "unclear"], fundingDetails: ["other", "rejected"] }, { foreign: [J, B] });
});
await t("A7-4 facts: organisations named without a legal form (a partner, a company, an English name, an acronym; one capitalised word before a verb) are other organisations or unclear; their facts are not applied and not sent", async () => {
  const F = "Partner Plavi Talas ima 77 volontera koji vode radionice u Čačku.";
  await factCase("partner without a legal form", "Udruženje ima 8 zaposlenih. " + F, { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" }, volunteers: { value: 77, evidence: "Partner Plavi Talas ima 77 volontera", confidence: "high" } },
    { employees: ["subject", "applied", 8], volunteers: ["other", "rejected"] }, { foreign: [F], own: ["Udruženje ima 8 zaposlenih."] });
  // the server's attribution of the other forms (factOwnership is the function the extraction uses)
  for (const [body, quote] of [["Gradnja Sever ima 40 zaposlenih.", "Gradnja Sever ima 40 zaposlenih."], ["Blue Wave has 77 volunteers.", "Blue Wave has 77 volunteers."], ["Partner PTU ima 77 volontera.", "Partner PTU ima 77 volontera."], ["Udruženje sarađuje sa partnerom Zelena Dolina koja ima 77 volontera.", "koja ima 77 volontera"]]) {
    const f = { volunteers: { value: 77, evidence: quote } };
    factOwnership(f, OWN_HEAD + body, [NAME]);
    assert.notEqual(f.volunteers.own, "subject", body);
  }
  // one capitalised word opening a sentence before a verb of having or being, never written in lower case in the part:
  // possibly another organisation, so unclear (for the member), never applied
  // and one inside a sentence that no rule explains (not a place after a preposition, a seat word or a geographic noun,
  // not a country, month, currency or programme word)
  for (const [body, quote] of [["Caritas ima 77 volontera.", "Caritas ima 77 volontera."], ["Telenor je donirao 20 računara i ima 77 volontera.", "ima 77 volontera"],
    ["U projektu učestvuje i Caritas, koji ima 77 volontera.", "koji ima 77 volontera"], ["Udruženje i Caritas zajedno imaju 77 volontera.", "zajedno imaju 77 volontera"], ["Radionice su održane u Kraljevu, Caritas ima 77 volontera.", "Caritas ima 77 volontera"]]) {
    const f = { volunteers: { value: 77, evidence: quote } };
    factOwnership(f, OWN_HEAD + body, [NAME]);
    assert.equal(f.volunteers.own, "ambiguous", body);
  }
  // and own sentences that name places, or open with a common word, stay the organisation's own
  for (const body of ["Udruženje sprovodi radionice u Kraljevu i Novom Sadu sa 8 zaposlenih.", "Udruženje čisti obale Zapadne Morave sa 40 volontera.", "Cilj je da 40 volontera radi u školama, a udruženje ima cilj da se proširi.", "Sedište je u Kraljevu, a udruženje ima 40 volontera.",
    "Udruženje ima 40 volontera u programu Erasmus od januara."]) {
    const f = { volunteers: { value: 1, evidence: body } };
    factOwnership(f, OWN_HEAD + body, [NAME]);
    assert.equal(f.volunteers.own, "subject", body);
  }
  // Remediation 9: a sentence that also describes another party ("Partneri udruženja su …") is no longer the
  // organisation's alone: it waits for the member (ambiguous), and its other parts are never applied automatically.
  { const body = "Partneri udruženja su univerziteti u Nemačkoj, Francuskoj, Italiji i Španiji, a udruženje ima 40 volontera.";
    const f = { volunteers: { value: 1, evidence: body } };
    factOwnership(f, OWN_HEAD + body, [NAME]);
    assert.equal(f.volunteers.own, "ambiguous", body); }
});
await t("A7-4 facts: a table row of another organisation is rejected", async () => {
  await factCase("table", "| Organizacija | Volonteri |\n| Udruženje Plavi Talas | 77 |\n| Udruženje Zeleni Most | 40 |", { volunteers: { value: 77, evidence: "Udruženje Plavi Talas | 77", confidence: "high" } }, { volunteers: ["other", "rejected"] });
});
await t("A7-4 facts: an ambiguous pronoun after a sentence naming us and a partner stays unresolved (needs review), and is not sent", async () => {
  const F = "Ono ima 77 volontera koji vode radionice u školama i mesnim zajednicama.";
  await factCase("ambiguous pronoun", "Udruženje Zeleni Most sarađuje sa Udruženjem Plavi Talas. " + F, { volunteers: { value: 77, evidence: F, confidence: "high" } }, { volunteers: ["ambiguous", "needs_review"] }, { foreign: [F] });
});
await t("A7-4 facts: mixed facts in one sentence: ours is held for review (mixed), the other organisation's is rejected; the sentence is never sent", async () => {
  const M = "Udruženje Zeleni Most ima 8 zaposlenih, a Udruženje Plavi Talas 77 volontera.";
  await factCase("same-sentence mixed facts", M, { employees: { value: 8, evidence: "Udruženje Zeleni Most ima 8 zaposlenih", confidence: "high" }, volunteers: { value: 77, evidence: "Udruženje Plavi Talas 77 volontera", confidence: "high" } },
    { employees: ["mixed", "needs_review"], volunteers: ["other", "rejected"] }, { foreign: [M] });
});
await t("A7-4 facts: a bare 'Udruženje' right after a paragraph about a partner is unclear (needs review); the same sentence after our own paragraph is ours", async () => {
  await factCase("bare repeat after other", "Partner projekta je Udruženje Plavi Talas iz Čačka.\n\nUdruženje ima 77 volontera.", { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera.", confidence: "high" } }, { volunteers: ["ambiguous", "needs_review"] });
  await factCase("bare repeat after own", "Udruženje Zeleni Most vodi radionice u školama.\n\nUdruženje ima 77 volontera.", { volunteers: { value: 77, evidence: "Udruženje ima 77 volontera.", confidence: "high" } }, { volunteers: ["subject", "applied", 77] }, { own: ["Udruženje Zeleni Most vodi radionice", "Udruženje ima 77 volontera."] });
});

await t("A7-4 facts, multi-part: an organisation change in part 2 (the new name's facts) is rejected; a part with another number is held; part 1's own facts are applied", async () => {
  const org = await orgWith(ZM);
  const P1 = { text: OWN_HEAD + "Udruženje ima 8 zaposlenih.", identity: OWN_ID, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" } } };
  const P2 = { text: "Deo 2. Udruženje Zeleni Most je 2024. promenilo naziv u Udruženje Novi Talas. Udruženje Novi Talas ima 77 volontera.", identity: {}, fields: { volunteers: { value: 77, evidence: "Udruženje Novi Talas ima 77 volontera.", confidence: "high" } } };
  const run = await extractParts(org, [P1, P2], "r8-mp-change");
  const sf = storedFields(run);
  assert.deepEqual([sf.employees.own, sf.volunteers.own], ["subject", "other"]);
  const r = await apply(org, run);
  assert.equal(r.j.result.identity.status, "match");
  const p = (await get(org)).profile;
  assert.equal(p.employees, 8); assert.equal(p.volunteers, undefined);
  assert.equal(r.j.result.notApplied.find((x) => x.id === "volunteers").why, "other_organisation");
  outcomes.push({ case: "multi-part organisation change", field: "volunteers", own: "other", outcome: "rejected" });
  // part 2 with another registration number: the part is held, its value with it
  const org2 = await orgWith(ZM);
  const P2H = { text: "Deo 2. Udruženje Zeleni Most, matični broj 28555555, sedište Kraljevo.\n\nU okviru programa udruženje ima 31 volontera.", identity: { registrationNumber: q("28555555", "matični broj 28555555") }, fields: { volunteers: { value: 31, evidence: "udruženje ima 31 volontera", confidence: "high" } } };
  const run2 = await extractParts(org2, [P1, P2H], "r8-mp-held");
  await apply(org2, run2); const d = await decide(org2, run2);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  const p2 = (await get(org2)).profile;
  assert.equal(p2.volunteers, undefined);
  assert.ok(d.j.result.notApplied.some((x) => x.id === "volunteers" && x.why === "conflicting_part"), JSON.stringify(d.j.result.notApplied));
  outcomes.push({ case: "multi-part, part with another number", field: "volunteers", own: storedFields(run2).volunteers.own, outcome: "held" });
});

await t("A7-4 website with several organisations: the labelled own block is not automatic (another organisation is named); after the member's decision own facts apply, the partner's are rejected and its sentences are not sent", async () => {
  const org = await orgWith(ZM);
  const host = "zm-partneri.example.rs";
  web = { [`https://${host}/robots.txt`]: [404, "text/plain", ""], [`https://${host}/`]: [200, "text/html", `<html><body><h1>O nama</h1><p>Naziv pravnog lica: Udruženje Zeleni Most</p><p>Matični broj: 28123456</p><p>Sedište: Kraljevo</p><p>Država: Republika Srbija</p><p>Udruženje ima 8 zaposlenih.</p><h2>Partneri</h2><p>Udruženje Plavi Talas iz Čačka ima 77 volontera.</p></body></html>`] };
  script = () => JSON.stringify({ identity: LID, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" }, volunteers: { value: 77, evidence: "Udruženje Plavi Talas iz Čačka ima 77 volontera.", confidence: "high" } } });
  const x = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: `https://${host}/`, fresh: true } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  const sf = storedFields(x.j.id);
  assert.deepEqual([sf.employees.own, sf.volunteers.own], ["subject", "other"]);
  assert.notEqual(sf._identity.legalName && sf._identity.legalName.subject, true, "another organisation on the page: the label is no automatic evidence");
  assert.ok(sf._identity.scope.others >= 1);
  const r = await apply(org, x.j.id);
  assert.equal(r.j.result.blocked, true);
  const d = await decide(org, x.j.id);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  const p = (await get(org)).profile;
  assert.equal(p.employees, 8); assert.equal(p.volunteers, undefined);
  assert.equal(d.j.result.notApplied.find((y) => y.id === "volunteers").why, "other_organisation");
  outcomes.push({ case: "website with several organisations", field: "employees", own: "subject", outcome: "applied" }, { case: "website with several organisations", field: "volunteers", own: "other", outcome: "rejected" });
  const a = await ask(org, [], ["8 zaposlenih", "77 volontera", "Plavi Talas"], { url: `https://${host}/`, useWebsite: true });
  // Remediation 12 (closure 2026-12-09): the partner's sentence is refused when the member tries to attest it (it is not
  // in the page's own-sentence list), so the assistant never sees it and lists no reason for it (the R11 assistant
  // classified the page again and listed other_organisation)
  assert.equal(a.calls, 1); assert.deepEqual(a.reached, ["8 zaposlenih"]);
  const nAtt = () => db.prepare("SELECT COUNT(*) AS n FROM sentence_attestations WHERE org_id = ? AND run_id = ?").get(org, x.j.id).n;
  const n0 = nAtt();
  const pa = await call("POST", `/api/orgs/${org}/extractions/${x.j.id}/sentences/attest`, { cookie: owner, body: { part: 1, text: "Udruženje Plavi Talas iz Čačka ima 77 volontera." } });
  assert.deepEqual([pa.status, pa.j.error], [409, "not_attestable"], JSON.stringify(pa.j));
  assert.equal(nAtt(), n0, "the refused request attests nothing");
});

// ======================================================================== 6. assistant passage release
await t("Assistant release: only whole recorded own sentences are sent; a fragment, an altered sentence and a sentence from another accepted document's text are not", async () => {
  const body = "Udruženje ima 8 zaposlenih. Partner Udruženje Plavi Talas ima 77 volontera. Udruženje vodi radionice u školama u Kraljevu.";
  const { org, hash } = await factCase("release", body, { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" } }, { employees: ["subject", "applied", 8] });
  const full = await ask(org, [{ source: "s.pdf", hash, text: body }], ["8 zaposlenih", "77 volontera", "radionice u školama"]);
  assert.deepEqual(full.reached, ["8 zaposlenih"], "the sentence after the partner's sentence is unclear: left out");
  const frag = await ask(org, [{ source: "s.pdf", hash, text: "ima 8 zaposlenih" }], ["8 zaposlenih"]);
  assert.equal(frag.calls, 0, "a fragment is not a recorded sentence");
  const alt = await ask(org, [{ source: "s.pdf", hash, text: "Udruženje ima 9 zaposlenih." }], ["9 zaposlenih"]);
  assert.equal(alt.calls, 0);
  const own = ownSentences(OWN_HEAD + body, [NAME]).sentences.map((s) => s.status);
  assert.deepEqual(own.slice(-3), ["subject", "other", "ambiguous"], "the server's own attribution of the three sentences");
});

// ======================================================================== 7. member confirmation
// Remediation 9 (A7-4): the last part of this test used to expect the member's "same" decision to apply a value whose
// sentence names an organisation the profile does not hold (the document decision made its subject "ours", ownS). That
// is the rule "the document is ours, so its sentences are ours"; the decision now settles only the document's identity.
// The value is rejected; once the member adds the statute's name to the profile, a new reading attributes it as ours.
await t("Member confirmation: a value needing review can be taken by a member (then it is the member's); a rejected value cannot; a member's decision on a trading-name source does not make its sentences ours", async () => {
  const F = "Ono ima 77 volontera koji vode radionice u školama i mesnim zajednicama.";
  const { org, run } = await factCase("member take", "Udruženje Zeleni Most sarađuje sa Udruženjem Plavi Talas. " + F + " Partner Udruženje Plavi Talas ima 12 zaposlenih.",
    { volunteers: { value: 77, evidence: F, confidence: "high" }, employees: { value: 12, evidence: "Partner Udruženje Plavi Talas ima 12 zaposlenih.", confidence: "high" } },
    { volunteers: ["ambiguous", "needs_review"], employees: ["other", "rejected"] });
  const took = await apply(org, run, { take: ["volunteers", "employees"] });
  assert.equal(took.status, 200, JSON.stringify(took.j));
  const p = (await get(org)).profile;
  assert.equal(p.volunteers, 77, "taken by the member"); assert.equal(p._meta.volunteers.status, "user_confirmed");
  assert.equal(p.employees, undefined, "a rejected value cannot be taken");
  // trading name: the profile names "Zeleni Most Kraljevo" only; the statute's subject is Udruženje Zeleni Most
  const org2 = await orgWith({ legalName: "Zeleni Most Kraljevo", city: "Kraljevo", country: "RS" });
  const run2 = await extractParts(org2, [{ text: OWN_HEAD + "Udruženje Zeleni Most ima 8 zaposlenih.", identity: OWN_ID, fields: { employees: { value: 8, evidence: "Udruženje Zeleni Most ima 8 zaposlenih.", confidence: "high" } } }], "r8-trading");
  const sf = storedFields(run2);
  assert.deepEqual([sf.employees.own, sf.employees.ownS], ["other", undefined], "attributed once, by the profile's names only (the statute names a name the profile does not hold)");
  const r = await apply(org2, run2);
  assert.notEqual(r.j.result.identity.status, "match");
  const d = await decide(org2, run2);
  assert.equal(d.status, 200, JSON.stringify(d.j));
  assert.equal((await get(org2)).profile.employees, undefined, "the decision alone applies no sentence naming another name");
  assert.equal(d.j.result.notApplied.find((x) => x.id === "employees").why, "other_organisation");
  // the member records the statute's name as the profile's legal name: a new reading attributes the sentence as ours
  await edit(org2, { legalName: NAME });
  const run3 = await extractParts(org2, [{ text: OWN_HEAD + "Udruženje Zeleni Most ima 8 zaposlenih.", identity: OWN_ID, fields: { employees: { value: 8, evidence: "Udruženje Zeleni Most ima 8 zaposlenih.", confidence: "high" } } }], "r8-trading-2");
  assert.equal(storedFields(run3).employees.own, "subject");
});

// ======================================================================== 8. stale decisions and anchors
await t("Stale decisions and anchors: a changed identity, a tampered own-sentence record and a reading without one release nothing", async () => {
  const body = "Udruženje ima 8 zaposlenih koji vode radionice u školama i mesnim zajednicama. Partner Udruženje Plavi Talas ima 77 volontera.";
  const { org, run, hash } = await factCase("stale", body, { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } }, { employees: ["subject", "applied", 8] });
  const own = "Udruženje ima 8 zaposlenih koji vode radionice u školama i mesnim zajednicama.";
  assert.equal((await ask(org, [{ source: "s.pdf", hash, text: own }], ["8 zaposlenih"])).calls, 1, "released before the change");
  // a tampered own-sentence record: another digest (the seal no longer matches)
  const f = storedFields(run);
  const o1 = f._fp.o["1"];
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$._fp.o.\"1\".h', ?) WHERE id = ?").run("0".repeat(64), run);
  const tam = await ask(org, [{ source: "s.pdf", hash, text: own }], ["8 zaposlenih"]);
  assert.equal(tam.calls, 0, JSON.stringify(tam.j));
  assert.notEqual((await stateOf(org, "doc:" + hash)).state, "usable");
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$._fp.o.\"1\".h', ?) WHERE id = ?").run(o1.h, run);
  // tampered tags under a valid seal (a fresh reading, nothing cached): the digest does not match, nothing is own
  const fresh = await factCase("tampered tags", body, { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } }, { employees: ["subject", "applied", 8] });
  const ft = storedFields(fresh.run)._fp.o["1"].t;
  db.prepare("UPDATE extractions SET fields = json_set(fields, '$._fp.o.\"1\".t', ?) WHERE id = ?").run(ft.split("").reverse().join(""), fresh.run);
  const tt = await ask(fresh.org, [{ source: "s.pdf", hash: fresh.hash, text: own }], ["8 zaposlenih"]);
  // Remediation 12 (closure 2026-12-09): the attestation reads the record with its digest checked (src/org/doctrust.js
  // verifiedTags), so the tampered record holds nothing and the sentence cannot be attested; the assistant reports no
  // attested sentence (the R11 assistant read the record and said other_organisation)
  assert.equal(tt.calls, 0, JSON.stringify(tt.j)); assert.ok(tt.why.includes("no_attested_sentences"), JSON.stringify(tt.j));
  const ta = await call("POST", `/api/orgs/${fresh.org}/extractions/${fresh.run}/sentences/attest`, { cookie: owner, body: { part: 1, text: own } });
  assert.deepEqual([ta.status, ta.j.error], [409, "not_attestable"], JSON.stringify(ta.j));
  // a reading without own-sentence records (stored before this remediation): read again
  db.prepare("UPDATE extractions SET fields = json_remove(fields, '$._fp.o') WHERE id = ?").run(run);
  assert.equal((await stateOf(org, "doc:" + hash)).state, "needs_reread");
  // a changed identity: the decision is stale
  const org2 = (await factCase("stale identity", body, { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } }, { employees: ["subject", "applied", 8] }));
  await edit(org2.org, { registrationNumber: "MB 28999999" });
  const s = await ask(org2.org, [{ source: "s.pdf", hash: org2.hash, text: own }], ["8 zaposlenih"]);
  assert.equal(s.calls, 0); assert.notEqual((await stateOf(org2.org, "doc:" + org2.hash)).state, "usable");
});

// ======================================================================== 9. positive controls
await t("Positive controls: our statute naming partners, our labelled block on our own page, our Cyrillic statute and a multi-part statute are matched and their own facts applied", async () => {
  // statute that names partners in prose: still ours (title and declaration)
  await factCase("statute naming partners", "Udruženje ima 8 zaposlenih i 40 volontera.\n\nUdruženje sarađuje sa Udruženjem Plavi Talas i Fondacijom Sever.",
    { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" }, volunteers: { value: 40, evidence: "40 volontera", confidence: "high" }, partnerships: { value: "Udruženje Plavi Talas, Fondacija Sever", evidence: "Udruženje sarađuje sa Udruženjem Plavi Talas i Fondacijom Sever.", confidence: "high" } },
    // Remediation 10 (A8-3): the partnership sentence names the organisation and its partners ("mixed"): no longer applied
    // automatically for any field; it waits for the member's "Use anyway". The own facts are still applied.
    { employees: ["subject", "applied", 8], volunteers: ["subject", "applied", 40], partnerships: ["mixed", "unclear"] });
  // our own page with the labelled block and nothing about other organisations: matched automatically
  const org = await orgWith(ZM);
  const host = "zm-own.example.rs";
  web = { [`https://${host}/robots.txt`]: [404, "text/plain", ""], [`https://${host}/`]: [200, "text/html", `<html><body><h1>O nama</h1><p>Naziv pravnog lica: Udruženje Zeleni Most</p><p>Matični broj: 28123456</p><p>Sedište: Kraljevo</p><p>Država: Republika Srbija</p><p>Udruženje ima 8 zaposlenih.</p></body></html>`] };
  script = () => JSON.stringify({ identity: LID, fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" } } });
  const x = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: `https://${host}/`, fresh: true } });
  const r = await apply(org, x.j.id);
  assert.equal(r.j.result.identity.status, "match", JSON.stringify(r.j.result.identity)); assert.equal((await get(org)).profile.employees, 8);
  const a = await ask(org, [], ["8 zaposlenih"], { url: `https://${host}/`, useWebsite: true });
  assert.deepEqual(a.reached, ["8 zaposlenih"]);
  // Cyrillic statute
  const org3 = await orgWith(ZM);
  const cy = "Статут Удружења Зелени Мост\n\nУдружење Зелени Мост, матични број 28123456, Република Србија, је добровољно удружење.\n\nУдружење има 8 запослених.";
  const run3 = await extractParts(org3, [{ text: cy, identity: { legalName: q(NAME, "Удружење Зелени Мост, матични број 28123456"), registrationNumber: q("28123456", "Удружење Зелени Мост, матични број 28123456"), country: q("RS", "Република Србија") }, fields: { employees: { value: 8, evidence: "Удружење има 8 запослених.", confidence: "high" } } }], "r8-cyr");
  const r3 = await apply(org3, run3);
  assert.equal(r3.j.result.identity.status, "match"); assert.equal((await get(org3)).profile.employees, 8);
  // multi-part statute: the own sentence in part 2 continues our context and is applied
  const org4 = await orgWith(ZM);
  const run4 = await extractParts(org4, [{ text: OWN_HEAD + "Udruženje vodi radionice.", identity: OWN_ID }, { text: "Udruženje ima 8 zaposlenih koji vode radionice u školama i mesnim zajednicama u Kraljevu i okolini tokom cele godine.", fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih", confidence: "high" } } }], "r8-mp-own");
  assert.equal(storedFields(run4).employees.own, "subject");
  const r4 = await apply(org4, run4);
  assert.equal(r4.j.result.identity.status, "match"); assert.equal((await get(org4)).profile.employees, 8);
});

console.log("\noutcomes:\n" + outcomes.map((o) => `  ${o.case.padEnd(40)} ${o.field.padEnd(14)} ${o.own.padEnd(10)} ${o.outcome}`).join("\n"));
console.log(`\n${pass} passed`);
