// node test/proposal-quality.test.js  (no network)
// Project Generator quality (December 2026): call requirements read from the call's own text, the plan as the single
// source of truth, the plan check before writing, the check of the written parts against the plan and each other, the
// plan repair (additions only), the prompts and the application PDF.
//
// Fixtures:
//   test/fixtures/proposal-d4g-reviewed.json  the draft reviewed on 21 December 2026 (HORIZON-CL5-2027-07-D3-28): its
//       plan tables and part texts as the old generator wrote them, read back from its PDF. Every problem the review
//       found by hand must be detected.
//   test/fixtures/proposal-valid-csa.json     a consistent draft for the same call: no contradiction, no missing plan
//       element, no unsupported claim (false-positive guard). Each failure type is then put into a copy of it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { callRequirements, validatePlan, checkSections, traceMatrix, findingText, findingCounts, numbersIn, PV, FIXABLE, euMisclassified, isEU, consortiumState, sameTitle, personNames, erasmusGroup, erasmusRegion, notBeneficiary } from "../site/org/plancheck.js";
import { TEMPLATES, unitsOf, cleanPlan, participants, cleanFacts, documentModel, stripCode, checkDraft, tplOf, exactShares, sameTask, finishPlan } from "../site/org/templates.js";
import { planMessages, planDigest, sectionMessages, applyPlanPatch, repairMessages, callRulesOf } from "../src/org/proposal.js";
import { profileBlock } from "../src/org/ideas.js";
import { appPdfDoc, NO_LIGATURES } from "../site/org/apppdf.js";
import { estTokens } from "../src/core.js";
import { parseJsonObject, jsonProblem } from "../src/org/ai.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const load = (f) => JSON.parse(readFileSync(new URL("./fixtures/" + f, import.meta.url), "utf8"));
// A call's file, with the Programme Guide's eligibility of its Erasmus+ action attached the way ingest/call_files.py
// attaches it (the call files on a branch may be from before the guide was read; the refresh writes them again).
const GUIDE = JSON.parse(readFileSync(new URL("../site/org/erasmus-2027.json", import.meta.url), "utf8"));
const guideFor = (id) => { for (const a of GUIDE.centralised || []) for (const st of a.sets || []) if (st.eligibility && (st.topics || []).some((r) => (/^\(\?i\)/.test(r) ? new RegExp(r.slice(4), "i") : new RegExp(r)).test(id))) return { action: a.id, actionName: a.name ?? null, set: st.key, setName: st.name ?? null, url: a.url ?? null, guideYear: GUIDE.guideYear ?? null, guideVersion: GUIDE.guideVersion ?? null, ...st.eligibility }; return null; };
const callFile = (id) => { const f = JSON.parse(readFileSync(new URL(`../site/org/call/${id.replace(/[^A-Za-z0-9._-]/g, "_")}.json`, import.meta.url), "utf8")); if (/^ERASMUS-/.test(id)) f.guide = guideFor(id) || undefined; return f; };
const CSA = TEMPLATES["HE-CSA"];
const units = (d) => unitsOf(CSA, d.plan, "en");
const rules = (list) => list.map((f) => f.rule);
const has = (list, rule, where) => list.some((f) => f.rule === rule && (!where || f.where === where));
const clone = (x) => JSON.parse(JSON.stringify(x));
const D3 = "HORIZON-CL5-2027-07-D3-28";

// ---------- requirements of the call ----------
await t("PQ-01 the requirements are read from the call's own topic text, BRIDGE as a named initiative", () => {
  const f = callFile(D3);
  assert.ok(f.text && f.text.length > 2000, "the call file carries the full topic text (ingest/call_files.py)");
  const rs = callRequirements(f.text);
  assert.equal(rs.length, 13);
  assert.equal(rs.filter((r) => r.kind === "outcome").length, 6, "six expected outcomes");
  assert.equal(rs.filter((r) => r.kind === "scope").length, 6, "six scope items");
  const b = rs.find((r) => /BRIDGE/.test(r.text));
  assert.equal(b.kind, "initiative");
  for (const w of [/innovation hubs/, /Showcase targeted cooperation/, /blueprints/, /digital twins/, /FAIR/, /industrialization of shared methods/, /AI-powered tools/, /international initiatives/]) assert.ok(rs.some((r) => w.test(r.text)), String(w));
  assert.ok(rs.every((r) => /^R\d+$/.test(r.id) && r.label.length <= 112));
});
await t("PQ-02 the parser is not written for one call: another programme's text gives its own requirements, none gives a review finding", () => {
  const cerv = callRequirements(callFile("CERV-2026-CITIZENS-REM-HISTMIGRATION").text || "");
  assert.ok(cerv.length >= 4 && !cerv.some((r) => /BRIDGE/.test(r.text)));
  assert.deepEqual(callRequirements(""), []);
  const generic = callRequirements("Expected Outcome:\nProjects are expected to contribute to:\n- More resilient supply chains for critical raw materials;\n- Shorter permitting procedures.\nScope:\nProposals should cooperate with the EIT RawMaterials community and the ERMA alliance.\n- Develop decision tools for permitting authorities.");
  assert.deepEqual(generic.map((r) => r.kind), ["outcome", "outcome", "initiative", "scope"]);
  const d = clone(load("proposal-valid-csa.json")); d.requirements = [];
  assert.ok(has(validatePlan(d, CSA), "P_REQS_NONE"));
});

// ---------- the reviewed draft: every problem found by hand is detected ----------
await t("PQ-03 reviewed draft, plan check: requirements without tasks (incl. BRIDGE), deliverables, DMP, consortium, effort against 6 MEUR", () => {
  const d = load("proposal-d4g-reviewed.json");
  d.requirements = callRequirements(d.callText.x);
  const f = validatePlan(d, CSA);
  const cov = f.filter((x) => x.rule === "P_COV_MISSING");
  assert.equal(cov.length, 13, "no requirement has a task in the old plan");
  assert.ok(cov.some((x) => /BRIDGE/.test(x.args[1])) && cov.find((x) => /BRIDGE/.test(x.args[1])).severity === "high");
  assert.equal(f.filter((x) => x.rule === "P_DELIV_FEW").length, 6, "one deliverable per work package");
  assert.ok(has(f, "P_DMP"), "D6.1 'Dissemination Plan' typed DMP is not a data management plan");
  assert.ok(has(f, "P_DEL_TYPE_DMP") && has(f, "P_DEL_TYPE") && has(f, "P_DEL_SEN") && has(f, "P_FINAL_DEL"));
  const cons = f.find((x) => x.rule === "P_CONSORTIUM");
  assert.deepEqual(cons.args, [3, 3, 1, 1], "three placeholders: one known entity, one known country");
  assert.equal(f.filter((x) => x.rule === "P_PH_COUNTRY").length, 3, "a country written in a placeholder's description is not confirmed");
  const cost = f.find((x) => x.rule === "P_COST_PM");
  assert.ok(cost && cost.args[2] > 50000 && cost.severity === "high", "6,000,000 EUR x 60% / 61 PM");
  assert.ok(has(f, "P_LICENCE") && has(f, "P_HOSTING"));
  assert.ok(f.filter((x) => x.fix).length >= 19, "the gaps additions can close are marked for the repair request");
});
await t("PQ-04 reviewed draft, written parts: every contradiction of the review", () => {
  const d = load("proposal-d4g-reviewed.json");
  d.requirements = callRequirements(d.callText.x);
  const f = checkSections(d, units(d));
  // person-months of the work package texts against table 3.1a
  assert.ok(has(f, "S_PM_WP_TOTAL", "wp_WP2") && has(f, "S_PM_WP_TOTAL", "wp_WP3") && has(f, "S_PM_WP_SUM", "wp_WP6"));
  assert.ok(f.find((x) => x.rule === "S_PM_WP_SUM" && x.where === "wp_WP3").args[1] > 40, "WP3 text: 41+ PM against 20");
  // full-time staff in 3.2 against the effort table
  assert.equal(f.filter((x) => x.rule === "S_FTE").length, 5);
  // staff percentages of 3.1 against the person-month shares
  assert.equal(f.filter((x) => x.rule === "S_STAFF_SHARE").length, 6);
  // module and repository counts against the plan's targets, datasets across the plan's own texts
  assert.ok(f.some((x) => x.rule === "S_COUNT" && x.where === "s23" && x.args[0] === 3 && /module/.test(x.args[1])));
  assert.ok(f.some((x) => x.rule === "S_COUNT" && x.where === "s23" && x.args[0] === 5 && /repositor/.test(x.args[1])));
  assert.ok(f.some((x) => x.rule === "S_COUNT_MIX" && x.args[0] === "dataset"), "MS4 '5 datasets' against WP6 '2 datasets'");
  // licences and hosting
  assert.ok(has(f, "S_LICENCE_MIX") && has(f, "S_LICENCE_PERM") && has(f, "S_HOSTING_MIX"));
  // D6.1 at M6 described as the final technical report
  assert.ok(f.some((x) => x.rule === "S_FINAL_EARLY" && x.args[0] === "D6.1" && x.where === "s12a"));
  // partner roles: P3 a university and lead of WP2 and D2.1 in 3.2; the participant list makes it a grid operator
  assert.ok(f.some((x) => x.rule === "S_KIND" && x.args[0] === "P3"));
  assert.ok(f.some((x) => x.rule === "S_LEAD" && /^P3/.test(x.args[0]) && x.args[1] === "WP2"));
  assert.ok(f.some((x) => x.rule === "S_DEL_LEAD" && /^P3/.test(x.args[0]) && x.args[1] === "D2.1"));
  assert.ok(has(f, "S_NEW_WP", "s32"), "'a dedicated gender-responsiveness work package'");
  // labels, names, Gantt chart
  assert.ok(f.some((x) => x.rule === "S_CODE" && x.args[0] === "M3.1") && f.some((x) => x.rule === "S_CODE" && x.args[0] === "M5.1"));
  assert.ok(f.some((x) => x.rule === "S_PARTNER_NAME" && x.args[0] === "Omkara"));
  assert.ok(has(f, "S_GANTT", "s31"));
});
await t("PQ-05 reviewed draft: unsupported numbers, baselines, resources and services", () => {
  const d = load("proposal-d4g-reviewed.json");
  d.requirements = callRequirements(d.callText.x);
  const f = checkSections(d, units(d));
  const txt = f.filter((x) => x.cat === "unsupported").map((x) => x.args.join(" ") + " | " + x.quote).join("\n");
  assert.ok(f.some((x) => x.rule === "S_NUMBER_FACT" && /5 000/.test(x.args[0]) && x.where === "s21"), "the 5,000-interaction baseline presented as recorded");
  for (const n of ["1 200", "200", "150", "100", "5 000", "1 M"]) assert.ok(new RegExp("\\b" + n.replace(" ", "\\s") + "\\b").test(txt), n);
  assert.ok(f.some((x) => x.rule === "S_RESOURCE" && /HPC/.test(x.args[0])) && f.some((x) => x.rule === "S_RESOURCE" && /German Research Center/.test(x.args[0])));
  assert.ok(f.some((x) => x.rule === "S_EXTERNAL" && /EOSSR/.test(x.args[0])));
  assert.ok(f.filter((x) => x.cat === "unsupported").every((x) => x.quote && x.source), "each with the statement and the source of truth");
});

