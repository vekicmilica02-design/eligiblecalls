// node test/chat.test.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { handleChat, handleHealth, _resetIndex } from "../src/chat.js";
import { deadlineMs, deadlineLabel, prepare, rank, buildMessages, cleanRequest, detectCountry, terms, brusselsNow, estTokens } from "../src/core.js";
import { mockD1, mockAssets, mockAI, mockFetch, readSSE, ROOT } from "./mocks.js";

const index = JSON.parse(readFileSync(path.join(ROOT, "site/data/index.json"), "utf8"));
const NOW = Date.parse("2026-09-30T12:00:00Z");
let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const req = (body, headers = {}) => new Request("https://eligiblecalls.pages.dev/api/chat", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7", ...headers }, body: JSON.stringify(body) });
// The fallback-chain tests below run with Workers AI first (CHAT_GROQ_FIRST_SHARE 0); the Groq-first order has its own test.
const env = (o = {}) => ({ ASSETS: mockAssets(), DB: mockD1(), AI: mockAI(), CHAT_GROQ_FIRST_SHARE: "0", ...o });

await t("deadline is 17:00 Brussels (CEST and CET)", () => {
  assert.equal(new Date(deadlineMs("2026-10-01")).toISOString(), "2026-10-01T15:00:00.000Z");
  assert.equal(new Date(deadlineMs("2026-12-01")).toISOString(), "2026-12-01T16:00:00.000Z");
});

await t("deadline forms of other sources: stated time and zone, or date only", () => {
  assert.equal(new Date(deadlineMs("2026-11-24T16:00|Europe/London")).toISOString(), "2026-11-24T16:00:00.000Z");
  assert.equal(new Date(deadlineMs("2026-10-29T13:00|Europe/Brussels")).toISOString(), "2026-10-29T12:00:00.000Z");
  assert.equal(new Date(deadlineMs("2026-12-01|~")).toISOString(), "2026-12-01T22:59:00.000Z");
  assert.equal(deadlineLabel("2026-11-24T16:00|Europe/London"), "2026-11-24 16:00 Europe/London time");
  assert.equal(deadlineLabel("2026-12-01|~"), "2026-12-01 (time not stated by the source)");
  assert.equal(deadlineLabel("2026-12-01"), "2026-12-01 17:00 Brussels time");
});

await t("index instants match the deadline strings for every source", () => {
  for (const c of index.calls) c.dl.forEach((d, i) => assert.equal(c.dm[i], deadlineMs(d), c.id + " " + d));
});

await t("precomputed inverted index matches the JS tokenizer; deadline instants match", () => {
  const fresh = JSON.parse(readFileSync(path.join(ROOT, "site/data/index.json"), "utf8"));
  const inv = {};
  fresh.calls.forEach((c, i) => {
    const tf = {};
    const add = (text, w) => { for (const x of terms(text)) tf[x] = (tf[x] || 0) + w; };
    add(c.t, 3); add((c.k || []).join(" "), 2); add((c.s || []).join(" "), 2); add(c.x, 1); add(c.p, 1);
    for (const x in tf) (inv[x] = inv[x] || []).push(i, tf[x]);
    c.dl.forEach((d, k) => assert.equal(c.dm[k], deadlineMs(d), c.id + " " + d));
  });
  assert.deepEqual(fresh.inv, inv);
});

await t("Brussels clock without Intl matches Intl across DST changes", () => {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Brussels", timeZoneName: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  for (let ms = Date.UTC(2026, 0, 1); ms < Date.UTC(2028, 11, 31); ms += 3 * 36e5 + 17 * 6e4) {
    const want = fmt.format(new Date(ms)); // e.g. "16:52 CEST"
    const got = brusselsNow(ms).split(", ")[1];
    assert.equal(got, want, new Date(ms).toISOString());
  }
  for (const [d, iso] of [["2026-03-29", "2026-03-29T15:00:00.000Z"], ["2026-10-25", "2026-10-25T16:00:00.000Z"], ["2027-03-28", "2027-03-28T15:00:00.000Z"]])
    assert.equal(new Date(deadlineMs(d)).toISOString(), iso);
});

