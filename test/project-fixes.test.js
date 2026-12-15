// node test/project-fixes.test.js  (Project Generator and ideation fixes after the Groq test of 30 Nov 2026; no network:
// D1 on node:sqlite, test doubles for the models)
import { GATE_POLICY } from "../src/org/policy.js";
import { CLIENT_VERSION } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleApi } from "../src/org/api.js";
import { datesIn, pastDates, todayLine } from "../src/org/dates.js";
import { fixPlaceNames, namedInstitution } from "../src/org/textfix.js";
import { checkSource, checkFields, memberBudget, sameQuestion, newQuestions, developMessages } from "../src/org/projects.js";
import { checkIdea, ideaMessages, _resetIdeasIndex } from "../src/org/ideas.js";
import { mockD1, mockAssets, sseStream } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
const NOW = Date.parse("2026-11-30T12:00:00Z");

// ---------- dates ----------
await t("dates: English and Serbian months with case endings, numeric dates, quarters, ranges, years alone", () => {
  const ym = (s) => datesIn(s).map((d) => [d.y, d.m]);
  assert.deepEqual(ym("Start in March 2026"), [[2026, 3]]);
  assert.deepEqual(ym("od marta 2026. do juna 2027."), [[2026, 3], [2027, 6]]);
  assert.deepEqual(ym("oktobra 2026, decembra 2026, novembru 2026, Sept 2026"), [[2026, 10], [2026, 12], [2026, 11], [2026, 9]]);
  assert.deepEqual(ym("rok 15.03.2026, kraj 2027-02"), [[2026, 3], [2027, 2]]);
  assert.deepEqual(ym("Q1 2027 i 2. kvartal 2026"), [[2027, 3], [2026, 6]]);
  assert.deepEqual(ym("12 meseci (mart‑avgust 2026.)"), [[2026, 3]], "a range counts from its first month");
  assert.deepEqual(ym("Do kraja 2025. godine"), [[2025, 12]], "a year alone is its last month");
  assert.deepEqual(ym("istorijske karte (1900‑2020)"), [], "a span of years is history, not a plan");
  assert.deepEqual(ym("Maybe 2026 and Marketing 2027"), [[2026, 12], [2027, 12]], "words that only start like a month are not months");
  assert.deepEqual(ym("24 months, 300 pupils, by month 12"), []);
});

await t("dates: only months before the current month are past; today's date for prompts", () => {
  assert.deepEqual(pastDates("Do kraja 2025. godine; do 2026.; Q4 2026; mart 2026; 31.12.2025; decembar 2026", NOW), ["mart 2026", "31.12.2025", "2025"]);
  assert.deepEqual(pastDates("Launch in November 2026, kickoff December 2026, by 2027", NOW), []);
  assert.deepEqual(pastDates("Founded in 2015; active since March 2019. Udruženje je osnovano 2012. godine, radimo još od 2018.", NOW), [], "the organisation's history is not a plan");
  assert.deepEqual(pastDates("Osnovani smo 2015. Projekat počinje u martu 2026.", NOW), ["martu 2026"], "a plan after a history sentence is still checked");
  assert.equal(todayLine(NOW), "30 November 2026 (2026-11-30)");
});

// ---------- text corrections ----------
await t("place names: the river Morava declined correctly; the village Moravci left alone", () => {
  assert.equal(fixPlaceNames("poboljšanju kvaliteta reke Moravci; reka Moravci; na reci Moravci; selo Moravci kod Ljiga"),
    "poboljšanju kvaliteta reke Morave; reka Morava; na reci Moravi; selo Moravci kod Ljiga");
});

await t("named institutions: specific names are found, partner types are not", () => {
  for (const x of ["univerzitet u Čačku – odeljenje za hidrologiju", "University of Novi Sad (research on AI models)", "National Institute of Public Health – data analytics",
    "European Soil Data Centre – data standards", "ministarstvo prosvete RS (integracija u kurikulum)", "Gradska biblioteka Čačak"]) assert.ok(namedInstitution(x), x);
  for (const x of ["Research institute, Serbia: AI model development", "Public water agency, Serbia: data sharing", "Javna biblioteka, RS: knjige", "akademska institucija, Srbija",
    "University environmental science department, Serbia: assist", "Osnovne škole, RS: prostor"]) assert.ok(!namedInstitution(x), x);
});

