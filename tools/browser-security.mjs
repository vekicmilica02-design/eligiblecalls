// Required browser security suites (PCFA-09, AUD-PCFA-05 and AUD-PCFA-08; PCFA-10, AUD09-N04 to N07). npm run test:browser;
// CI job "browser-security".
//   node tools/browser-security.mjs [--out DIR] [--suites a,b] [--inventory test/e2e/security-suites.json]
// Every suite listed in the inventory runs against a fresh local test server (node test/e2e/server.mjs: local SQLite,
// scripted model, no network), through test/e2e/_isolated.py, which sends Chrome and Playwright's request client through
// a local proxy that refuses every host other than localhost and refuses other network use of the suite's process.
// Network namespace: with E2E_NETNS=required (CI) or auto (the default), the runner starts itself again inside a new
// network namespace with only the loopback interface (unshare -rn, or sudo -n unshare -n with the user's ids), so nothing
// it starts can reach another host even past a missed layer. With required, not getting one is a failure (exit 2);
// E2E_NETNS=off skips it.
// Before every suite, the isolation probe runs against that suite's server; a failing probe fails the run. A suite passes
// only when:
//   - its file exists and is not empty;
//   - it exits 0 within the time limit, with no traceback and no infrastructure error in its output;
//   - it wrote its result file during this run (the suite's folder is emptied first), the result says it ran to the end,
//     and it records no failed step;
//   - every required scenario named in the inventory was executed and passed, and it recorded no step the inventory does
//     not name (the inventory is exactly the suite's scenarios);
//   - at least one request reached its test server.
// Line counts are not used. A crash (no result, a traceback, an incomplete result) is reported as CRASH, never as a pass
// and never as a failed assertion. The run exits non-zero unless every probe and every suite pass.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Classification of one suite run. Pure: the self-test (test/browser-runner.test.js) checks it without a browser.
// input: { exists, size, exitCode, timedOut, output, result, required, localhost }
//   localhost: the number of requests the suite's test server answered (null when not measured)
//   result: the parsed result file, or null when there is none. Two forms: a list of {step, ok} (older suites) or
//   { complete, crash, steps: [{step, ok}] }. required: the scenario names the inventory requires.
export function classify(r) {
  const out = { status: "PASS", failed: [], missing: [], notes: [] };
  if (!r.exists) return { ...out, status: "MISSING", notes: ["suite file missing"] };
  if (!r.size) return { ...out, status: "EMPTY", notes: ["suite file empty"] };
  if (!Array.isArray(r.required) || !r.required.length) return { ...out, status: "INVENTORY", notes: ["no required scenarios listed"] };
  const output = String(r.output || "");
  const steps = Array.isArray(r.result) ? r.result : r.result && Array.isArray(r.result.steps) ? r.result.steps : null;
  const crashed = r.timedOut || /Traceback \(most recent call last\)/.test(output) || r.result === null || steps === null
    || (r.result && !Array.isArray(r.result) && (r.result.complete !== true || r.result.crash || (Array.isArray(r.result.crashes) && r.result.crashes.length))) || (typeof r.exitCode !== "number");
  if (steps) {
    for (const s of steps) if (!s || s.ok !== true) out.failed.push(String(s && s.step));
    const passed = new Set(steps.filter((s) => s && s.ok === true).map((s) => String(s.step)));
    const seen = new Set(steps.map((s) => String(s && s.step)));
    for (const n of r.required) if (!seen.has(n)) out.missing.push(n); else if (!passed.has(n) && !out.failed.includes(n)) out.failed.push(n);
    out.unlisted = [...seen].filter((n) => !r.required.includes(n));
  }
  if (r.timedOut) out.notes.push("time limit reached");
  if (r.result === null) out.notes.push("no result file (the suite did not run to its end)");
  if (r.result && !Array.isArray(r.result) && r.result.crash) out.notes.push("crash: " + String(r.result.crash).slice(0, 300));
  if (r.result && !Array.isArray(r.result) && Array.isArray(r.result.crashes)) for (const c of r.result.crashes) out.notes.push("crash in " + c.scenario + ": " + String(c.error).split("\n").filter(Boolean).pop());
  if (crashed) return { ...out, status: "CRASH" };
  if (r.exitCode !== 0) out.notes.push("exit code " + r.exitCode);
  if (out.failed.length || r.exitCode !== 0) return { ...out, status: "FAIL" };
  if (out.missing.length) return { ...out, status: "INCOMPLETE" };
  if (out.unlisted && out.unlisted.length) return { ...out, status: "INVENTORY", notes: [...out.notes, `steps not in the inventory: ${out.unlisted.length}`] };
  if (r.localhost === 0) return { ...out, status: "FAIL", notes: [...out.notes, "no request reached the test server"] };
  if (!steps || !steps.length) return { ...out, status: "INCOMPLETE", notes: ["no step recorded"] };
  return out;
}

