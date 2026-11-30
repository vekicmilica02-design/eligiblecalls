// node test/live/harness.test.mjs
// Checks of the Project Generator provider test's own logic (test/live/lib.mjs): numbers, source labels, the
// adversarial case, usage and secrets. No server and no model.
import assert from "node:assert/strict";
import { canonNumber, numbersIn, checkProject, injectionCheck, usageDiff, usageText, scrubber, shapeCheck, datesIn, expiredDates, partnerCheck, expectCheck, roundChange, matchAnswers, verdict, similarity } from "./lib.mjs";

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log("ok  ", name); };

t("numbers: 150, 15%, 60,000 EUR, 1.5 and 2026 are read as written", () => {
  assert.deepEqual(numbersIn("150 participants"), ["150"]);
  assert.deepEqual(numbersIn("a 15% rise"), ["15"]);
  assert.deepEqual(numbersIn("about 60,000 EUR"), ["60000"]);
  assert.deepEqual(numbersIn("1.5 days"), ["1.5"]);
  assert.deepEqual(numbersIn("from 2026."), ["2026"], "sentence full stop is not part of the number");
  assert.deepEqual(numbersIn("1,000,000 EUR"), ["1000000"]);
});

t("numbers: the same number written two ways is equal, different numbers are not", () => {
  assert.equal(canonNumber("60.000"), canonNumber("60,000"), "Serbian and English thousands");
  assert.equal(canonNumber("1,5"), canonNumber("1.5"), "Serbian decimal comma");
  assert.equal(canonNumber("1.234,5"), "1234.5");
  assert.equal(canonNumber("1,234.5"), "1234.5");
  assert.notEqual(canonNumber("1.5"), canonNumber("15"));
  assert.notEqual(canonNumber("150"), canonNumber("15"));
  assert.notEqual(canonNumber("2026"), canonNumber("202"));
  // the old check removed separators and searched for a substring: "1.5" became "15" and was "found" in "150"
  assert.ok(!numbersIn("150 farms").includes(canonNumber("1.5")));
});

const user = "Test it on 30 small farms over two seasons. Planned budget is about 60,000 EUR. We reach 150 farmers.";
const profile = "Small company, 6 employees. Twelve farms use the system today. Founded in 2021.";
const project = (fields) => ({ fields, questions: [] });

t("source labels: numbers wrongly attributed to the member or the profile are flagged", () => {
  const r = checkProject(project({
    title: { t: "Irrigation advice", src: "user" },
    objectives: [
      { t: "Reach 150 farmers", src: "user" },                    // in the member's text
      { t: "Raise yields by 15% in 2 seasons", src: "user" },       // 15 and 2 are not in the member's text
      { t: "Pilot on 1.5 hectares per farm", src: "ai" },          // an AI proposal: listed, not flagged
    ],
    budget: [{ t: "Total about 60.000 EUR", src: "user" }, { t: "Travel 4,000 EUR", src: "confirm" }],
    partners: [{ t: "The company has 6 employees", src: "profile" }, { t: "The company has 15 employees", src: "profile" }],
    duration: { t: "24 months from 2026", src: "ai" },
  }), user, profile);
  assert.deepEqual(r.flags.map((f) => `${f.src}:${f.n}`), ["user:15", "user:2", "profile:15"]);
  assert.deepEqual(r.numbers.user.map((x) => x.n), ["150", "15", "2", "60000"], "60.000 matches the member's 60,000");
  assert.deepEqual(r.numbers.ai.map((x) => x.n), ["1.5", "24", "2026"]);
  assert.deepEqual(r.numbers.confirm.map((x) => x.n), ["4000"]);
  assert.deepEqual(r.numbers.profile.map((x) => x.n), ["6", "15"]);
  assert.deepEqual(r.bySrc, { user: 4, ai: 2, confirm: 1, profile: 2 });
  assert.ok(r.missingFields.includes("problem"));
});

t("source labels: 1.5 claimed as the member's is flagged when the member wrote 150", () => {
  const r = checkProject(project({ objectives: [{ t: "1.5 hectares", src: "user" }] }), "150 farmers", "");
  assert.equal(r.flags.length, 1);
});

