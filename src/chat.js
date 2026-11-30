// POST /api/chat handler. Shared by the Pages Function and the local test server.
import { cleanRequest, buildMessages, dataAnswer, estTokens, LIMITS } from "./core.js";
import { parseGlossary } from "../site/org/query.js";
import { workersAI, groq, groqModels, neurons, ProviderError } from "./providers.js";
import { utcDay, nextReset, getUsage, addUsage, groqKey, groqTokens, visitorHit, visitorUndo, visitorHash } from "./budget.js";

let INDEX = null;
async function loadIndex(env, url) {
  if (INDEX) return INDEX;
  const r = await env.ASSETS.fetch(new URL("/data/index.json", url));
  if (!r.ok) throw new Error("index " + r.status);
  INDEX = await r.json();
  return INDEX;
}
// Serbian to English glossary (site/org/glossary-sr-en.json): Serbian words of the question also rank calls by their
// English equivalents. Without it the question is ranked as written.
let GLOSS;
async function loadGloss(env, url) {
  if (GLOSS !== undefined) return GLOSS;
  try { const r = await env.ASSETS.fetch(new URL("/org/glossary-sr-en.json", url)); GLOSS = r.ok ? parseGlossary(await r.json()) : null; } catch { GLOSS = null; }
  return GLOSS;
}
export function _resetIndex() { INDEX = null; GLOSS = undefined; }

// The calls an answer cut at the time limit did not get to: title, ID and official page of each.
function cutList(items, lang) {
  const head = lang === "sr" ? "\n\n**Odgovor je prekinut zbog vremenskog ograničenja. Svi pozivi koji odgovaraju pitanju:**" : "\n\n**The answer was cut at the time limit. All calls that match the question:**";
  return head + "\n" + items.map((h) => `- ${h.c.t} (${h.c.id}): [${lang === "sr" ? "zvanična stranica" : "official page"}](${h.c.u})`).join("\n");
}
const num = (v, d) => (v !== undefined && v !== "" && !isNaN(+v) ? +v : d);
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function verifyTurnstile(env, token, ip, fetchImpl) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET); form.append("response", token); if (ip) form.append("remoteip", ip);
  const r = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const j = await r.json().catch(() => ({}));
  return !!j.success;
}