export function loadInventory(file = path.join(ROOT, "test/e2e/security-suites.json")) {
  const inv = JSON.parse(readFileSync(file, "utf8"));
  if (!inv || !Array.isArray(inv.suites) || !inv.suites.length) throw new Error("inventory: no suites");
  for (const s of inv.suites) if (!s.suite || !s.result || !Array.isArray(s.required) || !s.required.length) throw new Error("inventory: incomplete entry " + JSON.stringify(s).slice(0, 80));
  return inv;
}

// The local proxy: refuses every request (plain HTTP and CONNECT) and records the host.
function denyProxy() {
  const log = [];
  const srv = http.createServer((req, res) => { log.push({ kind: "http", host: (() => { try { return new URL(req.url).host; } catch { return req.headers.host || "?"; } })(), at: Date.now() }); res.writeHead(403, { "content-type": "text/plain" }); res.end("blocked by the browser test runner"); });
  srv.on("connect", (req, sock) => { log.push({ kind: "connect", host: req.url, at: Date.now() }); sock.end("HTTP/1.1 403 Forbidden\r\n\r\n"); });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, log, url: `http://127.0.0.1:${srv.address().port}` })));
}
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function startServer(port, logFile, outboundLog) {
  const env = { ...process.env, E2E_REQUEST_LOG: logFile, E2E_OUTBOUND_LOG: outboundLog, ORG_AI_PER_USER: "200", ADMIN_EMAILS: "legacy-tester@example.org,eval-admin@example.org" };
  const child = spawn(process.execPath, ["test/e2e/server.mjs", String(port)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let up = false; child.stdout.on("data", (d) => { if (/local test server/.test(String(d))) up = true; });
  for (let i = 0; i < 100 && !up; i++) await wait(100);
  if (!up) { child.kill(); throw new Error("test server did not start"); }
  return child;
}
function run(cmd, args, { env, timeoutMs }) {
  return new Promise((ok) => {
    const child = spawn(cmd, args, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "", timedOut = false;
    child.stdout.on("data", (d) => (output += d)); child.stderr.on("data", (d) => (output += d));
    const t = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs);
    child.on("close", (code, signal) => { clearTimeout(t); ok({ exitCode: code === null ? null : code, signal, timedOut, output }); });
  });
}
const lines = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean) : []);
function localhostCounts(logFile) {
  const c = { total: 0, "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 };
  if (!existsSync(logFile)) return c;
  for (const l of readFileSync(logFile, "utf8").split("\n").filter(Boolean)) { const s = +l.split("\t")[0]; c.total++; c[`${Math.floor(s / 100)}xx`] = (c[`${Math.floor(s / 100)}xx`] || 0) + 1; }
  return c;
}

// Starts this runner again inside a new network namespace with only the loopback interface. Returns null when this process
// is already inside one (E2E_IN_NETNS=1) or E2E_NETNS=off; otherwise the exit code of the run inside the namespace, or
// "unavailable" when no namespace could be made.
function inNamespace(argv) {
  const mode = process.env.E2E_NETNS || "auto";
  if (process.env.E2E_IN_NETNS === "1" || mode === "off") return null;
  const self = fileURLToPath(import.meta.url), lo = path.join(ROOT, "tools/netns-lo.py");
  const inner = `python3 -I '${lo}' && E2E_IN_NETNS=1 exec '${process.execPath}' '${self}' ${argv.map((a) => `'${String(a).replace(/'/g, "")}'`).join(" ")}`;
  const tries = [["unshare", ["-rn", "--", "sh", "-c", inner]]];
  if (process.getuid && process.getuid() !== 0) {
    // privileged namespace, then back to this user's ids before anything else runs (CI runners have passwordless sudo)
    const drop = `setpriv --reuid=${process.getuid()} --regid=${process.getgid()} --init-groups env HOME='${process.env.HOME || ""}' PATH='${process.env.PATH || ""}' `;
    tries.push(["sudo", ["-n", "--preserve-env", "unshare", "-n", "--", "sh", "-c", `python3 -I '${lo}' && E2E_IN_NETNS=1 exec ${drop}'${process.execPath}' '${self}' ${argv.map((a) => `'${String(a).replace(/'/g, "")}'`).join(" ")}`]]);
  }
  for (const [cmd, args] of tries) {
    const check = spawnSync(cmd, [...args.slice(0, args.indexOf("--")), "--", "true"], { stdio: "ignore" });
    if (check.status !== 0) continue;
    console.log(`network namespace: ${cmd} ${args.slice(0, args.indexOf("--")).join(" ")}`);
    const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env: process.env });
    return r.status === null ? 1 : r.status;
  }
  return "unavailable";
}

