// node test/pass.test.js — visitor pass for the public AI endpoints (src/pass.js, src/texttr.js, src/queryen.js).
import assert from "node:assert/strict";
import { handlePass, makePass, readPass, PASS_COOKIE } from "../src/pass.js";
import { handleTranslateText } from "../src/texttr.js";
import { handleQueryEn } from "../src/queryen.js";
import { loginUser } from "../src/org/auth.js";
import { mockD1, mockAssets, sseStream } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
const NOW = Date.parse("2026-11-29T12:00:00Z");

let aiCalls = 0;
const env = {
  DB: mockD1(), ASSETS: mockAssets(), TURNSTILE_SECRET: "ts-secret", HASH_SALT: "salt-for-tests",
  AI: { run: async () => { aiCalls++; return sseStream([{ response: "1. Prevod" }, { response: "", usage: { prompt_tokens: 100, completion_tokens: 20 } }]); } },
};
// Turnstile double: the token "good" passes, anything else fails.
const fetchImpl = async (url, init) => {
  if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: init.body.get("response") === "good" }));
  return new Response("unexpected " + url, { status: 500 });
};
const post = (path, body, headers = {}) => new Request(BASE + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.20", ...headers }, body: JSON.stringify(body) });
const getPass = async (body, headers = { "x-requested-with": "eligiblecalls" }, now = NOW) => handlePass({ request: post("/api/pass", body, headers), env, now, fetchImpl });
const cookieOf = (r) => (r.headers.get("set-cookie") || "").split(";")[0];
const translate = async (texts, headers = {}, now = NOW) => (await handleTranslateText({ request: post("/api/translate-text", { lang: "sr", mode: "short", texts }, headers), env, now, fetchImpl })).json();

await t("POST /api/pass: a valid Turnstile token gives a signed, HttpOnly cookie for a few hours", async () => {
  const r = await getPass({ turnstile: "good" });
  assert.equal(r.status, 200);
  const sc = r.headers.get("set-cookie");
  assert.match(sc, /^ec_pass=[A-Za-z0-9_-]+\.\d+\.[A-Za-z0-9_-]+; Path=\/api\/; HttpOnly; Secure; SameSite=Strict; Max-Age=21600$/);
  assert.equal((await r.json()).ttl, 21600);
});

await t("POST /api/pass: invalid or missing token, other site, missing header are refused", async () => {
  assert.equal((await getPass({ turnstile: "bad" })).status, 403, "invalid token");
  assert.equal((await getPass({})).status, 403, "missing token");
  assert.equal((await getPass({ turnstile: "good" }, { "x-requested-with": "eligiblecalls", origin: "https://evil.example" })).status, 403, "other origin");
  assert.equal((await getPass({ turnstile: "good" }, {})).status, 403, "no site header");
  assert.equal((await handlePass({ request: new Request(BASE + "/api/pass", { method: "POST", headers: { "x-requested-with": "eligiblecalls" }, body: "{" }), env, now: NOW, fetchImpl })).status, 400);
});

await t("readPass: genuine and current only (tampered, expired, other secret, malformed)", async () => {
  const p = await makePass(env, NOW);
  const req = (v) => new Request(BASE + "/api/x", { headers: { cookie: `${PASS_COOKIE}=${v}` } });
  assert.equal(await readPass(req(p.value), env, NOW), p.id);
  const [id, exp, sig] = p.value.split(".");
  assert.equal(await readPass(req(`${id}.${+exp + 3600000}.${sig}`), env, NOW), null, "expiry changed");
  assert.equal(await readPass(req(`${id}x.${exp}.${sig}`), env, NOW), null, "id changed");
  assert.equal(await readPass(req(p.value), env, p.exp + 1), null, "expired");
  assert.equal(await readPass(req(p.value), { ...env, HASH_SALT: "another" }, NOW), null, "signed with another secret");
  assert.equal(await readPass(req("garbage"), env, NOW), null);
  assert.equal(await readPass(new Request(BASE + "/api/x"), env, NOW), null, "no cookie");
});

await t("translate-text: no pass -> kept translations only and pass required; with a pass the model is asked", async () => {
  const before = aiCalls;
  let r = await translate(["Community of practice"]);
  assert.deepEqual(r, { tr: [null], pass: "required" });
  assert.equal(aiCalls, before, "the model is not asked without a pass");
  const ck = cookieOf(await getPass({ turnstile: "good" }));
  r = await translate(["Community of practice"], { cookie: ck });
  assert.deepEqual(r.tr, ["Prevod"]);
  assert.equal(aiCalls, before + 1);
  r = await translate(["Community of practice"]);
  assert.deepEqual(r.tr, ["Prevod"], "a kept translation is answered without a pass");
  assert.equal(r.pass, undefined);
  assert.equal(aiCalls, before + 1);
});

await t("translate-text: an expired or forged pass counts as none", async () => {
  const p = await makePass(env, NOW - 7 * 3600000);
  let r = await translate(["Expired pass text"], { cookie: `${PASS_COOKIE}=${p.value}` });
  assert.equal(r.pass, "required");
  const q = await makePass({ ...env, HASH_SALT: "attacker" }, NOW);
  r = await translate(["Forged pass text"], { cookie: `${PASS_COOKIE}=${q.value}` });
  assert.equal(r.pass, "required");
});

await t("translate-text and query-en: a request from another site is refused", async () => {
  const h = { origin: "https://evil.example" };
  assert.equal((await handleTranslateText({ request: post("/api/translate-text", { lang: "sr", texts: ["x"] }, h), env, now: NOW, fetchImpl })).status, 403);
  assert.equal((await handleQueryEn({ request: post("/api/query-en", { words: [{ w: "vodama" }] }, h), env, now: NOW, fetchImpl })).status, 403);
});

await t("a signed-in session reaches the model without a pass", async () => {
  const session = (await loginUser(env, { email: "member@example.org", now: NOW })).split(";")[0];
  const before = aiCalls;
  const r = await translate(["Text for a signed-in user"], { cookie: session });
  assert.deepEqual(r.tr, ["Prevod"]);
  assert.equal(aiCalls, before + 1);
});

await t("each pass has its own daily limit; anonymous model requests share a site-wide cap", async () => {
  const e2 = { ...env, TEXT_TRANSLATIONS_PER_DAY: "2", ANON_AI_PER_DAY: "1000" };
  const ck = cookieOf(await handlePass({ request: post("/api/pass", { turnstile: "good" }, { "x-requested-with": "eligiblecalls" }), env: e2, now: NOW, fetchImpl }));
  const go = async (s) => (await handleTranslateText({ request: post("/api/translate-text", { lang: "sr", mode: "short", texts: [s] }, { cookie: ck, "cf-connecting-ip": "198.51.100.77" }), env: e2, now: NOW, fetchImpl })).json();
  assert.deepEqual((await go("limit one")).tr, ["Prevod"]);
  assert.deepEqual((await go("limit two")).tr, ["Prevod"]);
  assert.equal((await go("limit three")).limited, true);
  const e3 = { ...env, ANON_AI_PER_DAY: "0" };
  const ck3 = cookieOf(await handlePass({ request: post("/api/pass", { turnstile: "good" }, { "x-requested-with": "eligiblecalls" }), env: e3, now: NOW, fetchImpl }));
  const r = await (await handleTranslateText({ request: post("/api/translate-text", { lang: "sr", mode: "short", texts: ["site cap"] }, { cookie: ck3, "cf-connecting-ip": "198.51.100.78" }), env: e3, now: NOW, fetchImpl })).json();
  assert.equal(r.limited, true);
});

await t("query-en: kept words without a pass; new words need one", async () => {
  env.DB._db.prepare("INSERT INTO ai_cache (org_id, key, agent, text, model, created_at) VALUES ('_search', 'w:vodama', 'query', 'water', NULL, ?)").run(NOW);
  let r = await (await handleQueryEn({ request: post("/api/query-en", { words: [{ w: "vodama" }] }), env, now: NOW, fetchImpl })).json();
  assert.deepEqual(r, { en: { vodama: "water" } });
  r = await (await handleQueryEn({ request: post("/api/query-en", { words: [{ w: "vodama" }, { w: "pcelarstvo" }] }), env, now: NOW, fetchImpl })).json();
  assert.equal(r.pass, "required");
  assert.deepEqual(r.en, { vodama: "water" });
});

await t("without TURNSTILE_SECRET (local development) no pass is needed", async () => {
  const dev = { ...env, TURNSTILE_SECRET: undefined };
  const r = await (await handleTranslateText({ request: post("/api/translate-text", { lang: "sr", mode: "short", texts: ["dev text"] }), env: dev, now: NOW, fetchImpl })).json();
  assert.deepEqual(r.tr, ["Prevod"]);
});

console.log(`\n${pass} tests passed`);