// ---------- provenance ----------
await t("provenance: text the AI wrote earlier stays AI even when the model calls it the member's", () => {
  const ctx = { userText: "Answer: We work with about 300 pupils a year.", profileText: "Organisation type: NGO", aiText: "Title: Inovativni edukativni paket za upravljanje vodnim resursima" };
  assert.equal(checkSource("Inovativni edukativni paket za upravljanje vodnim resursima", "user", ctx), "ai");
  assert.equal(checkSource("About 300 pupils a year", "user", ctx), "user");
  assert.equal(checkSource("Partner school agreed to host", "user", ctx), "confirm", "in no text at all: to confirm");
});

await t("checks after the model: past dates flagged (AI ones become assumptions), member's dates kept, unknown named institutions unverified", () => {
  const f = {
    objectives: [{ t: "Do kraja 2025. godine urediti tri vrta.", src: "ai" }, { t: "Od marta 2026. organizovati čitaonicu", src: "user" }, { t: "Do meseca 12 obučiti 30 nastavnika", src: "ai" }],
    partners: [{ t: "univerzitet u Čačku – hidrologija", src: "ai" }, { t: "Faculty of Agriculture, Novi Sad: data analysis", src: "confirm" }, { t: "Research institute, Serbia", src: "ai" }],
    impact: { t: "bolji kvalitet reke Moravci", src: "ai" },
  };
  checkFields(f, { now: NOW, userText: "We have a letter of support from the Faculty of Agriculture in Novi Sad.", profileText: "" });
  assert.deepEqual(f.objectives.map((x) => [x.src, x.flags || []]), [["confirm", ["past_date"]], ["user", ["past_date"]], ["ai", []]]);
  assert.equal(f.objectives[1].t, "Od marta 2026. organizovati čitaonicu", "the member's text is not replaced");
  assert.deepEqual(f.partners.map((x) => x.flags || []), [["unverified"], [], []], "the faculty the member named is not flagged; a partner type is not");
  assert.equal(f.impact.t, "bolji kvalitet reke Morave");
});

await t("budget: the member's amount is found in English and Serbian", () => {
  assert.equal(memberBudget("Planned budget is about 60,000 EUR."), "about 60,000 EUR");
  assert.equal(memberBudget("Budžet je oko 60.000 evra."), "oko 60.000 evra");
  assert.equal(memberBudget("EUR 45 000 in total"), "EUR 45 000");
  assert.equal(memberBudget("We test on 30 farms over two seasons."), null);
});

await t("questions: reworded repeats and questions an answer settled are dropped", () => {
  assert.ok(sameQuestion("Koje konkretne lokacije (škole) su predviđene za uređenje vrtova?", "Koje su konkretne škole koje su potvrdile učešće i koja je njihova lokacija?"));
  assert.ok(!sameQuestion("Koliko volontera planirate angažovati?", "Koji je plan za održavanje vrtova nakon završetka projekta?"));
  const en = newQuestions([{ q: "Do you anticipate any co‑funding or in‑kind contributions from the academic partner?" }, { q: "What is the total number of sensors you will need?" },
    { q: "Will any other organisations (e.g., NGOs, extension services) be involved in farmer training?" }],
  [{ q: "Do you have a formal data-sharing agreement with the Faculty of Agriculture?", answer: "The faculty's letter covers data analysis support only, not co-funding. We have no partner outside Serbia yet." }]);
  assert.deepEqual(en.map((q) => q.q), ["What is the total number of sensors you will need?", "Will any other organisations (e.g., NGOs, extension services) be involved in farmer training?"]);
  const sr = newQuestions([{ q: "Koje su konkretne škole koje su potvrdile učešće i koja je njihova lokacija?" }, { q: "Koliko učenika godišnje učestvuje?" }, { q: "Koji izvor finansiranja će se koristiti?" }, { q: "Koji izvor finansiranja koristite?" }],
    [{ q: "Koje konkretne lokacije (škole) su predviđene?", answer: "Dogovorili smo se usmeno sa direktorima dve škole; treća škola još nije potvrdila." }, { q: "Koliko učenika?", answer: "Godišnje radimo sa oko 300 učenika." }]);
  assert.deepEqual(sr.map((q) => q.q), ["Koji izvor finansiranja će se koristiti?"], "also a repeat among the new questions");
});

