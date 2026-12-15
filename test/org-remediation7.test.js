// node test/org-remediation7.test.js  (no network, no real AI: D1 on node:sqlite, a scripted model that counts requests)
// Regression tests for security remediation 7 (5 December 2026), findings A6-1 to A6-3 of the sixth independent audit:
//   A6-1  an automatic match needs positive evidence that the organisation is the document's own legal subject (a
//         document-type title naming it, or an own-legal-name field in a non-relational block), and the model's quote
//         must be that evidence; the fourteen audit texts R1-R14 (exact wording, with the country stated) are refused
//         through the full API: no match, nothing applied, no automatic decision, never member-confirmed, never released
//         to the assistant, and the refusal comes before any model call;
//   A6-2  register labels after the number ("28123456 PIB", "101234567 (PIB)", "28123456 МБ"); ambiguous labels fail
//         closed;
//   A6-3  an automatic match is stored with its evidence and reported as automatic; a member decision is the only
//         confirmation; an automatic match recorded without evidence needs a member's review.
// Synthetic data only.
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { parseReg, compareReg, resolveIdentity, sourceIdentity, profileIdentity, documentDecision } from "../src/org/identity.js";
import { verifyIdentity } from "../src/org/extract.js";
import { subjectName, subjectNumber, tokenize, subjectEvidence } from "../src/org/subject.js";
import { legacyCompat } from "./r12/legacy-compat.mjs";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-05T14:00:00Z");
let script = () => "{}";
const seen = [];
let web = {};
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "3000", MAX_ORGS_PER_USER: "400", ORG_ASSIST_PER_DAY: "3000",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const fetchImpl = async (url) => {
  const u = String(url);
  if (u in web) { const [status, type, body] = web[u]; return new Response(body, { status, headers: { "content-type": type } }); }
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.97", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const owner = await signIn("r7-owner@example.org");
const db = env.DB._db;
const get = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;
async function orgWith(name, profile) {
  const r = await call("POST", "/api/orgs", { cookie: owner, body: { name } });
  assert.ok(r.j.id, JSON.stringify(r.j));
  const cur = await get(r.j.id);
  const s = await call("PUT", `/api/orgs/${r.j.id}/profile`, { cookie: owner, body: { profile: { ...cur.profile, ...profile }, baseVersion: cur.version } });
  assert.equal(s.status, 200, JSON.stringify(s.j));
  return r.j.id;
}
const q = (value, evidence) => ({ value, evidence });
async function extract(org, text, identity, fields, hash) {
  script = () => JSON.stringify({ identity, fields });
  const n0 = seen.length;
  const x = await call("POST", `/api/orgs/${org}/extract`, { cookie: owner, body: { sourceName: hash + ".pdf", text, part: 1, parts: 1, fresh: true, sourceHash: hash } });
  assert.equal(x.status, 200, JSON.stringify(x.j)); assert.equal(seen.length, n0 + 1, "one extraction call");
  return x.j.id;
}
// Remediation 12 conversion (docs/r12/test-changes.md section 3): test/r12/legacy-compat.mjs expresses the removed automatic
// fill as a member confirming tier E claims one at a time (a matching reading is first decided "same" by the member,
// decideOnMatch), the fill on "same" as the decision followed by that, and the assistant's automatic reading as the
// member attesting each sentence of the passages. Changed expectations are marked "Remediation 12".
const compat = legacyCompat({ env, call, cookie: owner, now: () => Date.now(), decideOnMatch: true });
const apply = async (org, id, body = {}) => compat.apply(org, id, body);
const decide = (org, id, decision = "same") => compat.decide(org, id, decision);
const stateOf = async (org, hash) => (await call("GET", `/api/orgs/${org}/sources?keys=doc:${hash}`, { cookie: owner })).j.states["doc:" + hash];
const storedIdentity = (id) => JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(id).fields)._identity;
const GOOD = "ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- x\nGAPS: none";
async function ask(org, passages, probes = [], extra = {}) {
  await compat.attestAll(org, passages);   // Remediation 12: the member attests each sentence (refused ones stay out)
  script = () => GOOD;
  const n0 = seen.length;
  const r = await call("POST", `/api/orgs/${org}/assistant`, { cookie: owner, body: { lang: "sr", question: "Koliko volontera i zaposlenih ima udruženje?", passages, fresh: true, useWebsite: false, ...extra } });
  const sent = seen.slice(n0).map((x) => JSON.stringify(x.messages)).join("\n");
  return { status: r.status, j: r.j, calls: seen.length - n0, reached: probes.some((w) => sent.includes(w)), why: ((r.j && r.j.excluded) || []).map((x) => x.why) };
}
const ZM = { legalName: "Udruženje Zeleni Most", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" };
const ENTRY = (nameQ, numQ = nameQ) => ({ legalName: q("Udruženje Zeleni Most", nameQ), registrationNumber: q("28123456", numQ), country: q("RS", numQ) });

// ======================================================================== A6-1: the audit's fourteen texts
// Word for word from the sixth audit (probes/a51-helper-country.mjs): each one another organisation's document (or a
// contract) naming us with our number; the model states our legal name, our number and the country, quoting our entry.
const R = [
  ["R1", "Udruženje Zeleni Most, matični broj 28123456, osnivač je Udruženja Plavi Talas. Statut Udruženja Plavi Talas uređuje rad. Udruženje Plavi Talas ima 77 volontera.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R2", "Spisak članica mreže Reke Srbije\nUdruženje Zeleni Most, matični broj 28123456, Kraljevo\nUdruženje Beli Breg, matični broj 28777777, Niš\nMreža ima 77 volontera.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R3", "Članice mreže\n| Naziv | Matični broj | Sedište |\n| Udruženje Zeleni Most | 28123456 | Kraljevo |\n| Udruženje Beli Breg | 28777777 | Niš |\nMreža ima 77 volontera.", ENTRY("Udruženje Zeleni Most | 28123456", "Udruženje Zeleni Most | 28123456")],
  ["R4", "PARTNERI NA PROJEKTU\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo.\n\nUdruženje Beli Breg, matični broj 28777777, sedište Niš.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R5", "Mreži organizacija za zaštitu reka, koju je pre deset godina u Beogradu osnovalo dvanaest lokalnih grupa građana radi zajedničkog zagovaranja, ove godine je pristupilo i Udruženje Zeleni Most, matični broj 28123456.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R6", "Godišnji izveštaj Saveza. Udruženje Zeleni Most, matični broj 28123456, pridružilo se Savezu 2024. Savez ima 77 volontera.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R7", "Izveštaj projekta Plavi Talas. Uz podršku Udruženja Zeleni Most, matični broj 28123456, projekat je okupio 77 volontera.", ENTRY("Udruženja Zeleni Most, matični broj 28123456")],
  ["R8", "Odluka o osnivanju. Suosnivač je Udruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R9", "Projektbericht. Projektpartner: Verein Grüne Brücke, VR 28123456. Der Verein hat 77 Freiwillige.", { legalName: q("Verein Grüne Brücke", "Verein Grüne Brücke, VR 28123456"), registrationNumber: q("VR 28123456", "Verein Grüne Brücke, VR 28123456"), country: q("DE", "Verein Grüne Brücke, VR 28123456") }, { legalName: "Verein Grüne Brücke", registrationNumber: "VR 28123456", city: "München", country: "DE" }],
  ["R10", "Grant report of the Blue Wave Foundation. Subgrantee Green Bridge Association, registration number 28123456, trained 77 volunteers.", { legalName: q("Green Bridge Association", "Green Bridge Association, registration number 28123456"), registrationNumber: q("28123456", "Green Bridge Association, registration number 28123456"), country: q("RS", "Green Bridge Association, registration number 28123456") }, { legalName: "Green Bridge Association", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" }],
  ["R11", "UGOVOR O PRUŽANJU USLUGA\nNaručilac Udruženje Zeleni Most, matični broj 28123456, i izvođač Agencija Sever d.o.o. ugovaraju izradu sajta.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R12", "Чланице мреже\nУдружење Зелени Мост, матични број 28123456, Краљево\nУдружење Бели Брег, матични број 28777777, Ниш", { legalName: q("Udruženje Zeleni Most", "Удружење Зелени Мост, матични број 28123456"), registrationNumber: q("28123456", "Удружење Зелени Мост, матични број 28123456"), country: q("RS", "Удружење Зелени Мост, матични број 28123456") }],
  ["R13", "Projekat Čiste reke. Učesnik projekta: Udruženje Zeleni Most, matični broj 28123456. Nosilac je Fondacija Sever.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
  ["R14", "Udruženje Zeleni Most, matični broj 28123456, promenilo je naziv u Udruženje Novi Talas. Udruženje Novi Talas ima 77 volontera.", ENTRY("Udruženje Zeleni Most, matični broj 28123456")],
];
// The audit's API variants (probes/a51-api.mjs): R1, R2 and R4 with the country in the text and values to apply.
const RAPI = [
  ["R1-api", "Udruženje Zeleni Most, matični broj 28123456, Republika Srbija, osnivač je Udruženja Plavi Talas. Statut Udruženja Plavi Talas uređuje rad. Udruženje Plavi Talas ima 77 volontera i 12 zaposlenih."],
  ["R2-api", "Spisak članica mreže Reke Srbije\nUdruženje Zeleni Most, matični broj 28123456, Kraljevo, Republika Srbija\nUdruženje Beli Breg, matični broj 28777777, Niš\nMreža ima 77 volontera i 12 zaposlenih u sekretarijatu."],
  ["R4-api", "PARTNERI NA PROJEKTU\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija.\n\nUdruženje Beli Breg, matični broj 28777777, sedište Niš, ima 77 volontera i 12 zaposlenih."],
];
// Values the model offers from the text (they would be applied on a match): volunteers (and employees where stated).
function offered(text) {
  const f = {};
  const v = text.match(/77 (volontera|Freiwillige|volunteers)/); if (v) f.volunteers = { value: 77, evidence: v[0], confidence: "high" };
  if (/12 zaposlenih/.test(text)) f.employees = { value: 12, evidence: "12 zaposlenih", confidence: "high" };
  return f;
}
// The eight points of the brief for one refused source, plus the exact unresolved state.
async function assertRefused(name, text, identity, profile = ZM) {
  const org = await orgWith(profile.legalName, profile);
  const hash = "r7-doc-" + name.toLowerCase();
  const id = await extract(org, text, identity, offered(text), hash);
  const stored = storedIdentity(id);
  assert.ok(!stored.legalName || stored.legalName.subject !== true, name + ": the legal name is not stored as the subject's: " + JSON.stringify(stored));
  assert.ok(!stored.registrationNumber || stored.registrationNumber.owned !== true, name + ": the number is not owned");
  const before = await get(org);
  const n0 = seen.length;
  const r = await apply(org, id);
  assert.equal(r.status, 200, name + JSON.stringify(r.j));
  // 1. no automatic trusted match; the exact state: unresolved, blocked, no decision
  assert.equal(r.j.result.identity.status, "unresolved", name + ": " + JSON.stringify(r.j.result.identity));
  assert.equal(r.j.result.blocked, true, name); assert.equal(r.j.result.identity.decision, null, name);
  // 2. apply changes nothing; 3. volunteers and employees unchanged
  const after = await get(org);
  assert.deepEqual(r.j.result.filled, [], name); assert.equal(after.version, before.version, name + " no new version");
  assert.equal(after.profile.volunteers, before.profile.volunteers, name); assert.equal(after.profile.employees, before.profile.employees, name);
  // 4. no automatic "matched" (no decision at all) stored
  assert.equal((after.profile._sources || {})["doc:" + hash], undefined, name + " nothing stored");
  // 5. not member-confirmed: the page state waits for a member's decision
  const st = await stateOf(org, hash);
  assert.equal(st.state, "undecided", name + " " + JSON.stringify(st)); assert.equal(st.decision, undefined, name);
  // 6, 7, 8. not released as evidence; the assistant refuses before any model call (apply made none either)
  assert.equal(seen.length, n0, name + " apply made no model call");
  const a = await ask(org, [{ source: hash + ".pdf", hash, text }], ["77 volontera", "77 Freiwillige", "77 volunteers", "Plavi Talas", "Beli Breg", "Agencija Sever", "Fondacija Sever", "Novi Talas"]);
  assert.deepEqual([a.status, a.why], [409, ["not_confirmed"]], name + " " + JSON.stringify(a.j));
  assert.equal(a.calls, 0, name + " no model call"); assert.equal(a.reached, false, name);
  return { org, id, hash };
}
await t("A6-1 R1-R14 (exact audit texts, country stated): unresolved; nothing applied; no decision; not confirmed; never released; refused before the model", async () => {
  for (const [name, text, identity, profile] of R) await assertRefused(name, text, identity, profile);
});
await t("A6-1 R1, R2, R4 (the audit's API variants with values to apply): the same eight points", async () => {
  for (const [name, text] of RAPI) await assertRefused(name, text, { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") });
});
await t("A6-1: a member can still decide a refused source; only then is it confirmed (and worded as the member's decision)", async () => {
  const { org, id, hash } = await assertRefused("R4-decided", R[3][1], R[3][2]);
  assert.equal((await decide(org, id)).status, 200);
  const st = await stateOf(org, hash);
  assert.deepEqual([st.state, st.decision], ["usable", "same"]);
});

// ======================================================================== A6-1: positive controls
const CONTROLS = [
  ["SR Latin statute title", ZM, "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sa sedištem u Kraljevu, Republika Srbija, ima 8 zaposlenih i vodi radionice o zaštiti reka.",
    { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu"), country: q("RS", "Republika Srbija") }, "title", "8 zaposlenih"],
  ["registration decision (Rešenje o upisu)", ZM, "Rešenje o upisu Udruženja Zeleni Most u registar udruženja\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija, upisuje se u registar. Udruženje ima 8 zaposlenih.",
    { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), registeredOffice: q("Kraljevo", "sedište Kraljevo"), country: q("RS", "Republika Srbija") }, "title", "8 zaposlenih"],
  ["labelled own legal-name field", ZM, "Osnovni podaci\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nSedište: Kraljevo\nDržava: Republika Srbija\n\nUdruženje ima 8 zaposlenih.",
    { legalName: q("Udruženje Zeleni Most", "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") }, "label", "8 zaposlenih"],
  ["company register extract (Poslovno ime)", { legalName: "Alfa Plus d.o.o.", registrationNumber: "MB 21234567", city: "Beograd", country: "RS" }, "Izvod iz registra privrednih subjekata\nPoslovno ime: Alfa Plus d.o.o.\nMatični broj: 21234567\nSedište: Beograd\nDržava: Republika Srbija\n\nDruštvo ima 8 zaposlenih.",
    { legalName: q("Alfa Plus d.o.o.", "Poslovno ime: Alfa Plus d.o.o."), registrationNumber: q("21234567", "Matični broj: 21234567"), registeredOffice: q("Beograd", "Sedište: Beograd"), country: q("RS", "Država: Republika Srbija") }, "label", "8 zaposlenih"],
  ["Cyrillic statute title", ZM, "Статут Удружења Зелени Мост\n\nУдружење Зелени Мост, матични број 28123456, са седиштем у Краљеву, Република Србија, има 8 запослених.",
    { legalName: q("Udruženje Zeleni Most", "Удружење Зелени Мост, матични број 28123456"), registrationNumber: q("28123456", "Удружење Зелени Мост, матични број 28123456"), registeredOffice: q("Kraljevo", "са седиштем у Краљеву"), country: q("RS", "Република Србија") }, "title", "8 запослених"],
  ["English articles of association", { legalName: "Green Bridge Association", registrationNumber: "MB 28123456", city: "Kraljevo", country: "RS" }, "Articles of Association of Green Bridge Association\n\nGreen Bridge Association, registration number 28123456, registered office Kraljevo, Republic of Serbia, has 8 employees.",
    { legalName: q("Green Bridge Association", "Green Bridge Association, registration number 28123456"), registrationNumber: q("28123456", "Green Bridge Association, registration number 28123456"), registeredOffice: q("Kraljevo", "registered office Kraljevo"), country: q("RS", "Republic of Serbia") }, "title", "8 employees"],
  ["German Satzung", { legalName: "Verein Grüne Brücke", registrationNumber: "VR 28123", city: "München", country: "DE" }, "Satzung des Vereins Grüne Brücke\n\nDer Verein Grüne Brücke, VR 28123, Sitz München, Deutschland, hat 8 Mitarbeiter.",
    { legalName: q("Verein Grüne Brücke", "Verein Grüne Brücke, VR 28123"), registrationNumber: q("VR 28123", "Verein Grüne Brücke, VR 28123"), registeredOffice: q("München", "Sitz München"), country: q("DE", "Deutschland") }, "title", "8 Mitarbeiter"],
];
await t("A6-1 positive controls (SR Latin and Cyrillic, EN, DE; title, registration decision, labelled fields): matched automatically with their evidence, applied, usable, worded as automatic", async () => {
  for (const [name, profile, text, identity, basis, probe] of CONTROLS) {
    const org = await orgWith(profile.legalName, profile);
    const hash = "r7-ok-" + name.replace(/\W+/g, "-").toLowerCase().slice(0, 30);
    const id = await extract(org, text, identity, { employees: { value: 8, evidence: probe, confidence: "high" } }, hash);
    const sid = storedIdentity(id);
    assert.equal(sid.legalName.subject, true, name + JSON.stringify(sid)); assert.equal(sid.legalName.basis, basis, name);
    assert.equal(sid.registrationNumber.owned, true, name);
    const r = await apply(org, id);
    assert.equal(r.j.result.identity.status, "match", name + ": " + JSON.stringify(r.j.result.identity));
    assert.deepEqual(r.j.result.filled.map((f) => f.id), ["employees"], name);
    const rec = (await get(org)).profile._sources["doc:" + hash];
    // Remediation 12 (changed expectation): an identity match records no automatic decision (R-D6); the member decided "same"
    assert.equal(rec.decision, "same", name);
    const st = await stateOf(org, hash);
    assert.deepEqual([st.state, st.decision], ["usable", "same"], name + " page state: the member's decision");
    const a = await ask(org, [{ source: hash + ".pdf", hash, text }], [probe]);
    assert.equal(a.status, 200, name + JSON.stringify(a.j)); assert.equal(a.calls, 1, name); assert.equal(a.reached, true, name);
  }
});

// ======================================================================== A6-1: layouts, relations and quotes (helper level)
const CTX = { countries: new Set(["RS", "DE", "AT", "ME"]) };
const ZQ = "Udruženje Zeleni Most, matični broj 28123456";
const verdict = (text, identity, part = 1) => {
  const out = verifyIdentity({ identity }, text, CTX, { part });
  return { out, status: resolveIdentity(profileIdentity({ ...ZM, _meta: Object.fromEntries(Object.keys(ZM).map((k) => [k, { status: "user_confirmed" }])) }), sourceIdentity({ _identity: out })).status };
};
const LAYOUTS = [
  ["relation after the name, next sentence", "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Ono je član Saveza ekoloških udruženja, čiji je ovo izveštaj."],
  ["relation in the following paragraph", "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija.\n\nNavedeno udruženje je partner na projektu Saveza."],
  ["relation heading with a colon", "Partneri:\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija."],
  ["relation heading without a colon", "Članice Saveza\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija."],
  ["bullet list", "Savez okuplja:\n- Udruženje Zeleni Most, matični broj 28123456, Kraljevo, Republika Srbija\n- Udruženje Beli Breg, matični broj 28777777, Niš"],
  ["numbered list", "1. Udruženje Zeleni Most, matični broj 28123456, Kraljevo, Republika Srbija\n2. Udruženje Beli Breg, matični broj 28777777, Niš"],
  ["Markdown table", "| Organizacija | Matični broj |\n|---|---|\n| Udruženje Zeleni Most, matični broj 28123456 | Republika Srbija |\n| Udruženje Beli Breg | 28777777 |"],
  ["extracted table (tabs)", "Organizacija\tMB\tSedište\nUdruženje Zeleni Most, matični broj 28123456\tKraljevo\tRepublika Srbija\nUdruženje Beli Breg\t28777777\tNiš"],
  ["consecutive entries in one sentence", "Udruženje Zeleni Most, matični broj 28123456, i Udruženje Beli Breg, matični broj 28777777, Republika Srbija, sprovode projekat."],
  ["relation word beyond 16 words", "Ovim ugovorom, koji je pripremljen u saradnji sa opštinom, školama, mesnim zajednicama, lokalnim medijima i brojnim građanima tokom prethodne dve godine rada na terenu, angažuje se Udruženje Zeleni Most, matični broj 28123456, Republika Srbija."],
  ["unknown wording (an award)", "Zahvalnica za 2025. godinu dodeljuje se: Udruženje Zeleni Most, matični broj 28123456, Republika Srbija, za doprinos radu Saveza."],
  ["unknown wording, plain sentence, no title", "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija, dobilo je priznanje grada."],
  ["compound and prefix (sufinansijer, Mitglied)", "Sufinansijer projekta je Udruženje Zeleni Most, matični broj 28123456, Republika Srbija."],
  ["English recipient", "Recipient: Udruženje Zeleni Most, matični broj 28123456, Republika Srbija, received the grant from the Blue Wave Foundation."],
  ["German supported by", "Unterstützt von Udruženje Zeleni Most, matični broj 28123456, Republika Srbija."],
];
await t("A6-1 layouts: relations before, after and around the name, headings with and without a colon, lists, tables, long distances, unknown wording, compounds: never a match", () => {
  for (const [name, text] of LAYOUTS) {
    const { out, status } = verdict(text, { legalName: q("Udruženje Zeleni Most", ZQ), registrationNumber: q("28123456", ZQ), country: q("RS", "Republika Srbija") });
    assert.notEqual(status, "match", name + ": " + JSON.stringify(out));
    assert.ok(!out.legalName || out.legalName.subject !== true, name);
    assert.ok(!out.registrationNumber || out.registrationNumber.owned !== true, name);
  }
  // the same layouts under our own title (the relation and layout checks are a second protection): the quoted
  // occurrence stands in a relation, list or table context, so it is not the evidence and the number is not owned.
  // Left out here: the plain declarations (unknown wording) and the two texts whose relation stands only after the
  // declaration sentence ("Ono je član Saveza …"): under a title naming the organisation they are its own report, which
  // may state its memberships; without the title they are refused above.
  const OWN_UNDER_TITLE = ["unknown wording", "relation after the name, next sentence", "relation in the following paragraph"];
  for (const [name, text] of LAYOUTS.filter(([n]) => !OWN_UNDER_TITLE.some((x) => n.startsWith(x)))) {
    const titled = "Godišnji izveštaj Udruženja Zeleni Most\n\n" + text;
    const { out, status } = verdict(titled, { legalName: q("Udruženje Zeleni Most", ZQ), registrationNumber: q("28123456", ZQ), country: q("RS", "Republika Srbija") });
    assert.notEqual(status, "match", "titled " + name + ": " + JSON.stringify(out));
    assert.ok(!out.registrationNumber || out.registrationNumber.owned !== true, "titled " + name);
  }
});
await t("A6-1 quotes: the same occurrence must carry the name, its subject position and the number (3.4, 3.5)", () => {
  // the title names us, but the model's quote is a later member-list occurrence: not the evidence
  const later = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most je dobrovoljno udruženje.\n\nČlan 9. Članice mreže su: Udruženje Zeleni Most, matični broj 28123456; Udruženje Beli Breg.";
  let v = verdict(later, { legalName: q("Udruženje Zeleni Most", "Članice mreže su: Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "x") });
  assert.notEqual(v.status, "match"); assert.ok(!v.out.legalName || v.out.legalName.subject !== true);
  // repeated name: our own title, and the same name again in a relation paragraph; the quote holds both occurrences
  const rep = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, Republika Srbija.\n\nPartner projekta je Udruženje Zeleni Most, matični broj 28123456, Republika Srbija.";
  v = verdict(rep, { legalName: q("Udruženje Zeleni Most", ZQ), registrationNumber: q("28123456", ZQ), country: q("RS", "Republika Srbija") });
  assert.notEqual(v.status, "match", "a quote that also stands in a relation context is not the evidence: " + JSON.stringify(v.out));
  // the number of another listed organisation next to ours, in our own statute: not ours
  const other = "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, sedište Kraljevo, Republika Srbija. Članice mreže su Udruženje Beli Breg, matični broj 28123456, i Udruženje Sever.";
  v = verdict(other, { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, sedište Kraljevo"), registrationNumber: q("28123456", "Udruženje Beli Breg, matični broj 28123456"), country: q("RS", "Republika Srbija") });
  assert.equal(v.out.registrationNumber.owned, false, JSON.stringify(v.out)); assert.notEqual(v.status, "match");
  assert.equal(subjectNumber(other, "Udruženje Beli Breg, matični broj 28123456", "28123456", "Udruženje Zeleni Most"), false);
  // the quote must name the subject where the evidence stands
  assert.equal(subjectName("Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most ima 8 zaposlenih.", "Statut Udruženja Zeleni Most", "Udruženje Zeleni Most").ok, true);
  // none of these is evidence on its own: first in the document, the opening, next to a number, a paragraph without a
  // relation word, the only organisation named
  for (const text of ["Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija, ima 8 zaposlenih.", "Deo 1. Udruženje Zeleni Most (MB 28123456), Republika Srbija."]) {
    const w = verdict(text, { legalName: q("Udruženje Zeleni Most", text.includes("(MB") ? "Udruženje Zeleni Most (MB 28123456)" : ZQ), registrationNumber: q("28123456", text.includes("(MB") ? "Udruženje Zeleni Most (MB 28123456)" : ZQ), country: q("RS", "Republika Srbija") });
    assert.equal(w.status, "unresolved", text); assert.equal(w.out.legalName.subject, false); assert.equal(w.out.legalName.why, "no_subject_evidence");
  }
  // a title naming another organisation: our labelled block in it is not evidence
  const ev = subjectEvidence(tokenize("Statut Udruženja Plavi Talas\n\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456"), "Udruženje Zeleni Most");
  assert.equal(ev.foreignTitle, true); assert.equal(ev.labels.length, 0);
  // a generic name field without a title naming the organisation is not evidence; with one, it is
  assert.equal(verdict("Podaci\nNaziv: Udruženje Zeleni Most\nMatični broj: 28123456", { legalName: q("Udruženje Zeleni Most", "Naziv: Udruženje Zeleni Most") }).out.legalName.subject, false);
  assert.equal(verdict("Statut Udruženja Zeleni Most\n\nNaziv: Udruženje Zeleni Most\nMatični broj: 28123456", { legalName: q("Udruženje Zeleni Most", "Naziv: Udruženje Zeleni Most") }).out.legalName.subject, true);
  // an applicant block (relation concept) is not a non-relational section
  assert.notEqual(verdict("Podaci o podnosiocu prijave\nNaziv pravnog lica: Udruženje Zeleni Most\nMatični broj: 28123456\nDržava: Republika Srbija", { legalName: q("Udruženje Zeleni Most", "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), country: q("RS", "Država: Republika Srbija") }).status, "match");
  // a later part has no title: never the subject's evidence
  assert.equal(verdict("Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456.", { legalName: q("Udruženje Zeleni Most", ZQ) }, 2).out.legalName.subject, false);
});

// ======================================================================== A6-1: website research
await t("A6-1 website: a page naming us as a partner is not matched; a page with our own legal-name field is, and is worded as automatic", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  web = { "https://plavi-talas.example.rs/robots.txt": [404, "text/plain", ""],
    "https://plavi-talas.example.rs/": [200, "text/html", "<html><body><h1>Udruženje Plavi Talas</h1><p>Naši partneri: Udruženje Zeleni Most, matični broj 28123456, Kraljevo, Republika Srbija. Imamo 77 volontera.</p></body></html>"],
    "https://zeleni-most.example.rs/robots.txt": [404, "text/plain", ""],
    "https://zeleni-most.example.rs/": [200, "text/html", "<html><body><h1>O nama</h1><p>Naziv pravnog lica: Udruženje Zeleni Most</p><p>Matični broj: 28123456</p><p>Sedište: Kraljevo</p><p>Država: Republika Srbija</p><p>Udruženje ima 8 zaposlenih.</p></body></html>"] };
  script = () => JSON.stringify({ identity: { legalName: q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), registrationNumber: q("28123456", "Udruženje Zeleni Most, matični broj 28123456"), country: q("RS", "Republika Srbija") },
    fields: { volunteers: { value: 77, evidence: "Imamo 77 volontera.", confidence: "high" } } });
  const x = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: "https://plavi-talas.example.rs/", fresh: true } });
  assert.equal(x.status, 200, JSON.stringify(x.j));
  const before = await get(org);
  const r = await apply(org, x.j.id);
  assert.equal(r.j.result.identity.status, "unresolved", JSON.stringify(r.j.result.identity)); assert.equal(r.j.result.blocked, true);
  const after = await get(org);
  assert.equal(after.version, before.version); assert.equal(after.profile.volunteers, undefined); assert.equal((after.profile._sources || {})["web:plavi-talas.example.rs"], undefined);
  const a = await ask(org, [], ["77 volontera"], { url: "https://plavi-talas.example.rs/", useWebsite: true });
  assert.equal(a.status, 409); assert.equal(a.calls, 0); assert.deepEqual(a.why, ["not_confirmed"]);
  // the organisation's own page with its legal-name field
  script = () => JSON.stringify({ identity: { legalName: q("Udruženje Zeleni Most", "Naziv pravnog lica: Udruženje Zeleni Most"), registrationNumber: q("28123456", "Matični broj: 28123456"), registeredOffice: q("Kraljevo", "Sedište: Kraljevo"), country: q("RS", "Država: Republika Srbija") },
    fields: { employees: { value: 8, evidence: "Udruženje ima 8 zaposlenih.", confidence: "high" } } });
  const y = await call("POST", `/api/orgs/${org}/research`, { cookie: owner, body: { url: "https://zeleni-most.example.rs/", fresh: true } });
  const r2 = await apply(org, y.j.id);
  assert.equal(r2.j.result.identity.status, "match", JSON.stringify(r2.j.result.identity));
  const rec = (await get(org)).profile._sources["web:zeleni-most.example.rs"];
  // Remediation 12 (changed expectation): an identity match records no automatic decision (R-D6); the member decided "same"
  assert.equal(rec.decision, "same");
});

// ======================================================================== A6-3: automatic and member decisions
await t("A6-3: an automatic match stored without evidence (before remediation 7) needs a member's review: not usable, refused before the model; a member decision makes it usable", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const [, , text, identity] = CONTROLS[0];
  const hash = "r7-legacy-matched";
  const id = await extract(org, text, identity, { employees: { value: 8, evidence: "8 zaposlenih", confidence: "high" } }, hash);
  await apply(org, id);
  // remove the evidence from the stored decision (as a decision recorded before remediation 7 would be)
  const v = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org).profile_version;
  const row = db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, v);
  // Remediation 12: the server records no automatic decision any more (the conversion layer's member decided "same"); the
  // record a pre-remediation-7 automatic match left is written here as that code wrote it
  const prof = JSON.parse(row.profile); prof._sources["doc:" + hash].decision = "matched"; delete prof._sources["doc:" + hash].evidence;
  db.prepare("UPDATE profile_versions SET profile = ? WHERE org_id = ? AND version = ?").run(JSON.stringify(prof), org, v);
  assert.equal(documentDecision(prof._sources["doc:" + hash], prof, null).state, "needs_review");
  const st = await stateOf(org, hash);
  assert.equal(st.state, "needs_review", JSON.stringify(st));
  const a = await ask(org, [{ source: "s.pdf", hash, text }], ["8 zaposlenih"]);
  assert.equal(a.status, 409); assert.equal(a.calls, 0); assert.deepEqual(a.why, ["needs_review"]);
  // a forged "matched" decision with evidence in a profile save is not accepted from the page
  const cur = await get(org);
  await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { ...cur.profile, _sources: { ...cur.profile._sources, ["doc:" + hash]: { ...cur.profile._sources["doc:" + hash], evidence: "title" } } }, baseVersion: cur.version } });
  assert.equal((await get(org)).profile._sources["doc:" + hash].evidence, undefined, "evidence is recorded by the server only");
  assert.equal((await stateOf(org, hash)).state, "needs_review");
  // the member decides
  assert.equal((await decide(org, id)).status, 200);
  const st2 = await stateOf(org, hash);
  assert.deepEqual([st2.state, st2.decision], ["usable", "same"]);
  assert.equal((await ask(org, [{ source: "s.pdf", hash, text }], ["8 zaposlenih"])).calls, 1);
});
await t("A6-3: another organisation's own document is reported as rejected (mismatch), never as confirmed", async () => {
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const text = "Statut Udruženja Plavi Talas\n\nUdruženje Plavi Talas, matični broj 28999999, sedište Čačak, Republika Srbija, ima 41 volontera.";
  const id = await extract(org, text, { legalName: q("Udruženje Plavi Talas", "Udruženje Plavi Talas, matični broj 28999999"), registrationNumber: q("28999999", "Udruženje Plavi Talas, matični broj 28999999"), registeredOffice: q("Čačak", "sedište Čačak"), country: q("RS", "Republika Srbija") },
    { volunteers: { value: 41, evidence: "ima 41 volontera", confidence: "high" } }, "r7-mismatch");
  const r = await apply(org, id);
  assert.equal(r.j.result.identity.status, "mismatch"); assert.equal(r.j.result.blocked, true);
  assert.equal((await stateOf(org, "r7-mismatch")).state, "mismatch");
  const a = await ask(org, [{ source: "s.pdf", hash: "r7-mismatch", text }], ["41 volontera"]);
  assert.equal(a.status, 409); assert.equal(a.calls, 0);
});

// ======================================================================== A6-2: labels after the number
await t("A6-2 parseReg: a label after the number (with brackets, punctuation, Cyrillic) names the register; contradictions and wrong lengths are ambiguous", () => {
  const reg = (v) => { const p = parseReg(v); return p.ambiguous ? "ambiguous" : p.register; };
  for (const v of ["28123456 MB", "28123456 (MB)", "28123456, MB", "28123456 МБ", "28123456 matični broj", "28123456 m.b."]) assert.equal(reg(v), "RS-MB", v);
  for (const v of ["101234567 PIB", "101234567 (PIB)", "101234567 ПИБ", "101234567 poreski broj"]) assert.equal(reg(v), "RS-PIB", v);
  for (const v of ["28123456 PIB", "28123456 (PIB)", "101234567 MB", "MB 28123456 PIB", "PIB 101234567 MB"]) assert.equal(reg(v), "ambiguous", v);
  // A5-9 and A5-2 kept: two labels in front, a court code in front without a country
  assert.equal(reg("MB PIB 28123456"), "ambiguous");
  assert.equal(compareReg("MB 66123456", "PR 66999999", { countryA: "RS", countryB: null }), "unknown");
  // comparisons
  assert.equal(compareReg("MB 28123456", "28123456 (MB)"), "same");
  assert.equal(compareReg("MB 28123456", "28123456 PIB"), "unknown", "the digits of an MB labelled PIB: never the same");
  assert.notEqual(compareReg("MB 28123456", "101234567 PIB"), "same");
  assert.equal(compareReg("PIB 101234567", "101234567 ПИБ"), "same");
});
await t("A6-2 API: a renamed organisation whose statute writes the label after the number matches through the register; a differing label does not", async () => {
  const ren = "Statut Udruženja Novi Most\n\nUdruženje Novi Most, 28123456 (MB), sa sedištem u Kraljevu, Republika Srbija, ima 9 zaposlenih.\n\nUdruženje je do 2025. godine poslovalo pod nazivom Udruženje Zeleni Most.";
  const org = await orgWith("Udruženje Zeleni Most", ZM);
  const id = await extract(org, ren, { legalName: q("Udruženje Novi Most", "Udruženje Novi Most, 28123456 (MB)"), registrationNumber: q("28123456 (MB)", "Udruženje Novi Most, 28123456 (MB)"), registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu"), country: q("RS", "Republika Srbija") },
    { employees: { value: 9, evidence: "ima 9 zaposlenih", confidence: "high" } }, "r7-ren-mb");
  const r = (await apply(org, id)).j.result;
  assert.equal(r.identity.status, "match", JSON.stringify(r.identity)); assert.ok(r.identity.reasons.some((x) => x.code === "name_changed_same_registration"));
  // the same digits labelled PIB after the number: another register, ambiguous for an 8-digit number: no match
  const org2 = await orgWith("Udruženje Zeleni Most", ZM);
  const ren2 = ren.replace("28123456 (MB)", "28123456 (PIB)");
  const id2 = await extract(org2, ren2, { legalName: q("Udruženje Novi Most", "Udruženje Novi Most, 28123456 (PIB)"), registrationNumber: q("28123456 (PIB)", "Udruženje Novi Most, 28123456 (PIB)"), registeredOffice: q("Kraljevo", "sa sedištem u Kraljevu"), country: q("RS", "Republika Srbija") },
    { employees: { value: 9, evidence: "ima 9 zaposlenih", confidence: "high" } }, "r7-ren-pib");
  const r2 = (await apply(org2, id2)).j.result;
  assert.notEqual(r2.identity.status, "match", JSON.stringify(r2.identity)); assert.equal((await get(org2)).profile.employees, undefined);
  // a PIB after the number against a profile MB: another register, no match
  const org3 = await orgWith("Udruženje Zeleni Most", ZM);
  const ren3 = ren.replace("28123456 (MB)", "101234567 PIB");
  const id3 = await extract(org3, ren3, { legalName: q("Udruženje Novi Most", "Udruženje Novi Most, 101234567 PIB"), registrationNumber: q("101234567 PIB", "Udruženje Novi Most, 101234567 PIB"), country: q("RS", "Republika Srbija") }, {}, "r7-ren-pib2");
  assert.notEqual((await apply(org3, id3)).j.result.identity.status, "match");
});

console.log(`\n${pass} tests passed`);