export async function handleChat({ request, env, waitUntil = (p) => p, now = Date.now(), fetchImpl = fetch }) {
  if (env.CHAT_ENABLED === "false") return json({ error: "disabled" }, 503);
  const len = +(request.headers.get("content-length") || 0);
  if (len > 80000) return json({ error: "too_large" }, 413);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const req = cleanRequest(body);
  if (req.error) return json({ error: req.error }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!(await verifyTurnstile(env, req.turnstile, ip, fetchImpl))) return json({ error: "verification" }, 403);

  const db = env.DB || null;
  const day = utcDay(now);
  const [index, gloss] = await Promise.all([loadIndex(env, request.url), loadGloss(env, request.url)]);
  const built = buildMessages(index, req, now, { gloss });
  const tokIn = estTokens(built.messages.map((m) => m.content).join("\n"));
  const maxOut = LIMITS.maxOutput;

  const usage = await getUsage(db, day);
  const neuronBudget = num(env.DAILY_NEURON_BUDGET, 9000);
  const wModel = env.AI_MODEL || "@cf/meta/llama-4-scout-17b-16e-instruct";
  // Fallback chain: Workers AI, then each Groq model with daily tokens left. A Groq model whose
  // per-minute limit is smaller than the request gets the same question with fewer matching calls
  // (built only when that model is actually tried, to keep CPU time low).
  let order = [];
  if (env.AI && usage["workers-ai"].neurons + neurons(wModel, tokIn, maxOut) <= neuronBudget) order.push({ provider: "workers-ai", built, maxOut });
  if (env.GROQ_API_KEY) {
    for (const g of groqModels(env)) {
      if (groqTokens(usage, g.model) + Math.min(tokIn + maxOut, 0.9 * g.tpm) <= g.budget) order.push({ provider: "groq", model: g.model, budget: g.budget, tpm: g.tpm, built, maxOut });
    }
  }
  const fit = (o) => {
    let t = tokIn;
    for (const [limit, full] of [[6, 3], [4, 2]]) {
      if (t + o.maxOut <= 0.9 * o.tpm) return true;
      o.built = buildMessages(index, req, now, { limit, full, gloss }); o.maxOut = Math.min(maxOut, 800);
      t = estTokens(o.built.messages.map((m) => m.content).join("\n"));
    }
    return t + o.maxOut <= 0.9 * o.tpm;
  };
  if (!order.length) return json({ error: "resting", resetAt: new Date(nextReset(now)).toISOString() }, 503);
  // Speed: Groq streams several times faster than Workers AI, so the public chat asks a Groq model first while that
  // model has used less than CHAT_GROQ_FIRST_SHARE of its daily budget (default 0.5). The rest of each budget stays for
  // the workspace's evaluations (which also prefer Groq) and for fallback. Same chain, same budgets: only the order changes.
  const fastShare = num(env.CHAT_GROQ_FIRST_SHARE, 0.5);
  if (fastShare > 0) {
    const fast = order.filter((o) => o.provider === "groq" && groqTokens(usage, o.model) + Math.min(tokIn + maxOut, 0.9 * o.tpm) <= fastShare * o.budget);
    if (fast.length) order = [...fast, ...order.filter((o) => !fast.includes(o))];
  }

  const perVisitor = num(env.DAILY_VISITOR_LIMIT, 10);
  const vhash = await visitorHash(ip, day, env.HASH_SALT || "eligiblecalls");
  const count = await visitorHit(db, day, vhash);
  if (count > perVisitor) return json({ error: "visitor_limit", limit: perVisitor, resetAt: new Date(nextReset(now)).toISOString() }, 429);

  // Time limits. Measured on 30 Nov 2026: Groq answered in about 3 s; Workers AI (llama-4-scout) took 139 and 163 s for
  // a full answer, after Groq had hit its per-minute limit. So an AI answer must start within CHAT_ANSWER_START_S
  // (default 20 s) in all: each provider gets at most its own first-token limit (CHAT_FIRST_TOKEN_S for Groq,
  // CHAT_WORKERS_FIRST_TOKEN_S for Workers AI) and never more than what is left of that budget. A Groq model that is
  // only over its per-minute limit is asked again after the wait Groq names, when that wait fits in the budget. Workers
  // AI gets the short call list and at most CHAT_WORKERS_MAX_OUT tokens. No answer streams longer than
  // CHAT_MAX_SECONDS or stays silent for CHAT_STALL_S; a cut answer ends with the list of all matching calls. When no
  // AI answer starts in time, the visitor gets the matching calls straight from the data (core.js dataAnswer) at once,
  // with a plain note that the AI explanation is missing, instead of an error after a long wait.
  const tStart = Date.now();
  const firstMs = { groq: num(env.CHAT_FIRST_TOKEN_S, 10) * 1000, "workers-ai": num(env.CHAT_WORKERS_FIRST_TOKEN_S, 15) * 1000 };
  const startMs = num(env.CHAT_ANSWER_START_S, 20) * 1000;
  const busyWaitMs = num(env.CHAT_BUSY_WAIT_S, 8) * 1000;
  const totalMs = num(env.CHAT_MAX_SECONDS, 45) * 1000;
  const stallMs = num(env.CHAT_STALL_S, 15) * 1000;
  const startLeft = () => startMs - (Date.now() - tStart);
  const workersOut = Math.min(maxOut, num(env.CHAT_WORKERS_MAX_OUT, 600));
  const within = (p, ms, onLate) => new Promise((res, rej) => {
    const tm = setTimeout(() => { try { if (onLate) onLate(); } catch { /* ignore */ } rej(new ProviderError("timeout")); }, Math.max(1, ms));
    p.then((v) => { clearTimeout(tm); res(v); }, (e) => { clearTimeout(tm); rej(e); });
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // One provider: the request and its first words within the time limit. Returns the run and the first piece of text.
  const attempt = async (o) => {
    const t0 = Date.now(), limit = Math.min(firstMs[o.provider] || firstMs.groq, startLeft()), ac = new AbortController();
    if (limit <= 0) throw new ProviderError("timeout");
    if (o.provider === "workers-ai" && !o.short) { o.built = buildMessages(index, req, now, { limit: 6, full: 3, gloss }); o.maxOut = workersOut; o.short = true; }
    const start = o.provider === "workers-ai" ? workersAI(env, o.built.messages, o.maxOut) : groq(env, o.built.messages, o.maxOut, fetchImpl, o.model, ac.signal);
    const r = await within(start, limit, () => { ac.abort(); start.then((x) => x.cancel && x.cancel(), () => {}); });
    const it = r.stream[Symbol.asyncIterator]();
    const first = await within(it.next(), limit - (Date.now() - t0), () => { ac.abort(); if (r.cancel) r.cancel(); });
    if (first.done) throw new ProviderError("empty");
    return { run: r, it, first: first.value };
  };

  let got = null, used = null, lastErr = null, busy = false;
  const busyList = [];
  const fail = (o, e) => {
    lastErr = e;
    const code = e instanceof ProviderError ? e.code : "";
    if (code === "busy") { busy = true; if (o.provider === "groq") busyList.push({ o, after: e.retryAfter }); }
    // Allowance used up outside our counter: mark it as spent for today.
    if (code === "quota" && o.provider === "workers-ai") waitUntil(addUsage(db, day, "workers-ai", neuronBudget, 0).catch(() => {}));
    if (code === "quota" && o.provider === "groq") waitUntil(addUsage(db, day, groqKey(o.model), 0, o.budget).catch(() => {}));
    // A Workers AI request given up after the time limit may still have used neurons: count the prompt.
    if (code === "timeout" && o.provider === "workers-ai") waitUntil(addUsage(db, day, "workers-ai", neurons(wModel, estTokens(o.built.messages.map((m) => m.content).join("\n")), 0), 0).catch(() => {}));
  };
  // A Groq model over its per-minute limit, asked again once after the wait it named.
  const retryBusy = async () => {
    const b = busyList.filter((x) => x.after !== null && x.after * 1000 <= busyWaitMs).sort((x, y) => x.after - y.after)[0];
    busyList.length = 0;
    if (!b || b.after * 1000 + 200 > startLeft() - Math.min(2000, startMs / 10)) return false;   // the wait and time to start must fit
    await sleep(b.after * 1000 + 200);
    try { got = await attempt(b.o); used = b.o; return true; } catch (e) { fail(b.o, e); return false; }
  };
  for (const o of order) {
    if (startLeft() <= 0) break;
    if (o.provider === "workers-ai" && busyList.length && (await retryBusy())) break;
    if (o.provider === "groq" && !fit(o)) continue;
    try { got = await attempt(o); used = o; break; } catch (e) { fail(o, e); }
  }
  if (!got && busyList.length) await retryBusy();
  const run = got && got.run;
  const enc = new TextEncoder();
  const sse = (events) => new Response(events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""), { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
  if (!run) {
    await visitorUndo(db, day, vhash).catch(() => {});   // no AI answer was started: the message is not counted
    const quota = lastErr instanceof ProviderError && lastErr.code === "quota";
    const reason = busy ? "busy" : quota ? "quota" : lastErr instanceof ProviderError && lastErr.code === "timeout" ? "timeout" : "error";
    // The matching calls from the data, at once (CHAT_DATA_FALLBACK=false restores the plain error).
    if (env.CHAT_DATA_FALLBACK !== "false") {
      return sse([{ meta: { provider: "data", country: built.country, calls: built.hits } }, { d: dataAnswer(index, built.items, now, built.country, req.lang) }, { done: true, provider: "data", fallback: reason, ms: Date.now() - tStart }]);
    }
    if (busy) return json({ error: "rate_limited" }, 429);
    return json({ error: quota ? "resting" : "provider_error", resetAt: quota ? new Date(nextReset(now)).toISOString() : undefined }, 503);
  }
  const usageKey = run.provider === "groq" ? groqKey(run.model) : run.provider;

  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  const send = (obj) => w.write(enc.encode("data: " + JSON.stringify(obj) + "\n\n"));
  const pump = (async () => {
    let out = "";
    try {
      await send({ meta: { provider: run.provider, model: run.model, country: used.built.country, calls: used.built.hits } });
      // Small batches instead of one event per token: fewer writes, less CPU time.
      let buf = got.first, cut = false;
      out = got.first;
      for (;;) {
        const left = Math.min(stallMs, totalMs - (Date.now() - tStart));
        let n;
        try { n = left > 0 ? await within(got.it.next(), left) : null; } catch { n = null; }
        if (!n) { cut = true; if (run.cancel) run.cancel(); break; }
        if (n.done) break;
        out += n.value; buf += n.value;
        if (buf.length >= 48 || buf.includes("\n")) { await send({ d: buf }); buf = ""; }
      }
      if (buf) await send({ d: buf });
      // Cut at the time limit: the visitor still gets every matching call, from the data.
      if (cut) await send({ d: cutList(used.built.items, req.lang) });
      await send({ done: true, provider: run.provider, truncated: cut || !!(run.truncated && run.truncated()), ...(cut ? { timeLimit: true } : {}) });
    } catch (e) {
      try { await send({ error: "interrupted" }); } catch {}
    } finally {
      try { await w.close(); } catch {}
      const u = run.usage() || { in: estTokens(used.built.messages.map((m) => m.content).join("\n")), out: estTokens(out) };
      const n = run.provider === "workers-ai" ? neurons(run.model, u.in, u.out) : 0;
      await addUsage(db, day, usageKey, n, u.in + u.out).catch(() => {});
    }
  })();
  waitUntil(pump);
  return new Response(readable, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

export async function handleHealth({ env, now = Date.now() }) {
  const db = env.DB || null;
  const day = utcDay(now);
  let usage = null;
  try { usage = await getUsage(db, day); } catch { usage = null; }
  const wModel = env.AI_MODEL || "@cf/meta/llama-4-scout-17b-16e-instruct";
  const est = neurons(wModel, 5000, LIMITS.maxOutput);
  const wOk = !!env.AI && (!usage || usage["workers-ai"].neurons + est <= num(env.DAILY_NEURON_BUDGET, 9000));
  const gOk = !!env.GROQ_API_KEY && groqModels(env).some((g) => !usage || groqTokens(usage, g.model) + Math.min(6000, 0.9 * g.tpm) <= g.budget);
  return json({
    ok: true,
    chat: env.CHAT_ENABLED !== "false" && (wOk || gOk),
    resting: env.CHAT_ENABLED !== "false" && !!(env.AI || env.GROQ_API_KEY) && !wOk && !gOk,
    resetAt: new Date(nextReset(now)).toISOString(),
    turnstile: !!env.TURNSTILE_SECRET,
    visitorLimit: num(env.DAILY_VISITOR_LIMIT, 10),
  });
}
