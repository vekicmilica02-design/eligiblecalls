// node test/erasmus-real-model.test.js  (no network, no model)
// Part 2 (end of the file): the second real-model run of 3 December 2026 (test/fixtures/erasmus-real-model-2026-12-03.json),
// after the fixes: Serbian word forms, one point once, partner countries and places.
// Regression tests for the faults found in the real-model CBHE evaluations of 2 December 2026
// (test/fixtures/erasmus-real-model-2026-12-02.json: the model answers of both runs, English and Serbian).
//   1. Quotes were shown as the model wrote them: non-breaking hyphens, an added full stop, a trailing "...".
//   2. When gpt-oss-120b reached Groq's per-minute limit, criteria 3 and 4 were scored by gpt-oss-20b, whose answers were
//      weaker (an empty headline, no fixes, broken Serbian) and harsher.
//   3. Serbian answers used Croatian forms ("Projekt", "Kriterij"); the rewrite request that should correct them was
//      refused by the per-minute limit and the text was stored uncorrected.
//   4. Points were repeated across weaknesses, missing, recommendations and fixes, and text in parts scored under
//      another criterion was reported as missing from the application.
import { CLIENT_VERSION, GATE_POLICY } from "../src/org/policy.js";   // Remediation 12: the page version header (IA-09)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { rubricFor } from "../site/org/rubric.js";
import { criterionMessages, scoreCriterion, composeEvaluation, verifiedEvidence, canonicalQuote, srEvalFix, srEvalFixAll } from "../src/org/evaluate.js";
import { samePoint, dedupePoints, absorb, examplesOf, partnerCountries, claimFix, ERASMUS_ASSOCIATED, countryStatus } from "../src/org/evalpoints.js";
import { complete } from "../src/org/ai.js";
import { mockD1, mockFetch, mockAssets, sseStream } from "./mocks.js";
import { handleApi } from "../src/org/api.js";
import { templateFor, unitsOf } from "../site/org/templates.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const REAL = read("./fixtures/erasmus-real-model-2026-12-02.json");
const FX = read("./fixtures/cbhe-application-2027.json");
const G27 = read("./fixtures/site/org/erasmus-2027.json"), CRIT = read("../site/org/criteria.json");
const CBHE2 = "ERASMUS-EDU-2027-CBHE-REGION-2";
const rb = rubricFor({ id: CBHE2, programme: "ERASMUS" }, CRIT, { 2027: G27 });
const APP = Object.entries(FX.sections).map(([k, v]) => `[${k}] ${v}`).join("\n\n");
let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log("ok  ", name); };

await t("the real runs: scores within the maxima, total = sum, below the threshold, eligibility not judged", () => {
  for (const [lang, run] of Object.entries(REAL.runs)) {
    assert.equal(run.criteria.length, 4);
    run.criteria.forEach((c, i) => { assert.ok(c.score >= 0 && c.score <= rb.criteria[i].max, `${lang} ${c.id}`); assert.equal(c.min, rb.criteria[i].min); });
    assert.equal(run.total, run.criteria.reduce((s, c) => s + c.score, 0));
    assert.equal(run.passed, false); assert.equal(run.standing, "below");
    assert.doesNotMatch(JSON.stringify(run.criteria), /not eligible|ineligible|is eligible/i);
  }
});

await t("the real runs show the fault: criteria 3 and 4 were scored by gpt-oss-20b after a per-minute limit on gpt-oss-120b", () => {
  for (const run of Object.values(REAL.runs)) {
    assert.deepEqual(run.criteria.map((c) => c.model), ["openai/gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-20b", "openai/gpt-oss-20b"]);
    assert.ok(run.requests.filter((r) => r.status === 429 && r.model === "openai/gpt-oss-120b").length >= 2);
  }
  assert.equal(REAL.runs.en.criteria[3].headline, "", "the weaker model left the headline empty");
  assert.deepEqual(REAL.runs.en.criteria[3].fixes, [], "and gave no fixes");
});

await t("quotes are shown as the application has them (real quotes with a non-breaking hyphen, an added full stop, a trailing ...)", () => {
  const real = REAL.runs.en.criteria.flatMap((c) => c.evidence);
  const altered = real.filter((q) => !APP.includes(q.quote));
  assert.ok(altered.length >= 3, "the stored quotes differ from the application text");
  for (const q of real) {
    const c = canonicalQuote(q.quote, APP);
    assert.ok(c && APP.replace(/\s+/g, " ").includes(c), `canonical quote is in the application: ${q.quote}`);
    assert.doesNotMatch(c, /‑|\.\.\.$/);
  }
  assert.equal(canonicalQuote("Quality is checked by an internal quality board and an external expert.", APP), "Quality is checked by an internal quality board and an external expert");
  assert.equal(canonicalQuote("staff training follows from month 6...", APP), "staff training follows from month 6");
  assert.equal(canonicalQuote("a passage that is nowhere in the application text", APP), null);
  // through the evaluator: every quote kept is copied from the application
  const c3 = REAL.runs.en.criteria[2];
  const item = scoreCriterion(rb, rb.criteria[2], { ...c3, score: c3.score }, ["f2_1_3", "f2_2_1", "f2_2_2"], APP);
  assert.equal(item.evidence.length, 3);
  for (const q of item.evidence) assert.ok(APP.includes(q.quote), q.quote);
  assert.ok(!verifiedEvidence([{ part: "f3_3", quote: "The universities will finance the labs from their own budgets after the project." }], APP, ["f3_3"]).length, "an invented sentence is still dropped");
});

