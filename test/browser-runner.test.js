// node test/browser-runner.test.js  (no browser: checks the classification and the wiring of the browser security runner)
// PCFA-09 (AUD-PCFA-05, AUD-PCFA-08): tools/browser-security.mjs decides whether a browser security suite passed. These cases
// check that a missing, empty, hollow, crashed or partial suite never counts as passing, that a crash is not reported as a
// failed assertion (and so never as a mutant kill), and that the suites, the runner, npm and CI stay wired together.
// Cases BR-01 to BR-15 and BR-INV-01 to BR-INV-05.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classify, loadInventory } from "../tools/browser-security.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const REQ = ["S1 first scenario", "S2 second scenario"];
const steps = (...xs) => xs.map(([step, ok]) => ({ step, ok }));
const full = (s) => ({ complete: true, crash: null, crashes: [], steps: s });
const base = { exists: true, size: 1000, exitCode: 0, timedOut: false, output: "", required: REQ };

t("BR-01 a missing suite file is MISSING, not a pass", () => assert.equal(classify({ ...base, exists: false, size: 0, result: null }).status, "MISSING"));
t("BR-02 an empty suite file is EMPTY, not a pass", () => assert.equal(classify({ ...base, size: 0, result: null }).status, "EMPTY"));
t("BR-03 a hollow suite that prints one 'ok' line and exits 0 without a result is a CRASH, not a pass", () => {
  const c = classify({ ...base, output: "ok  everything\n", result: null });
  assert.equal(c.status, "CRASH");
});
t("BR-04 a run that leaves out a required scenario is INCOMPLETE and names it", () => {
  const c = classify({ ...base, result: full(steps(["S1 first scenario", true], ["other", true])) });
  assert.equal(c.status, "INCOMPLETE"); assert.deepEqual(c.missing, ["S2 second scenario"]);
});
t("BR-05 a failed step is FAIL and is named, even with exit 0", () => {
  const c = classify({ ...base, result: full(steps(["S1 first scenario", true], ["S2 second scenario", false])) });
  assert.equal(c.status, "FAIL"); assert.deepEqual(c.failed, ["S2 second scenario"]);
});
t("BR-06 a traceback in the output is a CRASH even when every recorded step passed", () => {
  const c = classify({ ...base, exitCode: 1, output: "ok  S1\nTraceback (most recent call last):\n  File ...\nKeyError: 'url'\n", result: full(steps(["S1 first scenario", true], ["S2 second scenario", true])) });
  assert.equal(c.status, "CRASH");
});
t("BR-07 a result that did not reach its end, or recorded a crash in a scenario, is a CRASH (not FAIL, not PASS)", () => {
  assert.equal(classify({ ...base, exitCode: 1, result: { complete: false, crash: "Error", crashes: [], steps: steps(["S1 first scenario", false]) } }).status, "CRASH");
  assert.equal(classify({ ...base, exitCode: 1, result: { complete: true, crash: null, crashes: [{ scenario: "S2", error: "TimeoutError" }], steps: steps(["S1 first scenario", true]) } }).status, "CRASH");
});
t("BR-08 a non-zero exit with every step passed is FAIL", () => assert.equal(classify({ ...base, exitCode: 1, result: full(steps(["S1 first scenario", true], ["S2 second scenario", true])) }).status, "FAIL"));
t("BR-09 a run stopped at the time limit is a CRASH", () => assert.equal(classify({ ...base, exitCode: null, timedOut: true, result: null }).status, "CRASH"));
t("BR-10 every required scenario passed, run complete, exit 0: PASS", () => {
  // PCFA-10: an extra step no longer passes (BR-14); the passing case has exactly the required steps
  const c = classify({ ...base, result: full(steps(["S1 first scenario", true], ["S2 second scenario", true])) });
  assert.equal(c.status, "PASS"); assert.deepEqual([c.failed, c.missing, c.unlisted], [[], [], []]);
});
t("BR-11 the older result form (a plain list of steps) is read the same way; without a result file it is a CRASH", () => {
  assert.equal(classify({ ...base, result: steps(["S1 first scenario", true], ["S2 second scenario", true]) }).status, "PASS");
  assert.equal(classify({ ...base, result: steps(["S1 first scenario", true], ["S2 second scenario", false]) }).status, "FAIL");
  assert.equal(classify({ ...base, result: steps(["S1 first scenario", true]) }).status, "INCOMPLETE");
});
t("BR-12 a step counts as passed only when ok is exactly true", () => {
  const c = classify({ ...base, result: full([{ step: "S1 first scenario", ok: "yes" }, { step: "S2 second scenario", ok: 1 }]) });
  assert.equal(c.status, "FAIL"); assert.deepEqual(c.failed.sort(), REQ.slice().sort());
});
t("BR-13 an inventory entry without required scenarios is refused", () => assert.equal(classify({ ...base, required: [], result: full([]) }).status, "INVENTORY"));
t("BR-14 a step the inventory does not name makes the run fail (INVENTORY): the inventory is exactly the suite's scenarios (AUD09-N05)", () => {
  const c = classify({ ...base, result: full(steps(["S1 first scenario", true], ["S2 second scenario", true], ["S3 extra", true])) });
  assert.equal(c.status, "INVENTORY"); assert.deepEqual(c.unlisted, ["S3 extra"]);
});
t("BR-15 a suite whose test server answered no request fails, even with every step passed (AUD09-N04)", () => {
  const c = classify({ ...base, localhost: 0, result: full(steps(["S1 first scenario", true], ["S2 second scenario", true])) });
  assert.equal(c.status, "FAIL"); assert.ok(c.notes.some((n) => /no request reached the test server/.test(n)));
  assert.equal(classify({ ...base, localhost: 12, result: full(steps(["S1 first scenario", true], ["S2 second scenario", true])) }).status, "PASS");
});

