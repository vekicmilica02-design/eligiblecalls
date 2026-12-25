// "Fix this" guard (src/org/fixguard.js): only the sentences the consistency check flagged may change.
import assert from "node:assert/strict";
import { protectCorrection, sentenceRanges, locateQuote, spansFor, fixableFindings } from "../src/org/fixguard.js";

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; console.log("ok -", name); } catch (e) { console.error("FAIL -", name); throw e; } };
const lines = (s) => s.split("\n");

const WP = [
  "### Work Package 1: Project Management",
  "",
  "WP1 aims to ensure effective coordination of the project. ",
  "",
  "- T1.1 Project Coordination (lead P1 Omterra, M1-M24, P1 6 PM): ",
  "  This task covers the overall coordination of the project. ",
  "  - Quantification: ",
  "    - 6 person-months of coordination effort by P1",
  "",
  "- T1.2 Monitoring and Reporting (lead P1 Omterra, M1-M24, P1 5 PM): ",
  "  With Ana Kovač as the Project Manager, this task monitors progress and reports to the EU. ",
  "    - 3 person-months of monitoring effort by P1",
  "",
  "Deliverables: ",
  "- D1.1 Project Monitoring Report (M9)",
  "- D1.2 Final Project Report (M24)",
].join("\n");
const Q = {
  d11: "D1.1 Project Monitoring Report (M9)",
  person: "With Ana Kovač as the Project Manager, this task monitors progress and reports to the EU.",
  pm: "T1.1 Project Coordination (lead P1 Omterra, M1-M24, P1 6 PM): T1.2 Monitoring and Reporting (lead P1 Omterra, M1-M24, P1 5 PM):",
};

await t("unchanged lines: changes to lines no finding concerns are undone, character for character, whitespace included", () => {
  const ai = WP.replace("(M9)", "(M6)")
    .replace("effort by P1\n\n- T1.2", "effort by P1 Omterra\n\n- T1.2")   // unrelated line
    .replace("of the project. \n\n- T1.1", "of the project.\n\n- T1.1")    // trailing space of an unrelated line
    .replace("D1.2 Final Project Report (M24)", "D1.2 Final Report (M24)");   // unrelated list line
  const r = protectCorrection(WP, ai, [Q.d11]);
  assert.equal(r.text, WP.replace("(M9)", "(M6)"));
  assert.equal(r.applied, 1); assert.equal(r.reverted, 3); assert.equal(r.crossing, 0);
  const a = lines(WP), b = lines(r.text);
  assert.equal(a.filter((l, i) => l !== b[i]).length, 1, "one line changed");
});

await t("unchanged sentences within a modified line: only the flagged sentence of a line changes", () => {
  const txt = "The project starts in M1. The coordinator is Ana Kovač as the Project Manager. Results are shared openly.";
  const ai = "The project starts in month 1. The coordinator is the project manager (to be confirmed). Results are shared openly with everyone.";
  const r = protectCorrection(txt, ai, ["The coordinator is Ana Kovač as the Project Manager."]);
  assert.equal(r.text, "The project starts in M1. The coordinator is the project manager (to be confirmed). Results are shared openly.");
  assert.equal(r.reverted, 2);
});

await t("multiple findings in one paragraph: each flagged sentence may change, the sentences between them may not", () => {
  const txt = "D1.1 is due in M9. The kick-off is in M1. T1.2 takes 5 PM. Reporting follows EU rules.";
  const ai = "D1.1 is due in M6. The kick-off meeting is in M1. T1.2 takes 3 PM. Reporting follows the EU rules.";
  const r = protectCorrection(txt, ai, ["D1.1 is due in M9.", "T1.2 takes 5 PM."]);
  assert.equal(r.text, "D1.1 is due in M6. The kick-off is in M1. T1.2 takes 3 PM. Reporting follows EU rules.");
  assert.deepEqual([r.applied, r.reverted], [2, 2]);
});

await t("multi-line sentences: a sentence wrapped across lines is one span; the next sentence is not", () => {
  const txt = "The task is led by\nAna Kovač as the Project Manager and\nruns from M1 to M24.\nIt has 3 PM.";
  assert.deepEqual(sentenceRanges(txt).map((x) => txt.slice(x.s, x.e)), ["The task is led by\nAna Kovač as the Project Manager and\nruns from M1 to M24.", "It has 3 PM."]);
  // the checker quotes one line of it; the whole sentence may change, its line breaks kept where the text is equal
  const ai = "The task is led by\nthe project manager (to be confirmed) and\nruns from M1 to M24.\nIt has 4 PM.";
  const r = protectCorrection(txt, ai, ["Ana Kovač as the Project Manager and"]);
  assert.equal(r.text, "The task is led by\nthe project manager (to be confirmed) and\nruns from M1 to M24.\nIt has 3 PM.");
  // list items and headings never join the sentence before them
  const lst = "Deliverables:\n- D1.1 Report (M9)\n- D1.2 Final report (M24)";
  assert.deepEqual(sentenceRanges(lst).map((x) => lst.slice(x.s, x.e)), ["Deliverables:", "D1.1 Report (M9)", "D1.2 Final report (M24)"]);
});