// ---------- the consistent draft: no false positives ----------
await t("PQ-06 a consistent draft passes: no contradiction, missing element, unsupported claim or check item", () => {
  const d = load("proposal-valid-csa.json");
  assert.deepEqual(findingCounts(validatePlan(d, CSA)), { contradiction: 0, missing: 0, unsupported: 0, review: 0 });
  assert.deepEqual(findingCounts(checkSections(d, units(d))), { contradiction: 0, missing: 0, unsupported: 0, review: 0 });
  const tm = traceMatrix(d, units(d));
  assert.equal(tm.length, 13); assert.ok(tm.every((r) => r.covered && r.wps.length && r.partners.length && r.sections.length));
  const br = tm.find((r) => r.kind === "initiative");
  assert.deepEqual([br.tasks, br.wps, br.partners], [["T2.1"], ["WP2"], ["Omterra"]]);
  assert.ok(br.outputs.includes("D2.1") && br.sections.includes("s22"));
});

// ---------- each failure type put into the consistent draft ----------
const valid = () => load("proposal-valid-csa.json");
const write = (d, key, text) => { d.sections[key].text = text; return d; };
await t("PQ-07 contradictory person-months", () => {
  const d = write(valid(), "wp_WP3", valid().sections.wp_WP3.text + "\nIn total WP3 uses 260 person-months.");
  const f = checkSections(d, units(d));
  assert.deepEqual(f.find((x) => x.rule === "S_PM_WP_TOTAL").args, ["WP3", 260, 230]);
  const d2 = clone(valid()); d2.sections.s31.text += " WP3 needs 120 person-months.";
  assert.ok(checkSections(d2, units(d2)).some((x) => x.rule === "S_PM_REF" && x.args[0] === "WP3"));
  const d3 = clone(valid()); d3.sections.s32.text += " Rete Elettrica Sud assigns 9 FTE to the project.";
  assert.ok(checkSections(d3, units(d3)).some((x) => x.rule === "S_FTE" && x.args[0] === "P3"));
});
await t("PQ-08 conflicting partner roles", () => {
  const d = write(valid(), "s32", "Rete Elettrica Sud, a university, leads WP3 and will deliver D3.2. Politecnico Nordico leads WP2.");
  const f = checkSections(d, units(d));
  assert.ok(f.some((x) => x.rule === "S_KIND" && x.args[0] === "P3"));
  assert.ok(f.some((x) => x.rule === "S_LEAD" && /^P3/.test(x.args[0]) && x.args[1] === "WP3"));
  assert.ok(f.some((x) => x.rule === "S_LEAD" && /^P2/.test(x.args[0]) && x.args[1] === "WP2"));
  assert.ok(f.some((x) => x.rule === "S_DEL_LEAD" && x.args[1] === "D3.2"));
  const d2 = write(valid(), "wp_WP2", valid().sections.wp_WP2.text.replace("T2.2 Innovation hubs and experimentation spaces (lead Rete Elettrica Sud", "T2.2 Innovation hubs and experimentation spaces (lead Omterra"));
  assert.ok(checkSections(d2, units(d2)).some((x) => x.rule === "S_LEAD" && x.args[1] === "T2.2"));
});
await t("PQ-09 different module counts across sections", () => {
  const d = write(valid(), "s21", valid().sections.s21.text.replace("the 6 modules (target by M30)", "the 5 modules (target by M30)"));
  const f = checkSections(d, units(d));
  assert.ok(f.some((x) => x.rule === "S_COUNT" && x.where === "s21" && x.args[0] === 5));
  const d2 = clone(valid()); d2.plan.targets = [];
  d2.sections.s21.text = d2.sections.s21.text.replace("the 6 modules", "the 5 modules");
  assert.ok(checkSections(d2, units(d2)).some((x) => x.rule === "S_COUNT_MIX" && x.args[0] === "module"), "without a target: the sections disagree with each other");
  const d3 = clone(valid()); d3.sections.s21.text += " The first two modules are released at M18.";
  assert.ok(!checkSections(d3, units(d3)).some((x) => /^S_COUNT/.test(x.rule)), "a partial count ('first two') is not a contradiction");
});
await t("PQ-10 conflicting software licences and code hosting", () => {
  const d = write(valid(), "s22", valid().sections.s22.text.replace("under the EUPL-1.2 licence", "under the GPL-3.0 licence") + " Code is also mirrored on GitLab.");
  const f = checkSections(d, units(d));
  assert.ok(f.some((x) => x.rule === "S_LICENCE" && x.args[0] === "GPL-3"));
  assert.ok(f.some((x) => x.rule === "S_HOSTING" && x.args[0] === "GitLab"));
  const d2 = clone(valid()); d2.plan.licence = null; d2.sections.s12c.text += " Modules are released under a permissive licence.";
  assert.ok(checkSections(d2, units(d2)).some((x) => x.rule === "S_LICENCE_PERM"));
});
await t("PQ-11 incorrect deliverable and milestone dates, months after the end, final outputs due early", () => {
  const d = write(valid(), "s12c", valid().sections.s12c.text.replace("(D1.1, M6)", "(D1.1, M9)") + " The final report D2.1 closes the project. The showcases end at M40. MS2 (M20) publishes the blueprints.");
  const f = checkSections(d, units(d));
  assert.ok(f.some((x) => x.rule === "S_DEL_MONTH" && x.args[0] === "D1.1" && x.args[2] === 6));
  assert.ok(f.some((x) => x.rule === "S_MONTH" && x.args[0] === "40"));
  assert.ok(f.some((x) => x.rule === "S_FINAL_EARLY" && x.args[0] === "D2.1"));
  assert.ok(f.some((x) => x.rule === "S_MS_MONTH" && x.args[0] === "MS2"));
  const p = clone(valid()); p.plan.deliverables.find((x) => x.id === "D3.2").month = 8;   // before T3.2 starts (M10)
  const pf = validatePlan(p, CSA);
  assert.ok(pf.some((x) => x.rule === "P_DEL_EARLY" && x.args[0] === "D3.2"));
  p.plan.milestones[0].month = 40; p.plan.deliverables.find((x) => x.id === "D2.1").task = "T3.1";
  const pf2 = validatePlan(p, CSA);
  assert.ok(pf2.some((x) => x.rule === "P_MS_WIN") && pf2.some((x) => x.rule === "P_DEL_TASK_WP"));
});
await t("PQ-12 missing BRIDGE or other call requirements", () => {
  const d = valid(); delete d.plan.cov.R13; d.plan.cov.R9 = ["T9.9"];
  const f = validatePlan(d, CSA);
  const b = f.find((x) => x.rule === "P_COV_MISSING" && x.args[0] === "R13");
  assert.ok(b && /BRIDGE/.test(b.args[1]) && b.fix && b.severity === "high");
  assert.ok(f.some((x) => x.rule === "P_COV_BADREF" && x.args[1] === "T9.9") && f.some((x) => x.rule === "P_COV_MISSING" && x.args[0] === "R9"));
  const tm = traceMatrix(d, units(d));
  assert.equal(tm.find((r) => r.id === "R13").covered, false);
  const w = valid(); w.plan.cov.R12 = ["T1.1"];   // digital twins mapped to coordination
  assert.ok(validatePlan(w, CSA).some((x) => (x.rule === "P_COV_MGMT" || x.rule === "P_COV_WEAK") && x.args[0] === "R12"));
});
await t("PQ-13 unsupported numerical claims; targets presented as results; numbers from the sources pass", () => {
  const d = write(valid(), "s21", valid().sections.s21.text + " The modules will cut planning time by 25% and reach 1,200 users. Based on our baseline of 5 000 interactions recorded last year, the community grows fast. Omterra has 12 R&D sites and HPC clusters in Munich.");
  const f = checkSections(d, units(d));
  const u = f.filter((x) => x.cat === "unsupported");
  assert.ok(u.some((x) => /25%/.test(x.args[0])) && u.some((x) => /1,200/.test(x.args[0])));
  assert.ok(u.some((x) => x.rule === "S_NUMBER_FACT" && /5 000/.test(x.args[0])));
  assert.ok(u.some((x) => x.rule === "S_RESOURCE" && /12 R&D sites|HPC|Munich/.test(x.args[0])));
  const ok = write(valid(), "s21", valid().sections.s21.text + " The 60 members by M12 and the 6 modules by M30 are targets of the plan; the use of the modules by other operators is (to be confirmed).");
  assert.equal(checkSections(ok, units(ok)).filter((x) => x.cat === "unsupported").length, 0);
  assert.ok(numbersIn("6,000,000 EUR and 1 500 users; 1.2 million").has(1500) && numbersIn("1.2 million").has(1200000));
});
await t("PQ-14 incorrect partner countries; countries of unconfirmed partners", () => {
  const d = write(valid(), "s32", "Politecnico Nordico, a university in Spain, leads WP3. Omterra from Germany coordinates.");
  const f = checkSections(d, units(d));
  assert.ok(f.some((x) => x.rule === "S_COUNTRY" && /^P2/.test(x.args[0]) && x.args[1] === "Spain" && x.args[2] === "Italy"));
  assert.ok(!f.some((x) => x.rule === "S_COUNTRY" && /^P1/.test(x.args[0])));
  const r = load("proposal-d4g-reviewed.json"); r.requirements = [];
  r.sections.s32.text = "P3, a grid operator in France, runs the field trials.";
  assert.ok(checkSections(r, units(r)).some((x) => x.rule === "S_COUNTRY_PH" && x.args[0] === "P3"), "a placeholder has no confirmed country");
});
await t("PQ-15 budget and effort inconsistencies", () => {
  const d = valid();
  for (const w of d.plan.workPackages) for (const tk of w.tasks) for (const k of Object.keys(tk.pm)) tk.pm[k] = 2;
  for (const w of d.plan.workPackages) { const pm = {}; for (const tk of w.tasks) for (const [k, v] of Object.entries(tk.pm)) pm[k] = (pm[k] || 0) + v; w.pm = pm; }
  const f = validatePlan(d, CSA);
  assert.ok(f.some((x) => x.rule === "P_COST_PM" && x.severity === "high"), "6 MEUR for a few dozen person-months");
  const d2 = valid(); d2.plan.workPackages[0].share = 30;
  const f2 = validatePlan(d2, CSA);
  assert.ok(f2.some((x) => x.rule === "P_SHARE_SUM" && x.args[0] === 120));
  assert.ok(f2.some((x) => x.rule === "P_SHARE_EFFORT" && x.args[0] === "WP1"), "WP1: 30% of the budget, about 3% of the effort");
  const d3 = valid(); d3.plan.workPackages[0].pmGiven = 50;
  assert.ok(validatePlan(d3, CSA).some((x) => x.rule === "P_PM_GIVEN"));
  const d4 = write(valid(), "s31", valid().sections.s31.text + " WP2 receives 40% of the budget.");
  assert.ok(checkSections(d4, units(d4)).some((x) => x.rule === "S_SHARE" && x.args[0] === "WP2" && x.args[2] === 25));
});
await t("PQ-16 duplicate codes and labels; unknown codes; Gantt chart said to be missing", () => {
  assert.equal(stripCode("WP1 Project Management"), "Project Management");
  assert.equal(stripCode("D1.1 D1.1 Project Management Plan"), "Project Management Plan");
  assert.equal(stripCode("M4.1 Dissemination Plan Finalised"), "Dissemination Plan Finalised");
  assert.equal(stripCode("Task 2.1 – Define membership"), "Define membership");
  assert.equal(stripCode("5G grid pilots"), "5G grid pilots");
  const d = write(valid(), "s31", valid().sections.s31.text + " The Gantt chart (to be inserted) shows WP5 and D7.1, MS9 and T3.7.");
  const f = checkSections(d, units(d));
  assert.ok(has(f, "S_GANTT", "s31"));
  for (const c of ["WP5", "D7.1", "MS9", "T3.7"]) assert.ok(f.some((x) => x.rule === "S_CODE" && x.args[0] === c), c);
  const d2 = write(valid(), "s22", valid().sections.s22.text + " Omterrra will host the portal.");
  assert.ok(checkSections(d2, units(d2)).some((x) => x.rule === "S_PARTNER_NAME" && x.args[0] === "Omterrra"));
});

