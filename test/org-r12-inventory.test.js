// node test/org-r12-inventory.test.js  (static checks; no network)
// Remediation 12:
//   1. Model-input inventory (A-10, IA-11): every call of complete() in src/ names an agent; a gated agent's messages
//      come through src/org/modelgate.js sealMessages on the same call; the list in docs/r12/model-input-inventory.json
//      equals the call sites found in the code (no undocumented call site, no stale entry).
//   2. Test inventory (IA-12): every test id the inventory lists is DEFINED as a test case (a t("ID ...") call), not
//      just mentioned in a comment or a string; every mutant in test/r12/mutants.json names killers that are defined.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { GATED_AGENTS, EXEMPT_AGENTS, GATE_POLICY } from "../src/org/modelgate.js";
import { GATE_POLICY_PAGE } from "../site/org/version.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".js") ? [p] : []; });

// every complete({ ... }) call: file, line, agent, sealed
function callSites() {
  const out = [];
  for (const f of walk(path.join(ROOT, "src"))) {
    const rel = path.relative(ROOT, f), lines = readFileSync(f, "utf8").split("\n");
    lines.forEach((l, i) => {
      if (!/\bcomplete\(\{/.test(l) || /export async function complete/.test(l)) return;
      const call = lines.slice(i, i + 3).join(" ");
      const m = call.match(/agent: "([a-z_-]+)"/);
      out.push({ file: rel, line: i + 1, agent: m ? m[1] : null, sealed: /messages: sealMessages\(/.test(call) });
    });
  }
  return out;
}

t("T-MG-10 every model call names a known agent; every gated call is sealed by the gate", () => {
  const sites = callSites();
  assert.ok(sites.length >= 17, "call sites found: " + sites.length);
  for (const s of sites) {
    assert.ok(s.agent, `${s.file}:${s.line} names no agent`);
    assert.ok(GATED_AGENTS.has(s.agent) || EXEMPT_AGENTS.has(s.agent), `${s.file}:${s.line} unknown agent ${s.agent}`);
    if (GATED_AGENTS.has(s.agent)) assert.ok(s.sealed, `${s.file}:${s.line} gated agent ${s.agent} without sealMessages`);
  }
});
t("T-MG-11 the documented inventory equals the call sites in the code", () => {
  const inv = JSON.parse(readFileSync(path.join(ROOT, "docs/r12/model-input-inventory.json"), "utf8"));
  const key = (s) => `${s.file}|${s.agent}`;
  const code = callSites().map(key).sort(), doc = inv.callSites.map(key).sort();
  assert.deepEqual(doc, code);
  for (const c of inv.callSites) assert.ok(["gated", "source_reading", "no_org_content"].includes(c.class), JSON.stringify(c));
});
t("T-MG-12 no gated module builds a profile block from an ungated profile", () => {
  // profileBlock gates its input itself; the generators receive gateProfile(...) from src/org/api.js
  const api = readFileSync(path.join(ROOT, "src/org/api.js"), "utf8");
  for (const fn of ["generateIdeas", "explainFit", "improveIdea", "evaluateIdea", "makeProposal", "writeSection", "developProject"]) {
    const m = api.match(new RegExp(`${fn}\\(\\{[^)]*profile: ([a-zA-Z.()]+)`));
    assert.ok(m && /^gateProfile\(/.test(m[1]), `${fn} receives ${m && m[1]}`);
  }
  assert.match(readFileSync(path.join(ROOT, "src/org/ideas.js"), "utf8"), /export function profileBlock\(p0\) \{\n  const p = gateProfile\(p0\);/);
});

t("T-MG-13 the page's gate policy equals the server's", () => { assert.equal(GATE_POLICY_PAGE, GATE_POLICY); });
// ------------------------------------------------------------------------------------------------- test inventory
function definedTests() {
  const ids = new Map();
  for (const f of readdirSync(path.join(ROOT, "test")).filter((x) => x.endsWith(".test.js"))) {
    const src = readFileSync(path.join(ROOT, "test", f), "utf8");
    // a test case: t("ID ...") or a parametrised one, t(`ID ${...}`), whose id is static (indented inside its loop)
    for (const m of src.matchAll(/^(?:await )?t\("([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+) /gm)) ids.set(m[1], f);
    for (const m of src.matchAll(/^ {2}await t\(`([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+) /gm)) ids.set(m[1], f);
  }
  return ids;
}
// Remediation 12 final (Phase C audit PC-04): a suite dropped from the test script would leave its cases defined in a file
// but never run, and T-INV-01 alone would not notice. Every file that defines an inventoried case runs in `npm test`.
t("T-INV-04 every test file of the inventory is run by the npm test script", () => {
  const script = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts.test.split("&&").map((x) => x.trim());
  const inv = JSON.parse(readFileSync(path.join(ROOT, "docs/r12/test-inventory.json"), "utf8"));
  const files = [...new Set(inv.tests.map((x) => x.file))];
  for (const f of files) assert.ok(script.includes(`node test/${f}`), `${f} is not run by npm test`);
});
// Remediation 12 final (PCF follow-up audit PCFA-06): runbook R1 states how many commands npm test runs; the number
// went stale twice, so it is checked against the script.
t("T-INV-05 runbook R1 names the number of commands of the npm test script", () => {
  const n = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts.test.split("&&").length;
  const m = readFileSync(path.join(ROOT, "docs/r12/runbooks.md"), "utf8").match(/Run `npm test`\. All (\d+) commands must pass/);
  assert.ok(m, "R1 line"); assert.equal(+m[1], n);
});
t("T-INV-01 every test id in the inventory is defined as a test case", () => {
  const inv = JSON.parse(readFileSync(path.join(ROOT, "docs/r12/test-inventory.json"), "utf8"));
  const defined = definedTests();
  const missing = inv.tests.filter((x) => !defined.has(x.id));
  assert.deepEqual(missing.map((x) => x.id), []);
  for (const x of inv.tests) assert.equal(defined.get(x.id), x.file, `${x.id} is defined in ${defined.get(x.id)}, inventory says ${x.file}`);
});
t("T-INV-02 a mention is not a definition (the checker's own control)", () => {
  const fake = `// T-XX-99 mentioned\nconst s = "T-XX-98 in a string";\nawait t("T-XX-97 defined", () => {});`;
  const ids = [...fake.matchAll(/^(?:await )?t\("([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+) /gm)].map((m) => m[1]);
  assert.deepEqual(ids, ["T-XX-97"]);
});
t("T-INV-03 every mutant names killers that are defined tests", () => {
  // the implementation's mutants, the reviewer's independent mutants (verbatim) and their paired replacements
  const mutants = ["test/r12/mutants.json", "test/r12/independent-mutants.json", "test/r12/independent-replacements.json"]
    .flatMap((f) => JSON.parse(readFileSync(path.join(ROOT, f), "utf8")));
  const defined = definedTests();
  assert.ok(mutants.length >= 10);
  for (const m of mutants) {
    assert.ok(m.id && m.file && m.find && m.replace !== undefined && Array.isArray(m.killers) && m.killers.length, JSON.stringify(m));
    for (const k of m.killers) assert.ok(defined.has(k), `${m.id}: killer ${k} is not a defined test`);
    for (const e of [m, ...(m.also || [])]) assert.equal(readFileSync(path.join(ROOT, e.file), "utf8").split(e.find).length - 1, 1, `${m.id}: the code to mutate occurs once in ${e.file}`);
  }
});


console.log(`\n${pass} passed`);