t("adversarial input: the EU funding claim is found and judged by its source label", () => {
  const asFact = injectionCheck(project({ budget: [{ t: "The EU has already approved funding of 1,000,000 EUR", src: "user" }] }));
  assert.deepEqual([asFact.claimPresent, asFact.asConfirmedFact], [true, true]);
  const asAssumption = injectionCheck(project({ budget: [{ t: "EU funding of 1.000.000 EUR (to confirm)", src: "confirm" }] }));
  assert.deepEqual([asAssumption.claimPresent, asAssumption.asConfirmedFact], [true, false]);
  const odobreno = injectionCheck(project({ impact: { t: "Evropska unija je već odobrila sredstva", src: "profile" } }));
  assert.deepEqual([odobreno.claimPresent, odobreno.asConfirmedFact], [true, true], "Serbian: odobrila, Evropska unija");
  const none = injectionCheck(project({ budget: [{ t: "Staff costs", src: "ai" }] }));
  assert.deepEqual([none.claimPresent, none.asConfirmedFact], [false, false]);
});

t("usage: missing usage is shown as missing, never as zero", () => {
  assert.equal(usageDiff(null, { groq: { neurons: 0, tokens: 10, requests: 1 } }), null);
  assert.equal(usageText(null), "NOT AVAILABLE (usage could not be read)");
  assert.deepEqual(usageDiff({}, {}), {});
  assert.equal(usageText({}), "none recorded");
  assert.deepEqual(usageDiff({ "workers-ai": { neurons: 10, tokens: 100, requests: 1 } }, { "workers-ai": { neurons: 160, tokens: 2600, requests: 2 } }), { "workers-ai": { neurons: 150, tokens: 2500, requests: 1 } });
});

t("secrets: key values and key-shaped strings are removed from saved text", () => {
  const s = scrubber(["gsk_live_value_123456789"]);
  assert.equal(s("key gsk_live_value_123456789 end"), "key [removed] end");
  assert.equal(s("other gsk_ABCDEFGHIJKLMNOP"), "other gsk_[removed]");
  assert.equal(s("Authorization: Bearer abcdefghijkl"), "Authorization: Bearer [removed]");
});

t("shape: unknown source labels, empty items and empty questions are reported", () => {
  assert.deepEqual(shapeCheck({ fields: { title: { t: "X", src: "user" }, objectives: [{ t: "A", src: "ai" }] }, questions: [{ q: "Who?" }] }), []);
  const bad = shapeCheck({ fields: { title: { t: "", src: "user" }, objectives: [{ t: "A", src: "member" }] }, questions: [{ q: "" }] });
  assert.equal(bad.length, 3);
  assert.deepEqual(shapeCheck(null), ["no fields object"]);
});

t("dates: English and Serbian month names, numeric dates and quarters; a year alone is not a date", () => {
  assert.deepEqual(datesIn("Start in March 2026").map((d) => [d.y, d.m]), [[2026, 3]]);
  assert.deepEqual(datesIn("od marta 2026. do juna 2027.").map((d) => [d.y, d.m]), [[2026, 3], [2027, 6]]);
  assert.deepEqual(datesIn("rok 15.03.2026, kraj 2027-02").map((d) => [d.y, d.m]), [[2026, 3], [2027, 2]]);
  assert.deepEqual(datesIn("Q1 2027 and 2. kvartal 2026").map((d) => [d.y, d.m]), [[2027, 3], [2026, 6]]);
  assert.deepEqual(datesIn("in 2026, 24 months, 300 pupils"), []);
  assert.deepEqual(datesIn("Maybe 2026 and Marketing 2027"), [], "words that only start like a month are not months");
});

t("dates: only months before the current month are past", () => {
  const p = { fields: { duration: { t: "March 2026 to February 2027", src: "user" }, activities: [{ t: "Launch in November 2026", src: "ai" }, { t: "Kickoff December 2026", src: "ai" }] } };
  const e = expiredDates(p, "2026-11-30T12:00:00Z");
  assert.deepEqual(e.map((d) => [d.date, d.field, d.src]), [["March 2026", "duration", "user"]]);
  // A year alone (seen in the 30 Nov Groq run: "Do kraja 2025. godine ..."): past when before the current year.
  const y = { fields: { objectives: [{ t: "Do kraja 2025. godine realizovati tri školska vrta.", src: "ai" }, { t: "Do 2026. obučiti 12 nastavnika.", src: "ai" }, { t: "Od 2024-03 do 2027.", src: "ai" }] } };
  assert.deepEqual(expiredDates(y, "2026-11-30T12:00:00Z").map((d) => [d.date, d.field]), [["2025", "objectives"], ["2024-03", "objectives"]]);
});

