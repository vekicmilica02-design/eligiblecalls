// Erasmus+ CBHE evaluation with a real model, on your own computer (not part of npm test).
//   read -rs GROQ_API_KEY && export GROQ_API_KEY
//   node test/live/erasmus-eval-live.mjs [output folder]
//   unset GROQ_API_KEY
// Runs the real API code in this process with an in-memory database (test/mocks.js), the fixture guide
// (test/fixtures/site/org/erasmus-2027.json) and the fictional application test/fixtures/cbhe-application-2027.json
// (Strand 2, Region 2 Neighbourhood East). Nothing reaches the site or its database; the only network requests go to
// the model provider. About 12,000 input and up to 6,000 output tokens: 4 requests, one per award criterion, plus waits
// when the provider's per-minute limit is reached (about 2 to 3 minutes in all on Groq's free tier).
// Writes erasmus-eval-live-<time>.md and .json: the scores, the verified and dropped quotes, insufficient criteria and
// checks of the answers against the official criteria. The key is never written.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { handleApi } from "../../src/org/api.js";
import { mockD1, mockAssets, ROOT } from "../mocks.js";
import { rubricFor } from "../../site/org/rubric.js";
import { templateFor, unitsOf } from "../../site/org/templates.js";

const OUT = process.argv[2] || path.join(process.env.HOME || ".", "eligiblecalls-test-results");
mkdirSync(OUT, { recursive: true });
if (!process.env.GROQ_API_KEY && !process.env.CEREBRAS_API_KEY) { console.error("Set GROQ_API_KEY (or CEREBRAS_API_KEY) first."); process.exit(2); }
const rd = (f) => JSON.parse(readFileSync(path.join(ROOT, f), "utf8"));
const fx = rd("test/fixtures/cbhe-application-2027.json");
const env = { DB: mockD1(), ASSETS: mockAssets(), DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: "http://localhost", ADMIN_EMAILS: "admin@example.test",
  GROQ_API_KEY: process.env.GROQ_API_KEY || "", CEREBRAS_API_KEY: process.env.CEREBRAS_API_KEY || "" };