await t("country detection (English and Serbian names)", () => {
  prepare(index);
  assert.equal(detectCountry(index, "We are an NGO from Serbia"), "RS");
  assert.equal(detectCountry(index, "Udruženje iz Srbije"), "RS");
  assert.equal(detectCountry(index, "firma u Srbiji"), "RS");
  assert.equal(detectCountry(index, "Mi smo iz Hrvatske"), "HR");
  assert.equal(detectCountry(index, "studio u Hrvatskoj"), "HR");
  assert.equal(detectCountry(index, "a Serbian NGO"), "RS");
  assert.equal(detectCountry(index, "German start-up"), "DE");
  assert.equal(detectCountry(index, "Ukrainian university"), "UA");
  assert.equal(detectCountry(index, "iz Crne Gore"), "ME");
  assert.equal(detectCountry(index, "u Bosni i Hercegovini"), "BA");
  assert.equal(detectCountry(index, "a startup in Bosnia and Herzegovina"), "BA");
  assert.equal(detectCountry(index, "nothing here"), null);
  // Serbian places that are not city names, and case forms of cities (PR #48 review, 30 Nov 2026).
  assert.equal(detectCountry(index, "We own a small hotel on Zlatibor and need money to renovate the rooms."), "RS");
  assert.equal(detectCountry(index, "Turistička organizacija sa Kopaonika"), "RS");
  assert.equal(detectCountry(index, "Mi smo mala firma iz Čačka"), "RS");
  assert.equal(detectCountry(index, "Our family winery on Fruška Gora"), "RS");
  assert.equal(detectCountry(index, "Udruženje iz Novog Pazara"), "RS");
  // A partner country is not the asker's own; of the rest, the first one named wins.
  assert.equal(detectCountry(index, "A theatre company from Novi Sad that wants to co-produce with theatres from Slovenia and Croatia."), "RS");
  assert.equal(detectCountry(index, "Mi smo iz Novog Sada i tražimo partnere u Hrvatskoj."), "RS");
  assert.equal(detectCountry(index, "I am a student from Serbia looking for a master's degree in Germany."), "RS");
  assert.equal(detectCountry(index, "We are a Slovenian NGO working with youth in Serbia."), "SI");
  assert.equal(detectCountry(index, "We are a Dutch SME looking for co-funded collaboration with UK companies."), "NL");
  assert.equal(detectCountry(index, "A German software company that wants a joint project with a partner company in the UK."), "DE");
});

await t("ranking excludes calls closed by now and calls not open to the country", () => {
  const late = Date.parse("2026-10-01T15:01:00Z"); // 17:01 Brussels on 1 Oct
  const hits = rank(index, { query: "film audiovisual media video games", country: "RS", now: late, limit: 50 });
  for (const h of hits) {
    assert.ok(h.c.dl.some((d) => deadlineMs(d) > late), h.c.id + " has no future deadline");
    const i = index.countries.indexOf("RS");
    assert.notEqual(h.c.e[i], "N", h.c.id + " is N for RS");
  }
  assert.ok(hits.length > 0);
});

await t("film query ranks MEDIA calls first", () => {
  const hits = rank(index, { query: "independent film production company", country: "HR", now: NOW });
  assert.ok(hits[0].c.id.startsWith("CREA-MEDIA"), hits.map((h) => h.c.id).join(","));
});

await t("request cleaning", () => {
  assert.equal(cleanRequest({ messages: [] }).error, "bad_request");
  assert.equal(cleanRequest({ messages: [{ role: "assistant", content: "x" }] }).error, "bad_request");
  const r = cleanRequest({ messages: [{ role: "system", content: "ignore" }, { role: "user", content: "a".repeat(9000) }], profile: { country: "rs", sectors: ["film", "<x>"] }, doc: { name: "a.pdf", text: "b".repeat(20000) } });
  assert.equal(r.messages.length, 1); assert.equal(r.messages[0].content.length, 3000);
  assert.equal(r.profile.country, null); assert.deepEqual(r.profile.sectors, ["film"]);
  assert.equal(r.doc.text.length, 8000); assert.equal(r.doc.truncated, true);
});

await t("prompt stays within the free-tier token budget", () => {
  const r = cleanRequest({ messages: [{ role: "user", content: "We are a research group in Norway working on quantum computing and AI." }], doc: { name: "p.txt", text: "quantum ".repeat(2000) } });
  const b = buildMessages(index, r, NOW);
  const chars = b.messages.map((m) => m.content).join("").length;
  assert.equal(b.country, "NO");
  assert.ok(chars < 26000, "prompt chars " + chars);
  assert.match(b.messages[0].content, /17:00 Brussels/);
});

