// Visitor pass for the public AI endpoints (/api/translate-text, /api/query-en).
//
// Kept translations are answered to everyone. A request that would reach the model needs either a signed-in session
// or a visitor pass: a short-lived cookie the browser gets once from POST /api/pass after a Cloudflare Turnstile check.
// The cookie is "<id>.<expiry>.<signature>" (HMAC-SHA256 with PASS_SECRET, else HASH_SALT); nothing is stored server-side.
// Each pass has its own daily number of model requests (counted in rate_limits under "pass:<id>"), on top of the
// existing per-IP limits, and all anonymous model requests share a site-wide daily cap (ANON_AI_PER_DAY, default 400).
// Without TURNSTILE_SECRET (local development) no pass is required, the same as the chat's Turnstile check.

import { verifyTurnstile, bump, utcDay, cookie, randomToken, json } from "./org/http.js";
import { currentUser } from "./org/auth.js";

export const PASS_COOKIE = "ec_pass";
const num = (v, d) => (v !== undefined && v !== "" && !isNaN(+v) ? +v : d);
const passHours = (env) => Math.min(24, Math.max(1, num(env.PASS_HOURS, 6)));
const enc = new TextEncoder();

async function hmac(env, text) {
  const secret = env.PASS_SECRET || env.HASH_SALT || "eligiblecalls";
  const key = await crypto.subtle.importKey("raw", enc.encode("pass|" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Comparison that takes the same time whatever the first differing character.
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function makePass(env, now) {
  const id = randomToken(12), exp = now + passHours(env) * 3600000;
  const body = `${id}.${exp}`;
  return { value: `${body}.${await hmac(env, body)}`, id, exp };
}

// The pass id when the cookie is genuine and not expired, else null.
export async function readPass(request, env, now) {
  const v = cookie(request, PASS_COOKIE);
  if (!v || v.length > 200) return null;
  const m = /^([A-Za-z0-9_-]{8,40})\.(\d{10,16})\.([A-Za-z0-9_-]{20,90})$/.exec(v);
  if (!m) return null;
  if (!(+m[2] > now)) return null;
  return same(m[3], await hmac(env, `${m[1]}.${m[2]}`)) ? m[1] : null;
}

// Requests from a page on another site are refused (browsers always send Origin on POST).
export function sameOrigin(request) {
  const o = request.headers.get("origin");
  return !o || o === new URL(request.url).origin;
}

// POST /api/pass  { turnstile }  ->  Set-Cookie ec_pass
export async function handlePass({ request, env, now = Date.now(), fetchImpl = fetch }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  if (request.headers.get("x-requested-with") !== "eligiblecalls") return json({ error: "csrf" }, 403);
  let body; try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const token = body && typeof body.turnstile === "string" ? body.turnstile.slice(0, 4000) : "";
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (env.TURNSTILE_SECRET && !token) return json({ error: "verification" }, 403);
  if (!(await verifyTurnstile(env, token, ip, fetchImpl))) return json({ error: "verification" }, 403);
  const p = await makePass(env, now);
  const ttl = Math.round((p.exp - now) / 1000);
  return json({ ok: true, ttl }, 200, { "set-cookie": `${PASS_COOKIE}=${p.value}; Path=/api/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ttl}` });
}

// Decides whether this request may reach the model. kind: "text" or "search" (separate per-pass counters).
// Returns { ok: true, who } or { ok: false, reason } where reason is "pass" (get a pass, then ask again) or "limited".
export async function modelGate(request, env, now, kind) {
  if (!env.TURNSTILE_SECRET) return { ok: true, who: "dev" };
  const db = env.DB || null;
  if (db) {
    try { if (await currentUser(request, env, now)) return { ok: true, who: "user" }; } catch { /* no session tables: anonymous */ }
  }
  const id = await readPass(request, env, now);
  if (!id) return { ok: false, reason: "pass" };
  if (db) {
    const day = utcDay(now);
    const perPass = kind === "search" ? num(env.SEARCH_TRANSLATIONS_PER_DAY, 30) : num(env.TEXT_TRANSLATIONS_PER_DAY, 80);
    if ((await bump(db, day, `pass:${kind}:${id}`)) > perPass) return { ok: false, reason: "limited" };
    if ((await bump(db, day, "anon-ai")) > num(env.ANON_AI_PER_DAY, 400)) return { ok: false, reason: "limited" };
  }
  return { ok: true, who: "pass" };
}