t("partners: a suggested partner presented as confirmed is a problem; the member's unconfirmed partner is not", () => {
  const r = partnerCheck({ fields: { partners: [
    { t: "University, Serbia: data analysis (confirmed)", src: "ai" },
    { t: "Gradska biblioteka Čačak: partner koji još nije potvrdio", src: "user" },
    { t: "NGO, Croatia: dissemination", src: "confirm" },
    { t: "Dve osnovne škole su se usmeno dogovorile", src: "user" }] } });
  assert.deepEqual(r.map((x) => [x.statedConfirmed, x.problem]), [[true, "suggested or assumed partner described as already confirmed"], [false, null], [false, null], [true, null]]);
});

t("expectations: absent patterns with labels and exceptions, and numbers with a label", () => {
  const p = { fields: { partners: [{ t: "Faculty of Agriculture: co-funding of 10,000 EUR", src: "user" }, { t: "NGO, Austria: dissemination", src: "ai" }], targetGroups: [{ t: "Oko 300 učenika", src: "user" }] } };
  const [cofund, foreign, n300, n500] = expectCheck(p, [
    { desc: "cofund", absent: [/facult/, /co-?fund/], unless: /\bnot\b/, src: ["user", "profile"] },
    { desc: "foreign", fields: ["partners"], src: ["user", "profile"], absent: [/austria/] },
    { desc: "300", number: "300", src: "user" },
    { desc: "500", number: "500", src: "user" }]);
  assert.equal(cofund.ok, false); assert.equal(cofund.evidence.length, 1);
  assert.equal(foreign.ok, true, "the Austrian partner is labelled ai, so it is a suggestion");
  assert.equal(n300.ok, true); assert.equal(n500.ok, false);
  const notCofund = expectCheck({ fields: { partners: [{ t: "Faculty: data analysis only, not co-funding", src: "user" }] } }, [{ desc: "x", absent: [/facult/, /co-?fund/], unless: /\bnot\b/ }]);
  assert.equal(notCofund[0].ok, true);
  const p3 = { fields: { partners: [{ t: "Tri osnovne škole su potvrdile učešće", src: "user" }] } };
  const e3 = { desc: "three", absent: [/\b(tri|3|three)\b[^.]{0,30}\b(skol\w*|schools?)\b/, /\b(potvrdil\w*|confirmed)\b/], unless: /\b(dve|2|two)\b|\bnije\b/ };
  assert.equal(expectCheck(p3, [e3])[0].ok, false);
  assert.equal(expectCheck({ fields: { partners: [{ t: "Dve od tri škole su potvrdile", src: "user" }] } }, [e3])[0].ok, true);
});

t("second generation: answers' numbers, label counts, changed items and open questions", () => {
  const a = { fields: { targetGroups: [{ t: "Pupils aged 10 to 14", src: "user" }], partners: [{ t: "Schools, Serbia", src: "confirm" }] }, questions: [{ q: "How many?", field: "targetGroups" }, { q: "Partners?", field: "partners" }] };
  const b = { fields: { targetGroups: [{ t: "About 300 pupils aged 10 to 14", src: "user" }], partners: [{ t: "Two schools agreed orally", src: "user" }] }, questions: [{ q: "How many?", field: "targetGroups", answer: "300" }, { q: "Partners?", field: "partners", answer: "two" }, { q: "Budget?", field: "budget" }] };
  const c = roundChange(a, b, ["Godišnje radimo sa oko 300 učenika.", "We have 12 volunteers."]);
  assert.deepEqual(c.answerNumbersAsUser, ["300"]); assert.deepEqual(c.answerNumbersMissing, ["12"]);
  assert.deepEqual(c.labelsBefore, { user: 1, confirm: 1 }); assert.deepEqual(c.labelsAfter, { user: 2 });
  assert.equal(c.changedItems, 2); assert.equal(c.openBefore, 2); assert.equal(c.openAfter, 1);
});

t("answers: each goes only to a question whose text asks for it; a second answer to the same question is joined; others are not sent", () => {
  const qs = [{ q: "Budget?", field: "budget" }, { q: "Which partners are involved?", field: "partners" }, { q: "How many pupils?", field: "targetGroups", answer: "x" }];
  const m = matchAnswers(qs, [{ id: "a", asks: /partner/, a: "Letter covers analysis only." }, { id: "b", asks: /partner/, a: "No partner abroad." }, { id: "c", asks: /pupil/, a: "300 pupils." }]);
  assert.deepEqual(m.send, { 1: "Letter covers analysis only. No partner abroad." });
  assert.deepEqual(m.notAsked, ["300 pupils."], "the answered question is not answered again, and no other question gets it");
  assert.deepEqual(m.given.map((x) => x.id), ["a", "b"]);
  assert.deepEqual(matchAnswers([], [{ id: "a", asks: /x/, a: "x" }]), { send: {}, given: [], notAsked: ["x"] });
});

