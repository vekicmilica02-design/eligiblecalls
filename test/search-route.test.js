// node test/search-route.test.js: search words in English after typing, a changed hash, Back/Forward and a reload.
// Runs the page in headless Chrome against the local preview (test/server.js, whose test model knows the Serbian
// words zadruga, vodenica and kosnica, which the glossary does not cover), driven over the DevTools protocol with Node's own WebSocket, no packages.
// Chrome: CHROME_BIN, else google-chrome / chromium on PATH. Without Chrome the test is skipped, unless REQUIRE_BROWSER=1.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}/`;

function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  for (const c of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try { return execFileSync("which", [c], { encoding: "utf8" }).trim(); } catch { /* next */ }
  }
  return null;
}
const chromeBin = findChrome();
if (!chromeBin) {
  if (process.env.REQUIRE_BROWSER === "1") { console.log("FAIL no Chrome found"); process.exit(1); }
  console.log("search-route: skipped (no Chrome; set CHROME_BIN)"); process.exit(0);
}

const procs = [];
const tmp = mkdtempSync(path.join(tmpdir(), "ec-chrome-"));
const cleanup = () => { for (const p of procs) { try { p.kill("SIGKILL"); } catch { /* gone */ } } try { rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } };
process.on("exit", cleanup);

const waitLine = (proc, stream, re, ms) => new Promise((res, rej) => {
  let buf = "";
  const t = setTimeout(() => rej(new Error("timeout waiting for " + re + "\n" + buf.slice(-2000))), ms);
  proc[stream].on("data", (d) => { buf += d; const m = re.exec(buf); if (m) { clearTimeout(t); res(m); } });
  proc.on("exit", (c) => { clearTimeout(t); rej(new Error(`exited ${c}\n` + buf.slice(-2000))); });
});

const server = spawn(process.execPath, [path.join(HERE, "server.js")], { env: { ...process.env, PORT: String(PORT), AI_MODE: "ok" }, stdio: ["ignore", "pipe", "pipe"] });
procs.push(server);
await waitLine(server, "stdout", /preview on/, 20000);