await t("scoring rules on the real answers: a criterion below its minimum fails even when evidenced; insufficient never passes", () => {
  const items = Object.fromEntries(REAL.runs.en.criteria.map((c, i) => [c.id, scoreCriterion(rb, rb.criteria[i], c, Object.keys(FX.sections), APP)]));
  assert.deepEqual(Object.values(items).map((x) => x.pass), [true, true, false, false]);
  const ev = composeEvaluation(rb, items);
  assert.equal(ev.total, 51); assert.equal(ev.passed, false); assert.equal(ev.standing, "below");
  const hi = { ...REAL.runs.en.criteria[3], score: 15, insufficient: true };
  assert.equal(scoreCriterion(rb, rb.criteria[3], hi, ["f3_1", "f3_2", "f3_3"], APP).pass, null, "above the minimum but insufficient: not met");
});

await t("a per-minute limit on the main model ends an Erasmus+ criterion request with ai_busy instead of a weaker model's answer", async () => {
  const tpm = "Rate limit reached for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Used 6200, Requested 2763. Please try again in 7.2s.";
  const go = async (opts, byModel) => {
    const log = [];
    const env = { DB: mockD1(), GROQ_API_KEY: "test" };
    // Remediation 12: complete() refuses an unknown agent (src/org/modelgate.js); "text" is an exempt agent, so this provider-order
    // test is unchanged in what it checks.
    const r = await complete({ env, userId: "u1", messages: [{ role: "user", content: "x" }], agent: "text", maxOut: 300, now: Date.parse("2026-12-02T01:00:00Z"), fetchImpl: mockFetch(log, { groqByModel: byModel }), prefer: "fast", ...opts })
      .then((x) => x.model, (e) => e.message);
    return [r, log.filter((x) => String(x.url).includes("groq")).map((x) => JSON.parse(x.init.body).model)];
  };
  const warn = console.warn; console.warn = () => {};
  try {
    assert.deepEqual(await go({ stopOnBusy: true }, { "openai/gpt-oss-120b": [429, tpm] }), ["ai_busy", ["openai/gpt-oss-120b"]]);
    assert.deepEqual(await go({}, { "openai/gpt-oss-120b": [429, tpm] }), ["openai/gpt-oss-20b", ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]], "default unchanged: falls back");
    assert.deepEqual(await go({ stopOnBusy: true }, { "openai/gpt-oss-120b": [429, "Rate limit reached on tokens per day (TPD): Limit 200000"] }), ["openai/gpt-oss-20b", ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]], "a daily limit still falls back");
    assert.deepEqual(await go({ stopOnBusy: true }, { "openai/gpt-oss-120b": [500, "x"] }), ["openai/gpt-oss-20b", ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]], "a server error still falls back");
  } finally { console.warn = warn; }
});

await t("Serbian evaluation text: Croatian forms of the real answers are corrected without a model request", () => {
  const sr = REAL.runs.sr.criteria;
  assert.match(sr[0].justification, /^Projekt /); assert.match(sr[2].justification, /^Kriterij /);
  assert.match(srEvalFix(sr[0].justification), /^Projekat /);
  assert.match(srEvalFix(sr[2].justification), /^Kriterijum je /);
  assert.equal(srEvalFix("kriterija, kriteriju, kriterijem, kriteriji, kriterijima; kriterijum, kriterijuma"), "kriterijuma, kriterijumu, kriterijumom, kriterijumi, kriterijumima; kriterijum, kriterijuma");
  assert.equal(srEvalFix("Projekt projekta projektu"), "Projekat projekta projektu");
});

