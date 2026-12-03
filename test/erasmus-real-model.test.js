// node test/erasmus-real-model.test.js  (no network, no model)
// Regression tests for the faults found in the real-model CBHE evaluations of 2 December 2026
// (test/fixtures/erasmus-real-model-2026-12-02.json: the model answers of both runs, English and Serbian).
//   1. Quotes were shown as the model wrote them: non-breaking hyphens, an added full stop, a trailing "...".
//   2. When gpt-oss-120b reached Groq's per-minute limit, criteria 3 and 4 were scored by gpt-oss-20b, whose answers were
//      weaker (an empty headline, no fixes, broken Serbian) and harsher.
//   3. Serbian answers used Croatian forms ("Projekt", "Kriterij"); the rewrite request that should correct them was
//      refused by the per-minute limit and the text was stored uncorrected.
//   4. Points were repeated across weaknesses, missing, recommendations and fixes, and text in parts scored under
//      another criterion was reported as missing from the application.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { rubricFor } from "../site/org/rubric.js";
import { criterionMessages, scoreCriterion, composeEvaluation, verifiedEvidence, canonicalQuote, srEvalFix } from "../src/org/evaluate.js";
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
    const r = await complete({ env, userId: "u1", messages: [{ role: "user", content: "x" }], maxOut: 300, now: Date.parse("2026-12-02T01:00:00Z"), fetchImpl: mockFetch(log, { groqByModel: byModel }), prefer: "fast", ...opts })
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
    const headers = { "content-type": "application/json", "x-requested-with": "eligiblecalls", origin: "http://localhost", ...(who && cookies[who] ? { cookie: cookies[who] } : {}) };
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
  const draft = { rubric: rb, v: 2, template: tpl.key, tpl, lang: "sr", facts: { lang: "en", partners: [], trl: {}, durationMonths: 36 }, participants: FX.participants, plan: FX.plan,
    sections: Object.fromEntries(units.map((u) => [u.key, { title: u.title, text: FX.sections[u.key] || "" }])), runs: units.length, allowance: units.length * 2 + 4, at: 1, title: FX.title,
    call: { id: CBHE2, title: "Capacity building in the field of higher education - Neighbourhood East", programme: "ERASMUS", deadline: "2027-02-09" } };
  env.DB._db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at, proposal) VALUES ('i1', ?, 'b', ?, 1, 'saved', '{}', '{}', 'sr', ?, 'CBHE', ?, 1, 1, ?)")
    .run(oid, CBHE2, pv, uid, JSON.stringify(draft));
  const ev = (c, extra = {}) => call("POST", `/orgs/${oid}/ideas/i1/evaluate`, { who: "u", body: { lang: "sr", run: "r1", criterion: c, ...extra } });
  const warn = console.warn; console.warn = () => {};
  try {
    assert.equal((await ev("c1")).status, 200); assert.equal((await ev("c2")).status, 200);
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

console.log(`erasmus real-model regressions: ${passed} passed`);