const chrome = spawn(chromeBin, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  "--disable-extensions", "--remote-debugging-port=0", `--user-data-dir=${tmp}`, "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
procs.push(chrome);
const wsUrl = (await waitLine(chrome, "stderr", /DevTools listening on (ws:\/\/\S+)/, 20000))[1];

// Minimal DevTools protocol client (flattened sessions).
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const waiting = new Map(); const listeners = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  else if (m.method) listeners.forEach((f) => f(m));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S("Page.enable"); await S("Runtime.enable");
// In every document: count the requests to /api/query-en, and hold back the answer for a word listed in window.__slow.
await S("Page.addScriptToEvaluateOnNewDocument", { source: `
  window.__qen = []; window.__slow = [];
  const f0 = window.fetch;
  window.fetch = async function (u, o) {
    if (String(u).includes("/api/query-en")) {
      const words = JSON.parse(o.body).words.map((x) => x.w); window.__qen.push(words);
      const r = await f0.apply(this, arguments);
      if (words.some((w) => window.__slow.includes(w))) await new Promise((ok) => setTimeout(ok, 2500));
      return r;
    }
    return f0.apply(this, arguments);
  };` });

const ev = async (expr) => {
  const r = await S("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (expr, what, ms = 10000) => {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { v = await ev(expr).catch(() => undefined); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("timeout: " + what + " (last value " + JSON.stringify(v) + ")");
};
const loaded = () => new Promise((res) => { const f = (m) => { if (m.method === "Page.loadEventFired" && m.sessionId === sessionId) { listeners.splice(listeners.indexOf(f), 1); res(); } }; listeners.push(f); });
// Ready: the result count is shown and the search module has read its glossary (the page's own state is private).
const READY = `!!document.getElementById("q") && /\\d+ calls?\\b/.test(document.body.innerText)
  && performance.getEntriesByType("resource").some((e) => e.name.includes("glossary-sr-en.json"))`;
const settle = () => new Promise((r) => setTimeout(r, 300));
const go = async (url) => { const l = loaded(); await S("Page.navigate", { url }); await l; await until(READY, "data and search module"); await settle(); };
const reload = async () => { const l = loaded(); await S("Page.reload", { ignoreCache: true }); await l; await until(READY, "data after reload"); await settle(); };
const state = () => ev(`({ hash: decodeURIComponent(location.hash), q: document.getElementById("q") && document.getElementById("q").value,
  also: document.body.innerText.match(/Also searched in English:[^\\n]*/)?.[0] || "", asked: window.__qen })`);
const alsoHas = (word) => `((document.body).innerText.match(/Also searched in English:[^\\n]*/) || [""])[0].includes(${JSON.stringify(word)})`;
const quiet = (ms = 1200) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

try {
  await t("1. typed search: the address follows and an unknown word is asked once", async () => {
    await go(BASE);
    await ev(`(() => { const i = document.getElementById("q"); i.value = "vodenica"; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await until(alsoHas("watermill"), "English for vodenica");
    const s = await state();
    assert.equal(s.hash, "#s?q=vodenica");
    assert.deepEqual(s.asked, [["vodenica"]]);
  });

  await t("2. changed hash without a reload: the new word is asked, results follow", async () => {
    await ev(`location.hash = "#s?q=kosnica"`);
    await until(alsoHas("beehive"), "English for kosnica");
    const s = await state();
    assert.equal(s.q, "kosnica");
    assert.deepEqual(s.asked, [["vodenica"], ["kosnica"]]);
  });

  await t("3. Back and Forward: earlier search restored, nothing asked twice", async () => {
    await ev(`history.back()`);
    await until(`document.getElementById("q").value === "vodenica"`, "back to vodenica");
    await until(alsoHas("watermill"), "English for vodenica after Back");
    await ev(`history.forward()`);
    await until(`document.getElementById("q").value === "kosnica"`, "forward to kosnica");
    await until(alsoHas("beehive"), "English for kosnica after Forward");
    await quiet();
    assert.equal((await state()).asked.length, 2, "no repeated requests");
  });

  await t("4. reloading a search address asks for its word in the new page", async () => {
    await ev(`history.replaceState(null, "", location.pathname + "#s?q=zadruga")`);
    await reload();
    await until(alsoHas("cooperative"), "English for zadruga after reload");
    const s = await state();
    assert.equal(s.q, "zadruga");
    assert.deepEqual(s.asked, [["zadruga"]]);
  });

  await t("5. repeated searches with different unknown words; a late answer does not replace a newer search", async () => {
    // the answer for vodenica arrives 2.5 s late; kosnica is searched meanwhile
    await ev(`window.__slow = ["vodenica"]; location.hash = "#s?q=vodenica"`);
    await until(`window.__qen.length === 2`, "request for vodenica sent");
    await ev(`location.hash = "#s?q=kosnica"`);
    await until(alsoHas("beehive"), "English for kosnica");
    await quiet(3000);  // the late vodenica answer has arrived by now
    let s = await state();
    assert.equal(s.q, "kosnica");
    assert.ok(s.also.includes("beehive") && !s.also.includes("watermill"), s.also);
    assert.equal(s.hash, "#s?q=kosnica");
    // the late answer was kept: going back shows it without a new request
    await ev(`history.back()`);
    await until(alsoHas("watermill"), "kept English for vodenica");
    await ev(`location.hash = "#s?q=zadruga"`);
    await until(alsoHas("cooperative"), "English for zadruga");
    await quiet();
    s = await state();
    assert.deepEqual(s.asked, [["zadruga"], ["vodenica"], ["kosnica"]], "each word asked once");
  });
} finally {
  try { ws.close(); } catch { /* closed */ }
  cleanup();
}
console.log(`\n${pass} tests passed`);
process.exit(0);