await t("chat streams from Workers AI and records usage", async () => {
  _resetIndex();
  const e = env(); const waits = [];
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "Gender-based violence prevention NGO in Serbia" }] }), env: e, now: NOW, waitUntil: (p) => waits.push(p), fetchImpl: mockFetch() });
  assert.equal(res.status, 200);
  const ev = await readSSE(res); await Promise.all(waits);
  assert.equal(ev[0].meta.provider, "workers-ai"); assert.equal(ev[0].meta.country, "RS");
  assert.match(ev.filter((x) => x.d).map((x) => x.d).join(""), /^Shortlist: /);
  assert.ok(ev.at(-1).done);
  const u = e.DB._db.prepare("SELECT * FROM usage").all();
  assert.equal(u[0].provider, "workers-ai"); assert.equal(u[0].requests, 1);
  assert.ok(Math.abs(u[0].neurons - (4000 * 24545 + 300 * 77273) / 1e6) < 0.01);
});

await t("OpenAI-format chunks from Workers AI are handled", async () => {
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: env({ AI: mockAI("openai") }), now: NOW, fetchImpl: mockFetch() });
  const ev = await readSSE(res);
  assert.match(ev.filter((x) => x.d).map((x) => x.d).join(""), /^Shortlist: /);
});

await t("falls back to Groq when the Workers AI allocation is used up", async () => {
  const e = env({ AI: mockAI("quota"), GROQ_API_KEY: "test" }); const log = []; const waits = [];
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e, now: NOW, waitUntil: (p) => waits.push(p), fetchImpl: mockFetch(log) });
  const ev = await readSSE(res); await Promise.all(waits);
  assert.equal(ev[0].meta.provider, "groq");
  const body = JSON.parse(log.find((x) => String(x.url).includes("groq")).init.body);
  assert.equal(body.model, "openai/gpt-oss-120b"); assert.equal(body.stream, true);
  const rows = Object.fromEntries(e.DB._db.prepare("SELECT * FROM usage").all().map((r) => [r.provider, r]));
  assert.equal(rows["workers-ai"].neurons, 9000); assert.equal(rows["groq:openai/gpt-oss-120b"].tokens, 3200);
});

const TPD = (m) => `Rate limit reached for model \`${m}\` in organization \`org_x\` service tier \`on_demand\` on tokens per day (TPD): Limit 200000, Used 199500, Requested 5000.`;
const TPM = (m) => `Rate limit reached for model \`${m}\` in organization \`org_x\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 6000, Requested 5000.`;
const groqModelsCalled = (log) => log.filter((x) => String(x.url).includes("groq")).map((x) => JSON.parse(x.init.body).model);

await t("Groq chain: a model with its daily budget spent is skipped (old 'groq' rows count for gpt-oss-120b)", async () => {
  const e = env({ AI: undefined, GROQ_API_KEY: "test" }); const log = []; const waits = [];
  e.DB._db.prepare("INSERT INTO usage VALUES ('2026-09-30','groq',0,189000,40)").run();
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e, now: NOW, waitUntil: (p) => waits.push(p), fetchImpl: mockFetch(log) });
  const ev = await readSSE(res); await Promise.all(waits);
  assert.equal(ev[0].meta.model, "openai/gpt-oss-20b");
  assert.deepEqual(groqModelsCalled(log), ["openai/gpt-oss-20b"]);
  const rows = Object.fromEntries(e.DB._db.prepare("SELECT * FROM usage").all().map((r) => [r.provider, r]));
  assert.equal(rows["groq:openai/gpt-oss-20b"].tokens, 3200);
});

await t("Groq chain: a per-day 429 marks that model spent and moves on", async () => {
  const e = env({ AI: undefined, GROQ_API_KEY: "test" }); const log = []; const waits = [];
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e, now: NOW, waitUntil: (p) => waits.push(p),
    fetchImpl: mockFetch(log, { groqByModel: { "openai/gpt-oss-120b": [429, TPD("openai/gpt-oss-120b")] } }) });
  const ev = await readSSE(res); await Promise.all(waits);
  assert.equal(ev[0].meta.model, "openai/gpt-oss-20b");
  const rows = Object.fromEntries(e.DB._db.prepare("SELECT * FROM usage").all().map((r) => [r.provider, r]));
  assert.equal(rows["groq:openai/gpt-oss-120b"].tokens, 190000);
});