await t("prompts: today's date; timing in project months; answers revise the draft; a generated idea is not the member's text", () => {
  const m = developMessages({ profile: "Name: X", input: { title: "T", description: "Od marta 2026." }, questions: [{ q: "Which schools?", field: "partners", answer: "Two agreed orally." }], current: "title: [user] T", lang: "sr", now: NOW });
  assert.match(m[0].content, /Today is 30 November 2026 \(2026-11-30\)/);
  assert.match(m[0].content, /project months/); assert.match(m[0].content, /Never write a date or year that is already past/);
  assert.match(m[0].content, /7b\. Answers: every answer is the member's own statement/);
  assert.match(m[0].content, /reka Morava/);
  assert.match(m[1].content, /Question \(about partners\): Which schools\?\nAnswer: Two agreed orally\./);
  assert.match(m[1].content, /CURRENT DRAFT \(revise it with the answers/);
  const g = developMessages({ profile: "", input: { title: "AI title" }, questions: [], current: "", lang: "en", now: NOW, generated: true });
  assert.match(g[1].content, /AI-GENERATED IDEA THE PROJECT STARTED FROM \(written by AI, not by the member/);
  assert.ok(!/MEMBER'S SUBMISSION AND ANSWERS/.test(g[1].content));
  const i = ideaMessages({ profile: "p", blocks: ["### X"], lang: "en", ids: ["X"], now: NOW });
  assert.match(i[0].content, /Today is 30 November 2026/); assert.match(i[0].content, /name a specific institution only when the profile names it/);
});

await t("ideas: place names fixed, past dates listed (not replaced), named institutions not in the profile marked unverified", () => {
  const idea = checkIdea({ title: "Voda", concept: "Kvalitet reke Moravci", objectives: ["Do kraja 2025. godine pilotirati modul u 4 škole", "Do meseca 18 platforma"],
    potentialPartners: ["univerzitet u Čačku – hidrologija", "regionalna vodna kompanija", "Gradska biblioteka Čačak (knjige)"], workPlan: ["WP1 (M1-M6): analiza"] },
  { profileText: "Partnerships: Gradska biblioteka Čačak", now: NOW, lang: "sr" });
  assert.equal(idea.concept, "Kvalitet reke Morave");
  assert.equal(idea.objectives[0], "Do kraja 2025. godine pilotirati modul u 4 škole", "the text is not changed");
  assert.deepEqual(idea.checks.pastDates, [{ field: "objectives", date: "2025" }]);
  assert.deepEqual(idea.potentialPartners, ["univerzitet u Čačku – hidrologija (neproveren predlog)", "regionalna vodna kompanija", "Gradska biblioteka Čačak (knjige)"]);
  assert.equal(checkIdea(idea, { now: NOW, lang: "sr" }).potentialPartners[0], "univerzitet u Čačku – hidrologija (neproveren predlog)", "not marked twice");
});

// ---------- through the API ----------
let aiAnswer = "{}";
const aiSeen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_PROJECT_RUNS_PER_DAY: "20",
  AI: { run: async (model, input) => { aiSeen.push(input); return sseStream([{ response: typeof aiAnswer === "function" ? aiAnswer(input) : aiAnswer }, { response: "", usage: { prompt_tokens: 2500, completion_tokens: 600 } }]); } },
};
let fetchImpl = async () => new Response("", { status: 404 });
async function call(method, path, { body, cookie } = {}) {
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.77", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
  if (cookie) h.cookie = cookie;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, now: NOW, fetchImpl });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch { j = text; }
  return { status: r.status, j };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const token = a.j.devLink.split("#signin=")[1];
  const req = new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token }) });
  return (await handleApi({ request: req, env, now: NOW })).headers.get("set-cookie").split(";")[0];
}
const develop = (o, pid, lang) => call("POST", `/api/orgs/${o}/projects/${pid}/develop`, { cookie: maja, body: { lang } });
const base = (over = {}) => ({ fields: { title: { t: "Letnja čitaonica u selima", src: "user" }, problem: { t: "Deca u selima nemaju knjige leti", src: "ai" },
  objectives: [{ t: "Do meseca 6 otvoriti čitaonice u 6 sela", src: "ai" }], budget: [{ t: "Osoblje: koordinator", src: "ai" }], ...over }, questions: [] });