// ---------- the plan: one source of truth ----------
const PS = [{ code: "P1", name: "Omterra", country: "Germany", type: "Large company", role: "coordinator", applicant: true }, { code: "P2", name: "(partner to be confirmed)", country: "", type: "", role: "", placeholder: true }];
await t("PQ-17 cleanPlan: task effort adds up to the work package; given totals that differ are kept for the check; codes stripped; coverage, targets, choices", () => {
  const raw = {
    title: "X", durationMonths: 24, objectives: [{ text: "O1 a" }, { text: "b" }],
    workPackages: [{ title: "WP1 Management", lead: "P1", start: 1, end: 24, pm: { P1: 30 }, share: 20, tasks: [{ title: "T1.1 Coordination", lead: "P1", months: "M1-M24", pm: { P1: 8 } }, { title: "Reporting", lead: "P2", months: "M3–M24", pm: { P1: 2, P2: 3, P9: 4 } }] },
      { title: "Tools", lead: "P2", start: 3, end: 20, share: 80, tasks: [{ title: "Build", lead: "P2", months: "M3-M18", pm: { P2: 20 } }, { title: "Test", lead: "P1", months: "M12-M20" }] }],
    deliverables: [{ wp: "WP1", task: "T1.1", name: "D1.1 Plan", type: "dmp", month: 6 }, { wp: "WP2", task: "Task 2.1", name: "Release", type: "other", month: 18 }],
    milestones: [{ name: "MS1 Start", wps: ["WP1"], month: 3 }],
    cov: { R1: ["T2.1", "t2.2", "x"], R2: "T1.1, T1.2", Bad: ["T1.1"] }, targets: [{ what: "modules", n: "3", month: 18, task: "T2.1" }, { what: "", n: 4 }], licence: "null", hosting: "GitHub", sustainability: { text: "P1 keeps it", who: ["P1", "P7"] },
  };
  const p = cleanPlan(raw, { tpl: CSA, ps: PS, duration: 24, amount: 1000000 });
  assert.deepEqual(p.workPackages[0].pm, { P1: 10, P2: 3 }, "sum of the tasks, unknown participants dropped");
  assert.equal(p.workPackages[0].pmGiven, 30, "the model's own total differs: kept for the plan check");
  assert.equal(p.workPackages[0].title, "Management"); assert.equal(p.workPackages[0].tasks[0].title, "Coordination");
  assert.deepEqual([p.workPackages[0].tasks[1].start, p.workPackages[0].tasks[1].end], [3, 24]);
  assert.deepEqual(p.deliverables.map((d) => [d.id, d.name, d.task, d.type]), [["D1.1", "Plan", "T1.1", "DMP"], ["D2.1", "Release", "T2.1", "OTHER"]]);
  assert.equal(p.milestones[0].name, "Start");
  assert.deepEqual(p.cov, { R1: ["T2.1", "T2.2"], R2: ["T1.1", "T1.2"] });
  assert.deepEqual(p.targets, [{ what: "modules", n: 3, month: 18, task: "T2.1", id: "Q1" }]);
  assert.equal(p.licence, null); assert.equal(p.hosting, "GitHub"); assert.deepEqual(p.sustainability.who, ["P1"]);
  assert.deepEqual(p.workPackages.map((w) => w.amount), [200000, 800000], "the requested amount by budget share");
  const f = validatePlan({ pv: PV, plan: p, participants: PS, requirements: [], facts: { amount: 1000000 }, callRules: {}, call: {} }, CSA);
  assert.ok(f.some((x) => x.rule === "P_PM_GIVEN" && x.args[0] === "WP1") && f.some((x) => x.rule === "P_TASK_PM" && x.args[0] === "T2.2"));
});
await t("PQ-18 plan repair: additions only, numbering continues, coverage filled, nothing removed; the prompt asks for additions", () => {
  const d = valid();
  delete d.plan.cov.R13; d.plan.deliverables = d.plan.deliverables.filter((x) => x.id !== "D4.2");
  const before = validatePlan(d, CSA);
  assert.ok(before.some((x) => x.rule === "P_COV_MISSING") && before.some((x) => x.rule === "P_DELIV_FEW" && x.args[0] === "WP4"));
  const msg = repairMessages(d, CSA, before);
  assert.match(msg[0].content, /ADDITIONS ONLY/); assert.match(msg[0].content, /WP2: next task code T2\.4/);
  assert.match(msg[1].content, /R13 \[initiative\] Selected projects are expected to contribute to the BRIDGE initiative/);
  const tasksBefore = JSON.stringify(d.plan.workPackages.map((w) => w.tasks.map((x) => [x.id, x.title])));
  const { added } = applyPlanPatch(d, CSA, { tasks: [{ wp: "WP2", title: "Contribution to BRIDGE working groups", lead: "P1", months: "M3-M36", pm: { P1: 4 } }, { wp: "WP9", title: "stray" }],
    deliverables: [{ wp: "WP4", task: "T4.2", name: "Exploitation and sustainability plan", lead: "P1", type: "R", month: 34 }], cov: { R13: ["T2.4"], R1: ["T1.1"] } });
  assert.equal(added, 3);
  assert.equal(d.plan.workPackages[1].tasks[3].id, "T2.4");
  assert.equal(JSON.stringify(d.plan.workPackages.map((w) => w.tasks.slice(0, w.id === "WP2" ? 3 : 9).map((x) => [x.id, x.title]))), tasksBefore, "existing tasks unchanged");
  assert.deepEqual(d.plan.cov.R1, ["T2.1"], "an existing coverage is not replaced");
  assert.deepEqual(d.plan.cov.R13, ["T2.4"]);
  assert.equal(d.plan.workPackages[1].pm.P1, 44, "the new task's effort is in the work package total");
  assert.ok(!validatePlan(d, CSA).some((x) => x.fix));
});