const inv = loadInventory();
// PCFA-10 (AUD09-N05): pinned in review; see BR-INV-05
const INVENTORY_SHA256 = "95c64262ef4e6048f2d9409329475ea0bd5395c46ab354e2615fbc013bf8c944";
const REQUIRED_COUNTS = {"trust_sources_r12":  20, "sources_error_r12":  23, "sources_integrity_r12":  84, "sources_lifecycle_r12":  61, "org_routing_r12":  50};
t("BR-INV-01 every required suite file exists, is not empty and carries the security-suite marker; every marked suite is registered", () => {
  const listed = inv.suites.map((s) => s.suite).sort();
  for (const s of inv.suites) {
    const f = path.join(ROOT, "test/e2e", s.suite + ".py");
    assert.ok(statSync(f).size > 0, s.suite + " is empty");
    assert.match(readFileSync(f, "utf8").split("\n")[0], /^# r12-security-suite\b/, s.suite + " lacks the marker");
    assert.equal(s.result, s.suite + ".json");
    assert.ok(s.required.length >= 10, s.suite + ": too few required scenarios");
    assert.equal(new Set(s.required).size, s.required.length, s.suite + ": duplicate required scenario");
  }
  const marked = readdirSync(path.join(ROOT, "test/e2e")).filter((f) => f.endsWith(".py") && readFileSync(path.join(ROOT, "test/e2e", f), "utf8").startsWith("# r12-security-suite")).map((f) => f.replace(/\.py$/, "")).sort();
  assert.deepEqual(listed, marked);
  for (const must of ["trust_sources_r12", "sources_error_r12", "sources_integrity_r12", "sources_lifecycle_r12"]) assert.ok(listed.includes(must), must + " is not registered");
});
t("BR-INV-02 npm: test:browser runs the runner, and validate runs the node tests, the browser suites and the mutants", () => {
  const pj = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts;
  assert.equal(pj["test:browser"], "node tools/browser-security.mjs");
  assert.match(pj.validate, /npm test/); assert.match(pj.validate, /npm run test:browser/); assert.match(pj.validate, /npm run test:mutants/);
  assert.match(pj.test, /node test\/browser-runner\.test\.js/);
});
t("BR-INV-03 CI: the browser-security job runs on every pull request, unconditionally, in a network namespace, and its result decides the job (AUD09-N05)", () => {
  const y = readFileSync(path.join(ROOT, ".github/workflows/test.yml"), "utf8");
  const on = y.split(/\n(?=\S)/).find((b) => /^on:/.test(b));
  assert.ok(on && /^  pull_request:/m.test(on), "the workflow runs on pull requests");
  const job = y.split(/\n  (?=[a-z-]+:\n)/).find((b) => /^browser-security:/.test(b));
  assert.ok(job, "no browser-security job");
  const [head, stepsText] = job.split(/\n    steps:\n/);
  assert.ok(stepsText, "the job has steps");
  assert.doesNotMatch(head, /^\s+(if|continue-on-error|needs):/m, "no condition on the job");
  // re-audit RA-05: nothing set for the whole job or workflow that changes how the steps run (NODE_OPTIONS, a shell)
  assert.doesNotMatch(head, /^    (env|defaults|container|services):/m, "no env, defaults, container or services on the job");
  assert.doesNotMatch(y, /^(env|defaults):/m, "no workflow-level env or defaults");
  const steps = stepsText.replace(/^\s*#.*\n/gm, "").split(/\n(?=      - )/);   // comment lines are not part of a step
  const runs = steps.filter((st) => /npm run test:browser/.test(st));
  assert.equal(runs.length, 1, "exactly one step runs the browser suites");
  const st = runs[0];
  assert.match(st, /^      - run: npm run test:browser -- --out browser-security-result\n        env:\n          E2E_NETNS: required\s*$/, "the exact command, with the namespace required");
  assert.doesNotMatch(st, /\|\||continue-on-error|^\s+if:|--suites|--inventory/m);
  assert.doesNotMatch(job, /continue-on-error|--suites|--inventory|\|\| *true/);
  // the only conditional step is the upload of the results
  for (const x of steps.filter((x) => /^\s+if:/m.test(x))) assert.match(x, /uses: actions\/upload-artifact@[0-9a-f]{40} # v\d/, "a condition only on the artifact upload");
  assert.match(job, /pip install -r test\/e2e\/requirements\.txt/);
  // Remediation 12 final (independent audit FA-07): pull_request without a filter, and the job's steps are exactly these
  // (no step that changes the runner or the suites before they run)
  assert.match(on, /^  pull_request:[ \t]*$/m, "pull_request without settings");
  assert.doesNotMatch(on, /^    (paths|paths-ignore|branches|branches-ignore|types|tags):/m, "no filter on the pull_request trigger");
  const heads = steps.map((x) => {
    const u = x.match(/^      - uses: ([\w-]+\/[\w-]+)@[0-9a-f]{40} # v\d/m); if (u) return "uses " + u[1];
    const r = x.match(/^      (?:- |  )run: (.+)$/m); return r ? "run " + r[1].trim() : "other";
  });
  assert.doesNotMatch(steps[0], /^        with:/m, "checkout of the pull request itself (no ref or repository)");
  assert.deepEqual(heads, ["uses actions/checkout", "uses actions/setup-node", "uses actions/setup-python", "run pip install -r test/e2e/requirements.txt",
    "run test -x /usr/bin/google-chrome && /usr/bin/google-chrome --version", "run npm run test:browser -- --out browser-security-result", "uses actions/upload-artifact"], "the job's steps");
  assert.match(readFileSync(path.join(ROOT, "test/e2e/requirements.txt"), "utf8"), /^playwright==\d+\.\d+\.\d+$/m);
});
t("BR-INV-04 isolation: _isolated.py keeps the browser, Playwright's client and the Python process on localhost; the runner probes before every suite and can require a network namespace (AUD09-N06, N07)", () => {
  const iso = readFileSync(path.join(ROOT, "test/e2e/_isolated.py"), "utf8"), run = readFileSync(path.join(ROOT, "tools/browser-security.mjs"), "utf8"), srv = readFileSync(path.join(ROOT, "test/e2e/server.mjs"), "utf8");
  assert.match(iso, /E2E_DENY_PROXY/);
  assert.match(iso, /^    kw\["proxy"\] = dict\(PROXY\)\n    return _launch\(self, \*a, \*\*kw\)$/m, "the launch option proxy (browser and Playwright's own client)");
  assert.match(iso, /if str\(x\)\.split\("="\)\[0\] not in CHROME_ARGS: refuse/, "Chrome arguments on an allow-list");
  assert.match(iso, /^Route\.fetch = _rfetch$/m); assert.match(iso, /^APIRequest\.new_context = _req_ctx$/m);
  assert.equal((iso.match(/kw\["max_redirects"\] = 0/g) || []).length, 2, "no redirect followed by route.fetch or the request client");
  assert.match(iso, /^_socket\.socket = _socket\.SocketType = GuardedSocket/m);
  assert.match(iso, /for meth in \("connect", "connect_ex", "sendto", "sendmsg"\): setattr\(socket\.socket/);
  assert.match(iso, /for fn in \("getaddrinfo", "gethostbyname", "gethostbyname_ex", "gethostbyaddr"\)/);
  assert.match(iso, /^subprocess\.Popen\.__init__ = _popen$/m);
  assert.match(srv, /^globalThis\.fetch = \(u, o\) => \{/m, "the test server refuses the network");
  assert.match(run, /test\/e2e\/_isolated\.py/); assert.match(run, /if \(!pr\.ok\) \{ srv\.kill\(\); finish\(1\); \}/, "a failing probe stops the run");
  assert.match(run, /pr = await probe\(env, `http:\/\/localhost:\$\{port\}`, dir, proxy\);/, "a probe before every suite");
  assert.match(run, /E2E_NETNS === "required"\) \{ console\.log\("FAIL no network namespace/);
  for (const k of ["chrome_flag", "client_request", "client_route_fetch", "checked_request", "checked_route_fetch", "redirect_request", "python_socket", "python_raw_socket", "python_sendto",
    "python_dns", "python_gethostbyname", "python_process", "python_system", "server_outbound"]) assert.match(run, new RegExp(`\\b${k}: \\(v\\) =>`), "probe condition " + k);
  assert.match(run, /rmSync\(dir, \{ recursive: true, force: true \}\); mkdirSync\(dir/, "the suite's folder is emptied before it runs (AUD09-N04)");
});
t("BR-INV-05 the required scenario lists are pinned: any change to test/e2e/security-suites.json must update this digest in review (AUD09-N05)", () => {
  const digest = createHash("sha256").update(readFileSync(path.join(ROOT, "test/e2e/security-suites.json"))).digest("hex");
  assert.equal(digest, INVENTORY_SHA256, "test/e2e/security-suites.json changed: review the required lists, then update INVENTORY_SHA256");
  const counts = Object.fromEntries(inv.suites.map((s) => [s.suite, s.required.length]));
  assert.deepEqual(counts, REQUIRED_COUNTS);
});
console.log(`\n${pass} passed`);