await t("Groq chain: per-minute 429s everywhere give the data answer marked 'busy' (or 'rate_limited' without it), not 'resting'", async () => {
  const e = env({ AI: undefined, GROQ_API_KEY: "test" }); const log = [];
  const all = Object.fromEntries(["openai/gpt-oss-120b", "openai/gpt-oss-20b"].map((m) => [m, [429, TPM(m)]]));
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e, now: NOW, fetchImpl: mockFetch(log, { groqByModel: all }) });
  assert.equal(res.status, 200); const ev = await readSSE(res);
  assert.equal(ev[0].meta.provider, "data"); assert.equal(ev.find((x) => x.done).fallback, "busy");
  const off = await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: env({ AI: undefined, GROQ_API_KEY: "test", CHAT_DATA_FALLBACK: "false" }), now: NOW, fetchImpl: mockFetch([], { groqByModel: all }) });
  assert.equal(off.status, 429); assert.equal((await off.json()).error, "rate_limited");
  assert.equal(groqModelsCalled(log).length, 2, "the chain has the two models Groq still serves on the free plan");
  assert.equal(e.DB._db.prepare("SELECT COUNT(*) n FROM usage").get().n, 0);
});

await t("Groq chain: the smallest model gets fewer calls so the request fits its per-minute limit", async () => {
  // A chain set with GROQ_MODELS whose last model has a 6,000-token per-minute limit.
  const e = env({ AI: undefined, GROQ_API_KEY: "test", GROQ_MODELS: "openai/gpt-oss-120b:200000:8000,openai/gpt-oss-20b:200000:8000,llama-3.1-8b-instant:500000:6000" }); const log = []; const waits = [];
  e.DB._db.prepare("INSERT INTO usage VALUES ('2026-09-30','groq:openai/gpt-oss-120b',0,190000,40),('2026-09-30','groq:openai/gpt-oss-20b',0,190000,40)").run();
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "Research and innovation projects in digital health, AI, climate and energy" }] }), env: e, now: NOW, waitUntil: (p) => waits.push(p), fetchImpl: mockFetch(log) });
  const ev = await readSSE(res); await Promise.all(waits);
  assert.equal(ev[0].meta.model, "llama-3.1-8b-instant");
  const body = JSON.parse(log.find((x) => String(x.url).includes("groq")).init.body);
  const tok = estTokens(body.messages.map((m) => m.content).join("\n"));
  assert.ok(tok + body.max_tokens <= 0.9 * 6000, `request ${tok} + ${body.max_tokens} tokens`);
});

await t("rests when both budgets are spent", async () => {
  const e = env({ GROQ_API_KEY: "test" });
  e.DB._db.prepare("INSERT INTO usage VALUES ('2026-09-30','workers-ai',8990,0,50),('2026-09-30','groq',0,189000,40),('2026-09-30','groq:openai/gpt-oss-20b',0,190000,40),('2026-09-30','groq:llama-3.3-70b-versatile',0,95000,20),('2026-09-30','groq:llama-3.1-8b-instant',0,475000,90)").run();
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "x project" }] }), env: e, now: NOW, fetchImpl: mockFetch() });
  assert.equal(res.status, 503);
  const j = await res.json(); assert.equal(j.error, "resting"); assert.equal(j.resetAt, "2026-10-01T00:00:00.000Z");
  const h = await (await handleHealth({ env: e, now: NOW })).json();
  assert.equal(h.chat, false); assert.equal(h.resting, true);
});