let maja, o;
await t("develop: a past date the member wrote is kept, flagged and asked about; AI past dates become assumptions", async () => {
  maja = await signIn("maja@example.org");
  o = (await call("POST", "/api/orgs", { cookie: maja, body: { name: "Zeleni Most" } })).j.id;
  await call("PUT", `/api/orgs/${o}/profile`, { cookie: maja, body: { profile: { name: "Zeleni Most", orgType: "ngo", country: "RS", city: "Čačak", description: "Ekološko obrazovanje dece u Čačku.", partnerships: "Gradska biblioteka Čačak" }, baseVersion: 1 } });
  const pid = (await call("POST", `/api/orgs/${o}/projects`, { cookie: maja, body: { lang: "sr", input: { title: "Letnja čitaonica u selima", description: "Od marta 2026. želimo letnju čitaonicu za decu u selima oko Čačka. Partner bi mogla da bude Gradska biblioteka Čačak, ali je još nismo pitali." } } })).j.project.id;
  aiAnswer = JSON.stringify(base({ duration: { t: "12 meseci (mart‑avgust 2026.)", src: "ai" }, activities: [{ t: "Od marta 2026. pokrenuti čitaonicu", src: "user" }, { t: "Do 31.08.2026 uključiti 300 dece", src: "ai" }],
    impact: { t: "Čistija reka Moravci", src: "ai" } }));
  const r = await develop(o, pid, "sr");
  assert.equal(r.status, 200, JSON.stringify(r.j));
  const f = r.j.project.fields;
  assert.deepEqual([f.duration.src, f.duration.flags], ["confirm", ["past_date"]]);
  assert.deepEqual(f.activities.map((x) => [x.src, x.flags]), [["user", ["past_date"]], ["confirm", ["past_date"]]]);
  assert.equal(f.activities[0].t, "Od marta 2026. pokrenuti čitaonicu");
  assert.equal(f.impact.t, "Čistija reka Morava");
  const q = r.j.project.questions[0];
  assert.equal(q.field, "duration"); assert.match(q.q, /„marta 2026“ je već prošlo \(danas je 30\. novembar 2026\.\)\. Kada projekat treba da počne\?/);
  assert.match(aiSeen[aiSeen.length - 1].messages[0].content, /Today is 30 November 2026/);
  // answered once: not asked again
  await call("PATCH", `/api/orgs/${o}/projects/${pid}`, { cookie: maja, body: { answers: { 0: "Od marta 2027." } } });
  const r2 = await develop(o, pid, "sr");
  assert.equal(r2.j.project.questions.filter((x) => /već prošlo/.test(x.q)).length, 1, "the answered date question is not repeated");
});

