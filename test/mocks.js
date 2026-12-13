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

// Files under test/fixtures/site are served in place of site/: test data that the data refresh does not change or
// remove (a call that closes is deleted from site/org/call and site/org/elig by the refresh).
export function mockAssets() {
  return { fetch: async (u) => {
    const p = new URL(u).pathname;
    for (const dir of [path.join(ROOT, "test", "fixtures", "site"), path.join(ROOT, "site")]) {
      try { return new Response(readFileSync(path.join(dir, p))); } catch { /* next */ }
    }
    return new Response("nf", { status: 404 });
  } };
}

export function sseStream(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(enc.encode("data: " + JSON.stringify(x) + "\n\n")); c.enqueue(enc.encode("data: [DONE]\n\n")); c.close(); } });
}

// Workers AI double. mode: "ok" | "quota" | "openai" (OpenAI-format chunks)
export function mockAI(mode = "ok", seen = []) {
  return { run: async (model, input) => {
    seen.push({ model, input });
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
      if (groqByModel[model] === "empty") return new Response(sseStream([{ choices: [{ delta: {} }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 0 } } }]), { headers: { "content-type": "text/event-stream" } });
      if (groqByModel[model] === "cut") return new Response(sseStream([{ choices: [{ delta: { content: "A long answer that" } }] }, { choices: [{ delta: {}, finish_reason: "length" }], x_groq: { usage: { prompt_tokens: 3000, completion_tokens: 900 } } }]), { headers: { "content-type": "text/event-stream" } });
      if (groqByModel[model]) return new Response(JSON.stringify({ error: { message: groqByModel[model][1] } }), { status: groqByModel[model][0] });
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

// A fingerprint secret for local tests only (src/org/fingerprint.js). Never used by the deployed site: production reads
// ORG_FINGERPRINT_KEY from its own secret store and, without it, refuses document passages rather than fall back.
// Format (remediation 6, A5-8): base64url of 32 random bytes, without padding (43 characters). These two values are the
// SHA-256 of fixed test strings, so they are reproducible and have the same form as a real key.
export const TEST_FINGERPRINT_KEY = "xSqb8oK1BeUwHf0QG59mFDMD0UBmkpxwOognUZH8dBc";
export const TEST_FINGERPRINT_KEY_2 = "8gil1HY4n3WSzKWS6GIFsmTfyDZAWs5WpyoNtQoYi6U";
