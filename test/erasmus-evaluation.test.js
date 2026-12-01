// node test/erasmus-evaluation.test.js
// Erasmus+ award criteria from the Programme Guide of the call's year, and the evaluator's safeguards. Uses the fixture
// guide test/fixtures/site/org/erasmus-2027.json (built by ingest/erasmus_guide.py from the official pages in
// test/fixtures/erasmus-guide-2027) and the 2026 guide in site/org; no network, no model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rubricFor, rubricStatus, erasmusYear, guideSet } from "../site/org/rubric.js";
import { criterionMessages, scoreCriterion, composeEvaluation, verifiedEvidence, strandOf, standing } from "../src/org/evaluate.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const G27 = read("./fixtures/site/org/erasmus-2027.json"), G26 = read("../site/org/erasmus-2026.json");
const CRIT = read("../site/org/criteria.json");
const GUIDES = { 2026: G26, 2027: G27 };
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("ok  ", name); };

const CBHE2 = "ERASMUS-EDU-2027-CBHE-REGION-2";
const rb = rubricFor({ id: CBHE2, programme: "ERASMUS" }, CRIT, GUIDES);

t("the example call is identified: Erasmus+ 2027, Capacity Building in Higher Education, Region 2 Neighbourhood East", () => {
  assert.equal(erasmusYear(CBHE2), 2027);
  assert.equal(rb.kind, "erasmus"); assert.equal(rb.action, "CBHE"); assert.equal(rb.key, "EP-CBHE-R2");
  assert.equal(rb.title, "Erasmus+ 2027 · Capacity Building in the field of Higher Education");
  assert.equal(rb.sourceTitle, "Erasmus+ Programme Guide 2027 (Version 1 of 18.11.2026), Part B: Capacity Building in the field of Higher Education, award criteria");
  assert.equal(rb.url, "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/key-action-2/capacity-building-higher-education");
  assert.deepEqual([rb.region.code, rb.region.name], ["2", "Neighbourhood East"]);
  assert.match(rb.region.priorities, /^Green Deal; Digital transformation; Integration of migrants; Governance, peace, security and human development; Sustainable growth and jobs$/);
});

t("CBHE scores and thresholds are those of the guide: 30/30/20/20, minimum 15/15/10/10, 60 of 100, pages 332-335", () => {
  assert.deepEqual(rb.criteria.map((c) => [c.id, c.name, c.max, c.min, c.page]), [
    ["c1", "Relevance of the project", 30, 15, 332], ["c2", "Quality of the project design and implementation", 30, 15, 333],
    ["c3", "Quality of the partnership and the cooperation arrangements", 20, 10, 333], ["c4", "Sustainability, impact and dissemination of the expected results", 20, 10, 334]]);
  assert.deepEqual(rb.total, { max: 100, threshold: 60 });
  assert.deepEqual(rb.pdf, { url: G27.pdf.url, pages: [332, 333, 334, 335] });
  assert.match(rb.notes[0], /must score at least 60 points \(out of 100 points in total\)/);
  assert.ok(rb.notes.some((n) => /EU Delegation/.test(n)), "the second step (EU Delegations) is noted");
});

t("region-specific elements: Region 2 gets its composition priority, not the elements for regions 5a, 6, 8a, 9, 10, 11", () => {
  const all = rb.criteria.flatMap((c) => c.aspects).join("\n");
  assert.match(all, /For Region 2 countries: for Strands 1 and 2 priority will be given to projects that involve HEIs from non-capital/);
  assert.doesNotMatch(all, /For Region 5a, 6, 7a, 8a countries/);
  assert.doesNotMatch(all, /Regarding Regions 5a, 6, 8a, 9, 10 and 11/);
  const r5 = rubricFor({ id: "ERASMUS-EDU-2027-CBHE-REGION-5a" }, CRIT, GUIDES);
  const all5 = r5.criteria.flatMap((c) => c.aspects).join("\n");
  assert.match(all5, /Regarding Regions 5a, 6, 8a, 9, 10 and 11/); assert.match(all5, /For Region 5a, 6, 7a, 8a countries/); assert.doesNotMatch(all5, /For Region 2 countries/);
  const cr = rubricFor({ id: "ERASMUS-EDU-2027-CBHE-CROSS-REGIONAL" }, CRIT, GUIDES);
  assert.equal(cr.region, null); assert.equal(cr.key, "EP-CBHE");
  assert.match(cr.criteria[2].aspects.join("\n"), /For Region 2 countries[\s\S]*For Region 5a/);
});