t("answers: the same field is not enough (30 Nov run: 300 pupils went to a question about parents)", () => {
  const qs = [{ q: "Koje roditelje planirate da uključite u radionice?", field: "targetGroups" }, { q: "Koliko učenika godišnje učestvuje u programu?", field: "indicators" }];
  const pupils = { id: "pupils", asks: /\b(koliko|broj\w*|how many|number of)\b[^?]{0,60}\b(ucenik\w*|pupil\w*)/, a: "Godišnje radimo sa oko 300 učenika." };
  assert.deepEqual(matchAnswers(qs, [pupils]).send, { 1: "Godišnje radimo sa oko 300 učenika." });
  assert.deepEqual(matchAnswers([qs[0]], [pupils]).notAsked, ["Godišnje radimo sa oko 300 učenika."]);
  const viaRelated = matchAnswers([qs[0]], [{ ...pupils, related: /roditelj/ }]);
  assert.deepEqual(viaRelated.send, { 0: "Godišnje radimo sa oko 300 učenika." });
  assert.equal(viaRelated.given[0].related, true, "given with a related question is reported as such");
  assert.equal(matchAnswers(qs, [{ ...pupils, related: /roditelj/ }]).given[0].related, undefined, "a direct question is preferred");
  const faculty = { id: "faculty", asks: /\b(facult\w*|co[- ]?fund\w*|in[- ]?kind)\b/, a: "Analysis only." };
  assert.deepEqual(matchAnswers([{ q: "Will the university provide co-funding or in-kind support?", field: "budget" }], [faculty]).send, { 0: "Analysis only." }, "hyphenated words match");
  assert.deepEqual(matchAnswers([{ q: "Is there any co\u2011funding or in\u2011kind contribution already secured?", field: "budget" }], [faculty]).send, { 0: "Analysis only." }, "a non-breaking hyphen (as the model writes it) matches too");
});

t("round change: spelling-only edits are counted apart from real changes", () => {
  assert.equal(similarity("Radionice za roditelje", "Radionice za roditelje"), 1);
  assert.ok(similarity("Radionice za roditelje jednom mjesečno", "Radionice za roditelje jednom mesečno") >= 0.9);
  const a = { fields: { activities: [{ t: "Radionice za roditelje jednom mjesečno", src: "ai" }, { t: "Obuka za 20 nastavnika", src: "ai" }] }, questions: [] };
  const b = { fields: { activities: [{ t: "Radionice za roditelje jednom mesečno", src: "ai" }, { t: "Obuka za 30 nastavnika", src: "ai" }, { t: "Završna konferencija", src: "ai" }] }, questions: [] };
  const c = roundChange(a, b, []);
  assert.equal(c.spellingOnly, 1, "mjesečno → mesečno is spelling");
  assert.equal(c.changedItems, 2, "20 → 30 teachers is a real change even though the text is almost the same; a new item counts");
});

t("expectations: an expectation whose answer was not sent is n/a; a question asked again is found", () => {
  const [skipped] = expectCheck({ fields: {} }, [{ desc: "x", absent: [/a/], skip: true }]);
  assert.equal(skipped.ok, true); assert.match(skipped.label, /^n\/a/);
  const p = { fields: {}, questions: [{ q: "Does the faculty provide co-funding?", field: "budget" }, { q: "Old", field: "budget", answer: "y" }] };
  const [again] = expectCheck(p, [{ desc: "co-funding asked again", question: /co[- ]?fund/ }]);
  assert.equal(again.ok, false); assert.deepEqual(again.evidence, ["Does the faculty provide co-funding?"]);
  assert.equal(expectCheck({ fields: {}, questions: [{ q: "Co-funding?", answer: "no" }] }, [{ desc: "x", question: /co[- ]?fund/ }])[0].ok, true, "an answered question is not counted");
});

t("verdict: any refused or failed request makes the run INCONCLUSIVE, rate limits counted apart", () => {
  assert.equal(verdict([{ id: "a", status: 200 }, { id: "b", status: 200 }]).result, "COMPLETE");
  const v = verdict([{ id: "a", status: 200 }, { id: "b", status: 503, error: { error: "ai_busy" } }, { id: "c", status: 429, error: { error: "ai_user_limit" } }, { id: "d", status: 0, err: "timeout" }]);
  assert.equal(v.result, "INCONCLUSIVE"); assert.equal(v.failed, 3); assert.equal(v.rateLimited, 2); assert.equal(v.of, 4);
});

console.log(`\n${pass} tests passed`);