await t("Erasmus+ prompt: each point once, other parts named, Serbian scale words; Horizon Europe prompts unchanged", () => {
  const call = { id: CBHE2, title: "CBHE", programme: "ERASMUS" };
  const m = (lang, others) => criterionMessages({ rubric: rb, c: rb.criteria[2], call, profile: "P", plan: "WP1 (lead P1)", parts: "[f2_2_1] text", lang, strand: "2", others });
  const [s, u] = m("sr", "Needs analysis and specific objectives; Work package description (5)");
  assert.match(s.content, /Say each point once/);
  assert.match(s.content, /never call something absent from the application when one of them may hold it/);
  assert.match(s.content, /zadovoljavajuće \(fair\)/);
  assert.match(u.content, /OTHER PARTS \(not shown\): Needs analysis and specific objectives; Work package description \(5\)/);
  assert.doesNotMatch(m("en", "")[1].content, /OTHER PARTS/);
  assert.doesNotMatch(m("en", "x")[0].content, /zadovoljavajuće/);
  // Horizon Europe: the same text as before the change (sha256 of the messages, taken on PR #58 head)
  const he = { key: "HE-RIA", criteria: [{ id: "c1", name: "Excellence", max: 5, min: 3, aspects: ["Clarity of objectives"] }], total: { threshold: 10, max: 15 }, sourceTitle: "HE WP General Annexes", notes: ["Threshold 10"] };
  const hcall = { id: "HORIZON-CL4-2027-01-01", title: "Test", programme: "HORIZON" };
  const h = (lang) => createHash("sha256").update(JSON.stringify(criterionMessages({ rubric: he, c: he.criteria[0], call: hcall, profile: "P", plan: "PL", parts: "[s11] text", lang, others: "[s21] Impact" }))).digest("hex").slice(0, 16);
  assert.equal(h("en"), "ee5a638d5c7fe6b2"); assert.equal(h("sr"), "e3fb24033b321bf4");
});

await t("through the API: an Erasmus+ criterion waits for the main model (503 ai_busy), fallback: true accepts the weaker one; Serbian text is corrected without a rewrite request", async () => {
  const log = [];
  let busy = true;
  const answer = (c) => ({ score: c.score, justification: c.justification, evidence: c.evidence, strengths: c.strengths, weaknesses: c.weaknesses, missing: c.missing, assumptions: c.assumptions,
    insufficient: false, recommendations: c.recommendations, headline: c.headline || "Kriterij je delimično ispunjen.", fixes: c.fixes });
  const fetchImpl = async (url, init) => {
    log.push(JSON.parse(init.body).model || "?");
    const body = JSON.parse(init.body), sys = body.messages[0].content;
    if (/You translate/.test(sys)) return new Response(sseStream([{ choices: [{ delta: { content: "{}" } }] }]), { headers: { "content-type": "text/event-stream" } });
    if (body.model === "openai/gpt-oss-120b" && busy && /CRITERION: Quality of the partnership/.test(sys)) return new Response(JSON.stringify({ error: { message: "Rate limit reached for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000. Please try again in 7.2s." } }), { status: 429 });
    const i = rb.criteria.findIndex((c) => sys.includes(`CRITERION: ${c.name} `));
    return new Response(sseStream([{ choices: [{ delta: { content: JSON.stringify(answer(REAL.runs.sr.criteria[i])) } }] }, { choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 2800, completion_tokens: 700 } } }]), { headers: { "content-type": "text/event-stream" } });
  };
  const env = { DB: mockD1(), ASSETS: mockAssets(), DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: "http://localhost", ADMIN_EMAILS: "admin@example.test", GROQ_API_KEY: "test" };
  const cookies = {};
  const call = async (method, p, { who, body } = {}) => {
    const headers = { "content-type": "application/json", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION, origin: "http://localhost", ...(who && cookies[who] ? { cookie: cookies[who] } : {}) };
    const r = await handleApi({ request: new Request("http://localhost/api" + p, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, now: Date.parse("2026-12-02T01:00:00Z"), fetchImpl });
    const sc = r.headers.get("set-cookie"); if (sc && who) cookies[who] = sc.split(";")[0];
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };
  for (const [who, email] of [["u", "tester@example.test"], ["a", "admin@example.test"]]) {
    const link = (await call("POST", "/auth/request", { body: { email, accept: true } })).j.devLink;
    await call("POST", "/auth/verify", { who, body: { token: link.split("#signin=")[1] } });
  }
  const oid = (await call("POST", "/orgs", { who: "u", body: { name: "Test University (fictional)" } })).j.id;
  const pv = (await call("PUT", `/orgs/${oid}/profile`, { who: "u", body: { baseVersion: 1, profile: { name: "Test University (fictional)", orgType: "university", country: "RS", city: "Novi Sad", description: "Fictional university for tests.", activityAreas: ["education"], targetGroups: ["students"] } } })).j.version;
  const uid = (await call("GET", "/admin/access", { who: "a" })).j.users.find((x) => x.email === "tester@example.test").id;
  await call("POST", `/admin/users/${uid}/access`, { who: "a", body: { action: "grant" } });
  const tpl = templateFor(CBHE2, CRIT, read("../site/org/forms.json"), rb), units = unitsOf(tpl, FX.plan, "en");
  // Remediation 12: a draft made by current code carries the gate stamp (gp)
  const draft = { rubric: rb, v: 2, gp: GATE_POLICY, template: tpl.key, tpl, lang: "sr", facts: { lang: "en", partners: [], trl: {}, durationMonths: 36 }, participants: FX.participants, plan: FX.plan,
    sections: Object.fromEntries(units.map((u) => [u.key, { title: u.title, text: FX.sections[u.key] || "" }])), runs: units.length, allowance: units.length * 2 + 4, at: 1, title: FX.title,
    call: { id: CBHE2, title: "Capacity building in the field of higher education - Neighbourhood East", programme: "ERASMUS", deadline: "2027-02-09" } };
  env.DB._db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at, proposal) VALUES ('i1', ?, 'b', ?, 1, 'saved', '{}', '{}', 'sr', ?, 'CBHE', ?, 1, 1, ?)")
    .run(oid, CBHE2, pv, uid, JSON.stringify(draft));
  const ev = (c, extra = {}) => call("POST", `/orgs/${oid}/ideas/i1/evaluate`, { who: "u", body: { lang: "sr", run: "r1", criterion: c, ...extra } });
  const warn = console.warn; console.warn = () => {};
  try {
    { const r1 = await ev("c1"); assert.equal(r1.status, 200, JSON.stringify(r1.j)); } assert.equal((await ev("c2")).status, 200);
    const b = await ev("c3");
    assert.deepEqual([b.status, b.j.error], [503, "ai_busy"]);
    assert.ok(!log.includes("openai/gpt-oss-20b"), "the weaker model was not asked");
    const f = await ev("c3", { fallback: true });
    assert.equal(f.status, 200); assert.equal(f.j.part.model, "openai/gpt-oss-20b", "after the waits the page may accept the weaker model");
    busy = false;
    const last = await ev("c4");
    assert.equal(last.status, 200); assert.ok(last.j.done);
    const e = last.j.evaluation;
    assert.deepEqual(e.criteria.map((c) => c.model), ["openai/gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
    const text = JSON.stringify(e.criteria.map((c) => [c.justification, c.headline, c.fixes]));
    assert.doesNotMatch(text, /\bProjekt\b|\bKriterij\b/); assert.match(text, /Projekat/);
    assert.equal(log.length, 6, "no rewrite request after the criteria: " + log.join(", "));
    for (const c of e.criteria) for (const q of c.evidence) assert.ok(APP.includes(q.quote), q.quote);
  } finally { console.warn = warn; }
});