t("strand-specific elements are marked and filtered by the strand the application states", () => {
  assert.ok(rb.criteria[0].aspects.some((a) => a.startsWith("(Strand 2 projects only) ")));
  assert.equal(strandOf("This Strand 2 project (Partnerships for transformation) ..."), "2");
  assert.equal(strandOf("Projekat pripada pravcu 3? pravac 3: strukturne reforme"), "3");
  assert.equal(strandOf("Strand 1 and Strand 2"), null, "two strands named: not decided");
  assert.equal(strandOf("no strand here"), null);
  const msg = (strand) => criterionMessages({ rubric: rb, c: rb.criteria[3], call: { id: CBHE2, title: "CBHE", programme: "ERASMUS" }, profile: "P", plan: "plan", parts: "[s1] text", lang: "en", strand })[0].content;
  const s2 = msg("2");
  assert.match(s2, /STRAND: the application states Strand 2 \(Partnerships for transformation in higher education\)/);
  assert.match(s2, /significant impact on the institutions of the third countries/); assert.doesNotMatch(s2, /policy reforms or modernisation in higher education at systemic level/);
  const none = msg(null);
  assert.match(none, /does not state one strand/); assert.match(none, /\(Strand 3 projects only\) the proposal clearly demonstrates how the project results will lead to policy reforms/);
});