// The isolation probe against one running test server (test/e2e/_isolated.py --probe). Every check uses targets that cannot
// reach anything even if a layer were missing (TEST-NET addresses, .invalid names, a local redirect).
async function probe(env, base, logDir, proxy) {
  const n0 = proxy.log.length;
  const r = await run("python3", ["test/e2e/_isolated.py", "--probe", base], { env: { ...env, E2E_DENY_LOG: path.join(logDir, "probe-refused-in-process.log") }, timeoutMs: 120000 });
  let res = null; try { res = JSON.parse(r.output.trim().split("\n").pop()); } catch {}
  const hosts = proxy.log.slice(n0).map((x) => x.host);
  const want = {
    localhost: (v) => v === 200,
    chrome_flag: (v) => v === "refused",
    // plain HTTP: the proxy's own 403 page; HTTPS: the tunnel is refused (net::ERR_TUNNEL_CONNECTION_FAILED)
    nav_testnet: (v) => /^blocked/.test(String(v)) || v === "loaded: 403", nav_invalid: (v) => /^blocked/.test(String(v)),
    client_request: (v) => v === 403, client_route_fetch: (v) => v === 403,
    checked_request: (v) => v === "refused", checked_route_fetch: (v) => v === "refused", redirect_request: (v) => v === 302,
    python_socket: (v) => v === "refused", python_raw_socket: (v) => v === "refused", python_sendto: (v) => v === "refused",
    python_dns: (v) => v === "refused", python_gethostbyname: (v) => v === "refused", python_process: (v) => v === "refused", python_system: (v) => v === "refused",
    server_outbound: (v) => v === "refused",
  };
  const failed = res ? Object.entries(want).filter(([k, f]) => !f(res[k])).map(([k]) => `${k}=${JSON.stringify(res[k])}`) : ["no probe result"];
  // the proxy must have received Chrome's two navigations and the client's two requests
  for (const [h, n] of [["198.51.100.7", 1], ["isolation-probe.invalid", 1], ["192.0.2.1", 2]]) if (hosts.filter((x) => x.split(":")[0] === h).length < n) failed.push(`proxy did not receive ${h}`);
  const netns = !!res && res.netns_routes === 0 && /^errno /.test(String(res.netns_direct));
  if (process.env.E2E_IN_NETNS === "1" && !netns) failed.push(`network namespace not effective: routes ${res && res.netns_routes}, direct ${res && res.netns_direct}`);
  return { ok: !failed.length, failed, netns, result: res, refused_hosts: [...new Set(hosts)], exit: r.exitCode };
}