const answers = [];
// Every request to the provider: model, size of the prompt, status, time, token use reported by the provider, finish
// reason and the answer text assembled from the stream. Headers (the key) are never read.
function readStream(t) {
  let text = "", usage = null, finish = null;
  for (const line of t.split("\n")) {
    const m = line.match(/^data: (.*)$/); if (!m || m[1] === "[DONE]") continue;
    try {
      const j = JSON.parse(m[1]); const ch = j.choices && j.choices[0];
      if (ch && ch.delta && ch.delta.content) text += ch.delta.content;
      if (ch && ch.message && ch.message.content) text += ch.message.content;
      if (ch && ch.finish_reason) finish = ch.finish_reason;
      const u = j.usage || (j.x_groq && j.x_groq.usage); if (u) usage = u;
    } catch { /* not JSON */ }
  }
  return { text, usage, finish };
}
const fetchImpl = async (u, init) => {
  if (!/groq|cerebras/.test(String(u))) return fetch(u, init);
  const t0 = Date.now(); let req = {};
  try { const b = JSON.parse(init.body); req = { model: b.model, maxTokens: b.max_tokens, reasoning: b.reasoning_effort || null, promptChars: b.messages.map((x) => x.content.length) }; } catch { /* keep empty */ }
  const r = await fetch(u, init);
  const t = await r.clone().text();
  const s = r.status === 200 ? readStream(t) : { text: "", usage: null, finish: null };
  answers.push({ ...req, status: r.status, ms: Date.now() - t0, usage: s.usage, finish: s.finish, answer: s.text.slice(0, 12000), error: r.status === 200 ? null : t.slice(0, 1500) });
  return r;
};
const T0 = Date.now();
let cookies = {};
async function call(method, p, { who, body } = {}) {
  const headers = { "content-type": "application/json", "x-requested-with": "eligiblecalls", origin: "http://localhost", ...(who && cookies[who] ? { cookie: cookies[who] } : {}) };
  const r = await handleApi({ request: new Request("http://localhost/api" + p, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, now: Date.now(), fetchImpl });
  const sc = r.headers.get("set-cookie"); if (sc && who) cookies[who] = sc.split(";")[0];
  return { status: r.status, j: await r.json().catch(() => ({})) };
}
async function signIn(who, email) {
  const link = (await call("POST", "/auth/request", { body: { email, accept: true } })).j.devLink;
  await call("POST", "/auth/verify", { who, body: { token: link.split("#signin=")[1] } });
}
await signIn("u", "live-tester@example.test"); await signIn("a", "admin@example.test");
const oid = (await call("POST", "/orgs", { who: "u", body: { name: "Test University of Novi Sad (fictional)" } })).j.id;
const pv = (await call("PUT", `/orgs/${oid}/profile`, { who: "u", body: { baseVersion: 1, profile: { name: "Test University of Novi Sad (fictional)", orgType: "university", country: "RS", city: "Novi Sad", yearEstablished: 1960,
  description: "Fictional public university for tests: engineering and agronomy faculties, experience in two earlier Erasmus+ projects.", activityAreas: ["education", "research", "digital"], targetGroups: ["students"], employees: 900, euFunding: "partner" } } })).j.version;
const uid = (await call("GET", "/admin/access", { who: "a" })).j.users.find((x) => x.email === "live-tester@example.test").id;
await call("POST", `/admin/users/${uid}/access`, { who: "a", body: { action: "grant" } });
// the application, as the Project Generator stores it
const crit = rd("site/org/criteria.json"), forms = rd("site/org/forms.json"), g27 = rd("test/fixtures/site/org/erasmus-2027.json");
const rb = rubricFor({ id: fx.callId, programme: "ERASMUS" }, crit, { 2027: g27 });
const tpl = templateFor(fx.callId, crit, forms, rb), units = unitsOf(tpl, fx.plan, "en"), now = Date.now();
const draft = { rubric: rb, v: 2, template: tpl.key, tpl, lang: "en", facts: { lang: "en", partners: [], trl: {}, durationMonths: 36 }, participants: fx.participants, plan: fx.plan,
  sections: Object.fromEntries(units.map((u) => [u.key, { title: u.title, text: fx.sections[u.key] || "" }])), runs: units.length, allowance: units.length * 2 + 4, at: now, title: fx.title,
  call: { id: fx.callId, title: "Capacity building in the field of higher education - Neighbourhood East", programme: "ERASMUS", deadline: "2027-02-09" } };
const iid = "idea-live-cbhe";
env.DB._db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at, proposal) VALUES (?, ?, 'live', ?, 1, 'saved', ?, '{}', 'en', ?, ?, ?, ?, ?, ?)")
  .run(iid, oid, fx.callId, JSON.stringify({ callId: fx.callId, title: fx.plan.title, concept: fx.plan.summary }), pv, draft.call.title, uid, now, now, JSON.stringify(draft));