await t("second round: answers reach the model with their topic; repeats and settled questions are dropped; the member's budget stays", async () => {
  const pid = (await call("POST", `/api/orgs/${o}/projects`, { cookie: maja, body: { lang: "en", input: { title: "Sensor irrigation advice", description: "Test on 30 small farms. We have a letter of support from the Faculty of Agriculture in Novi Sad. Planned budget is about 60,000 EUR." } } })).j.project.id;
  aiAnswer = JSON.stringify({ ...base({ title: { t: "Sensor irrigation advice", src: "user" }, budget: [{ t: "Staff: developers", src: "ai" }, { t: "Equipment: sensors", src: "ai" }],
    partners: [{ t: "Faculty of Agriculture, Novi Sad: data analysis", src: "confirm" }] }), questions: [{ q: "Do you have a formal data-sharing agreement with the Faculty of Agriculture?", field: "partners" }, { q: "How many sensors per farm?", field: "budget" }] });
  let r = await develop(o, pid, "en");
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.deepEqual(r.j.project.fields.budget.map((x) => [x.src, x.t]), [["user", "Planned budget (from your submission): about 60,000 EUR. The lines below are cost categories without amounts."], ["ai", "Staff: developers"], ["ai", "Equipment: sensors"]]);
  await call("PATCH", `/api/orgs/${o}/projects/${pid}`, { cookie: maja, body: { answers: { 0: "The faculty's letter covers data analysis support only, not co-funding." } } });
  aiAnswer = JSON.stringify({ ...base({ title: { t: "Sensor irrigation advice", src: "user" }, partners: [{ t: "Faculty of Agriculture, Novi Sad: data analysis support only, no co-funding", src: "user" }] }),
    questions: [{ q: "Do you anticipate any co-funding or in-kind contributions from the academic partner?", field: "budget" }, { q: "Is there a formal data sharing agreement with the Faculty of Agriculture?", field: "partners" }, { q: "How many sensors per farm?", field: "budget" }] });
  r = await develop(o, pid, "en");
  const sent = aiSeen[aiSeen.length - 1].messages;
  assert.match(sent[1].content, /Question \(about partners\): Do you have a formal data-sharing agreement with the Faculty of Agriculture\?\nAnswer: The faculty's letter covers data analysis support only, not co-funding\./);
  assert.match(sent[0].content, /Revise every part of the draft an answer concerns/);
  assert.deepEqual(r.j.project.questions.map((x) => x.q), ["Do you have a formal data-sharing agreement with the Faculty of Agriculture?", "How many sensors per farm?"], "co-funding and the reworded agreement question are not asked again");
  assert.equal(r.j.project.fields.partners[0].src, "user", "the partner line from the answer is the member's");
  assert.equal(r.j.project.fields.budget[0].src, "user", "the member's budget line stays first");
});

await t("from a generated idea: title and concept stay AI text in the copy and after developing; flags carried", async () => {
  const uid = env.DB._db.prepare("SELECT id FROM users WHERE email = 'maja@example.org'").get().id;
  const idea = { callId: "CALL-Y", title: "Inovativni edukativni paket za vodu", concept: "Edukativni modul o vodnom ciklusu za škole u Čačku",
    objectives: ["Do kraja 2025. godine pilotirati modul u 4 škole", "Do meseca 18 platforma sa 200 korisnika"], potentialPartners: ["univerzitet u Čačku – odeljenje za hidrologiju", "regionalna vodna kompanija"], gp: GATE_POLICY };   // Remediation 12: an idea made by current code carries the gate stamp
  env.DB._db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at) VALUES ('bbbbbbbbbbbbbbbbbbbbbbbb', ?, 'b', 'CALL-Y', 1, 'suggested', ?, '{}', 'sr', 2, 'Call Y', ?, ?, ?)").run(o, JSON.stringify(idea), uid, NOW, NOW);
  let r = await call("POST", `/api/orgs/${o}/projects`, { cookie: maja, body: { from: "bbbbbbbbbbbbbbbbbbbbbbbb" } });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  const f0 = r.j.project.fields;
  assert.equal(f0.title.src, "ai");
  assert.deepEqual(f0.objectives.map((x) => [x.src, x.flags || []]), [["confirm", ["past_date"]], ["ai", []]]);
  assert.deepEqual(f0.partners.map((x) => x.flags || []), [["unverified"], []]);
  aiAnswer = JSON.stringify(base({ title: { t: "Inovativni edukativni paket za vodu", src: "user" }, problem: { t: "Edukativni modul o vodnom ciklusu za škole u Čačku", src: "user" } }));
  r = await develop(o, r.j.project.id, "sr");
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal(r.j.project.fields.title.src, "ai", "the model called the idea's title the member's: it stays AI");
  assert.equal(r.j.project.fields.problem.src, "ai");
  assert.match(aiSeen[aiSeen.length - 1].messages[1].content, /AI-GENERATED IDEA THE PROJECT STARTED FROM/);
});