t("the evaluator is told the action, the region's priorities, to quote evidence, and not to judge eligibility", () => {
  const m = criterionMessages({ rubric: rb, c: rb.criteria[0], call: { id: CBHE2, title: "CBHE Neighbourhood East", programme: "ERASMUS" }, profile: "P", plan: "plan", parts: "[f1_1] text", lang: "en", strand: "1" })[0].content;
  assert.match(m, /PROGRAMME AND ACTION: Erasmus\+ 2027 · Capacity Building in the field of Higher Education\. Topic ERASMUS-EDU-2027-CBHE-REGION-2/);
  assert.match(m, /REGION: this topic is for Region 2 \(Neighbourhood East\)\. The guide's pre-defined priorities for this region: Green Deal/);
  assert.match(m, /CRITERION: Relevance of the project \(score 0 to 30, whole numbers; at least 15 needed\)/);
  assert.match(m, /Purpose: The proposal contributes to broader EU policy objectives, in particular the Global Gateway strategy/);
  assert.match(m, /"evidence": at most 4 passages of the application/); assert.match(m, /"insufficient": true when the application lacks the information/);
  assert.match(m, /Do not judge eligibility: countries, organisation types and the number of partners are checked separately/);
  assert.match(m, /Do not reward the organisation or the project for anything that is not written in it/);
  const sr = criterionMessages({ rubric: rb, c: rb.criteria[0], call: { id: CBHE2, title: "x" }, profile: "P", plan: "p", parts: "t", lang: "sr" })[0].content;
  assert.match(sr, /Write all text in Serbian \(Latin script\)/);
});

t("a Cooperation Partnership never gets CBHE criteria, and CBHE never gets KA220 or Horizon criteria", () => {
  const pc = rubricFor({ id: "ERASMUS-EDU-2027-PCOOP-ENGO" }, CRIT, GUIDES);
  assert.equal(pc.action, "PCOOP"); assert.deepEqual(pc.criteria.map((c) => [c.max, c.min]), [[25, 18], [30, 15], [20, 10], [25, 13]]); assert.equal(pc.total.threshold, 70);
  assert.doesNotMatch(pc.criteria.flatMap((c) => c.aspects).join(" "), /Global Gateway|Strand 2|EU Delegation/);
  assert.equal(pc.region, null);
  assert.equal(guideSet(G27, CBHE2).set.key, "CBHE"); assert.equal(guideSet(G27, "ERASMUS-SPORT-2027-SCP").set.key, "PCOOP");
  assert.equal(guideSet(G27, "ERASMUS-JMO-2027-NETWORKS-SCHOOLS"), null, "schools networks are not the higher-education networks");
  const he = Object.keys(CRIT.calls).find((k) => CRIT.calls[k].kind === "framework");
  assert.deepEqual(rubricFor({ id: he }, CRIT, GUIDES), rubricFor({ id: he }, CRIT, null), "Horizon Europe rubric unchanged by the Erasmus+ guides");
  assert.equal(rubricFor({ id: he }, CRIT, GUIDES).kind, "horizon");
});

t("the guide of another year is never used; the reason is given", () => {
  const s28 = rubricStatus({ id: "ERASMUS-EDU-2028-CBHE-REGION-2" }, CRIT, GUIDES);
  assert.deepEqual([s28.rubric, s28.reason, s28.year, s28.have], [undefined, "guide_missing", 2028, [2026, 2027]]);
  const only26 = rubricStatus({ id: CBHE2 }, CRIT, { 2026: G26 });
  assert.equal(only26.reason, "guide_missing", "the 2026 guide is not used for a 2027 topic");
  assert.equal(rubricFor({ id: "ERASMUS-NA-2028-KA220-ADU-1" }, CRIT, GUIDES), null, "a 2028 KA220 round is not scored with the 2027 guide");
  const ka = rubricFor({ id: "ERASMUS-NA-2027-KA220-ADU-1" }, CRIT, GUIDES);
  assert.deepEqual(ka.criteria.map((c) => c.min), [18, 15, 10, 13], "2027 KA220: 70% of Relevance");
  assert.deepEqual(rubricFor({ id: "ERASMUS-NA-2026-KA220-ADU-1" }, CRIT, GUIDES).criteria.map((c) => c.min), [13, 15, 10, 13], "a 2026 round keeps the 2026 guide");
});

t("an action whose guide section could not be read is reported as such; it does not prove that the criteria do not exist", () => {
  const s = rubricStatus({ id: "ERASMUS-EDU-2027-PEX-TEACH-ACA" }, CRIT, GUIDES);
  assert.equal(s.reason, "action_unavailable"); assert.equal(s.detail, "page_unavailable");
  assert.equal(s.url, "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/key-action-2/erasmus-teacher-academies");
  const doc = rubricStatus({ id: "ERASMUS-EDU-2027-EUR-UNIV" }, CRIT, GUIDES);
  assert.ok(doc.rubric && doc.rubric.kind === "document", "a call document with its own criteria is still used");
  const ptr = Object.keys(CRIT.calls).find((k) => CRIT.calls[k].kind === "pointer" && !k.startsWith("ERASMUS-"));
  assert.equal(rubricStatus({ id: ptr }, CRIT, GUIDES).reason, "documents_only");
});

t("a contradictory threshold in the guide: no minimum is applied, and the conflict is shown", () => {
  const v = rubricFor({ id: "ERASMUS-EDU-2027-CB-VET-NE" }, CRIT, GUIDES);
  assert.deepEqual(v.criteria.map((c) => c.min), [null, 15, 10, 10]);
  assert.ok(v.notes.some((n) => /two different minimum scores for "Relevance of the project" \(20 points and half of the maximum, 15\)/.test(n)));
});

// ---------- scoring safeguards ----------
const APP = "[f1_1] Background\nThe project will train 120 academic staff of four universities in Georgia and Armenia in digital teaching methods by month 18.\n\n[f1_2] Needs\nA survey of 300 teachers in 2026 showed that 70% never used a learning platform.";
const c1 = rb.criteria[0];
t("only quotes found in the application count as evidence", () => {
  const ev = verifiedEvidence([
    { part: "[f1_1]", quote: "train 120 academic staff of four universities in Georgia and Armenia" },
    { part: "f1_2", quote: "showed that 70% never used a learning platform" },
    { part: "f1_1", quote: "The project has signed agreements with ten ministries" },     // not in the text
    { part: "f9", quote: "train 120 academic staff of four universities in Georgia" },      // a part this criterion did not read
    { quote: "short" }], APP, ["f1_1", "f1_2"]);
  assert.deepEqual(ev.map((x) => x.part), ["f1_1", "f1_2"]);
});

t("a score without evidence is never counted as met; a score below the minimum still fails", () => {
  const noEv = scoreCriterion(rb, c1, { score: 25, justification: "Strong." }, ["f1_1", "f1_2"], APP);
  assert.deepEqual([noEv.score, noEv.pass, noEv.insufficient, noEv.evidence.length], [25, null, true, 0]);
  const fake = scoreCriterion(rb, c1, { score: 25, evidence: [{ part: "f1_1", quote: "Memoranda signed with all ministries of education in the region" }] }, ["f1_1", "f1_2"], APP);
  assert.deepEqual([fake.pass, fake.insufficient], [null, true], "an invented quote is dropped, so the score is not supported");
  const low = scoreCriterion(rb, c1, { score: 9 }, ["f1_1"], APP);
  assert.deepEqual([low.pass, low.insufficient], [false, true]);
  const flagged = scoreCriterion(rb, c1, { score: 20, insufficient: true, evidence: [{ part: "f1_1", quote: "train 120 academic staff of four universities in Georgia and Armenia" }] }, ["f1_1"], APP);
  assert.deepEqual([flagged.pass, flagged.insufficient], [null, true], "the model's own 'cannot judge' is respected");
  const good = scoreCriterion(rb, c1, { score: 99, evidence: [{ part: "f1_1", quote: "train 120 academic staff of four universities in Georgia and Armenia" }], assumptions: ["The universities are recognised HEIs."] }, ["f1_1"], APP);
  assert.deepEqual([good.score, good.min, good.pass, good.insufficient, good.assumptions], [30, 15, true, false, ["The universities are recognised HEIs."]], "the score is clamped to the guide's maximum; the minimum is the guide's");
  assert.equal(scoreCriterion(rb, c1, { score: "high" }, ["f1_1"], APP), null, "an answer without a numeric score is refused");
});

t("the overall result follows the guide's thresholds and is withheld when evidence is missing", () => {
  const ok = (id, score) => ({ id, name: id, max: rb.criteria.find((c) => c.id === id).max, min: rb.criteria.find((c) => c.id === id).min, score, pass: score >= rb.criteria.find((c) => c.id === id).min, insufficient: false, recommendations: [], headline: "" });
  const all = { c1: ok("c1", 24), c2: ok("c2", 22), c3: ok("c3", 15), c4: ok("c4", 14) };
  let e = composeEvaluation(rb, all);
  assert.deepEqual([e.total, e.max, e.threshold, e.passesCriteria, e.passesTotal, e.passed, e.standing], [75, 100, 60, true, true, true, "meets"]);
  e = composeEvaluation(rb, { ...all, c3: { ...all.c3, pass: null, insufficient: true } });
  assert.deepEqual([e.passesCriteria, e.passed, e.standing], [null, null, "unverified"], "no overall pass while a criterion is not evidenced");
  e = composeEvaluation(rb, { ...all, c1: { ...ok("c1", 14) } });
  assert.deepEqual([e.passesCriteria, e.passed, e.standing], [false, false, "below"], "Relevance under 15 fails although the total is 65");
  e = composeEvaluation(rb, { c1: ok("c1", 16), c2: ok("c2", 16), c3: ok("c3", 11), c4: ok("c4", 11) });
  assert.deepEqual([e.total, e.passesTotal, e.passed, e.standing], [54, false, false, "below"], "every minimum met but under 60 in total");
  assert.equal(standing({ passesCriteria: null, passesTotal: null, criteria: [] }), "no_threshold");
});

t("each topic of the guide data maps to exactly one set; every set's topic patterns match identifiers listed on its page", () => {
  for (const a of G27.centralised) for (const s of a.sets) assert.ok(s.pageTopicIds.length && s.pageTopicIds.every((x) => guideSet(G27, x).set.key === s.key), s.key);
});

console.log(`erasmus evaluation: ${passed} passed`);