// ---------- prompts ----------
await t("PQ-19 the plan prompt carries the requirements, the coverage rule, task effort, targets and the effort band; it fits the per-minute room", () => {
  const f = callFile(D3), reqs = callRequirements(f.text);
  const facts = cleanFacts({ lang: "en", durationMonths: 24, amount: 6000000, partners: "(partner to be confirmed) |  | University faculty, Germany | research" }, CSA, null, 6000000);
  const ps = participants({ name: "Omterra", country: "Germany", orgType: "company" }, facts, CSA, null);
  const head = "### HORIZON-CL5-2027-07-D3-28\nTitle: Community of practice\n";
  const call = head + "Requirements of the call:\n" + reqs.map((r) => `${r.id} [${r.kind}] ${r.text}`).join("\n");
  const m = planMessages({ tpl: CSA, call, profile: "Name: Omterra\n".repeat(60), idea: { title: "D4G" }, facts, ps, rules: null, callMax: 6000000, cur: "EUR", reqs, callRules: { minApplicants: 3, minCountries: 3, lumpSum: true } });
  const sys = m[0].content, user = m[1].content;
  assert.match(sys, /single source of truth/); assert.match(sys, /"cov"/); assert.match(sys, /T<work package>\.<n>/);
  assert.match(sys, /"pm": \{"P1": 3, "P2": 1\}/); assert.match(sys, /3,000-15,000 EUR per person-month/); assert.match(sys, /at least 3 independent legal entities from 3/);
  assert.match(sys, /"targets"/); assert.match(sys, /"licence"/); assert.match(sys, /lump sum/);
  assert.match(user, /R13 \[initiative\] Selected projects are expected to contribute to the BRIDGE initiative/);
  assert.match(user, /P2: \(partner to be confirmed\), country not confirmed/);
  assert.ok(7000 - estTokens(m.map((x) => x.content).join("\n")) - 200 >= 2400, "room for the plan answer");
});
await t("PQ-20 every part gets the whole plan with participants, leads, effort, deliverables, targets and its requirements; roles per part", () => {
  const d = valid();
  for (const u of units(d)) {
    const dg = planDigest(d, u, 6000);
    assert.ok(dg.length <= 6000);
    for (const w of [/Participants \(the only organisations/, /P2 Politecnico Nordico, Italy; type: University/, /Work packages \(tasks with months and person-months/, /Deliverables \(the only ones\)/, /Targets \(the only quantities/, /Licence: EUPL-1\.2/]) assert.match(dg, w, u.key + " " + w);
  }
  assert.match(planDigest(d, units(d).find((u) => u.key === "s21"), 6000), /R13 \[initiative\][^\n]*-> T2\.1; outputs D2\.1/);
  assert.match(planDigest(d, units(d).find((u) => u.key === "wp_WP3"), 6000), /R11 \[scope\]/);
  assert.doesNotMatch(planDigest(d, units(d).find((u) => u.key === "wp_WP3"), 6000), /R13 \[initiative\]/, "a work package sees its own requirements");
  const ph = load("proposal-d4g-reviewed.json"); ph.pv = PV;
  assert.match(planDigest(ph, units(ph).find((u) => u.key === "s32"), 6000), /P3 \(partner to be confirmed\): identity, country, staff and facilities not confirmed/);
  const s32 = sectionMessages({ tpl: CSA, unit: units(d).find((u) => u.key === "s32"), draft: d, call: "CALL", profile: "P", others: null });
  assert.match(s32[0].content, /Give no staff numbers \(FTE\), facilities, infrastructure, commitments or earlier projects/);
  assert.match(s32[0].content, /single source of truth/); assert.match(s32[0].content, /never as a result already achieved/);
  const s31 = sectionMessages({ tpl: CSA, unit: units(d).find((u) => u.key === "s31"), draft: d, call: "CALL", profile: "P", others: null });
  assert.match(s31[0].content, /never write that they are missing or to be inserted/);
  const wp = sectionMessages({ tpl: CSA, unit: units(d).find((u) => u.key === "wp_WP2"), draft: d, call: "CALL", profile: "P", others: null });
  assert.match(wp[0].content, /T2\.1 Community set-up[^;]*P1 30 PM, P3 10 PM/); assert.match(wp[0].content, /140 person-months in total/);
  // an older draft (before plan v3) keeps the earlier prompt
  const old = load("proposal-d4g-reviewed.json"); delete old.pv;
  assert.doesNotMatch(sectionMessages({ tpl: CSA, unit: units(old).find((u) => u.key === "s32"), draft: old, call: "C", profile: "P", others: null })[0].content, /single source of truth/);
});

// ---------- document ----------
await t("PQ-21 the PDF: ligatures off (fi, fl as letters), Gantt rows from the plan, tables without doubled codes", () => {
  const d = load("proposal-d4g-reviewed.json");
  d.plan.workPackages[0].title = "WP1 Project Management"; d.plan.deliverables[0].name = "D1.1 Project Management Plan"; d.plan.milestones[1].name = "M4.1 Dissemination Plan Finalised";
  const L = new Proxy({ money: (n) => String(n), lv: { low: "low", medium: "medium", high: "high" } }, { get: (o, k) => (k in o ? o[k] : String(k)) });
  const doc = appPdfDoc(d, L, (n) => String(n));
  assert.deepEqual(doc.defaultStyle.fontFeatures, NO_LIGATURES); assert.equal(NO_LIGATURES.liga, false);
  const model = documentModel(d, L);
  const g = model.find((b) => b.gantt);
  assert.deepEqual(g.gantt.rows, d.plan.workPackages.map((w) => ({ label: w.id, start: w.start, end: w.end })));
  const t31a = model.find((b) => b.table && b.table.head.includes("wpTitle") && b.table.head.includes("pm"));
  assert.equal(t31a.table.rows[0][1], "Project Management");
  const t31c = model.find((b) => b.table && b.table.head.includes("delName"));
  assert.equal(t31c.table.rows[0][1], "Project Management Plan");
  const t31d = model.find((b) => b.table && b.table.head.includes("msName"));
  assert.equal(t31d.table.rows[1][1], "Dissemination Plan Finalised");
  const t31f = model.find((b) => b.table && b.table.head.includes("totalPm"));
  assert.equal(t31f.table.rows.at(-1).at(-1), "61", "staff effort total from the plan");
});
await t("PQ-22 the consortium check uses the call's own condition, not the template's minimum", () => {
  const d = load("proposal-d4g-reviewed.json");
  const c = checkDraft(d, {}).find((x) => x.key === "consortiumCall");
  assert.deepEqual([c.level, c.args], ["bad", [3, 3, 1, 1]]);
  const v = valid();
  assert.equal(checkDraft(v, {}).find((x) => x.key === "consortium").level, "ok");
});
await t("PQ-23 findings read in English and Serbian; every rule has both texts", () => {
  const d = load("proposal-d4g-reviewed.json"); d.requirements = callRequirements(d.callText.x);
  const all = [...validatePlan(d, CSA), ...checkSections(d, units(d))];
  for (const f of all) {
    const en = findingText(f, "en"), sr = findingText(f, "sr");
    assert.ok(en && en !== f.rule && !/\{\d\}/.test(en), f.rule + " en");
    assert.ok(sr && sr !== f.rule && !/\{\d\}/.test(sr), f.rule + " sr");
  }
  for (const r of FIXABLE) assert.ok(findingText({ rule: r, args: ["x", "y", "z"] }, "sr") !== r, r);
});
await t("PQ-24 a plan answer that is not strict JSON is repaired, never guessed; a cut answer stays unread", () => {
  assert.deepEqual(parseJsonObject('Plan for {acronym}:\n```json\n{"a": [1, 2,], "lead": P1, "months": M1-M24, pm: {P1: 12},}\n```'), { a: [1, 2], lead: "P1", months: "M1-M24", pm: { P1: 12 } });
  assert.deepEqual(parseJsonObject("{'t': 'It\\'s', // note\n \"s\": \"line1\nline2\", \"x\": [1, ..., 2, /* c */ ], \"n\": 1e3}"), { t: "It's", s: "line1\nline2", x: [1, 2], n: 1000 });
  assert.deepEqual(parseJsonObject('{"s": "x, }", "u": "https://a.eu/x,y"}'), { s: "x, }", u: "https://a.eu/x,y" }, "strings are left as they are");
  assert.equal(parseJsonObject('{"title": "D4G", "workPackages": [{"id": "WP1"'), null, "a cut answer is not completed");
  assert.deepEqual(parseJsonObject('{"t": "the "Data4Grids" platform, open", "pm": 12 PM, "share": 20%, "q": \u201chi, there\u201d}'), { t: 'the "Data4Grids" platform, open', pm: "12 PM", share: "20%", q: "hi, there" }, "quotation marks inside a text, values without quotes");
  assert.deepEqual(parseJsonObject('{"budget": [{"category": "Personnel", "share": 60, "note": }, {"category": "Travel", "share": 40}}], "licence": null}'), { budget: [{ category: "Personnel", share: 60, note: null }, { category: "Travel", share: 40 }], licence: null }, "a value left out, a closing bracket of the wrong kind");
  assert.match(jsonProblem('{"title": "D4G"'), /^object not closed/);
  assert.deepEqual(parseJsonObject('{"t": "the "x" {brace}", "w": [{"a": 1}]'), { t: 'the "x" {brace}', w: [{ a: 1 }] }, "a forgotten last bracket after a closed list");
  assert.equal(parseJsonObject('{"w": [{"a": 1}, {"b": [1, 2'), null, "an answer cut inside a value is not closed");
  assert.equal(jsonProblem("no braces"), "no object");
  const d = load("proposal-d4g-reviewed.json");
  const cut = JSON.stringify(d.plan).slice(0, 3000);
  assert.equal(cleanPlan(parseJsonObject(cut), { tpl: CSA, ps: d.participants, duration: 24, amount: 6000000 }), null);
});
await t("PQ-25 a work package runs at least as long as its tasks (a task planned or added later widens its months)", () => {
  const d = load("proposal-d4g-reviewed.json");
  const raw = { ...d.plan, workPackages: d.plan.workPackages.map((w, i) => (i === 1 ? { ...w, start: 1, end: 6, tasks: [...w.tasks, { title: "Showcases", lead: "P1", months: "M10-M18", pm: { P1: 2 } }] } : w)) };
  const p = cleanPlan(raw, { tpl: CSA, ps: d.participants, duration: 24, amount: 6000000 });
  assert.deepEqual([p.workPackages[1].start, p.workPackages[1].end, p.workPackages[1].monthsGiven], [1, 18, "M1-M6"]);
  assert.ok(!validatePlan({ ...d, plan: p }, CSA).some((f) => f.rule === "P_TASK_WIN" && f.args[2] === "WP2"));
});

// ---------- the CERV Networks of Towns draft of 24 December 2026 (test/fixtures/proposal-cerv-town-original.json) ----------
const cerv = () => load("proposal-cerv-town-original.json");
const cervUnits = (d) => unitsOf(tplOf(d), d.plan, "en");
await t("PQ-26 the CERV draft: repeats, participant effort and shares, report names, leads, EU Member States, the consortium", () => {
  const d = cerv(), tpl = tplOf(d);
  const pl = validatePlan(d, tpl), se = checkSections(d, cervUnits(d));
  const sim = pl.filter((f) => f.rule === "P_SIMILAR").map((f) => f.args.slice(0, 2).join("="));
  assert.deepEqual(sim, ["T2.2=T2.4", "T2.3=T2.5", "T3.1=T3.4", "T4.1=T4.4", "T4.3=T4.5", "D2.1=D2.2", "D2.3=D2.4", "D3.1=D3.2", "D4.1=D4.2", "D4.4=D4.5", "MS3=MS4", "MS8=MS9"], "every repeat, and only the repeats");
  assert.ok(pl.some((f) => f.rule === "P_LEAD_NO_PM" && f.args[0] === "T3.2"), "T3.2 led by P1, effort only P2");
  assert.ok(pl.some((f) => f.rule === "P_CONSORTIUM" && f.args[0] === 4 && f.args[1] === 4), "four applicants from four countries (the applicant condition, not the activity countries)");
  assert.ok(pl.some((f) => f.rule === "P_CONSORTIUM_EU" && f.args[0] === 2 && f.args[1] === 0), "two EU Member States; Serbia is not one");
  const ch = checkDraft(d, {});
  assert.equal(ch.find((c) => c.key === "consortiumCall").level, "bad"); assert.deepEqual(ch.find((c) => c.key === "consortiumEU"), { level: "bad", key: "consortiumEU", args: [2, 0] });
  const eu = se.filter((f) => f.rule === "S_EU_MS");
  assert.deepEqual(eu.map((f) => f.where), ["f1_1", "f1_3"]); assert.ok(eu.every((f) => f.cat === "contradiction" && f.args[0] === "Serbia"));
  assert.ok(se.some((f) => f.rule === "S_ALL_LEAD" && f.where === "f1_1" && /T2\.1/.test(f.args[2])), "all tasks said to be led by the coordinator");
  const sh = se.filter((f) => f.rule === "S_PART_SHARE_WP");
  assert.deepEqual(sh.map((f) => [f.args[0], f.args[2]]), [["P1", "WP1"], ["P2", "WP2"]], "18 % and 24 % are WP1's and WP2's shares, not P1's and P2's");
  const pm = se.filter((f) => f.rule === "S_PART_PM").map((f) => `${f.args[0]}${f.args[2]}:${f.args[1]}/${f.args[3]}`);
  for (const x of ["P1 in WP1:23/20", "P1 in WP3:11/4", "P1 in WP4:12/8", "P2 in WP2:18/10", "P2 in WP3:3/7"]) assert.ok(pm.includes(x), x);
  assert.ok(!se.some((f) => f.rule === "S_PART_PM" && f.args[2] === ""), "the right totals (40 and 24) are not flagged");
  assert.ok(se.some((f) => f.rule === "S_PART_PM_SUM" && f.where === "f2_3" && f.args[0] === "P1" && f.args[1] === 34 && f.args[2] === 40), "the staff list of 2.3");
  const dn = se.filter((f) => f.rule === "S_DEL_NAME");
  assert.ok(dn.some((f) => f.cat === "contradiction" && f.args[0] === "D3.3" && /D1\.3/.test(f.args[3])), "the mid-term report cited as D3.3 (the workshop package)");
  assert.ok(dn.some((f) => f.args[0] === "D1.4" && /final report/i.test(f.args[1])), "the final report cited as D1.4 (the financial report)");
  assert.ok(se.some((f) => f.rule === "S_RESOURCE" && /five staff members/.test(f.args[0])), "a team size no source gives");
  assert.ok(!se.some((f) => f.rule === "S_EXTERNAL" && /Citizen Engagement Network/.test(f.args[0])), "the project's own name is not an external network");
  assert.ok(!se.some((f) => f.rule === "S_PM_REF" && /contribute 40/.test(f.quote)), "a participant's own total is not a work package's");
});
await t("PQ-27 repeats are left out of the plan with every reference moved; similar but different items stay", () => {
  const raw = clone(cerv().plan);
  for (const w of raw.workPackages) { delete w.pm; for (const t of w.tasks) { delete t.id; delete t.partners; } }
  for (const d of raw.deliverables) delete d.id; for (const m of raw.milestones) delete m.id;
  raw.deliverables.push({ wp: "WP2", task: "T2.4", name: "Partnership register", description: "", lead: "P1", type: "R", dissemination: "PU", month: 8 });
  const ps = cerv().participants, p = cleanPlan(raw, { tpl: tplOf(cerv()), ps, duration: 24, amount: null });
  assert.deepEqual(p.workPackages.map((w) => w.tasks.map((t) => t.title).length), [2, 3, 3, 3]);
  assert.deepEqual(p.workPackages[1].tasks.map((t) => t.id), ["T2.1", "T2.2", "T2.3"]);
  assert.equal(p.deliverables.find((x) => x.name === "Partnership register").task, "T2.2", "a reference to a repeated task moves to the task that stays");
  assert.equal(p.deliverables.length, 13); assert.equal(p.milestones.length, 9);
  assert.deepEqual(p.dropped.filter((x) => x.kind === "task").map((x) => `${x.id}>${x.as}`), ["T2.4>T2.2", "T2.5>T2.3", "T3.4>T3.1", "T4.4>T4.1", "T4.5>T4.3"]);
  assert.deepEqual(p.workPackages[1].pm, { P2: 8, P1: 4 }, "the effort of repeated tasks is no longer counted twice");
  const d = { ...cerv(), plan: p };
  const f = validatePlan(d, tplOf(d));
  assert.ok(f.some((x) => x.rule === "P_DUP_DROPPED") && !f.some((x) => x.rule === "P_SIMILAR"));
  // legitimate items that only look alike stay
  const T = (title, lead, months) => ({ title, lead, months, pm: { P1: 1 } });
  const q = cleanPlan({ title: "x", objectives: [{ text: "a" }, { text: "b" }], workPackages: [
    { title: "Pilots", lead: "P1", start: 1, end: 24, tasks: [T("Workshops in Novi Sad", "P1", "M3-M6"), T("Workshops in Szeged", "P1", "M3-M6"), T("Pilot 1", "P1", "M5-M10"), T("Pilot 2", "P1", "M5-M10"), T("Annual consortium meeting", "P1", "M1-M12"), T("Annual consortium meeting", "P1", "M13-M24")] },
    { title: "Management", lead: "P1", start: 1, end: 24, tasks: [T("Coordination", "P1", "M1-M24")] }],
    deliverables: [{ wp: "WP2", name: "Progress report", month: 12 }, { wp: "WP2", name: "Progress report", month: 24 }], milestones: [{ name: "Review", month: 12 }, { name: "Review", month: 24 }] }, { tpl: CSA, ps: [{ code: "P1", name: "A" }], duration: 24 });
  assert.equal(q.workPackages[0].tasks.length, 6, "places, numbers and other years differ"); assert.equal(q.deliverables.length, 2); assert.equal(q.milestones.length, 2);
  assert.ok(!q.dropped);
  assert.ok(sameTitle("Design multilingual campaign materials", "Design of the multilingual campaign materials") && !sameTitle("Design campaign materials", "Test campaign materials"));
});
await t("PQ-28 the repair links a requirement to an existing task first and never adds a repeat", () => {
  const d = load("proposal-valid-csa.json");
  const msgs = repairMessages(d, CSA, [{ rule: "P_COV_MISSING", args: ["R1", "x"], fix: true }]);
  assert.match(msgs[0].content, /first look at the plan's existing tasks/); assert.match(msgs[0].content, /Never add a task, deliverable or milestone that repeats one the plan already has/);
  const w = d.plan.workPackages[1], t0 = w.tasks[0], n = w.tasks.length;
  const r = applyPlanPatch(d, CSA, { tasks: [{ wp: w.id, title: t0.title, lead: t0.lead, months: t0.months, pm: { P1: 3 } }], deliverables: [{ wp: w.id, task: `T${w.id.slice(2)}.${n + 1}`, name: "Brand-new report", type: "R", month: t0.end }], cov: { R99: [`T${w.id.slice(2)}.${n + 1}`] } });
  assert.equal(d.plan.workPackages[1].tasks.length, n, "the repeated task is not added");
  assert.equal(d.plan.deliverables.find((x) => x.name === "Brand-new report").task, t0.id, "its deliverable moves to the existing task");
  assert.deepEqual(d.plan.cov.R99, [t0.id], "the coverage moves to the existing task");
  assert.equal(r.added, 2, "the new deliverable and the coverage count as added, the repeated task does not");
});
await t("PQ-29 budget shares add up to exactly 100", () => {
  const ws = [{ share: 18 }, { share: 24 }, { share: 35 }, { share: 24 }];
  assert.equal(exactShares(ws), 101); assert.deepEqual(ws.map((x) => x.share), [18, 24, 34, 24]);
  const b = [{ share: 33.3 }, { share: 33.3 }, { share: 33.3 }]; exactShares(b); assert.equal(Math.round(b.reduce((t, x) => t + x.share, 0) * 10) / 10, 100);
  const ok = [{ share: 40 }, { share: 60 }]; assert.equal(exactShares(ok), null); assert.deepEqual(ok.map((x) => x.share), [40, 60]);
  const raw = clone(cerv().plan); for (const w of raw.workPackages) { delete w.pm; for (const t of w.tasks) delete t.id; }
  raw.budget = [{ category: "Personnel", share: 61 }, { category: "Travel", share: 20 }, { category: "Other", share: 20 }];
  const p = cleanPlan(raw, { tpl: tplOf(cerv()), ps: cerv().participants, duration: 24, amount: 300000 });
  assert.equal(p.workPackages.reduce((t, w) => t + w.share, 0), 100); assert.equal(p.sharesGiven, 101);
  assert.equal(p.budget.reduce((t, x) => t + x.share, 0), 100);
  assert.equal(p.workPackages.reduce((t, w) => t + w.amount, 0), 300000, "amounts per work package add up to the requested amount");
  assert.ok(validatePlan({ ...cerv(), plan: p }, tplOf(cerv())).some((f) => f.rule === "P_SHARES_RESCALED" && f.args[0] === 101));
});
await t("PQ-30 consortium: the call's own applicant condition; EU Member States and associated countries", () => {
  const q = "− The application must involve at least four applicants (not being affiliated entity or associated partner) from at least four different eligible countries of which at least two are EU Member States.";
  const ctx = { c: { id: "C1" }, d: { elig: { calls: { C1: { conditions: [{ type: "minApplicants", value: 4, quote: q }, { type: "minCountries", value: 2, quote: "− Activities must take place in at least two different eligible countries." }] } } } } };
  const cr = callRulesOf(ctx, null, null);
  assert.deepEqual([cr.minApplicants, cr.applicantCountries, cr.minEU, cr.minCountries], [4, 4, 2, 2]);
  const facts = cleanFacts({ lang: "en", partners: "(partner to be confirmed) |  | municipalities |" }, tplOf(cerv()), null, null);
  const ps = participants({ name: "NEC", country: "RS", orgType: "ngo" }, facts, tplOf(cerv()), null, cr.minApplicants);
  assert.deepEqual(ps.map((x) => [x.code, !!x.placeholder, x.country]), [["P1", false, "RS"], ["P2", true, ""], ["P3", true, ""], ["P4", true, ""]], "placeholders up to the call's minimum, countries left open");
  const st = (cs) => consortiumState({ participants: cs.map((c, i) => ({ code: "P" + (i + 1), name: "Org " + i, country: c })), callRules: cr });
  assert.deepEqual([st(["Serbia", "Germany", "Austria", "Norway"]).eu, st(["Serbia", "Norway", "Ukraine", "Germany"]).eu], [2, 1]);
  assert.ok(isEU("Germany") && isEU("DE") && !isEU("Serbia") && !isEU("RS") && !isEU("Norway"));
  for (const x of ["The project will take place in Serbia and at least one other EU country.", "Partners from Serbia, an EU Member State, join.", "Two EU Member States, such as Germany and Serbia, take part."]) assert.equal(euMisclassified(x), "Serbia", x);
  for (const x of ["Serbia is a country associated to CERV, not an EU Member State.", "Partners from Serbia and two EU Member States take part.", "Activities take place in Serbia and in two EU Member States.", "Serbia, a CERV associated country, and Germany."]) assert.equal(euMisclassified(x), null, x);
});
await t("PQ-31 profile values reach the AI as labels, never as internal codes", () => {
  const p = { name: "NEC", orgType: "ngo", country: "RS", targetGroups: ["fewer-opportunities", "smes", "public-sector", "civil-society", "general-public"], activityAreas: ["human-rights", "civil-society"], partnerCountries: ["DE", "XK", "HU"] };
  p._meta = Object.fromEntries(Object.keys(p).map((k) => [k, { source: "manual", trust: "member_declared" }]));
  const b = profileBlock(p);
  assert.match(b, /Target groups: People with fewer opportunities, SMEs and entrepreneurs, Public sector staff, Civil society organisations, General public/);
  assert.match(b, /Areas of activity: human rights, civil society/); assert.match(b, /Countries of existing international partners: Germany, Kosovo, Hungary/); assert.match(b, /Country of establishment: Serbia \(RS\)/);
  assert.ok(!/fewer-opportunities|public-sector|general-public|\bsmes\b/.test(b));
  const d = cerv(), tpl = tplOf(d);
  const m = planMessages({ tpl, call: "Title: Networks of Towns", profile: b, idea: { title: "CENET" }, facts: d.facts, ps: d.participants, rules: null, callMax: null, cur: "EUR", reqs: [], callRules: d.callRules, part: 1 });
  assert.ok(m[1].content.includes("People with fewer opportunities") && !m[1].content.includes("fewer-opportunities"));
});
await t("PQ-32 the consistent drafts stay clean under the new checks (no false positives)", () => {
  const v = load("proposal-valid-csa.json");
  const fs = [...validatePlan(v, CSA), ...checkSections(v, units(v))];
  assert.deepEqual(fs.map((f) => f.rule), []);
  const d4 = load("proposal-d4g-reviewed.json"); d4.requirements = callRequirements(d4.callText.x);
  const nf = [...validatePlan(d4, CSA), ...checkSections(d4, units(d4))].filter((f) => /^(?:P_SIMILAR|P_LEAD_NO_PM|P_CONSORTIUM_EU|S_EU_MS|S_PART_SHARE|S_PART_PM|S_ALL_LEAD|P_SHARES_RESCALED|P_DUP_DROPPED)$/.test(f.rule));
  assert.deepEqual(nf.map((f) => f.rule), [], "the Data4Grids regression draft has none of these problems");
});

// ---------- problems seen in an Erasmus+ Capacity Building draft of 24 December 2026, put into the consistent draft ----------
const withText = () => {
  const d = valid(), add = (k, t) => (d.sections[k].text += "\n" + t);
  add("wp_WP1", "Tasks and activities\nT1.1 Coordination and reporting (lead P1, M1-M36, 14 person-months).\nPrepare the kick-off and the consortium agreement – 4 PM.\nRun the steering meetings – 6 PM.\nPrepare the periodic reports – 5 PM.\nT1.2 Data management plan and FAIR data (lead P2, M1-M36, 6 person-months).\nDraft the plan based on T1.1 results – 3 PM.\nUpdate the plan – 3 PM.\nPolitecnico Nordico (P2) allocates 6 PM across the tasks.\nThe steering committee meets monthly.");
  add("s31", "Omterra (P1) receives 28 % of the total budget. Omterra will appoint Ana Kovač as the Project Manager. Politecnico Nordica (P2) leads the methods work. A Quality Management Plan (D1.1, M6) sets the review rules. The project has key milestones at months 12, 18, 24 and 33. The steering committee meets quarterly. The modules are published as D3.2 Open-source module release by P2, now (WP3, M30).");
  return d;
};
await t("PQ-33 no false contradictions: a month at the end of a cut, activities that are part of their task, a participant's budget share", () => {
  const d = withText(), f = checkSections(d, units(d));
  for (const r of ["S_DEL_MONTH", "S_MS_MONTH", "S_PM_WP_TOTAL", "S_PM_WP_SUM", "S_PART_SHARE_WP", "S_PART_SHARE"]) assert.ok(!f.some((x) => x.rule === r), r);
  assert.deepEqual(f.filter((x) => x.rule === "S_PM_ACT_SUM").map((x) => x.args), [["T1.1", 15, 14]], "T1.1's activities give 15 PM, the task has 14; T1.2's give 6");
  const d1 = valid(); d1.sections.wp_WP1.text += "\nWork package 1 has 2 deliverables (D1.1, D1.2). T1.1 Coordination (lead P1, M1-M36, P1 14 PM); T1.2 Data (lead P2, M1-M36, P2 6 PM). The work package has 20 person-months.";
  assert.deepEqual(checkSections(d1, units(d1)).filter((x) => /^S_(?:PM_|COUNT)/.test(x.rule)).map((x) => x.rule), [], "the work package's own deliverables and its total named with its tasks");
  const d2 = withText(); d2.sections.s31.text = d2.sections.s31.text.replace("(WP3, M30)", "(WP3, M29)");
  assert.ok(checkSections(d2, units(d2)).some((x) => x.rule === "S_DEL_MONTH" && x.args[1] === "M29"), "a wrong month is still found");
});
await t("PQ-34 invented names, another spelling of a participant, a report under another code, milestone months, meetings", () => {
  const d = withText(), f = checkSections(d, units(d));
  assert.deepEqual(f.filter((x) => x.rule === "S_PERSON").map((x) => x.args[0]), ["Ana Kovač"]);
  assert.ok(f.some((x) => x.rule === "S_PART_NAME" && x.args[1] === "Politecnico Nordica"));
  assert.ok(f.some((x) => x.rule === "S_DEL_NAME" && x.args[0] === "D1.1" && x.args[1] === "Quality Management Plan"), "D1.1 is the data management plan");
  assert.ok(f.some((x) => x.rule === "S_MS_LIST" && x.cat === "contradiction"), "a milestone at M24 that the plan does not have");
  assert.ok(f.some((x) => x.rule === "S_MEETING_FREQ" && x.args[0] === "steering committee"));
  const c = checkSections(cerv(), cervUnits(cerv()));
  assert.ok(c.some((x) => x.rule === "S_MEETING_FREQ" && x.args[0] === "steering committee"), "CERV: the steering committee meets quarterly and monthly");
  assert.ok(personNames("Project Manager: [Name not provided], Omterra").length === 0 && personNames("The Project Manager (P1) will report").length === 0);
  assert.deepEqual(checkSections(valid(), units(valid())).map((x) => x.rule), [], "the consistent draft stays clean");
});
await t("PQ-36 lump sums are not reported as costs; a centrally managed Erasmus+ action reports to EACEA", () => {
  const d = cerv(); d.callRules = { ...d.callRules, lumpSum: true };
  d.sections.f2_6.text += "\nQuarterly external financial reports and financial statements will be audited quarterly. A 10 % contingency line covers travel.";
  const f = checkSections(d, cervUnits(d)).filter((x) => x.rule === "S_LUMPSUM").map((x) => x.args[0].toLowerCase());
  assert.ok(f.includes("quarterly external financial reports") && f.includes("contingency line"), f.join("; "));
  const d0 = cerv(); d0.callRules = { ...d0.callRules, lumpSum: false }; d0.facts = { ...d0.facts, lumpSumFunding: false };
  d0.sections.f2_6.text += "\nA 10 % contingency line covers travel.";
  assert.ok(!checkSections(d0, cervUnits(d0)).some((x) => x.rule === "S_LUMPSUM"), "not for a grant on actual costs");
  const e = cerv(); e.call = { ...e.call, id: "ERASMUS-YOUTH-2027-CB-NE" }; e.sections.f3_2.text += "\nThe final report is submitted to the Erasmus+ National Agency.";
  assert.ok(checkSections(e, cervUnits(e)).some((x) => x.rule === "S_AGENCY"));
  const n = cerv(); n.call = { ...n.call, id: "ERASMUS-NA-2027-KA220-2027-03-09" }; n.sections.f3_2.text += "\nThe final report is submitted to the Erasmus+ National Agency.";
  assert.ok(!checkSections(n, cervUnits(n)).some((x) => x.rule === "S_AGENCY"), "a national-agency action does");
});
await t("PQ-37 Erasmus+ EACEA actions: the Programme Guide's consortium, parts, duration and lump sum reach the plan and the checks", () => {
  const f = callFile("ERASMUS-YOUTH-2027-CB-NE");
  assert.ok(f.guide && f.guide.action === "CB-YOUTH", "the call file carries the guide's eligibility of its action");
  const cr = callRulesOf({ d: { elig: f.elig, guide: f.guide }, c: f.call, full: f.text, cur: "EUR" }, {}, null);
  assert.equal(cr.minApplicants, 4); assert.equal(cr.minCountries, 3); assert.equal(cr.lumpSum, true); assert.deepEqual(cr.months, [12, 24, 36]);
  assert.match(cr.source, /Programme Guide 2027/); assert.deepEqual(cr.parts.map((p) => [p.n, p.group, p.countries]), [[1, "programme", 1], [2, "third", 2]]);
  const facts = cleanFacts({ partners: "Youth organisations in partner countries: training\nLocal authorities in partner countries: partnerships" }, {}, {}, null);
  const ps = participants({ name: "Org", country: "Serbia" }, facts, { minParticipants: 1 }, null, cr.minApplicants, cr.parts);
  assert.equal(ps.length, 4, "Serbia counts for the EU or associated part; two placeholders for the third-country part; one more up to 4");
  assert.equal(ps.filter((x) => /not associated to the Programme/.test(x.type || "")).length, 2);
  const d = cerv(); d.callRules = cr; d.call = { ...d.call, id: "ERASMUS-YOUTH-2027-CB-NE" }; d.participants = ps; d.facts = { ...d.facts, durationMonths: 30 };
  const pl = validatePlan(d, tplOf(d));
  assert.ok(pl.some((x) => x.rule === "P_CONSORTIUM_PART" && /not associated/.test(x.args[0]) && x.args[1] === 0), "no known partner from a third country not associated");
  assert.ok(!pl.some((x) => x.rule === "P_CONSORTIUM_PART" && /associated to the Programme$/.test(x.args[0])), "the Serbian applicant gives the other part");
  assert.equal(checkDraft(d, {}).find((c) => c.key === "durationGuideOff").args[0], 30);
  assert.ok(!checkDraft(d, {}).some((c) => c.key === "consortiumUnknown"), "the guide's numbers replace the unread call conditions");
  const m = planMessages({ tpl: tplOf(d), call: "Title: CB", profile: "", idea: { title: "x" }, facts: d.facts, ps, rules: null, callMax: null, cur: "EUR", reqs: [], callRules: cr, part: 1 });
  assert.ok(m[0].content.includes("minimum 2 legal entities from 2 different eligible third countries"), "the model reads the guide's consortium text");
});
await t("PQ-38 Erasmus+ eligibility against the Programme Guide 2027: beneficiaries only, regions, EU and associated countries, unmatched actions", () => {
  const rulesOf = (id, rules = null, tpl = {}) => { const f = callFile(id); return callRulesOf({ d: { elig: f.elig, guide: f.guide }, c: f.call, full: f.text, cur: "EUR" }, tpl, rules); };
  const planOf = (id, cr, ps) => { const d = cerv(); d.callRules = cr; d.call = { ...d.call, id }; d.participants = ps.map((x, i) => ({ code: "P" + (i + 1), ...x })); return validatePlan(d, tplOf(d)); };
  const rules = (pl) => pl.filter((x) => /^P_(?:CONSORTIUM|GUIDE)/.test(x.rule)).map((x) => x.rule).sort();
  // associated countries (Part A): Serbia, by any of its names, and the United Kingdom from 2027; Serbia is not an EU Member State
  for (const c of ["Serbia", "RS", "Srbija", "Republic of Serbia", "United Kingdom", "UK", "Norway", "Türkiye", "Germany"]) assert.equal(erasmusGroup(c), "programme", c);
  for (const c of ["Ukraine", "Albania", "Kosovo", "Moldova", "Egypt", "Kenya", "Russia"]) assert.equal(erasmusGroup(c), "third", c);
  assert.equal(isEU("Serbia"), false); assert.ok(euMisclassified("The applicant is based in Serbia, an EU Member State."));
  assert.deepEqual(["Albania", "Ukraine", "Moldova", "Tunisia", "Kenya", "Russia"].map(erasmusRegion), [1, 2, 2, 3, 9, 4]);
  assert.ok(notBeneficiary({ role: "associated partner" }) && notBeneficiary({ type: "affiliated entity of P1" }) && notBeneficiary({ role: "pridruženi partner" }));
  assert.ok(!notBeneficiary({ type: "organisation from an EU Member State or a third country associated to the Programme" }), "an associated country is not an associated partner");
  // CB-YOUTH: at least 4 beneficiaries; 1 from an EU Member State or associated country; 2 from 2 different non-associated countries of one region
  const cy = rulesOf("ERASMUS-YOUTH-2027-CB-NE");
  assert.equal(cy.minApplicants, 4); assert.deepEqual(cy.regions, [1, 2, 3, 9]);
  const P1 = { name: "Udruzenje Novi Sad", country: "Serbia" };
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-CB-NE", cy, [P1, { name: "A", country: "Ukraine" }, { name: "B", country: "Moldova" }, { name: "C", country: "Georgia" }])), [], "Serbia gives the EU or associated part; three Region 2 countries");
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-CB-NE", cy, [P1, { name: "A", country: "Ukraine" }, { name: "B", country: "Albania" }, { name: "C", country: "Germany" }])), ["P_CONSORTIUM_PART", "P_CONSORTIUM_REGION"], "Region 2 and Region 1 in one project");
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-CB-NE", cy, [P1, { name: "A", country: "Ukraine" }, { name: "B", country: "Ukraine" }, { name: "C", country: "Germany" }])), ["P_CONSORTIUM_PART"], "two organisations from one third country");
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-CB-NE", cy, [P1, { name: "A", country: "Ukraine" }, { name: "B", country: "Moldova" }, { name: "C", country: "Germany", role: "associated partner" }])), ["P_CONSORTIUM", "P_CONSORTIUM_NONBEN"], "an associated partner does not count towards the 4");
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-CB-NE", cy, [P1, { name: "A", country: "Ukraine" }, { name: "B", country: "Moldova" }, { name: "C", country: "Russia" }])), ["P_CONSORTIUM_OFFREGION"], "Region 4 is not named by the action");
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-CB-NE", cy, [{ name: "X", country: "United Kingdom" }, { name: "A", country: "Ukraine" }, { name: "B", country: "Moldova" }, { name: "C", country: "Armenia" }])), [], "a UK applicant gives the EU or associated part");
  const pp = participants({ name: "Org", country: "Serbia" }, cleanFacts({ partners: "Org UA | Ukraine | NGO | partner\nOrg DE | Germany | NGO | associated partner" }, {}, {}, null), { minParticipants: 1 }, null, cy.minApplicants, cy.parts);
  assert.equal(pp.filter((x) => !notBeneficiary(x)).length, 4, "places are added for beneficiaries, not counting the associated partner");
  // Cooperation Partnership (EACEA): 3 organisations from 3 different EU Member States or associated countries; non-associated partners of Regions 1 to 3 do not count; Belarus is excluded
  const cp = rulesOf("ERASMUS-YOUTH-2027-PCOOP-ENGO");
  assert.equal(cp.countGroup, "programme"); assert.deepEqual(cp.regions, [1, 2, 3]); assert.deepEqual(cp.regionExcept, ["BY"]); assert.ok(!cp.onlyProgramme);
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-PCOOP-ENGO", cp, [{ name: "A", country: "Belgium" }, { name: "B", country: "Serbia" }, { name: "C", country: "Norway" }, { name: "D", country: "Ukraine" }])), []);
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-PCOOP-ENGO", cp, [{ name: "A", country: "Belgium" }, { name: "B", country: "Serbia" }, { name: "D", country: "Ukraine" }])), ["P_CONSORTIUM", "P_CONSORTIUM_GROUP"], "Ukraine does not count towards the 3");
  assert.deepEqual(rules(planOf("ERASMUS-YOUTH-2027-PCOOP-ENGO", cp, [{ name: "A", country: "Belgium" }, { name: "B", country: "Serbia" }, { name: "C", country: "Norway" }, { name: "D", country: "Belarus" }])), ["P_CONSORTIUM_OFFREGION"]);
  // national-agency Cooperation Partnership (KA220): the Guide's rules for the action count EU and associated countries only
  const ka220 = callRulesOf({ d: {}, c: { id: "ERASMUS-NA-2027-KA220-2027-03-09" }, full: "", cur: "EUR" }, { programme: "erasmus" }, { minOrganisations: 3, minCountries: 3, applicantCountries: "EU27+ASSOC", nonAssociated: true });
  assert.equal(ka220.countGroup, "programme"); assert.ok(!ka220.onlyProgramme && !ka220.guideMissing);
  // Small-scale Partnership: 2 organisations from 2 different EU Member States or associated countries; open to those only
  const ss = rulesOf("ERASMUS-SPORT-2027-SSCP");
  assert.equal(ss.minApplicants, 2); assert.equal(ss.countGroup, "programme"); assert.equal(ss.onlyProgramme, true);
  assert.deepEqual(rules(planOf("ERASMUS-SPORT-2027-SSCP", ss, [{ name: "A", country: "Serbia" }, { name: "B", country: "Croatia" }])), []);
  assert.deepEqual(rules(planOf("ERASMUS-SPORT-2027-SSCP", ss, [{ name: "A", country: "Serbia" }, { name: "B", country: "Montenegro" }])), ["P_CONSORTIUM", "P_CONSORTIUM_GROUP", "P_CONSORTIUM_THIRD"]);
  const ka210 = callRulesOf({ d: {}, c: { id: "ERASMUS-NA-2027-KA210-2027-03-09" }, full: "", cur: "EUR" }, { programme: "erasmus" }, { minOrganisations: 2, minCountries: 2, applicantCountries: "EU27+ASSOC", nonAssociated: false });
  assert.ok(ka210.onlyProgramme);
  // Capacity building in sport: "a minimum of 1 ... organisations from different EU Member States" is not the 4-organisation minimum
  assert.ok(!rulesOf("ERASMUS-SPORT-2027-CB").countGroup);
  // no matched rule: a warning, no number
  const un = rulesOf("ERASMUS-EDU-2027-POL-EXP-T02-AI");
  assert.ok(un.guideMissing && !un.minApplicants && !un.parts); assert.equal(un.minCountries, 2); assert.match(un.source, /^Call document/, "the countries come from the call document itself");
  assert.deepEqual(rules(planOf("ERASMUS-EDU-2027-POL-EXP-T02-AI", un, [P1])), ["P_GUIDE_NONE"]);
  const m = planMessages({ tpl: tplOf(cerv()), call: "Title: x", profile: "", idea: { title: "x" }, facts: cerv().facts, ps: [], rules: null, callMax: null, cur: "EUR", reqs: [], callRules: un, part: 1 });
  assert.ok(m[0].content.includes("no confirmed consortium minimum") && !/needs at least \d+ independent/.test(m[0].content));
  // rules the Guide gives per project type (CBHE, Jean Monnet Networks): a warning, no number, no region or country rule from the mixed text
  const cb = rulesOf("ERASMUS-EDU-2027-CBHE-REGION-1"), jm = rulesOf("ERASMUS-JMO-2027-NETWORKS-HEI-EU-EDU-CUL");
  assert.ok(cb.guideNoNumbers && !cb.minApplicants); assert.ok(jm.guideNoNumbers && !jm.minApplicants && !jm.regions && !jm.onlyProgramme);
  assert.deepEqual(rules(planOf("ERASMUS-JMO-2027-NETWORKS-HEI-EU-EDU-CUL", jm, [P1, { name: "U", country: "Ukraine" }])), ["P_GUIDE_NONUM"]);
});
await t("PQ-35 consortium rules that could not be read are said so; partner kinds written without columns are partners to find", () => {
  const d = cerv(); d.callRules = {};
  assert.equal(checkDraft(d, {}).find((c) => c.key === "consortiumUnknown").level, "warn");
  assert.ok(!checkDraft(cerv(), {}).some((c) => c.key === "consortiumUnknown"), "CERV's conditions were read");
  const f = cleanFacts({ partners: "Youth organisations in partner countries: training and capacity building\nLocal authorities in partner countries: partnership and project development\nGrad Novi Sad | Serbia | public body | host" }, TEMPLATES["HE-CSA"] || {}, {}, null);
  assert.deepEqual(f.partners.map((p) => p.name), ["(partner to be confirmed)", "(partner to be confirmed)", "Grad Novi Sad"]);
  assert.ok(/Youth organisations/.test(f.partners[0].type));
  const ps = participants({ name: "Omterra", country: "Germany" }, f, null, null, 4);
  assert.equal(ps.filter((x) => x.placeholder).length, 2); assert.equal(ps.length, 4);
});

console.log(`\n${pass} passed`);
