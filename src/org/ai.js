// One non-streaming model call for the Organization Intelligence agents, through the same providers and
// daily budgets as the assistant. Organisation work may use only a share of each daily budget
// (ORG_BUDGET_SHARE, default 0.6), so the public assistant keeps working, and each user has a daily
// number of AI actions (ORG_AI_PER_USER, default 20). `agent` names the function that asks (extract, research, ideas,
// fit, proposal, evaluate, official, translate) and is only used for the usage counters.
//
// Provider order: Workers AI, then Cerebras (only when CEREBRAS_API_KEY is set), then the Groq chain. With
// prefer: "fast" (evaluations) Cerebras and Groq come first and Workers AI last.
//
// accept: optional check of an answer; a refused answer moves on to the next provider (see below).
//
// charge: false (the parts of a full application after its plan, src/org/proposal.js) asks the model without using one of
// the user's daily AI actions; the site's provider budgets still apply.
//
// Answer cache (table ai_cache, migration 0008): a caller that passes `cacheOrg` gets the stored answer for exactly the
// same prompt (agent, output limit and every message, as a SHA-256 key) made for the same organisation in the last
// AI_CACHE_DAYS days (default 30). A stored answer uses no AI action and no provider allowance. The caller decides
// whether an answer is worth keeping and calls `r.keep()` after checking it. Rows belong to the organisation and are
// deleted with it (src/org/api.js deleteOrg). Without the table the cache is skipped.

import { assertGated, GATE_POLICY } from "./modelgate.js";
import { workersAI, groq, groqModels, cerebras, cerebrasModel, neurons, ProviderError } from "../providers.js";
import { getUsage, addUsage, groqKey, groqTokens } from "../budget.js";
import { estTokens } from "../core.js";
import { HttpError, utcDay } from "./http.js";

const num = (v, d) => (v !== undefined && v !== "" && !isNaN(+v) ? +v : d);

export async function userAllowance(env, userId, now) {
  const day = utcDay(now);
  const r = await env.DB.prepare("SELECT count FROM ai_usage WHERE day = ? AND user_id = ?").bind(day, userId).first();
  const limit = num(env.ORG_AI_PER_USER, 20);
  return { used: r ? r.count : 0, limit };
}