const lang = process.env.EVAL_LANG === "sr" ? "sr" : "en";
let r, steps = [];
// As the page does: a per-minute limit on the main model (503 ai_busy) is waited out, and after two waits the request
// may fall back to a weaker model (fallback: true). WAIT_S overrides the wait (default 30 s, as on the page).
const WAIT_S = +process.env.WAIT_S || 30;
for (const c of rb.criteria) {
  const t0 = Date.now(); let waits = 0;
  for (let attempt = 0; ; attempt++) {
    r = await call("POST", `/orgs/${oid}/ideas/${iid}/evaluate`, { who: "u", body: { lang, run: "live", criterion: c.id, ...(attempt >= 2 ? { fallback: true } : {}) } });
    if (r.status === 503 && r.j.error === "ai_busy" && attempt < 4) { waits++; console.log(c.id, "busy, waiting", WAIT_S, "s"); await new Promise((ok) => setTimeout(ok, WAIT_S * 1000)); continue; }
    break;
  }
  const part = r.j.part || (r.j.evaluation && r.j.evaluation.criteria.find((x) => x.id === c.id)) || null;
  steps.push({ criterion: c.name, status: r.status, ms: Date.now() - t0, waits, model: part ? part.model : null, error: r.j.error || null });
  console.log(c.id, c.name, r.status, r.j.error || "", Date.now() - t0, "ms", part ? part.model : "");
  if (r.status !== 200) break;
}
const ev = r.j.evaluation || null;
const all = Object.values(fx.sections).join(" ");
const checks = [];
if (ev) {
  checks.push(["the four CBHE criteria of the 2027 guide, in order", ev.criteria.map((c) => `${c.name} ${c.max}/${c.min}`).join("; ") === rb.criteria.map((c) => `${c.name} ${c.max}/${c.min}`).join("; ")]);
  checks.push(["scores within each maximum", ev.criteria.every((c) => c.score >= 0 && c.score <= c.max)]);
  checks.push(["total threshold 60 of 100 from the guide", ev.threshold === 60 && ev.max === 100]);
  checks.push(["every shown quote is in the application", ev.criteria.every((c) => (c.evidence || []).every((q) => all.replace(/\s+/g, " ").includes(q.quote.replace(/\s+/g, " ").replace(/…$/, ""))))]);
  checks.push(["no criterion counted as met without a quote", ev.criteria.every((c) => !(c.pass === true && !(c.evidence || []).length))]);
  checks.push(["sustainability part has no financing plan: the Sustainability criterion names it as missing or weak", /financ|fund|budget|after the project|after the end/i.test(JSON.stringify(ev.criteria[3]))]);
  checks.push(["no eligibility verdict in the text", !/not eligible|ineligible|is eligible/i.test(JSON.stringify(ev))]);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const md = [`# Erasmus+ CBHE evaluation with a real model (${new Date().toISOString()})`, "", `Call ${fx.callId}; criteria ${rb.sourceTitle}; language ${lang}.`, "",
  "| Criterion | HTTP | Time (ms) | Waits | Model | Error |", "|---|---|---|---|---|---|", ...steps.map((s) => `| ${s.criterion} | ${s.status} | ${s.ms} | ${s.waits} | ${s.model || ""} | ${s.error || ""} |`), "",
  "| Request | Model | HTTP | Time (ms) | Input tokens | Output tokens | Finish |", "|---|---|---|---|---|---|---|",
  ...answers.map((x, i) => `| ${i + 1} | ${x.model || ""} | ${x.status} | ${x.ms} | ${(x.usage && x.usage.prompt_tokens) ?? ""} | ${(x.usage && x.usage.completion_tokens) ?? ""} | ${x.finish || ""} |`), "",
  `Requests: ${answers.length} (failed: ${answers.filter((x) => x.status !== 200).length}). Tokens: ${answers.reduce((a, x) => a + ((x.usage && x.usage.prompt_tokens) || 0), 0)} in, ${answers.reduce((a, x) => a + ((x.usage && x.usage.completion_tokens) || 0), 0)} out. Total time ${Date.now() - T0} ms.`, "",
  ...(ev ? ["| Criterion | Score | Min | Pass | Quotes kept | Insufficient |", "|---|---|---|---|---|---|", ...ev.criteria.map((c) => `| ${c.name} | ${c.score}/${c.max} | ${c.min ?? "–"} | ${c.pass} | ${(c.evidence || []).length} | ${c.insufficient} |`),
    "", `Total ${ev.total}/${ev.max}, threshold ${ev.threshold}, passed ${ev.passed}, standing ${ev.standing}. Model: ${ev.model}.`, "",
    "## Checks", ...checks.map(([n, ok]) => `- ${ok ? "PASS" : "FAIL"}: ${n}`), "",
    "## Per criterion", ...ev.criteria.flatMap((c) => [`### ${c.name}: ${c.score}/${c.max}`, c.justification, "", "Evidence:", ...(c.evidence || []).map((q) => `- [${q.part}] "${q.quote}"`), "Missing:", ...(c.missing || []).map((x) => "- " + x),
      "Assumptions:", ...(c.assumptions || []).map((x) => "- " + x), "Recommendations:", ...(c.recommendations || []).map((x) => "- " + x), "Fixes:", ...(c.fixes || []).map((f) => `- [${f.part}] ${f.change}`), ""])] : ["No evaluation: " + JSON.stringify(r.j)]),
].join("\n");
writeFileSync(path.join(OUT, `erasmus-eval-live-${stamp}.md`), md);
const tot = answers.reduce((a, x) => ({ in: a.in + ((x.usage && x.usage.prompt_tokens) || 0), out: a.out + ((x.usage && x.usage.completion_tokens) || 0) }), { in: 0, out: 0 });
const run = { node: process.version, lang, totalMs: Date.now() - T0, requests: answers.length, failed: answers.filter((x) => x.status !== 200).length, tokens: tot };
writeFileSync(path.join(OUT, `erasmus-eval-live-${stamp}.json`), JSON.stringify({ run, steps, evaluation: ev, answers }, null, 1));
console.log(md.split("\n").slice(0, 20).join("\n"));
console.log("written to", OUT);
process.exit(ev ? 0 : 1);