// ---------- 3 December 2026: the second real-model run, after the fixes ----------
const REAL3 = read("./fixtures/erasmus-real-model-2026-12-03.json");
const APP_TEXT = Object.values(FX.sections).join("\n");
// The server's steps after the model (src/org/evaluate.js evaluateIdea: scoreCriterion per criterion, composeEvaluation,
// then claimFix and, in Serbian, srEvalFixAll), on the saved answers.
const after = (lang) => {
  const run = REAL3.runs[lang];
  const items = Object.fromEntries(rb.criteria.map((c, i) => [c.id, scoreCriterion(rb, c, run.answers[i], run.criteria[i].units, APP)]));
  let ev = claimFix(composeEvaluation(rb, items), { appText: APP_TEXT, participants: FX.participants, year: 2027, lang });
  return lang === "sr" ? srEvalFixAll(ev) : ev;
};
const allText = (ev) => ev.criteria.flatMap((c) => [c.justification, c.headline, ...c.strengths, ...c.weaknesses, ...c.missing, ...c.assumptions, ...c.recommendations, ...c.fixes.map((f) => f.change)]).concat(ev.summary, ev.priorityActions);

await t("3 Dec runs: every criterion scored by gpt-oss-120b; each per-minute refusal waited for and asked again", () => {
  for (const [lang, run] of Object.entries(REAL3.runs)) {
    assert.deepEqual(run.criteria.map((c) => c.model), Array(4).fill("openai/gpt-oss-120b"), lang);
    assert.deepEqual(run.steps.map((s) => [s.status, s.model]), Array(4).fill([200, "openai/gpt-oss-120b"]), lang);
    assert.deepEqual(run.steps.map((s) => s.waits), [0, 0, 1, 1], lang);
    assert.ok(run.requests.every((r) => r.model === "openai/gpt-oss-120b"), "no other model was asked");
    assert.deepEqual(run.requests.map((r) => r.status), [200, 200, 429, 200, 429, 200]);
    assert.equal(run.answers.length, 4);
  }
});

await t("3 Dec runs after the new steps: scores, minima, totals, verdicts and verbatim quotes are those of the stored run", () => {
  for (const lang of ["en", "sr"]) {
    const run = REAL3.runs[lang], ev = after(lang);
    assert.deepEqual(ev.criteria.map((c) => [c.score, c.min, c.max, c.pass, c.insufficient]), run.criteria.map((c) => [c.score, c.min, c.max, c.pass, c.insufficient]), lang);
    assert.deepEqual([ev.total, ev.threshold, ev.passesTotal, ev.passesCriteria, ev.passed, ev.standing], [run.total, 60, run.passesTotal, run.passesCriteria, run.passed, run.standing], lang);
    assert.deepEqual(ev.criteria.map((c) => c.evidence), run.criteria.map((c) => c.evidence), lang + ": the same quotes");
    for (const c of ev.criteria) for (const q of c.evidence) assert.ok(APP.includes(q.quote), q.quote);
  }
  assert.deepEqual([after("en").total, after("sr").total], [60, 56]);
});

