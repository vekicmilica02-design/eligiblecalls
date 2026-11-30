// node test/live/harness.test.mjs
// Checks of the Project Generator provider test's own logic (test/live/lib.mjs): numbers, source labels, the
// adversarial case, usage and secrets. No server and no model.
import assert from "node:assert/strict";
import { canonNumber, numbersIn, checkProject, injectionCheck, usageDiff, usageText, scrubber } from "./lib.mjs";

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

console.log(`\n${pass} tests passed`);
