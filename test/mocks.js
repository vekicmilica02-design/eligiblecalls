// Test doubles for the Cloudflare bindings: D1 (on node:sqlite), ASSETS, Workers AI and Groq.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function mockD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(path.join(ROOT, "schema.sql"), "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) || null,
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  // D1 batch: statements run in one transaction, all or nothing.
  const batch = async (list) => {
    db.exec("BEGIN");
    try { const out = []; for (const s of list) out.push(/^\s*select/i.test(s._sql) ? await s.all() : await s.run()); db.exec("COMMIT"); return out; }
    catch (e) { db.exec("ROLLBACK"); throw e; }
  };
  const wrap = (sql, args) => Object.assign(stmt(sql, args), { _sql: sql, bind: (...a) => wrap(sql, a) });
  return { prepare: (sql) => wrap(sql, []), batch, _db: db };
}

export function mockAssets() {
  return { fetch: async (u) => {
    const p = new URL(u).pathname;
    try { return new Response(readFileSync(path.join(ROOT, "site", p))); } catch { return new Response("nf", { status: 404 }); }
  } };
}

export function sseStream(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(enc.encode("data: " + JSON.stringify(x) + "\n\n")); c.enqueue(enc.encode("data: [DONE]\n\n")); c.close(); } });
}

// A stream that waits `first` ms before its first chunk and `gap` ms between chunks (slow or stalled providers).
export function slowStream(chunks, first = 0, gap = 0) {
  const enc = new TextEncoder(); let i = 0;
  return new ReadableStream({ async pull(c) {
    await new Promise((r) => setTimeout(r, i === 0 ? first : gap));
    if (i < chunks.length) c.enqueue(enc.encode("data: " + JSON.stringify(chunks[i++]) + "\n\n")); else { c.enqueue(enc.encode("data: [DONE]\n\n")); c.close(); }
  } });
}

// Workers AI double. mode: "ok" | "quota" | "openai" (OpenAI-format chunks) | "slow" (opts.first ms before the first
// words, opts.gap ms between pieces, opts.pieces pieces)
export function mockAI(mode = "ok", seen = [], opts = {}) {
  return { run: async (model, input) => {
    seen.push({ model, input });
    if (mode === "slow") return slowStream([...Array.from({ length: opts.pieces || 3 }, (_, i) => ({ response: "Slow part " + i + ". " })), { response: "", usage: { prompt_tokens: 4000, completion_tokens: 300 } }], opts.first || 0, opts.gap || 0);
    if (mode === "quota") throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
    const sys = input.messages[0].content;
    const ids = [...sys.matchAll(/^### (\S+)/gm)].map((m) => m[1]).slice(0, 2);
    const text = `Shortlist: ${ids.join(", ")}`;
    if (mode === "openai") return sseStream([{ choices: [{ delta: { content: text.slice(0, 10) } }] }, { choices: [{ delta: { content: text.slice(10) } }] }, { choices: [], usage: { prompt_tokens: 4000, completion_tokens: 300 } }]);
    return sseStream([{ response: text.slice(0, 10) }, { response: text.slice(10) }, { response: "", usage: { prompt_tokens: 4000, completion_tokens: 300 } }]);
  } };
}

// groqByModel: { "<model>": [status, "error message"] } to fail chosen models of the Groq chain, "empty" for an
// answer without any text, or "cut" for an answer stopped at max_tokens.
export function mockFetch(log = [], { groqStatus = 200, turnstileOk = true, groqByModel = {} } = {}) {
  return async (url, init) => {
    log.push({ url, init });
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: turnstileOk }));
    if (String(url).includes("groq.com")) {
      const model = JSON.parse(init.body).model;
      const how = groqByModel[model];
      // { busyOnce: seconds }: one per-minute 429 that names the wait, then answers. { first: ms }: slow first words.
      if (how && how.busyOnce !== undefined) {
        how.calls = (how.calls || 0) + 1;
        if (how.calls === 1) return new Response(JSON.stringify({ error: { message: `Rate limit reached for model \`${model}\` on tokens per minute (TPM): Limit 8000, Used 7000, Requested 5000. Please try again in ${how.busyOnce}s.` } }), { status: 429 });
      }
      if (how && how.first !== undefined) {
        if (init.signal && init.signal.aborted) throw new Error("aborted");
        return new Response(slowStream([{ choices: [{ delta: { content: "From Groq, late." } }] }, { choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 200 } } }], how.first), { headers: { "content-type": "text/event-stream" } });
      }
      if (how && (how.busyOnce !== undefined)) return new Response(sseStream([{ choices: [{ delta: { content: "From Groq after the wait." } }] }, { choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 200 } } }]), { headers: { "content-type": "text/event-stream" } });
      if (groqByModel[model] === "empty") return new Response(sseStream([{ choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 0 } } }]), { headers: { "content-type": "text/event-stream" } });
      if (groqByModel[model] === "cut") return new Response(sseStream([{ choices: [{ delta: { content: "A long answer that" } }] }, { choices: [{ delta: {}, finish_reason: "length" }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 900 } } }]), { headers: { "content-type": "text/event-stream" } });
      if (Array.isArray(groqByModel[model])) return new Response(JSON.stringify({ error: { message: groqByModel[model][1] } }), { status: groqByModel[model][0] });
      if (groqStatus !== 200) return new Response('{"error":{"message":"rate limit"}}', { status: groqStatus });
      return new Response(sseStream([{ choices: [{ delta: { content: "From Groq." } }] }, { choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 200 } } }]), { headers: { "content-type": "text/event-stream" } });
    }
    return new Response("unexpected " + url, { status: 500 });
  };
}

export async function readSSE(res) {
  const txt = await res.text();
  return txt.split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
}