await t("overlapping findings: spans of two findings on the same sentence merge; a joined quote covers each of its sentences", () => {
  const { spans } = spansFor(WP, [Q.pm, Q.person, "T1.2 Monitoring and Reporting (lead P1 Omterra, M1-M24, P1 5 PM):"]);
  const got = spans.map((s) => WP.slice(s.s, s.e));
  assert.equal(got.length, 3, JSON.stringify(got));
  assert.match(got[0], /^T1\.1 Project Coordination/); assert.match(got[1], /^T1\.2 Monitoring/); assert.match(got[2], /^With Ana Kovač/);
  const ai = WP.replace("P1 5 PM)", "P1 3 PM)").replace("With Ana Kovač as the Project Manager, this task", "This task");
  const r = protectCorrection(WP, ai, [Q.pm, Q.person, Q.d11]);
  assert.equal(r.text, ai); assert.equal(r.reverted, 0);
});

await t("rewriting unrelated content: a full rewrite of the part keeps only the flagged sentences' corrections", () => {
  const ai = [
    "## Work Package 1 - Management",
    "WP1 ensures that the project is coordinated well.",
    "- T1.1 Coordination (lead P1 Omterra, M1-M24, P1 6 PM): coordination of the whole project.",
    "    - 6 PM by P1 Omterra (test)",
    "- T1.2 Monitoring and Reporting (lead P1 Omterra, M1-M24, P1 3 PM): ",
    "  This task monitors progress and reports to the EU. ",
    "    - 3 PM of monitoring by P1 Omterra",
    "Deliverables: ",
    "- D1.1 Project Monitoring Report (M6)",
    "- D1.2 Final Project Report (M24)",
    "The work package also hosts a yearly conference in Brussels with 200 participants.",
  ].join("\n");
  const r = protectCorrection(WP, ai, [Q.d11, Q.person, Q.pm]);
  // nothing outside the flagged sentences survives: no new conference, no new heading, no "Omterra (test)"
  assert.ok(!/conference|Brussels|200|Omterra \(test\)|^## Work/m.test(r.text), r.text);
  for (const [i, l] of lines(WP).entries()) if (!/D1\.1|T1\.2 Monitoring|Ana Kovač|T1\.1 Project/.test(l)) assert.equal(lines(r.text)[i], l, "line " + i);
  assert.match(r.text, /D1\.1 Project Monitoring Report \(M6\)/);
  assert.ok(r.reverted >= 5);
});

await t("a change across the edge of a flagged sentence is not applied; text that cannot be compared is kept as it was", () => {
  const txt = "D1.1 is due in M9. The kick-off is in M1.";
  const ai = "D1.1 is due in M6 and the kick-off is in M1.";   // merges the flagged sentence with the next one
  const r = protectCorrection(txt, ai, ["D1.1 is due in M9."]);
  assert.ok(r.crossing >= 1); assert.ok(!/and the kick-off/.test(r.text));
  // a quote that is not in the text: no span, nothing applied
  const r2 = protectCorrection(txt, "Everything rewritten.", ["A sentence that is not in this text."]);
  assert.equal(r2.text, txt); assert.deepEqual(r2.missed, [0]);
  assert.deepEqual(fixableFindings(txt, [{ quote: "D1.1 is due in M9." }, { quote: "Not here at all, anywhere." }, { quote: "" }]).length, 1);
});

await t("a correction that also drops the whitespace after its sentence is applied, and the whitespace stays", () => {
  const txt = "Line one stays here. \n  With Ana Kovač as the Project Manager, the task reports to the EU. \nNext line stays.";
  const ai = "Line one stays here. \n  The task reports to the EU.\nNext line stays.";
  const r = protectCorrection(txt, ai, ["With Ana Kovač as the Project Manager, the task reports to the EU."]);
  assert.equal(r.text, "Line one stays here. \n  The task reports to the EU. \nNext line stays.");
  assert.equal(r.crossing, 0);
});

await t("quotes as the checker writes them: whitespace collapsed, list markers removed, clipped with an ellipsis", () => {
  const txt = "- First item text that is long enough to be clipped by the checker\n  and continues on the next line with more words.";
  assert.equal(locateQuote(txt, "First item text that is long enough to be clipped by the checker and continues on the next line with more words.").length, 1);
  assert.equal(locateQuote(txt, "First item text that is long enough to be clipped…").length, 1);
  const { spans } = spansFor(txt, ["First item text that is long enough to be clipped…"]);
  assert.equal(txt.slice(spans[0].s, spans[0].e), "First item text that is long enough to be clipped by the checker\n  and continues on the next line with more words.");
});

await t("the real Preview case of 25 December: the guard turns the model's answer into the text before the errors", async () => {
  const before = WP, ai = WP.replace("(M9)", "(M6)").replace("P1 5 PM)", "P1 3 PM)").replace("With Ana Kovač as the Project Manager, this task", "This task")
    .replace("coordination effort by P1", "coordination effort by P1 Omterra (test)").replace("monitoring effort by P1", "monitoring effort by P1 Omterra (test)")
    .replace("of the project. \n\n- T1.1", "of the project.\n\n- T1.1");
  const r = protectCorrection(before, ai, [Q.d11, Q.person, Q.pm]);
  assert.equal(r.text, WP.replace("(M9)", "(M6)").replace("P1 5 PM)", "P1 3 PM)").replace("With Ana Kovač as the Project Manager, this task", "This task"));
  assert.equal(r.reverted, 3);
});

console.log(`${passed} passed`);