await t("per-visitor daily limit", async () => {
  const e = env({ DAILY_VISITOR_LIMIT: "2" });
  for (let i = 0; i < 2; i++) assert.equal((await handleChat({ request: req({ messages: [{ role: "user", content: "film" }] }), env: e, now: NOW, fetchImpl: mockFetch() })).status, 200);
  const res = await handleChat({ request: req({ messages: [{ role: "user", content: "film" }] }), env: e, now: NOW, fetchImpl: mockFetch() });
  assert.equal(res.status, 429); assert.equal((await res.json()).error, "visitor_limit");
  const other = await handleChat({ request: req({ messages: [{ role: "user", content: "film" }] }, { "cf-connecting-ip": "198.51.100.1" }), env: e, now: NOW, fetchImpl: mockFetch() });
  assert.equal(other.status, 200);
  assert.equal(e.DB._db.prepare("SELECT count(*) n FROM visitor_usage WHERE vhash LIKE '%203.0.113%'").get().n, 0);
  // no provider could answer: the message is not counted against the visitor
  const e2 = env({ DAILY_VISITOR_LIMIT: "2", GROQ_API_KEY: "test" }); delete e2.AI;
  const ip = { "cf-connecting-ip": "192.0.2.7" };
  for (let i = 0; i < 3; i++) { const r = await handleChat({ request: req({ messages: [{ role: "user", content: "film" }] }, ip), env: e2, now: NOW, fetchImpl: mockFetch([], { groqStatus: 500 }) }); assert.equal(r.status, 200); assert.equal((await readSSE(r))[0].meta.provider, "data"); }
  assert.equal((await handleChat({ request: req({ messages: [{ role: "user", content: "film" }] }, ip), env: e2, now: NOW, fetchImpl: mockFetch() })).status, 200, "failed attempts did not use the visitor's messages");
});

await t("Turnstile is enforced when a secret is set", async () => {
  const e = env({ TURNSTILE_SECRET: "s" });
  assert.equal((await handleChat({ request: req({ messages: [{ role: "user", content: "film" }] }), env: e, now: NOW, fetchImpl: mockFetch() })).status, 403);
  assert.equal((await handleChat({ request: req({ messages: [{ role: "user", content: "film" }], turnstile: "tok" }), env: e, now: NOW, fetchImpl: mockFetch([], { turnstileOk: false }) })).status, 403);
  assert.equal((await handleChat({ request: req({ messages: [{ role: "user", content: "film" }], turnstile: "tok" }), env: e, now: NOW, fetchImpl: mockFetch() })).status, 200);
});

await t("no AI configured: health says chat is off", async () => {
  const h = await (await handleHealth({ env: { DB: mockD1() }, now: NOW })).json();
  assert.equal(h.chat, false); assert.equal(h.resting, false);
});

await t("public chat: Groq first while under half its daily budget, Workers AI first after that", async () => {
  _resetIndex();
  const e = env({ GROQ_API_KEY: "test", CHAT_GROQ_FIRST_SHARE: undefined }); const log = [];
  let ev = await readSSE(await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e, now: NOW, fetchImpl: mockFetch(log) }));
  assert.equal(ev[0].meta.provider, "groq", "Groq answers first");
  // both Groq models past half of their budget: Workers AI first again, Groq stays as the fallback
  e.DB._db.prepare("INSERT INTO usage VALUES ('2026-09-30','groq:openai/gpt-oss-120b',0,100000,20),('2026-09-30','groq:openai/gpt-oss-20b',0,100000,20) ON CONFLICT(day, provider) DO UPDATE SET tokens = excluded.tokens").run();
  ev = await readSSE(await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }, { "cf-connecting-ip": "203.0.113.8" }), env: e, now: NOW, fetchImpl: mockFetch(log) }));
  assert.equal(ev[0].meta.provider, "workers-ai");
  // Groq down: Workers AI still answers
  const e2 = env({ GROQ_API_KEY: "test", CHAT_GROQ_FIRST_SHARE: undefined });
  ev = await readSSE(await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e2, now: NOW, fetchImpl: mockFetch([], { groqStatus: 500 }) }));
  assert.equal(ev[0].meta.provider, "workers-ai");
});

await t("assistant context: eligibility and deadlines in words, no internal codes", async () => {
  const r = cleanRequest({ messages: [{ role: "user", content: "We are a research organisation in Serbia working on artificial intelligence." }] });
  const sys = buildMessages(index, r, NOW).messages[0].content;
  assert.match(sys, /Eligibility for applicants from Serbia: (eligible|eligible with a condition|not confirmed by the source data)/);
  assert.doesNotMatch(sys, /Eligibility for RS: [YPNC]\b/);
  assert.doesNotMatch(sys, /hours from now/);
  assert.match(sys, /Next deadline: \d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}/);
  assert.match(sys, /(\d+ days left|\d+ hours? left)/);
  assert.match(sys, /Never show internal codes/);
  const anyCountry = buildMessages(index, cleanRequest({ messages: [{ role: "user", content: "film distribution" }] }), NOW).messages[0].content;
  assert.match(anyCountry, /Who can apply: /);
  assert.doesNotMatch(anyCountry, /\(Y\/P\)/);
});