// ---------- answer cache ----------
const cacheDays = (env) => Math.max(0, num(env.AI_CACHE_DAYS, 30));
// Remediation 12 (X8): the key includes the gate policy, so an answer stored under another admission policy is never reused.
export async function cacheKey(agent, maxOut, messages) {
  const data = new TextEncoder().encode(JSON.stringify([GATE_POLICY, agent, maxOut, messages.map((m) => [m.role, m.content])]));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function cacheGet(db, orgId, key, since) {
  try { return await db.prepare("SELECT text, model FROM ai_cache WHERE org_id = ? AND key = ? AND created_at > ?").bind(orgId, key, since).first(); }
  catch { return null; } // table not created yet (migration 0008): no cache
}
async function cachePut(db, orgId, key, agent, text, model, now, days) {
  try {
    await db.prepare("INSERT INTO ai_cache (org_id, key, agent, text, model, created_at) VALUES (?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(org_id, key) DO UPDATE SET text = excluded.text, model = excluded.model, created_at = excluded.created_at").bind(orgId, key, agent, text, model || null, now).run();
    if (Math.random() < 0.05) await db.prepare("DELETE FROM ai_cache WHERE created_at < ?").bind(now - days * 864e5).run();
  } catch { /* no table: nothing kept */ }
}
// The action is reserved before the model is asked and given back if no provider answered, so two requests running at
// the same time cannot both pass the limit.
async function reserveUser(env, userId, now, limit) {
  const r = await env.DB.prepare("INSERT INTO ai_usage (day, user_id, count) VALUES (?, ?, 1) ON CONFLICT(day, user_id) DO UPDATE SET count = count + 1 RETURNING count").bind(utcDay(now), userId).first();
  if (r && r.count > limit) { await releaseUser(env, userId, now); return false; }
  return true;
}
const provKey = (o) => (o.provider === "groq" ? groqKey(o.model) : o.provider === "cerebras" ? "cerebras:" + o.model : "workers-ai");
const releaseUser = (env, userId, now) => env.DB.prepare("UPDATE ai_usage SET count = MAX(0, count - 1) WHERE day = ? AND user_id = ?").bind(utcDay(now), userId).run();

// stopOnBusy: when the first provider in the order is at its per-minute limit (HTTP 429), the request ends with ai_busy
// so the caller can wait and ask the same model again, instead of the answer coming from a weaker model. Off by default.
// check(text): like accept, but returns null for a usable answer or a short reason (no answer text) that goes into the
// provider failure log; the next provider is asked. whole: an answer cut at the output limit (the provider's
// truncated()) is refused, never read as if it were complete. maxOutLong: when Workers AI cut its answer at maxOut, it is
// asked once more with this larger limit (its per-minute limits do not depend on the output limit) before the next
// provider; the hosted providers keep maxOut, so their per-minute limits still admit the request.
export async function complete({ env, userId, messages, agent = "other", maxOut = 1500, now = Date.now(), fetchImpl = fetch, waitUntil = (p) => p, cacheOrg = null, fresh = false, prefer = null, charge = true, accept = null, check = null, whole = false, maxOutLong = 0, stopOnBusy = false, onlyCache = null }) {
  // Remediation 12: a prompt of an agent that carries organisation content must come from the model gate
  // (src/org/modelgate.js); checked before the cache or any provider is used.
  try { assertGated(agent, messages); } catch (e) { throw new HttpError(500, e.code || "gate_bypass"); }
  const db = env.DB;
  const day = utcDay(now);
  const tokIn = estTokens(messages.map((m) => m.content).join("\n"));
  const days = cacheDays(env);
  const key = cacheOrg && days > 0 ? await cacheKey(agent, maxOut, messages) : null;
  if (key && !fresh) {
    const hit = await cacheGet(db, cacheOrg, key, now - days * 864e5);
    if (hit && hit.text) {
      // Counted as "cache:<agent>" (requests and tokens not spent), so the administration page shows what the cache saves.
      waitUntil(addUsage(db, day, "cache:" + agent, 0, tokIn + estTokens(hit.text)).catch(() => {}));
      return { text: hit.text, provider: "cache", model: hit.model || null, cached: true, keep: async () => {} };
    }
  }
  // onlyCache (Quick setup, December 2026): a stored answer may be used, no provider may be asked (the reading's
  // allowance is used up); the error code names why.
  if (onlyCache) throw new HttpError(429, String(onlyCache));
  const a = charge ? await userAllowance(env, userId, now) : { used: 0, limit: Infinity };
  if (a.used >= a.limit) throw new HttpError(429, "ai_user_limit", { limit: a.limit });
  const reserve = () => (charge ? reserveUser(env, userId, now, a.limit) : Promise.resolve(true));
  const share = num(env.ORG_BUDGET_SHARE, 0.6);
  const usage = await getUsage(db, day);
  const wModel = env.AI_MODEL || "@cf/meta/llama-4-scout-17b-16e-instruct";
  let order = [];
  if (env.AI && usage["workers-ai"].neurons + neurons(wModel, tokIn, maxOut) <= share * num(env.DAILY_NEURON_BUDGET, 9000)) order.push({ provider: "workers-ai" });
  const cb = cerebrasModel(env);
  if (cb && tokIn + maxOut <= 0.9 * cb.tpm && ((usage["cerebras:" + cb.model] || {}).tokens || 0) + tokIn + maxOut <= share * cb.budget) order.push({ provider: "cerebras", model: cb.model, budget: cb.budget });
  if (env.GROQ_API_KEY) for (const g of groqModels(env)) {
    if (tokIn + maxOut > 0.9 * g.tpm) continue; // larger than the model's per-minute limit
    if (groqTokens(usage, g.model) + tokIn + maxOut <= share * g.budget) order.push({ provider: "groq", model: g.model, budget: g.budget });
  }
  // prefer "fast": the hosted providers (Cerebras, Groq) before Workers AI, for long answers a user waits for.
  if (prefer === "fast") order = [...order.filter((o) => o.provider !== "workers-ai"), ...order.filter((o) => o.provider === "workers-ai")];
  if (!order.length) throw new HttpError(503, "ai_resting");
  if (!(await reserve())) throw new HttpError(429, "ai_user_limit", { limit: a.limit });

  const errs = [];
  let longTried = false;
  for (let i = 0; i < order.length; i++) {
    const o = order[i], lim = o.maxOut || maxOut;
    try {
      const run = o.provider === "workers-ai" ? await workersAI(env, messages, lim) : o.provider === "cerebras" ? await cerebras(env, messages, lim, fetchImpl, o.model) : await groq(env, messages, lim, fetchImpl, o.model);
      let text = "";
      for await (const t of run.stream) text += t;
      const u = run.usage() || { in: tokIn, out: estTokens(text) };
      const used = o.provider === "workers-ai" ? neurons(run.model, u.in, u.out) : 0;
      await addUsage(db, day, provKey(o), used, u.in + u.out).catch(() => {});
      // The same use again under the agent that asked for it ("agent:<name>"), so the administration page can show
      // which function spends the daily allowance. Counters only; no text is stored.
      await addUsage(db, day, "agent:" + agent, used, u.in + u.out).catch(() => {});
      // An empty answer is a provider failure: the next provider is asked instead of returning nothing.
      if (!text.trim()) throw new ProviderError("empty", 0, "empty answer");
      // accept(text): the caller's check of the answer (complete, valid, right language). An answer it refuses is a
      // failure of that provider, so the next one is asked instead of the request failing.
      if (accept && !accept(text)) throw new ProviderError("bad_answer", 0, "answer refused by the caller's check, " + text.length + " chars");
      const cut = whole && typeof run.truncated === "function" && run.truncated();
      const why = cut ? "truncated" : check ? check(text) : null;
      if (why) throw new ProviderError("bad_answer", 0, `unusable answer (${String(why).slice(0, 120)}), ${text.length} chars, ${u.out} tokens out of ${lim}`);
      return { text, provider: run.provider, model: run.model, keep: () => (key ? cachePut(db, cacheOrg, key, agent, text, run.model, now, days) : Promise.resolve()) };
    } catch (e) {
      errs.push(e);
      // Workers AI cut or spoiled its answer at the normal limit: asked once more with the larger limit, if the day's
      // neuron budget still allows it, before the next provider
      if (!longTried && maxOutLong > maxOut && o.provider === "workers-ai" && !o.maxOut && e instanceof ProviderError && e.code === "bad_answer"
        && (await getUsage(db, day).then((u2) => u2["workers-ai"].neurons + neurons(wModel, tokIn, maxOutLong) <= share * num(env.DAILY_NEURON_BUDGET, 9000)).catch(() => false))) {
        longTried = true;
        order.splice(i + 1, 0, { provider: "workers-ai", maxOut: maxOutLong });
      }
      // Shown in the Pages Functions log: which provider failed and why (status and the provider's short message).
      console.warn("org ai: provider failed", o.provider, o.model || "", (e && e.code) || "", (e && e.status) || "", String((e && e.detail) || (e && e.message) || "").slice(0, 200));
      if (e instanceof ProviderError && e.code === "quota") {
        waitUntil(addUsage(db, day, provKey(o), o.provider === "workers-ai" ? num(env.DAILY_NEURON_BUDGET, 9000) : 0, o.provider === "workers-ai" ? 0 : o.budget).catch(() => {}));
      }
      if (stopOnBusy && i === 0 && e instanceof ProviderError && e.code === "busy" && e.status === 429) {
        if (charge) await releaseUser(env, userId, now).catch(() => {});
        throw new HttpError(503, "ai_busy", { model: o.model || o.provider });
      }
    }
  }
  if (charge) await releaseUser(env, userId, now).catch(() => {});   // nothing answered: the action is not used
  // A per-minute limit anywhere in the chain is reported as such (the request can be repeated shortly), even when a
  // later provider failed for another reason: the last error alone hid it.
  if (errs.length && errs.every((e) => e instanceof ProviderError && e.code === "bad_answer")) throw new HttpError(502, "ai_bad_answer");
  throw new HttpError(503, errs.some((e) => e instanceof ProviderError && e.code === "busy") ? "ai_busy" : "ai_unavailable");
}

// The JSON object of a reading's answer (documents and websites, src/org/extract.js), read strictly: {value, why}.
// Only the encoding of the answer is repaired, never its content: a raw line break or other control character inside a
// string (a quote copied from a PDF across lines) is escaped, a backslash that starts no JSON escape is doubled, and a
// comma before a closing bracket is dropped. An answer whose object never closes (cut at the output limit) is
// "incomplete" and is refused, as is any other answer JSON cannot read. why names the failure without answer text, for
// the provider failure log.
// Two more encoding faults of real answers (Workers AI, 16 December 2026: complete answers that JSON could not read) are
// repaired: a straight double quote inside a string (a name in quotation marks copied from a document) is escaped when
// the next character after it is not one that can follow a closing quote (, } ] :), and a missing comma between two
// members ("..." "next": ...) is inserted. The characters of the answer are kept; every quote is still checked against
// the source text afterwards (src/org/extract.js verifyFields), so a wrong repair can only drop a value, never admit one.
const AFTER_STRING = /^\s*([,}\]:]|$)/;
const SMART = /[“”„‟«»]/;
// JSON's own error, without any text of the answer: its kind, the position when JSON gives one, and the class of the
// unexpected character (a punctuation mark as itself, a letter or digit as "letter" or "digit").
const jsonErrorKind = (e) => {
  const m = String((e && e.message) || "");
  const kind = (m.match(/^(Unexpected token|Unexpected end of JSON input|Unexpected non-whitespace character after JSON|Unterminated string|Bad control character|Bad escaped character|Expected [a-z ',}\]:]{1,40}?(?= after| in|$)|Expected [a-z ]{1,30})/i) || [])[1] || "error";
  const pos = (m.match(/position (\d+)/) || [])[1];
  const tok = (m.match(/^Unexpected token '(.)'/u) || [])[1];
  const cls = tok === undefined ? "" : /\p{L}/u.test(tok) ? " letter" : /\d/.test(tok) ? " digit" : " " + JSON.stringify(tok);
  return kind + cls + (pos ? " at " + pos : "");
};
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
export function readJsonAnswer(text) {
  const s = String(text || "");
  const start = s.indexOf("{");
  if (start < 0) return { value: null, why: "no_object" };
  const stack = [];
  let inStr = false, delim = '"', esc = false, out = "";
  const last = () => (out.match(/(\S)\s*$/) || [])[1] || "";
  // where the next token is a value (after ":" or "[", or after "," in a list) or a key (after "{" or "," in an object)
  const valuePos = () => { const l = last(); return l === ":" || l === "[" || (l === "," && stack[stack.length - 1] === "["); };
  const keyPos = () => { const l = last(); return l === "{" || (l === "," && stack[stack.length - 1] === "{"); };
  const openString = (d) => {
    // a string right after a closed string, object, list, number or literal (only white space between): the comma
    // between the two is missing
    if (/["}\]\d]\s*$|(true|false|null)\s*$/.test(out)) out = out.replace(/\s*$/, (w) => "," + w);
    inStr = true; delim = d; out += '"';
  };
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) { esc = false; out += /["\\/bfnrtu]/.test(ch) ? ch : "\\" + ch; continue; }
      if (ch === "\\") { esc = true; out += ch; continue; }
      const next = s.slice(i + 1, i + 40);
      // quotes joined across the closing quote ("first part" ... "second part"): one string, as the prompt asks
      const join = (ch === '"' || (delim !== '"' && (ch === "'" || SMART.test(ch)))) && next.match(/^\s*(\.{2,}|…)\s*["'“”„‟«»]/);
      if (join) { out += " ... "; i += join[0].length; continue; }
      const closes = delim === '"' ? ch === '"' : delim === "'" ? ch === "'" : SMART.test(ch);
      if (closes && (AFTER_STRING.test(next) || (delim === '"' && /^\s*"/.test(next)))) { inStr = false; out += '"'; continue; }
      if (ch === '"') { out += '\\"'; continue; }   // a straight quote inside the text
      const c = ch.charCodeAt(0);
      out += c >= 0x20 ? ch : c === 10 ? "\\n" : c === 13 ? "\\r" : c === 9 ? "\\t" : "\\u" + c.toString(16).padStart(4, "0");
      continue;
    }
    if (/\s/.test(ch)) { out += ch; continue; }
    if (ch === '"') { openString('"'); continue; }
    // typographic or single quotes used as a string's quotes, where a key or a value starts
    if ((SMART.test(ch) || ch === "'") && (valuePos() || keyPos())) { openString(ch === "'" ? "'" : "smart"); continue; }
    // quotes joined outside the string ("first part" ... "second part"): one string, as the prompt asks
    if ((ch === "." || ch === "…") && last() === '"') {
      const m = s.slice(i).match(/^(\.{2,}|…)\s*"/);
      if (m) { out = out.replace(/"\s*$/, " ... "); inStr = true; delim = '"'; i += m[0].length - 1; continue; }
    }
    if (valuePos() && !/[{["\]]/.test(ch)) {
      const lit = s.slice(i).match(/^(true|false|null)(?![\p{L}\d])/u);
      if (lit) { out += lit[1]; i += lit[1].length - 1; continue; }
      // a bare value (a word, or a number with words: "25 volontera", "2014."): up to the next , } ] or line end
      const m = s.slice(i).match(/^[^,}\]\n]*/);
      const raw = m[0].replace(/\s+$/, "");
      out += NUMBER.test(raw) ? raw : JSON.stringify(raw);
      i += raw.length - 1; continue;
    }
    if (ch === "{" || ch === "[") { if (/["}\]\d]\s*$|(true|false|null)\s*$/.test(out) && ch === "{") out = out.replace(/\s*$/, (w) => "," + w); stack.push(ch); out += ch; continue; }
    if (ch === "}" || ch === "]") {
      // a comma right before the closing bracket (outside strings): dropped
      out = out.replace(/,\s*$/, "");
      stack.pop();
      if (!stack.length) {
        if (ch !== "}") return { value: null, why: "syntax" };
        let v;
        try { v = JSON.parse(out + ch); } catch (e) { return { value: null, why: "syntax: " + jsonErrorKind(e) }; }
        return v && typeof v === "object" && !Array.isArray(v) ? { value: v, why: null } : { value: null, why: "not_object" };
      }
      out += ch; continue;
    }
    out += ch;
  }
  return { value: null, why: "incomplete" };
}
// The check of a reading's answer (the check option of complete): null when it is one whole JSON object with a "fields" object, or
// an empty object (the source states nothing). An object of another shape (no "fields", no "identity") is refused: its
// values would otherwise be dropped without notice.
export function readingAnswerProblem(text) {
  const a = readJsonAnswer(text);
  if (!a.value) return a.why;
  if (!Object.keys(a.value).length) return null;
  const f = a.value.fields;
  if (f !== undefined && (f === null || typeof f !== "object" || Array.isArray(f))) return "fields_not_object";
  if (f === undefined && !(a.value.identity && typeof a.value.identity === "object")) return "no_fields";
  return null;
}

// First JSON object in a model answer (models sometimes wrap it in a code fence or add a sentence). An object that is
// not strict JSON gets one repair (repairJson); a braced word in a sentence before the object is skipped.
export function parseJsonObject(text) {
  const s = String(text || "");
  let from = 0;
  for (let tries = 0; tries < 4; tries++) {
    const start = s.indexOf("{", from);
    if (start < 0) return null;
    const end = objectEnd(s, start);
    // cut: an object inside it is never taken for the answer
    const body = end < 0 ? closeCut(s, start) : s.slice(start, end + 1);
    if (body === null) return null;
    try { return JSON.parse(body); } catch { /* repaired below */ }
    try { return JSON.parse(repairJson(body)); } catch { /* the next object after this one */ }
    if (end < 0) return null;
    from = end + 1;
  }
  return null;
}
// Why an answer gives no JSON object, without its text (for the provider failure log): no brace, an object never
// closed (cut), or the first place strict JSON fails after the repair.
export function jsonProblem(text) {
  const s = String(text || ""), start = s.indexOf("{");
  if (start < 0) return "no object";
  const end = objectEnd(s, start), closed = end < 0 ? closeCut(s, start) : s.slice(start, end + 1);
  if (closed === null) return `object not closed (ends ${JSON.stringify(s.trimEnd().slice(-1))})`;
  const body = repairJson(closed);
  try { JSON.parse(body); return "object at " + start + " ok"; }
  catch (e) {
    const msg = String(e.message || ""), m = /position (\d+)/.exec(msg), at = m ? +m[1] : -1;
    // the parser's own words without the quoted answer text; the character at the place, when it names one
    const words = msg.replace(/"(?:[^"\\]|\\.)*"/g, "...").slice(0, 60);
    return `invalid at ${at} of ${body.length}: ${words}` + (at >= 0 ? ` (char ${JSON.stringify(body[at])})` : "");
  }
}
// A quote mark at k ends its string only when a comma, colon, bracket, line break or the end follows it; otherwise it is
// a quotation inside the text (the "D4G" platform).
function quoteEnds(s, k) { let m = k + 1; while (m < s.length && /[ \t\r]/.test(s[m])) m++; return m >= s.length || /[,:}\]\n]/.test(s[m]); }
// Index of the brace that closes the object opened at start (strings in either quote skipped), or -1. An answer that
// ends right after a closing bracket with at most two closing brackets missing gets them (a model that forgot the
// last one); an answer that stops anywhere else is cut and stays unread.
function objectEnd(s, start) {
  const stack = [];
  let q = null;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === "\\") i++; else if (ch === q && quoteEnds(s, i)) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") { if (stack[stack.length - 1] !== ch) continue; stack.pop(); if (!stack.length) return i; }   // a closer of the wrong kind is a slip
  }
  return -1;
}
function closeCut(s, start) {
  const stack = [];
  let q = null;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === "\\") i++; else if (ch === q && quoteEnds(s, i)) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if ((ch === "}" || ch === "]") && stack[stack.length - 1] === ch) stack.pop();
  }
  const body = s.slice(start).replace(/\s*(```\s*)?$/, "");
  if (q || !stack.length || stack.length > 2 || !/[}\]]$/.test(body)) return null;
  return body + stack.reverse().join("");
}
// The usual slips of long model answers, outside strings: comments, a comma before a closing bracket, "..." in place
// of items, single-quoted strings, keys and plain words without quotes (M6, T2.1); inside strings: raw line breaks.
export function repairJson(s) {
  let out = "", i = 0;
  const n = s.length, stack = [];
  const valueMissing = () => /:\s*$/.test(out);   // "note": } or "note": , gets null
  while (i < n) {
    const ch = s[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1, str = "";
      // a quote mark is the end of the string only when a comma, colon, bracket or the end follows it; otherwise it is
      // a quotation inside the text (the "D4G" platform) and is escaped
      for (; j < n && !(s[j] === ch && quoteEnds(s, j)); j++) {
        if (s[j] === ch) { str += ch === '"' ? '\\"' : "'"; continue; }
        if (s[j] === "\\" && j + 1 < n) { str += s[j] + s[j + 1]; j++; continue; }
        str += s[j] === "\n" ? "\\n" : s[j] === "\r" ? "" : s[j] === "\t" ? "\\t" : ch === "'" && s[j] === '"' ? '\\"' : s[j];
      }
      out += '"' + (ch === "'" ? str.replace(/\\'/g, "'") : str) + '"';
      i = j + 1; continue;
    }
    if (ch === "/" && s[i + 1] === "/") { while (i < n && s[i] !== "\n") i++; continue; }
    if (ch === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (ch === "." && s.startsWith("...", i)) { i += 3; continue; }
    if (ch === ",") {
      let j = i + 1;
      for (;;) {
        while (j < n && /\s/.test(s[j])) j++;
        if (s.startsWith("...", j)) { j += 3; continue; }
        if (s[j] === ",") { j++; continue; }
        break;
      }
      if (s[j] === "}" || s[j] === "]") { i = j; continue; }
      if (valueMissing()) out += "null";
      if (!/[[{,]$/.test(out.trimEnd())) out += ",";
      i++; continue;
    }
    if (ch === "\u201c") {   // a string in typographic quotes
      const e = s.indexOf("\u201d", i + 1);
      if (e > i) { out += JSON.stringify(s.slice(i + 1, e)); i = e + 1; continue; }
    }
    if (!/[\s{}[\],:]/.test(ch)) {
      // a bare value or key: a number or literal as it is, anything else (P1, M1-M24, 12 PM, 20%, EUR 6M) as a string
      let j = i;
      while (j < n && !/[,}\]:\n]/.test(s[j])) j++;
      const tok = s.slice(i, j).trim();
      out += /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(tok) || ["true", "false", "null"].includes(tok) ? tok : JSON.stringify(tok.replace(/^[\u2018\u2019]+|[\u2018\u2019]+$/g, ""));
      i = j; continue;
    }
    if (ch === "{" || ch === "[") { stack.push(ch === "{" ? "}" : "]"); out += ch; i++; continue; }
    if (ch === "}" || ch === "]") {
      out = out.replace(/,\s*$/, "");   // a comma left before it by a comment
      if (valueMissing()) out += "null";
      // a closing bracket of another kind than the open one is a slip and is dropped (the same rule finds the end)
      if (stack[stack.length - 1] !== ch) { i++; continue; }
      stack.pop(); out += ch; i++; continue;
    }
    out += ch; i++;
  }
  return out;
}
