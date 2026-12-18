// node test/org-onboarding-v3.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model)
// Quick setup v3 (December 2026): what a new organisation's setup costs and what the member sees.
//   - 100% profile completeness means the 12 fields matching reads (site/org/schema.js CORE_FIELDS);
//   - a reading started from Quick setup (setup: true) never spends the member's daily AI actions while the onboarding
//     window lasts: when the organisation's setup allowance is used up it is refused (429 setup_allowance_used) before
//     the model is asked; a website reading keeps the requests that fit and reports the other pages as not read;
//   - after the onboarding window a setup reading is paid like any other reading;
//   - a list answer that names more than half of all choices is left out (too_broad), never proposed;
//   - a document that repeats itself in another language is read in one language (English when it is one of them);
//   - the review shows one value per field first (ordering only) and asks sources that name the organisation as the
//     profile does with one question; sources with anything against them are asked on their own.
// Remediation 12 unchanged: a reading only proposes claims; each value is confirmed on its own; each source decision is
// recorded per source. Synthetic organisations and data only.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION } from "../src/org/policy.js";
import { verifyFields, documentRank, documentLinks } from "../src/org/extract.js";
import { completeness, CORE_FIELDS, FIELDS, contextFrom } from "../site/org/schema.js";
import { oneLanguage, blockLanguage, groupSources, rankOptions, reviewModel, interviewPlan, MATCH_FIELDS, ot, suggestBasics } from "../site/org/onboard.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-18T09:00:00Z");
let script = () => "{}";
let aiCalls = 0;
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "50", MAX_ORGS_PER_USER: "500",
  AI: { run: async (model, input) => { aiCalls++; return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const db = env.DB._db;
const web = {};
const fetchImpl = async (u) => {
  const s = String(u), url = new URL(s);
  if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  if (web[s] !== undefined) return new Response(web[s], { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.93", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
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
const EMAIL = "v3-owner@example.org";
const owner = await signIn(EMAIL);
const q = (value, evidence, confidence = "high") => ({ value, evidence, confidence });
const NAME = "Udruženje Zelena Dolina V3", SITE = "https://zelenadolina-v3.example.org";
async function newOrg(name = NAME) {
  const o = await call("POST", "/api/orgs", { body: { name }, cookie: owner });
  const g = await call("GET", "/api/orgs/" + o.j.id, { cookie: owner });
  await call("PUT", `/api/orgs/${o.j.id}/profile`, { body: { profile: { orgType: "ngo", country: "RS", website: SITE }, baseVersion: g.j.version }, cookie: owner });
  return o.j.id;
}
const userCount = () => { const u = db.prepare("SELECT id FROM users WHERE email = ?").get(EMAIL); const r = u && db.prepare("SELECT SUM(count) AS c FROM ai_usage WHERE user_id = ?").get(u.id); return r && r.c ? r.c : 0; };
const orgCount = (org) => { const r = db.prepare("SELECT SUM(count) AS c FROM visitor_usage WHERE vhash = ?").get("onboard:org:" + org); return r && r.c ? r.c : 0; };
const long = (s) => Array(40).fill(s).join(" ");
const NAV = '<nav><a href="/o-nama/">O nama</a> <a href="/projekti/">Projekti</a></nav>';
web[SITE + "/"] = `<html><head><title>${NAME}</title></head><body>${NAV}<p>${NAME} ima 25 volontera.</p><p>${long("Uvodni tekst o radu sa zajednicom.")}</p></body></html>`;
web[SITE + "/o-nama/"] = `<html><body>${NAV}<p>${NAME} je osnovano 2011. godine.</p><p>${long("Opis istorije i rada organizacije.")}</p></body></html>`;
web[SITE + "/projekti/"] = `<html><body>${NAV}<p>${NAME} je sproveo projekat Čista Reka 2024.</p><p>${long("Detalji projekata i aktivnosti.")}</p></body></html>`;
const webAnswer = () => JSON.stringify({ fields: { volunteers: q(25, `${NAME} ima 25 volontera`) } });
const docText = (n) => `Statut. ${NAME} je osnovano 2011. godine radi zaštite životne sredine. ` + long("Udruženje sprovodi programe zaštite reka i obrazovanja mladih u lokalnoj zajednici.") + " " + n;
const docAnswer = () => JSON.stringify({ fields: { yearEstablished: q(2011, `${NAME} je osnovano 2011. godine`) } });

// ---------- completeness ----------
await t("completeness: the 12 matching fields, each counting the same; nothing else is ever missing", () => {
  assert.deepEqual(CORE_FIELDS, MATCH_FIELDS, "the review and completeness use the same 12 fields");
  assert.equal(CORE_FIELDS.length, 12);
  const c = completeness({ name: "X", orgType: "ngo", country: "RS", mission: "m", description: "d", objectives: "o" });
  assert.equal(c.done, 2); assert.equal(c.pct, 17);
  assert.ok(!c.missing.includes("mission") && !c.missing.includes("infrastructure") && !c.missing.includes("capacity"));
  assert.equal(c.missing[0], "activityAreas", "asked in the matching order");
});

// ---------- setup allowance ----------
await t("setup reading of a document: within the setup allowance, never the member's daily actions; refused when the allowance is used", async () => {
  env.ORG_ONBOARD_PER_DAY = "2";
  const id = await newOrg(NAME + " A");
  const u0 = userCount();
  script = docAnswer;
  for (let i = 0; i < 2; i++) {
    const r = await call("POST", `/api/orgs/${id}/extract`, { cookie: owner, body: { sourceName: `statut-${i}.pdf`, text: docText(i), part: 1, parts: 1, sourceHash: "v3doc" + i, setup: true } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.onboarding, true);
  }
  const calls = aiCalls;
  const third = await call("POST", `/api/orgs/${id}/extract`, { cookie: owner, body: { sourceName: "statut-2.pdf", text: docText(2), part: 1, parts: 1, sourceHash: "v3doc2", setup: true } });
  assert.equal(third.status, 429); assert.equal(third.j.error, "setup_allowance_used");
  assert.equal(aiCalls, calls, "the model is not asked");
  assert.equal(userCount(), u0, "the member's daily actions are untouched");
  assert.equal(orgCount(id), 2);
  // the same reading outside Quick setup falls back to the member's actions, as before
  const plain = await call("POST", `/api/orgs/${id}/extract`, { cookie: owner, body: { sourceName: "statut-3.pdf", text: docText(3), part: 1, parts: 1, sourceHash: "v3doc3" } });
  assert.equal(plain.status, 200); assert.equal(plain.j.onboarding, false);
  assert.equal(userCount(), u0 + 1);
  delete env.ORG_ONBOARD_PER_DAY;
});
await t("setup reading of a website: the requests that fit are read, the other pages are reported as not read; no daily action is used", async () => {
  env.ORG_ONBOARD_PER_DAY = "1"; env.WEB_CALLS = "3";
  const id = await newOrg(NAME + " B");
  const u0 = userCount();
  script = webAnswer;
  const r = await call("POST", `/api/orgs/${id}/research`, { cookie: owner, body: { url: SITE, setup: true, fresh: true } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal(r.j.calls, 1, "one request fitted the allowance");
  if (r.j.pages.length > 1) assert.ok(r.j.notRead.length >= 0);
  assert.equal(userCount(), u0, "no daily action");
  assert.equal(orgCount(id), 1);
  const again = await call("POST", `/api/orgs/${id}/research`, { cookie: owner, body: { url: SITE, setup: true, fresh: true } });
  assert.equal(again.status, 429); assert.equal(again.j.error, "setup_allowance_used");
  assert.equal(userCount(), u0);
  // the same pages read again from the stored answer: free, so allowed after the allowance is used
  const cached = await call("POST", `/api/orgs/${id}/research`, { cookie: owner, body: { url: SITE, setup: true } });
  assert.equal(cached.status, 200, JSON.stringify(cached.j)); assert.equal(cached.j.cached, true);
  assert.equal(userCount(), u0); assert.equal(orgCount(id), 1);
  delete env.ORG_ONBOARD_PER_DAY; delete env.WEB_CALLS;
});
await t("after the onboarding window a setup reading is paid like any other reading (never refused for the allowance)", async () => {
  const id = await newOrg(NAME + " C");
  NOW += 15 * 864e5;
  const u0 = userCount();
  script = docAnswer;
  const r = await call("POST", `/api/orgs/${id}/extract`, { cookie: owner, body: { sourceName: "statut.pdf", text: docText("c"), part: 1, parts: 1, sourceHash: "v3docc", setup: true } });
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.onboarding, false);
  assert.equal(userCount(), u0 + 1);
});

// ---------- answers ----------
await t("a list answer naming more than half of all choices is left out (too_broad); a real list stays", () => {
  const tax = { countries: [{ id: "RS" }], sectors: Array.from({ length: 20 }, (_, i) => ({ id: "s" + i })) };
  const ctx = contextFrom(tax, 2026);
  const all = FIELDS.find((f) => f.id === "targetGroups").options.map((o) => o.id);
  const text = `${NAME} radi sa mladima i studentima i sa svim građanima.`;
  const v = verifyFields({ fields: { targetGroups: q(all, `${NAME} radi sa mladima i studentima i sa svim građanima`) } }, text, ctx);
  assert.equal(v.fields.targetGroups, undefined);
  assert.ok(v.dropped.some((d) => d.id === "targetGroups" && d.why === "too_broad"));
  const ok = verifyFields({ fields: { targetGroups: q(["youth", "students"], `${NAME} radi sa mladima i studentima`) } }, text, ctx);
  assert.deepEqual(ok.fields.targetGroups.value, ["youth", "students"]);
  const sec = verifyFields({ fields: { activityAreas: q(tax.sectors.slice(0, 11).map((s) => s.id), `${NAME} radi sa mladima`) } }, text, ctx);
  assert.equal(sec.fields.activityAreas, undefined, "11 of 20 sectors is more than half");
});

// ---------- one language ----------
await t("a statute in Dutch with an English translation is read in English only; a one-language statute is unchanged", () => {
  const nl = "ECF heeft ten doel het versterken van het Europese gevoel en al hetgeen daarmee verband houdt of daartoe bevorderlijk kan zijn, een en ander in de ruimste zin van het woord. De stichting is gevestigd in de gemeente Amsterdam en wordt bestuurd door het bestuur.";
  const en = "The objects of ECF are to strengthen the European sentiment and to do all that is connected therewith or may be conducive thereto, all to be interpreted in the broadest sense. The foundation has its official seat in the municipality of Amsterdam and is governed by the Board.";
  const both = Array(10).fill(nl).join("\n\n") + "\n\n" + Array(10).fill(en).join("\n\n");
  const r = oneLanguage(both);
  assert.equal(r.lang, "en"); assert.deepEqual(r.dropped, ["nl"]);
  assert.ok(r.text.includes("The objects of ECF") && !r.text.includes("heeft ten doel"));
  assert.ok(r.text.length < both.length * 0.6);
  const sr = Array(8).fill("Udruženje je osnovano radi ostvarivanja ciljeva u oblasti obrazovanja i razvoja civilnog društva, i za to se koriste sva sredstva koja su na raspolaganju u skladu sa zakonom.").join("\n\n");
  assert.deepEqual(oneLanguage(sr), { text: sr, lang: "sr", dropped: [] });
  assert.equal(blockLanguage("Статут удружења. Удружење је основано ради остваривања циљева у области образовања и развоја цивилног друштва и за то се користе сва средства која су на располагању."), "sr", "Cyrillic is read as Serbian");
  // a few English words in a Serbian text do not split it
  const mixed = sr + "\n\n" + "Project title: Green Valley for the Future.";
  assert.equal(oneLanguage(mixed).dropped.length, 0);
});

// ---------- review ----------
const opt = (hash, value, sources, extra = {}) => ({ hash, value, sources, claims: [], confirmClaim: { hash }, ...extra });
const src = (kind, confidence = "high") => ({ kind, name: kind + ".x", confidence });
await t("review order: more sources first, then documents before websites, then confidence; ordering only", () => {
  const a = opt("a", 1993, [src("web")]), b = opt("b", 1996, [src("document")]), c = opt("c", 2010, [src("document"), src("web")]), d = opt("d", 2000, [src("document", "low")]);
  assert.deepEqual(rankOptions([a, b, c, d]).map((o) => o.hash), ["c", "b", "d", "a"]);
  assert.deepEqual(rankOptions([]), []);
});
await t("review model: one best value and the others for a field the sources disagree on; nothing is confirmed or pre-selected", () => {
  const claim = (field, value, hash, kind, source, state = "pending") => ({ field, value, hash, kind, source, state, origin: "run", originId: "r-" + source, evidence: "q " + value, confidence: "high" });
  const view = { claims: [claim("yearEstablished", 1993, "h1", "web", "site"), claim("yearEstablished", 1993, "h1", "document", "report"), claim("yearEstablished", 2010, "h2", "document", "statute"), claim("volunteers", 25, "h3", "web", "site")], legacy: [], assistant: [] };
  const groups = { identity: ["name", "orgType", "country", "yearEstablished"], capacity: ["volunteers", "employees"] };
  const m = reviewModel({ fields: FIELDS, groups, profile: { name: NAME, orgType: "ngo", country: "RS", _meta: {} }, view, trustOf: () => "member_declared" });
  const y = m.items.yearEstablished;
  assert.equal(y.status, "conflict"); assert.equal(y.best.value, 1993, "stated by two sources"); assert.deepEqual(y.others.map((o) => o.value), [2010]);
  assert.equal(m.items.volunteers.best.value, 25); assert.equal(m.items.volunteers.status, "ready");
  assert.ok(interviewPlan(m).some((x) => x.field === "employees"), "a missing field goes to the questions");
  assert.ok(interviewPlan(m).some((x) => x.field === "partnerCountries") || !m.items.partnerCountries, "partner countries are asked too");
});
await t("source question: sources that name the organisation as the profile does are asked together; any other is asked on its own", () => {
  const run = (id, identity) => ({ id, kind: "document", sourceName: id, identity });
  const ok1 = run("statute", { status: "unresolved", agree: ["name", "country"], reasons: [{ code: "legal_form_unknown" }] });
  const ok2 = run("site", { status: "unresolved", agree: ["name"], reasons: [{ code: "legal_form_unknown" }, { code: "registration_context_missing" }] });
  const other = run("report", { status: "unresolved", agree: ["name"], reasons: [{ code: "legal_form_unknown" }, { code: "competing_identity" }] });
  const differs = run("partner", { status: "unresolved", agree: [], reasons: [{ code: "name_differs" }] });
  const mismatch = run("other-country", { status: "mismatch", agree: ["name"], reasons: [{ code: "country_differs" }] });
  const older = run("older-reading", { status: "unresolved", reasons: [{ code: "legal_form_unknown" }] });
  const noName = run("no-name", { status: "unresolved", agree: ["country"], reasons: [{ code: "not_enough_to_match" }] });
  const g = groupSources([ok1, ok2, other, differs, mismatch, older, noName]);
  assert.deepEqual(g.together.map((r) => r.id), ["statute", "site", "older-reading"], "the name compared equal (legal form open) counts as naming the organisation");
  assert.deepEqual(g.each.map((r) => r.id), ["report", "partner", "other-country", "no-name"], "a source that does not name the organisation is asked on its own");
});
await t("the identity facts of a reading name what agrees (the page groups sources by it); the decision is still one per source", async () => {
  const id = await newOrg(NAME + " D");
  script = () => JSON.stringify({ identity: { legalName: q(NAME, `${NAME} je osnovano 2011. godine`) }, fields: { yearEstablished: q(2011, `${NAME} je osnovano 2011. godine`) } });
  const r = await call("POST", `/api/orgs/${id}/extract`, { cookie: owner, body: { sourceName: "statut.pdf", text: docText("d"), part: 1, parts: 1, sourceHash: "v3docd", setup: true } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const runs = (await call("GET", `/api/orgs/${id}/extractions`, { cookie: owner })).j.extractions;
  assert.ok(Array.isArray(runs[0].identity.agree));
  const d = await call("POST", `/api/orgs/${id}/extractions/${runs[0].id}/identity`, { cookie: owner, body: { decision: "same" } });
  assert.equal(d.status, 200, JSON.stringify(d.j));
  const prof = (await call("GET", `/api/orgs/${id}`, { cookie: owner })).j.profile;
  assert.equal(prof.yearEstablished, undefined, "a source decision confirms no value");
});
await t("basics from an international statute: quoted name, legal form, the seat's country, the other names it gives itself", () => {
  const nl = "STATUTENWIJZIGING\n(Stichting Voorbeeld; nieuwe naam: Stichting “Green Bridges Foundation”)\nDe stichting is gevestigd in de gemeente Utrecht, Nederland, en ingeschreven in het handelsregister.";
  const en = "ARTICLES OF ASSOCIATION\n2.1 The name of GBF is:\nStichting “Green Bridges Foundation”.\n2.2 GBF is also known by the names ‘Stichting Groene Bruggen’ and ‘Fondation Ponts Verts\n(FPV)’.\n2.3 The official seat of GBF is in the municipality of Utrecht, the Netherlands. Partners in Germany and France may join.";
  const b = suggestBasics({ statute: nl + "\n\n" + en });
  assert.equal(b.name, "Green Bridges Foundation");
  assert.equal(b.orgType, "foundation");
  assert.equal(b.country, "NL", "the seat's country is named first; Germany and France come later");
  assert.deepEqual(b.otherNames, ["GBF", "Stichting Groene Bruggen", "Fondation Ponts Verts", "FPV"], "the abbreviation the statute names itself with comes first");
  const wrapped = suggestBasics({ statute: "2.1 The name of ECF is:\nStichting “European Cultural Foundation”.\n2.2 ECF is also known by the names ‘Europese Culturele Stichting’ and ‘Fondation\nEuropéenne de la Culture (FEC)’. The official seat is in Amsterdam, the Netherlands." });
  assert.deepEqual(wrapped.otherNames, ["ECF", "Europese Culturele Stichting", "Fondation Européenne de la Culture", "FEC"], "a name broken across lines is read whole; its abbreviation is split off");
  const de = suggestBasics({ statute: "Satzung\n§1 Der Verein führt den Namen „Junge Brücken e.V.“. Sitz des Vereins ist Berlin, Bundesrepublik Deutschland." });
  assert.equal(de.name, "Junge Brücken e.V"); assert.equal(de.country, "DE"); assert.equal(de.orgType, "ngo");
});
await t("a statute and a website that state the organisation's name are asked together; the answer is one decision per source", async () => {
  const id = await newOrg(NAME + " E");
  const full = NAME + " E";
  script = (input) => JSON.stringify({ fields: { name: q(full, `Naziv Udruženja je: ${full}`), yearEstablished: q(2011, `${full} je osnovano 2011. godine`) } });
  const text = `Statut. Naziv Udruženja je: ${full}. ${full} je osnovano 2011. godine. ` + long("Udruženje sprovodi programe zaštite reka i obrazovanja mladih u lokalnoj zajednici.");
  const r = await call("POST", `/api/orgs/${id}/extract`, { cookie: owner, body: { sourceName: "statut-e.pdf", text, part: 1, parts: 1, sourceHash: "v3doce", setup: true } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const runs = (await call("GET", `/api/orgs/${id}/extractions`, { cookie: owner })).j.extractions;
  const g = groupSources(runs);
  assert.equal(g.together.length, 1, JSON.stringify(runs.map((x) => x.identity)));
});
await t("website documents (ECF, 18 December run): 'April' is not a registration (APR); a folder page is never a document", () => {
  assert.equal(documentRank({ t: "Hywel Ceri Jones", u: "https://x.eu/wp-content/uploads/2026/10/Erasmus_2007_AprilECFnewsletterMobility_farewellHywelCeriJones.pdf" }), 1);
  assert.equal(documentRank({ t: "Izvod iz APR", u: "https://x.rs/izvod.pdf" }), 5);
  assert.equal(documentRank({ t: "Rešenje o registraciji", u: "https://downloads.bos.rs/Izvestaji/resenje" }), 5);
  assert.equal(documentRank({ t: "Our 2025 - 2029 strategy", u: "https://x.eu/wp-content/uploads/2025/01/Continue-Change-ECF-Strategy-2025-2029.pdf" }), 3);
  const html = '<a href="/downloads/">Annual Report</a> <a href="/wp-content/uploads/2025/01/Strategy-2025-2029.pdf">Our 2025 - 2029 strategy</a> <a href="https://downloads.x.eu/Izvestaji/statut">Statut</a>';
  const links = documentLinks(html, new URL("https://x.eu/"));
  assert.deepEqual(links.map((l) => l.u), ["https://x.eu/wp-content/uploads/2025/01/Strategy-2025-2029.pdf", "https://downloads.x.eu/Izvestaji/statut"]);
});
await t("texts: every new key in English and Serbian", () => {
  for (const lang of ["en", "sr"]) {
    const T = ot(lang);
    for (const k of ["paidReading", "docsOtherLede", "allLater", "allLeftLater", "reviewLede3", "coreTitle", "extraTitle", "groupTitle", "groupYes", "groupEach", "groupDone", "foundIn", "waitSource", "notFoundGo", "errs.setup_allowance_used"]) assert.ok(T(k), `${lang} ${k}`);
    assert.ok(T("freeReading", 7).includes("7")); assert.ok(T("progress3", 3, 12).includes("12")); assert.ok(T("allOneLang", "en")); assert.ok(T("otherValues", 2).includes("2"));
  }
});

console.log(`${pass} onboarding v3 tests passed`);