// ---------- Generate Ideas under per-minute limits (Groq only, no Workers AI) ----------
await t("Generate Ideas: one request at a time; a busy call retried once; an unreadable answer goes to the next model; every call accounted for", async () => {
  _resetIdeasIndex();
  const idx = JSON.parse(readFileSync(new URL("../site/data/index.json", import.meta.url), "utf8"));
  const ci = Object.fromEntries(idx.countries.map((c, i) => [c, i]));
  const nowIso = new Date(NOW).toISOString().slice(0, 16);
  const [c1, c2, c3] = idx.calls.filter((c) => c.dl.some((d) => d.split("|")[0] > nowIso) && c.e[ci.RS] === "Y" && !c.sc).slice(0, 3);
  const saved = { AI: env.AI };
  delete env.AI;
  Object.assign(env, { GROQ_API_KEY: "test-key", GROQ_MODELS: "openai/gpt-oss-120b:1000000:60000,openai/gpt-oss-20b:1000000:60000", IDEAS_RETRY_WAIT_MS: "0" });
  const ideaFor = (id, extra = {}) => JSON.stringify({ ideas: [{ callId: id, title: "Idea " + id.slice(0, 12), concept: "Concept", objectives: ["Do kraja 2025. godine pilot", "By month 12 train 20 teachers"],
    potentialPartners: ["University of Novi Sad (research)", "public water agency, Serbia"], fit: { alignment: 4, priorities: 4, feasibility: 3, impact: 4, reasons: "r" }, ...extra }] });
  let inFlight = 0, maxInFlight = 0, c1Tries = 0;
  const log = [];
  fetchImpl = async (url, init) => {
    if (!String(url).includes("groq.com")) return new Response("", { status: 404 });
    const body = JSON.parse(init.body), sys = body.messages[0].content;
    const id = [c1, c2, c3].find((c) => sys.includes(c.id)).id;
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    log.push([id, body.model]);
    const ok = (text) => new Response(sseStream([{ choices: [{ delta: { content: text } }] }, { choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 1500 } } }]), { headers: { "content-type": "text/event-stream" } });
    const busy = () => new Response(JSON.stringify({ error: { message: "Rate limit reached for model on tokens per minute (TPM): Limit 8000" } }), { status: 429 });
    if (id === c1.id) return ++c1Tries <= 2 ? busy() : ok(ideaFor(id));          // both models busy once, then fine
    if (id === c2.id) return body.model === "openai/gpt-oss-120b" ? ok("{\"ideas\": [{\"callId\": ") : ok(ideaFor(id));   // cut answer, then the smaller model
    return ok("not json");                                                          // never usable
  };
  try {
    const sara = await signIn("sara@example.org");
    const og = (await call("POST", "/api/orgs", { cookie: sara, body: { name: "Voda Čačak" } })).j.id;
    await call("PUT", `/api/orgs/${og}/profile`, { cookie: sara, body: { profile: { name: "Voda Čačak", orgType: "ngo", country: "RS", description: "Ekološko obrazovanje i zaštita reka u Čačku." }, baseVersion: 1 } });
    const cands = [c1, c2, c3].map((c, i) => ({ id: c.id, score: 80 - i, status: "eligible", band: "strong" }));
    const r = await call("POST", `/api/orgs/${og}/ideas`, { cookie: sara, body: { candidates: cands, lang: "en" } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(maxInFlight, 1, "one model request at a time");
    assert.deepEqual(r.j.retried, [c1.id]);
    assert.equal(r.j.generated, 2); assert.equal(r.j.requested, 3); assert.equal(r.j.complete, false);
    assert.deepEqual(r.j.missing.map((x) => [x.callId, x.why]), [[c3.id, "ai_bad_answer"]]);
    assert.deepEqual(log.filter((x) => x[0] === c2.id).map((x) => x[1]), ["openai/gpt-oss-120b", "openai/gpt-oss-20b"], "the cut answer went to the next model");
    const stored = r.j.ideas.find((x) => x.callId === c2.id);
    assert.equal(stored.model, "openai/gpt-oss-20b");
    assert.deepEqual(stored.idea.checks.pastDates, [{ field: "objectives", date: "2025" }]);
    assert.deepEqual(stored.idea.potentialPartners, ["University of Novi Sad (research) (unverified suggestion)", "public water agency, Serbia"]);
    assert.ok(!log.some((x) => /workers/.test(x[1])), "no Workers AI");
  } finally {
    env.AI = saved.AI; delete env.GROQ_API_KEY; delete env.GROQ_MODELS; delete env.IDEAS_RETRY_WAIT_MS;
    fetchImpl = async () => new Response("", { status: 404 });
  }
});

console.log(`${pass} passed`);