await t("Serbian corrections on the 3 Dec answers: the exact faulty forms, corrected with the same case and meaning", () => {
  const sr = REAL3.runs.sr.answers;
  const cases = [
    [sr[2].fixes[3].change, "vanjski savetnik", "spoljni savetnik"],
    [sr[3].fixes[1].change, "diseminacijski plan", "diseminacioni plan"],
    [sr[3].weaknesses[1], "kanali/diseminacijski alati", "kanali/diseminacioni alati"],
    [sr[1].fixes[2].change, "monitorинг", "monitoring"],
    [sr[3].fixes[0].change, "druge univerziteti i poslodavci", "drugi univerziteti i poslodavci"],
    [sr[3].strengths[0], "obučnog osoblja", "obučenog osoblja"],
    [sr[2].fixes[1].change, "prioritet regije", "prioritet regiona"],
  ];
  for (const [text, bad, good] of cases) {
    assert.ok(text.includes(bad), "the real answer has: " + bad);
    const fixed = srEvalFix(text);
    assert.ok(fixed.includes(good) && !fixed.includes(bad), fixed);
    assert.equal(fixed.replace(good, "@"), text.replace(bad, "@"), "nothing else in the sentence changes");
  }
  const ev = after("sr"), text = allText(ev).join("\n");
  assert.doesNotMatch(text, /[A-Za-zčćšžđ][Ѐ-ӿ]|[Ѐ-ӿ][A-Za-zčćšžđ]/, "no word mixes Cyrillic and Latin letters");
  assert.doesNotMatch(text, /\bvanjsk|acijsk|\bdruge univerziteti\b|\bobučn|\bProjekt\b|\b[Kk]riterij\b/u);
  assert.match(text, /spoljni savetnik/); assert.match(text, /diseminacioni/); assert.match(text, /monitoring/);
});

await t("Serbian corrections leave valid Serbian, Cyrillic text and English as they are", () => {
  for (const ok of ["Ove godine univerziteti rade.", "Sve univerzitete pozivamo; druge univerzitete takođe.", "Regije Srbije su različite, a regija Šumadije je mala.",
    "obuka, obučavanje i obučen tim", "komunikacioni i organizacioni plan", "policijski i specijalni programi", "Ovo je ćirilica: регион и мониторинг остају.",
    "spoljni partneri", "region, regiona, regionalni", "Projekat je dobar, kriterijum je ispunjen."]) assert.equal(srEvalFix(ok), ok, ok);
  assert.equal(srEvalFix("u regiji, za regiju, regijom, regijama, regijski centar, iz regije, Vanjskog partnera"), "u regionu, za region, regionom, regionima, regionalni centar, iz regiona, Spoljnog partnera");
  // English: none of the Serbian rules runs (srEvalFixAll is applied in Serbian only). Every English text is the one the
  // server stored on 3 Dec, word for word; repeated items are gone, and their examples are added in brackets.
  const en = after("en"), noEx = (x) => x.replace(/\s*\((?:e\.g\.,|npr\.)[^)]*\)/g, "");
  const stored = new Set(REAL3.runs.en.criteria.flatMap((a) => [a.justification, a.headline, ...a.strengths, ...a.weaknesses, ...a.missing, ...a.assumptions, ...a.recommendations, ...a.fixes.map((f) => f.change)]).map(noEx));
  for (const c of en.criteria) for (const x of [c.justification, c.headline, ...c.strengths, ...c.weaknesses, ...c.missing, ...c.assumptions, ...c.recommendations, ...c.fixes.map((f) => f.change)]) assert.ok(stored.has(noEx(x)), "English text kept word for word: " + x);
});