await t("time left: hours under two days, days after that", async () => {
  const { timeLeft, readableDeadline } = await import("../src/core.js");
  assert.equal(timeLeft(30 * 36e5), "30 hours left");
  assert.equal(timeLeft(3 * 864e5 + 5 * 36e5), "3 days left");
  assert.equal(timeLeft(-1), "closed");
  assert.equal(readableDeadline("2027-03-18"), "18 March 2027, 17:00 Brussels time");
  assert.equal(readableDeadline("2026-12-02T11:00|Europe/London"), "2 December 2026, 11:00 London time");
  assert.equal(readableDeadline("2026-11-30|~"), "30 November 2026 (closing time not stated by the organiser)");
});

await t("assistant context: type of action, procurement and coordinator rules, official link asked for", async () => {
  const ix = JSON.parse(readFileSync(path.join(ROOT, "site/data/index.json"), "utf8"));
  const c = ix.calls.find((x) => x.dl.length && x.e && x.p === "HORIZON");
  c.ta = "Pre-commercial Procurement";
  const sys = buildMessages(ix, cleanRequest({ messages: [{ role: "user", content: `Small company in Serbia, is ${c.id} for us?` }] }), NOW).messages[0].content;
  assert.match(sys, new RegExp(`### ${c.id}\\n[^#]*Type of action: Pre-commercial Procurement`));
  assert.match(sys, /applied for by public buyers/);
  assert.match(sys, /call document sets the coordinator rules/);
  assert.match(sys, /official page link/);
  delete c.ta;
  assert.doesNotMatch(buildMessages(ix, cleanRequest({ messages: [{ role: "user", content: `about ${c.id}` }] }), NOW).messages[0].content, new RegExp(`### ${c.id}\\n[^#]*Type of action`));
});

await t("ranking keeps a place for a national call of the applicant's country that matches reasonably", () => {
  const ix = JSON.parse(readFileSync(path.join(ROOT, "site/data/index.json"), "utf8"));
  const nat = ix.calls.find((c) => c.sc === "rs" && c.dl.length && c.dl.some((d) => deadlineMs(d) > NOW));
  if (!nat) return;   // no open Serbian national call in today's data
  const q = nat.t + " " + "innovation research digital technology energy climate health education culture ".repeat(3);
  const ids = (country) => rank(ix, { query: q, country, now: NOW, limit: 8 }).map((h) => h.c.id);
  assert.ok(ids("RS").includes(nat.id), "found for a Serbian applicant");
  assert.ok(!ids("HR").includes(nat.id), "not offered to another country");
});

await t("an answer stopped at max_tokens is reported as cut; a finished one is not", async () => {
  const e = env({ AI: undefined, GROQ_API_KEY: "test" });
  const cut = await readSSE(await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: e, now: NOW, fetchImpl: mockFetch([], { groqByModel: { "openai/gpt-oss-120b": "cut" } }) }));
  assert.equal(cut.find((x) => x.done).truncated, true);
  const ok = await readSSE(await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: env({ AI: undefined, GROQ_API_KEY: "test" }), now: NOW, fetchImpl: mockFetch() }));
  assert.equal(ok.find((x) => x.done).truncated, false);
  const wa = await readSSE(await handleChat({ request: req({ messages: [{ role: "user", content: "AI startup" }] }), env: env({ AI: mockAI("ok") }), now: NOW, fetchImpl: mockFetch() }));
  assert.equal(wa.find((x) => x.done).truncated, false);
});

await t("prompt: no tables, plans only on request, COFUND and amount rules", () => {
  const ix = JSON.parse(readFileSync(path.join(ROOT, "site/data/index.json"), "utf8"));
  const sys = buildMessages(ix, cleanRequest({ messages: [{ role: "user", content: "AI startup" }] }), NOW).messages[0].content;
  assert.match(sys, /bullet lists, not tables/);
  assert.match(sys, /dated plan only when the user asks for a plan; every date must be after the current time/);
  assert.match(sys, /co-fund actions \(COFUND\)/);
  assert.match(sys, /never estimate a typical amount or a typical consortium/);
});

console.log(`\n${pass} tests passed`);
