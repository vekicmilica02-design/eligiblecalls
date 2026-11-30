// node test/fallback.test.js
// Provider order and time limits of the public assistant (src/chat.js) with simulated providers. Times are scaled
// down through the CHAT_* settings so the tests run in seconds; the production defaults are in src/chat.js.
import assert from "node:assert/strict";
import { handleChat, _resetIndex } from "../src/chat.js";
import { mockD1, mockAssets, mockAI, mockFetch, readSSE } from "./mocks.js";

const NOW = Date.parse("2026-09-30T12:00:00Z");
let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const req = (q = "AI startup from Serbia", lang) => new Request("https://eligiblecalls.pages.dev/api/chat", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.8" }, body: JSON.stringify({ messages: [{ role: "user", content: q }], ...(lang ? { lang } : {}) }) });
// Scaled limits: first words within 0.3 s (Workers AI 0.3 s), an AI answer started within 1 s in all, Groq waits up
// to 1 s, answers end after 1.5 s.
const fast = { CHAT_FIRST_TOKEN_S: "0.3", CHAT_WORKERS_FIRST_TOKEN_S: "0.3", CHAT_ANSWER_START_S: "1", CHAT_BUSY_WAIT_S: "1", CHAT_MAX_SECONDS: "1.5", CHAT_STALL_S: "0.5" };
const env = (o = {}) => ({ ASSETS: mockAssets(), DB: mockD1(), GROQ_API_KEY: "test", ...fast, ...o });
const ask = async (e, fetchImpl, q, lang) => {
  const t0 = Date.now(); const waits = [];
  const res = await handleChat({ request: req(q, lang), env: e, now: NOW, waitUntil: (p) => waits.push(p), fetchImpl });
  const ev = res.status === 200 ? await readSSE(res) : await res.json();
  await Promise.all(waits);
  return { res, ev, ms: Date.now() - t0 };
};
_resetIndex();

await t("normal operation: Groq answers first, Workers AI is not asked", async () => {
  const seen = [];
  const { ev, ms } = await ask(env({ AI: mockAI("ok", seen) }), mockFetch());
  assert.equal(ev[0].meta.provider, "groq"); assert.equal(seen.length, 0);
  assert.ok(ms < 1000, ms + " ms");
});

await t("primary failure: a Groq error moves to the next Groq model at once, with no waiting", async () => {
  const log = [];
  const { ev, ms } = await ask(env({ AI: mockAI("ok") }), mockFetch(log, { groqByModel: { "openai/gpt-oss-120b": [500, "server error"] } }));
  assert.equal(ev[0].meta.provider, "groq"); assert.equal(ev[0].meta.model, "openai/gpt-oss-20b");
  assert.ok(ms < 1000, ms + " ms");
});

await t("per-minute limit on both Groq models: Groq is asked again after the named wait instead of the slow Workers AI", async () => {
  const seen = [], log = [];
  const g = { "openai/gpt-oss-120b": { busyOnce: 0.2 }, "openai/gpt-oss-20b": { busyOnce: 0.4 } };
  const { ev, ms } = await ask(env({ AI: mockAI("slow", seen, { first: 5000 }) }), mockFetch(log, { groqByModel: g }));
  assert.equal(ev[0].meta.provider, "groq"); assert.equal(ev[0].meta.model, "openai/gpt-oss-120b");
  assert.match(ev.filter((x) => x.d).map((x) => x.d).join(""), /after the wait/);
  assert.equal(seen.length, 0, "Workers AI not asked");
  assert.ok(ms >= 200 && ms < 1500, ms + " ms");
});

await t("a wait longer than CHAT_BUSY_WAIT_S is not taken: Workers AI answers", async () => {
  const seen = [];
  const g = { "openai/gpt-oss-120b": { busyOnce: 30 }, "openai/gpt-oss-20b": { busyOnce: 30 } };
  const { ev } = await ask(env({ AI: mockAI("ok", seen) }), mockFetch([], { groqByModel: g }));
  assert.equal(ev[0].meta.provider, "workers-ai"); assert.equal(seen.length, 1);
});

await t("Groq silent past the first-words limit: the next provider answers within about the limit", async () => {
  const g = { "openai/gpt-oss-120b": { first: 5000 } };
  const { ev, ms } = await ask(env({ AI: mockAI("ok") }), mockFetch([], { groqByModel: g }));
  assert.equal(ev[0].meta.model, "openai/gpt-oss-20b");
  assert.ok(ms < 1200, ms + " ms");
});

await t("Workers AI first (Groq over its share) but slow to start: Groq answers instead", async () => {
  const seen = [];
  const { ev, ms } = await ask(env({ AI: mockAI("slow", seen, { first: 5000 }), CHAT_GROQ_FIRST_SHARE: "0" }), mockFetch());
  assert.equal(seen.length, 1); assert.equal(ev[0].meta.provider, "groq");
  assert.ok(ms < 1200, ms + " ms");
});

await t("Workers AI gets the short call list and a smaller answer budget", async () => {
  const seen = [];
  const { ev } = await ask(env({ AI: mockAI("ok", seen), GROQ_API_KEY: undefined }), mockFetch(), "Renewable energy association in Serbia: solar energy communities, energy efficiency, energy poverty");
  assert.equal(ev[0].meta.provider, "workers-ai");
  const sys = seen[0].input.messages[0].content;
  assert.ok((sys.match(/^### /gm) || []).length <= 6);
  assert.ok((sys.match(/^Excerpt: /gm) || []).length <= 3);
  assert.equal(seen[0].input.max_tokens, 600);
});

await t("an answer that streams past CHAT_MAX_SECONDS ends, marked as cut, followed by every matching call", async () => {
  const { ev, ms } = await ask(env({ AI: mockAI("slow", [], { first: 10, gap: 200, pieces: 50 }), GROQ_API_KEY: undefined }), mockFetch());
  const done = ev.find((x) => x.done);
  assert.equal(done.truncated, true); assert.equal(done.timeLimit, true);
  const text = ev.filter((x) => x.d).map((x) => x.d).join("");
  assert.match(text, /cut at the time limit/);
  for (const id of ev[0].meta.calls) assert.ok(text.includes(id), id);
  assert.ok(ms < 2500, ms + " ms");
});

await t("all providers silent: the matching calls from the data at the start limit, the question is not counted", async () => {
  const e = env({ AI: mockAI("slow", [], { first: 5000 }), CHAT_GROQ_FIRST_SHARE: "0" });
  const g = { "openai/gpt-oss-120b": { first: 5000 }, "openai/gpt-oss-20b": { first: 5000 } };
  const { res, ev, ms } = await ask(e, mockFetch([], { groqByModel: g }));
  assert.equal(res.status, 200); assert.equal(ev[0].meta.provider, "data");
  const done = ev.find((x) => x.done); assert.equal(done.provider, "data"); assert.equal(done.fallback, "timeout");
  const text = ev.filter((x) => x.d).map((x) => x.d).join("");
  assert.match(text, /not available right now/);
  for (const id of ev[0].meta.calls.slice(0, 8)) assert.ok(text.includes(id), id);
  // Three providers with 0.3 s each would take 0.9 s and more; the 1 s start limit holds for all of them together.
  assert.ok(ms >= 900 && ms < 1400, ms + " ms");
  const v = e.DB._db.prepare("SELECT * FROM visitor_usage").all();
  assert.ok(!v.length || v.every((r) => r.count === 0), JSON.stringify(v));
});

await t("the start limit covers every provider together, not each one", async () => {
  const e = env({ AI: mockAI("slow", [], { first: 5000 }), CHAT_GROQ_FIRST_SHARE: "0", CHAT_FIRST_TOKEN_S: "0.6", CHAT_WORKERS_FIRST_TOKEN_S: "0.6", CHAT_ANSWER_START_S: "0.8" });
  const g = { "openai/gpt-oss-120b": { first: 5000 }, "openai/gpt-oss-20b": { first: 5000 } };
  const { ev, ms } = await ask(e, mockFetch([], { groqByModel: g }));
  assert.equal(ev[0].meta.provider, "data");
  assert.ok(ms < 1100, ms + " ms (three providers at 0.6 s each would take 1.8 s)");
});

await t("Groq over its per-minute limit for longer than the wait allows and no Workers AI: data answer, reason busy", async () => {
  const g = { "openai/gpt-oss-120b": { busyOnce: 30 }, "openai/gpt-oss-20b": { busyOnce: 30 } };
  const { res, ev, ms } = await ask(env(), mockFetch([], { groqByModel: g }));
  assert.equal(res.status, 200); assert.equal(ev.find((x) => x.done).fallback, "busy");
  assert.ok(ms < 500, ms + " ms");
});

await t("Serbian question: the data answer is in Serbian, with eligibility for Serbia", async () => {
  const g = { "openai/gpt-oss-120b": [500, "x"], "openai/gpt-oss-20b": [500, "x"] };
  const { ev } = await ask(env(), mockFetch([], { groqByModel: g }), "Udruženje iz Srbije, energetska efikasnost", "sr");
  const text = ev.filter((x) => x.d).map((x) => x.d).join("");
  assert.match(text, /AI asistent trenutno nije dostupan/);
});

await t("CHAT_DATA_FALLBACK=false: the plain error as before", async () => {
  const g = { "openai/gpt-oss-120b": [500, "x"], "openai/gpt-oss-20b": [500, "x"] };
  const { res, ev } = await ask(env({ CHAT_DATA_FALLBACK: "false" }), mockFetch([], { groqByModel: g }));
  assert.equal(res.status, 503); assert.equal(ev.error, "provider_error");
});

console.log(`\n${pass} tests passed`);
process.exit(0);