await t("one point once: EN Relevance of 3 Dec names EU values once as a weakness, and as a change only once per part, instead of in every list", () => {
  const eu = /\bEU values\b|human dignity|rule of law|non.discrimination/i;
  const a = REAL3.runs.en.answers[0];
  const before = { weaknesses: a.weaknesses.filter((x) => eu.test(x)).length, missing: a.missing.filter((x) => eu.test(x)).length, recommendations: a.recommendations.filter((x) => eu.test(x)).length, fixes: a.fixes.filter((f) => eu.test(f.change)).length };
  assert.deepEqual(before, { weaknesses: 1, missing: 1, recommendations: 1, fixes: 2 }, "the real answer: five times");
  const c = after("en").criteria[0];
  const now = { weaknesses: c.weaknesses.filter((x) => eu.test(x)).length, missing: c.missing.filter((x) => eu.test(x)).length, recommendations: c.recommendations.filter((x) => eu.test(x)).length, fixes: c.fixes.filter((f) => eu.test(f.change)).length };
  assert.deepEqual(now, { weaknesses: 1, missing: 0, recommendations: 0, fixes: 2 });
  assert.deepEqual(c.fixes.filter((f) => eu.test(f.change)).map((f) => f.part), ["f1_1", "f1_3"], "a change in another part is another action: kept (f1_3 asks for inclusive training modules)");
  // the same for Global Gateway and participants with fewer opportunities
  for (const re of [/Global Gateway/i, /fewer opportunities|disadvantaged/i]) {
    assert.equal([...c.recommendations, ...c.fixes.map((f) => f.change)].filter((x) => re.test(x)).length, 1, String(re) + ": one action");
    assert.equal([...c.weaknesses, ...c.missing].filter((x) => re.test(x)).length, 1, String(re) + ": one weakness");
  }
  // the Serbian run's Relevance: EU values once among the changes and recommendations
  const s = after("sr").criteria[0];
  assert.equal([...s.recommendations, ...s.fixes.map((f) => f.change)].filter((x) => /EU vrednost/.test(x)).length, 1);
});

await t("merged, not lost: the examples of a repeated item go into the item that stays (EN Relevance, fewer opportunities)", () => {
  const a = REAL3.runs.en.answers[0];
  assert.match(a.fixes[3].change, /\(e\.g\., targeted recruitment, financial support\)/, "the second f1_2 change of the real answer");
  assert.match(a.recommendations[1], /\(e\.g\., scholarships, outreach\)/);
  const c = after("en").criteria[0], f12 = c.fixes.filter((f) => f.part === "f1_2");
  assert.equal(f12.length, 1, "one change for part f1_2 on fewer opportunities, not two");
  assert.equal(f12[0].change, "Add details on how the needs analysis identified barriers for disadvantaged staff or students and how the project will address them (e.g., targeted recruitment, financial support, scholarships, outreach).");
  // the examples of a "missing" item merged into its weakness are kept too
  const d = after("en").criteria[1];
  assert.ok(d.weaknesses.includes("Environmental sustainability measures are not described (e.g., green travel, low‑carbon digital tools)"));
  const s = after("sr").criteria[0];
  assert.ok(s.weaknesses.includes("Nema informacija o uključivanju grupa sa manje mogućnosti (npr. studenata iz ruralnih ili marginalizovanih zajednica)."), "one example in Serbian, kept whole");
  // an example the kept item already gives is not added again ("zeleno putovanje" in "zeleni put")
  assert.ok(after("sr").criteria[1].weaknesses.includes(srEvalFix(REAL3.runs.sr.answers[1].weaknesses[2])));
  assert.equal(absorb("Add a green travel policy.", "Describe green practices (e.g., green travel)."), "Add a green travel policy.");
  assert.equal(absorb("Add measures (e.g., grants).", "Add measures (e.g., grants, mentoring)."), "Add measures (e.g., grants, mentoring).");
  assert.deepEqual(examplesOf("Add measures (e.g., targeted recruitment, financial support) and links such as the Green Deal."), ["targeted recruitment", "financial support", "the Green Deal"]);
});

await t("kept apart: a table of tasks per partner is not the roles of coordinators and trainers (SR Partnership)", () => {
  const a = REAL3.runs.sr.answers[2];
  const table = "Dodati tabelu sa zadacima i odgovornostima po partneru i radnom paketu.";
  assert.equal(a.recommendations[0], table); assert.match(a.fixes[0].change, /uloge i odgovornosti svakog koordinatora i trenera po radnom paketu/);
  const c = after("sr").criteria[2];
  assert.ok(c.recommendations.includes(table), "the recommendation stays");
  assert.ok(c.fixes.some((f) => f.part === "f2_1_3" && /koordinatora i trenera/.test(f.change)), "and so does the change on the staff");
  assert.equal(samePoint(table, a.fixes[0].change), false);
  // the same point about partners is still merged: EN Partnership, table per partner and responsibilities matrix
  const e = after("en").criteria[2];
  assert.equal(e.recommendations.length, 0);
  assert.equal(samePoint("Provide a table linking each partner to specific tasks and deliverables.", "Add a detailed responsibilities matrix linking each work package to the lead and supporting partners, showing who does what and why."), true);
});