async function main() {
  const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const ns = inNamespace(argv);
  if (ns === "unavailable" && process.env.E2E_NETNS === "required") { console.log("FAIL no network namespace could be made (E2E_NETNS=required): unshare -rn and sudo -n unshare -n both failed"); process.exit(2); }
  if (typeof ns === "number") process.exit(ns);
  if (ns === "unavailable") console.log("note: no network namespace (unshare not permitted); the isolation layers of test/e2e/_isolated.py apply");
  const out = path.resolve(arg("--out") || path.join(ROOT, "browser-security-result"));
  const inv = loadInventory(arg("--inventory") ? path.resolve(arg("--inventory")) : undefined);
  const only = arg("--suites") ? arg("--suites").split(",") : null;
  // --suites narrows the run (mutation runs); a name that is not in the inventory, or a run of no suite, is a failure
  const unknown = (only || []).filter((n) => !inv.suites.some((x) => x.suite === n));
  if (unknown.length || (only && !only.length)) { console.log("FAIL --suites names no listed suite:", unknown.join(", ") || "(empty)"); process.exit(1); }
  mkdirSync(out, { recursive: true }); rmSync(path.join(out, "summary.json"), { force: true });
  const report = { started: new Date().toISOString(), netns: process.env.E2E_IN_NETNS === "1", probes: [], suites: [], blocked: [], ok: false };
  const finish = (code) => { report.finished = new Date().toISOString(); writeFileSync(path.join(out, "summary.json"), JSON.stringify(report, null, 1)); process.exit(code); };
  // prerequisites: not having them is a failure, not a skip
  const chrome = "/usr/bin/google-chrome";
  const py = spawnSync("python3", ["-c", "import playwright; print('ok')"], { encoding: "utf8" });
  if (!existsSync(chrome) || py.stdout.trim() !== "ok") { report.error = `prerequisites missing: chrome ${existsSync(chrome)}, python playwright ${py.stdout.trim() === "ok"}`; console.log("FAIL", report.error); finish(2); }
  const proxy = await denyProxy();
  const env = { ...process.env, E2E_DENY_PROXY: proxy.url, PYTHONDONTWRITEBYTECODE: "1",
    HTTP_PROXY: proxy.url, HTTPS_PROXY: proxy.url, http_proxy: proxy.url, https_proxy: proxy.url, ALL_PROXY: proxy.url, all_proxy: proxy.url,
    NO_PROXY: "localhost,127.0.0.1,::1", no_proxy: "localhost,127.0.0.1,::1" };
  let bad = 0;
  for (const s of inv.suites.filter((x) => !only || only.includes(x.suite))) {
    const file = path.join(ROOT, "test/e2e", s.suite + ".py"), dir = path.join(out, s.suite);
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });   // no result of an earlier run is read
    const exists = existsSync(file), size = exists ? statSync(file).size : 0;
    let r = { exitCode: null, timedOut: false, output: "" }, result = null, counts = null, pr = null;
    let n1 = proxy.log.length; const reqLog = path.join(dir, "localhost-requests.log"), outLog = path.join(dir, "server-outbound-refused.log");
    if (exists && size) {
      const port = await freePort(), srv = await startServer(port, reqLog, outLog);
      pr = await probe(env, `http://localhost:${port}`, dir, proxy);
      report.probes.push({ suite: s.suite, ...pr });
      console.log(`${pr.ok ? "ok  " : "FAIL"} isolation probe before ${s.suite}${pr.netns ? " (network namespace: no route)" : ""}${pr.ok ? "" : ": " + pr.failed.join("; ").slice(0, 300)}`);
      if (!pr.ok) { srv.kill(); finish(1); }
      rmSync(reqLog, { force: true }); rmSync(outLog, { force: true });   // the probe's own requests are not the suite's
      n1 = proxy.log.length;
      const startedAt = Date.now();
      r = await run("python3", ["test/e2e/_isolated.py", file, `http://localhost:${port}`, dir], { env: { ...env, E2E_DENY_LOG: path.join(dir, "refused-in-process.log") }, timeoutMs: (s.timeoutMinutes || 25) * 60000 });
      srv.kill(); await wait(300);
      const rf = path.join(dir, s.result);
      if (existsSync(rf) && statSync(rf).mtimeMs >= startedAt - 1000) { try { result = JSON.parse(readFileSync(rf, "utf8")); } catch { result = null; } }
      counts = localhostCounts(reqLog);
    }
    writeFileSync(path.join(dir, "output.log"), r.output);
    const c = classify({ exists, size, exitCode: r.exitCode, timedOut: r.timedOut, output: r.output, result, required: s.required, localhost: counts ? counts.total : null });
    const blocked = proxy.log.slice(n1).map((x) => x.host);
    // refusals made before a request reached Playwright or a socket (test/e2e/_isolated.py layers 2 and 3), and the server's
    const inProcess = lines(path.join(dir, "refused-in-process.log")).map((l) => l.split("\t")[1] || l);
    const serverRefused = lines(outLog).map((l) => l.split("\t")[1] || l);
    blocked.push(...inProcess, ...serverRefused);
    const row = { suite: s.suite, status: c.status, exit: r.exitCode, timedOut: r.timedOut, required: s.required.length,
      steps: Array.isArray(result) ? result.length : result && result.steps ? result.steps.length : 0, failed: c.failed, missing: c.missing, unlisted: c.unlisted || [], notes: c.notes,
      localhost: counts, blocked_external: blocked.length, blocked_hosts: [...new Set(blocked)], refused_in_process: inProcess.length, server_outbound_refused: serverRefused.length };
    report.suites.push(row); if (c.status !== "PASS") bad++;
    console.log(`${c.status === "PASS" ? "ok  " : "FAIL"} ${s.suite}: ${c.status}; required ${row.required}, steps ${row.steps}, failed ${c.failed.length}, missing ${c.missing.length}, not in inventory ${row.unlisted.length}; localhost ${counts ? counts.total : 0} (5xx ${counts ? counts["5xx"] : 0}); refused: proxy ${blocked.length - inProcess.length - serverRefused.length}, in process ${inProcess.length}, test server ${serverRefused.length}`);
    for (const f of c.failed.slice(0, 5)) console.log("     failed:", f.slice(0, 160));
    for (const m of c.missing.slice(0, 5)) console.log("     missing:", m.slice(0, 160));
    for (const m of (c.unlisted || []).slice(0, 5)) console.log("     not in the inventory:", m.slice(0, 160));
    for (const n of c.notes.slice(0, 3)) console.log("     note:", String(n).slice(0, 200));
  }
  report.blocked = [...new Set([...proxy.log.map((x) => x.host), ...report.suites.flatMap((x) => x.blocked_hosts)])];
  report.ok = bad === 0;
  console.log(`suites ${report.suites.length}, not passing ${bad}; network namespace ${report.netns ? "yes" : "no"}; refused hosts: ${report.blocked.join(", ") || "none"}`);
  proxy.srv.close();
  finish(bad ? 1 : 0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error("FAIL runner:", e && e.stack || e); process.exit(2); });
