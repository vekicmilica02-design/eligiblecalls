#!/usr/bin/env node
// Remediation 12 mutation runner (IA-12). For each mutant in test/r12/mutants.json: copy the tree to a temporary
// directory, apply the one edit (the text to find must occur exactly once), run the test files that define the
// mutant's killers, and decide:
//   killed      a test file failed AND a FAIL line names one of the mutant's killers (attribution)
//   unattributed a test file failed, but not on a named killer (counts as a failure of this run)
//   survived    every test file passed
//   invalid     the edit could not be applied (counts as a failure of this run)
// Fail-closed: the exit code is 0 only when every mutant is killed with attribution. Results: --out <file> (JSON).
// Usage: node tools/r12-mutants.mjs [--file test/r12/independent-mutants.json] [--only M-R12-01,M-R12-02] [--out results.json]
//        [--all-suites] [--baseline]
// --file: another mutant list in the same format (the reviewer's independent mutants RV-01 to RV-22, verbatim).
// --all-suites (closure 2026-12-09): run every node test file of the package.json "test" script for each mutant, not
//   only the files that define its killers (a kill still needs a FAIL line naming one of the killers).
// --baseline (closure 2026-12-09): before any mutant, run the killers' files once on an unmutated copy; a killer that
//   does not print "ok <id> " there (not defined, not run, or failing) makes its mutant "invalid": a test that did not
//   run, or fails anyway, is no evidence of a kill.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, cpSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const only = opt("--only") ? new Set(opt("--only").split(",")) : null;
const outFile = opt("--out");
const listFile = opt("--file") || "test/r12/mutants.json";
const mutants = JSON.parse(readFileSync(path.join(ROOT, listFile), "utf8")).filter((m) => !only || only.has(m.id));
const allSuites = args.includes("--all-suites");
const baseline = args.includes("--baseline");
// the node test files of the package.json "test" script, in order
const SUITES = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts.test.split(" && ")
  .map((c) => (c.match(/^node test\/([\w.-]+\.test\.js)$/) || [])[1]).filter(Boolean);
// The copy holds every top-level entry of the repository except .git and node_modules (closure 2026-12-09: a copy of
// src, site, test, schema.sql and package.json only made the suites that read ingest/ or docs/ fail in every mutant,
// which --all-suites showed as failures unrelated to the mutant)
const COPY_SKIP = new Set([".git", "node_modules"]);
const copyTree = (tmp) => { for (const d of readdirSync(ROOT)) if (!COPY_SKIP.has(d)) cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true }); };
const runFile = (tmp, f) => {
  const p = spawnSync(process.execPath, [path.join("test", f)], { cwd: tmp, encoding: "utf8", timeout: 600000, env: { ...process.env, NODE_NO_WARNINGS: "1" } });
  return { file: f, exit: p.status, out: String(p.stdout || "") };
};

// test id -> file that defines it
const defined = new Map();
for (const f of readdirSync(path.join(ROOT, "test")).filter((x) => x.endsWith(".test.js"))) {
  const src = readFileSync(path.join(ROOT, "test", f), "utf8");
  for (const m of src.matchAll(/^(?:await )?t\("([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+) /gm)) defined.set(m[1], f);
  for (const m of src.matchAll(/^ {2}await t\(`([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+) /gm)) defined.set(m[1], f);   // a parametrised test case
}

// --baseline: which killers pass on the unmutated tree
let okOnBase = null;
if (baseline) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "r12-base-"));
  try {
    copyTree(tmp);
    okOnBase = new Set();
    const killerFiles = [...new Set(mutants.flatMap((m) => m.killers.map((k) => defined.get(k))).filter(Boolean))];
    // with --all-suites every suite must pass on the unmutated copy, so that a failure under a mutant can only come from it
    const bad = [];
    for (const f of allSuites ? [...new Set([...SUITES, ...killerFiles])] : killerFiles) {
      const r = runFile(tmp, f);
      for (const x of r.out.matchAll(/^ok {3}([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+) /gm)) okOnBase.add(x[1]);
      if (r.exit !== 0) bad.push(f);
      console.log(`baseline     ${f} exit ${r.exit}`);
    }
    if (allSuites && bad.length) { console.log(`baseline failed on the unmutated copy: ${bad.join(", ")}`); process.exit(2); }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
const results = [];
for (const m of mutants) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "r12-mut-"));
  const r = { id: m.id, control: m.control, file: m.file, killers: m.killers };
  try {
    copyTree(tmp);
    // the edit, and for a paired replacement mutant (also: [{file, find, replace}]) every further edit
    let bad = null;
    for (const e of [m, ...(Array.isArray(m.also) ? m.also : [])]) {
      const target = path.join(tmp, e.file), src = readFileSync(target, "utf8");
      const n = src.split(e.find).length - 1;
      if (n !== 1) { bad = `${e.file}: find occurs ${n} times`; break; }
      writeFileSync(target, src.replace(e.find, e.replace));
    }
    if (bad) { r.state = "invalid"; r.why = bad; results.push(r); continue; }
    const killerFiles = [...new Set(m.killers.map((k) => defined.get(k)))];
    if (killerFiles.some((f) => !f)) { r.state = "invalid"; r.why = "a killer is not a defined test"; results.push(r); continue; }
    if (okOnBase && !m.killers.some((k) => okOnBase.has(k))) { r.state = "invalid"; r.why = "no killer passes on the unmutated tree"; results.push(r); continue; }
    if (okOnBase) r.killersOnBase = m.killers.filter((k) => okOnBase.has(k));
    const files = allSuites ? [...new Set([...SUITES, ...killerFiles])] : killerFiles;
    const runs = files.map((f) => {
      const x = runFile(tmp, f);
      const fails = [...x.out.matchAll(/^FAIL (.+)$/gm)].map((y) => y[1]);
      return { file: f, exit: x.exit, fails };
    });
    r.runs = runs;
    const failed = runs.filter((x) => x.exit !== 0);
    const attributed = failed.flatMap((x) => x.fails).filter((name) => m.killers.some((k) => name.startsWith(k + " ")));
    r.state = !failed.length ? "survived" : attributed.length ? "killed" : "unattributed";
    r.killedBy = attributed;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  results.push(r);
  console.log(`${r.state.padEnd(12)} ${m.id} ${m.control}${r.killedBy && r.killedBy.length ? " <- " + r.killedBy.join("; ").slice(0, 100) : ""}`);
}
const summary = results.reduce((a, r) => ((a[r.state] = (a[r.state] || 0) + 1), a), {});
console.log(JSON.stringify(summary));
if (outFile) writeFileSync(outFile, JSON.stringify({ at: new Date().toISOString(), summary, results }, null, 2));
process.exit(results.every((r) => r.state === "killed") ? 0 : 1);