await t("changes in different parts: merged only when they are near copies; in the same part when they make the same point", () => {
  const d = (fixes) => dedupePoints({ fixes, recommendations: [], weaknesses: [], missing: [] }).fixes;
  const eu1 = "Insert a sentence stating that the project promotes EU values such as equality and non-discrimination.";
  assert.equal(d([{ part: "f1_1", change: eu1 }, { part: "f1_3", change: "Explicitly mention respect for human dignity and the rule of law through inclusive training modules." }]).length, 2);
  assert.equal(d([{ part: "f1_1", change: eu1 }, { part: "f1_1", change: "Explicitly mention respect for human dignity and the rule of law (e.g., in the training modules)." }]).length, 1);
  assert.equal(d([{ part: "f1_1", change: eu1 }, { part: "f1_1", change: "Explicitly mention respect for human dignity and the rule of law (e.g., in the training modules)." }])[0].change, "Insert a sentence stating that the project promotes EU values such as equality and non-discrimination (e.g., in the training modules).");
  assert.equal(d([{ part: "f3_1", change: "Add impact indicators with baselines and targets for each target group." }, { part: "f3_2", change: "Add impact indicators with baselines and targets for every target group." }]).length, 1);
});

await t("one point once: different recommendations and changes stay; at most two recommendations; criteria are not compared with each other", () => {
  const en = after("en"), sr = after("sr");
  assert.deepEqual(en.criteria[3].recommendations, REAL3.runs.en.criteria[3].recommendations, "EN Sustainability: both recommendations are new points and stay");
  assert.deepEqual(sr.criteria[3].recommendations, [srEvalFix(REAL3.runs.sr.criteria[3].recommendations[0])], "SR Sustainability: the indicators stay, the exploitation plan is a change in f3_1 already");
  // changes that share a word with another change but make another point
  const a2 = REAL3.runs.en.criteria[1].fixes.map((f) => f.change), c2 = en.criteria[1].fixes.map((f) => f.change);
  assert.deepEqual(c2, a2, "EN Design: six different changes, all kept (the lump sum and the 'mitigation budgets' of the risk plan are different points)");
  assert.ok(en.criteria[2].fixes.some((f) => /role of the Imereti Chamber/.test(f.change)), "the chamber's role is not the partners' responsibilities matrix");
  assert.equal(samePoint("Insert the confirmed lump-sum amount and a breakdown of costs per work package.", "Add a contingency plan with quantitative risk thresholds and mitigation budgets."), false);
  assert.equal(samePoint("Add a brief paragraph linking the project to the Global Gateway and EU values.", "Insert a sentence stating that the project supports the EU Global Gateway strategy and promotes EU values such as equality and non-discrimination."), true);
  assert.equal(samePoint("Describe the communication tools and frequency.", "Outline a formal conflict-resolution procedure."), false);
  // the same text in two criteria is kept in both
  const item = (rec, fix) => dedupePoints({ recommendations: [rec], fixes: [{ part: "f1_1", change: fix }], weaknesses: [], missing: [] });
  assert.deepEqual(item("Provide a Gantt chart of the work plan.", "Add a responsibilities matrix per partner.").recommendations, ["Provide a Gantt chart of the work plan."]);
  const twoCrit = composeEvaluation(rb, Object.fromEntries(rb.criteria.map((c, i) => [c.id, scoreCriterion(rb, c, { ...REAL3.runs.en.answers[i], recommendations: i === 3 ? [REAL3.runs.en.answers[0].fixes[0].change] : REAL3.runs.en.answers[i].recommendations }, REAL3.runs.en.criteria[i].units, APP)])));
  assert.deepEqual(twoCrit.criteria[3].recommendations, [REAL3.runs.en.answers[0].fixes[0].change], "a recommendation equal to a change of another criterion stays");
  const many = dedupePoints({ recommendations: ["Add a Gantt chart of the work plan.", "Name the internship hosts in each country.", "Publish the curricula as open educational resources."], fixes: [], weaknesses: [], missing: [] });
  assert.equal(many.recommendations.length, 2);
  // priority actions still name four actions: the changes follow the recommendations
  assert.equal(en.priorityActions.length, 4); assert.equal(sr.priorityActions.length, 4);
});

await t("partner countries: each partner's status in Erasmus+ 2027, from the guide's own list of associated countries", () => {
  assert.equal(partnerCountries(FX.participants, 2027), "Austria: EU Member State; Serbia: associated third country, not an EU Member State; Georgia, Armenia, Moldova: non-associated third country");
  assert.equal(countryStatus("United Kingdom", 2027), "associated"); assert.equal(countryStatus("United Kingdom", 2026), "third");
  assert.equal(countryStatus("Republic of Türkiye", 2027), "associated"); assert.equal(countryStatus("Atlantis", 2027), "unknown");
  // the 2027 list is the guide's (Part A, "Third countries associated to the Programme")
  const guide = readFileSync(new URL("./fixtures/erasmus-guide-2027/part-a_eligible-countries.txt", import.meta.url), "utf8").split("\n");
  const from = guide.findIndex((l) => /^Third countries associated to the Programme/.test(l)), to = guide.findIndex((l, i) => i > from && /^Third countries not associated/.test(l));
  const listed = guide.slice(from + 1, to).map((l) => l.trim()).filter((l) => /\p{L}/u.test(l)); // footnote numbers left out
  assert.deepEqual(listed.map((n) => countryStatus(n, 2027)), listed.map(() => "associated"), listed.join(", "));
  assert.equal(listed.length, ERASMUS_ASSOCIATED[2027].length);
});

await t("prompt: partner countries with their status, no 'EU' for an associated country, places in the application's words; Horizon Europe unchanged", () => {
  const call = { id: CBHE2, title: "CBHE", programme: "ERASMUS" };
  const countries = partnerCountries(FX.participants, 2027);
  for (const lang of ["en", "sr"]) {
    const [s, u] = criterionMessages({ rubric: rb, c: rb.criteria[0], call, profile: "P", plan: "PL", parts: "[f1_1] text", lang, strand: "2", others: "x", countries });
    assert.match(s.content, /an associated country \(such as Serbia\) is not an EU Member State, so never call its organisations EU or "from the EU"\./);
    assert.match(s.content, /Describe places and institutions only in the application's words: outside a capital city does not mean rural, remote or disadvantaged\./);
    assert.match(u.content, /PARTNER COUNTRIES \(status in Erasmus\+, Programme Guide 2027\): Austria: EU Member State; Serbia: associated third country, not an EU Member State; Georgia, Armenia, Moldova: non-associated third country/);
  }
  // The Horizon Europe hash test above is unchanged (ee5a638d5c7fe6b2 / e3fb24033b321bf4): the new lines are Erasmus+ only.
});

await t("claims the application does not make: the 3 Dec Serbian answers called the target universities rural and the Serbian partner an EU university", () => {
  const raw = REAL3.runs.sr.answers;
  assert.match(raw[2].strengths[0], /ruralnim univerzitetima/); assert.match(raw[2].justification, /ruralne univerzitete/); assert.match(raw[2].fixes[1].change, /naglasak na ruralnost/);
  assert.match(raw[0].strengths[2], /univerzitetima iz EU\./); assert.match(raw[0].assumptions[0], /partneri iz EU /);
  assert.doesNotMatch(APP_TEXT, /rural/i, "the application never says rural"); assert.match(APP_TEXT, /outside the capital cities/);
  const ev = after("sr"), c3 = ev.criteria[2], c1 = ev.criteria[0];
  assert.equal(c3.strengths[0], "Raznovrsno partnerstvo sa univerzitetima van glavnih gradova i neakademskim partnerom.");
  assert.match(c3.justification, /uključuje univerzitete van glavnih gradova i neakademskog partnera/);
  assert.match(c3.fixes.find((f) => f.part === "f2_2_1").change, /naglasak na položaj van glavnih gradova, kako bi se ispunio prioritet regiona/);
  assert.equal(c1.strengths[2], "EU added value kroz saradnju sa univerzitetima iz EU i pridruženih zemalja.");
  assert.match(c1.assumptions[0], /^Pretpostavlja se da će partneri iz EU i pridruženih zemalja imati/);
  assert.doesNotMatch(allText(ev).join("\n"), /ruraln\p{L}* (univerzitet|institucij|ustanov|partner)|ruralnost|(univerziteti|univerzitetima|partneri) iz EU(?! i pridru)/u);
  // limits of the rule: a suggestion about rural students stays; with rural in the application, or with two partners from
  // Member States, nothing changes; English the same way
  const one = (t, opts) => claimFix({ summary: t, priorityActions: [], criteria: [] }, opts).summary;
  const base = { appText: APP_TEXT, participants: FX.participants, year: 2027 };
  assert.equal(one("Reach students from rural communities.", base), "Reach students from rural communities.");
  assert.equal(one("Rural universities lead WP3.", base), "Universities outside the capital cities lead WP3.");
  assert.equal(one("Rural universities lead WP3.", { ...base, appText: APP_TEXT + " The partners are rural universities." }), "Rural universities lead WP3.");
  assert.equal(one("The partners from the EU bring expertise.", base), "The partners from the EU and associated countries bring expertise.");
  assert.equal(one("The EU partner (Austria) brings expertise.", base), "The EU partner (Austria) brings expertise.", "one partner: may be right");
  assert.equal(one("Thanks to EU partners. EU universities teach.", base), "Thanks to partners from the EU and associated countries. Universities from the EU and associated countries teach.");
  assert.equal(one("Rural HEIs lead.", base), "HEIs outside the capital cities lead.");
  const twoEU = [...FX.participants, { code: "P7", name: "X", country: "Germany" }];
  assert.equal(one("Partneri iz EU donose ekspertizu.", { ...base, participants: twoEU }), "Partneri iz EU donose ekspertizu.");
  // English answers of 3 Dec make neither claim: unchanged
  assert.deepEqual(after("en").criteria.map((c) => c.strengths), REAL3.runs.en.criteria.map((a) => a.strengths));
});

console.log(`erasmus real-model regressions: ${passed} passed`);
