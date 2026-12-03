// node test/erasmus-forms.test.js  (no network)
// The Project Generator's Erasmus+ KA220 and KA210 structures (site/org/templates.js) against the official 2027 template
// application forms ("for information only", Call 2027 Round 1), whose text is saved in test/fixtures/erasmus-forms-2027/.
// Every question the generator asks must be a question of the 2027 form, and every narrative question of the form must
// be asked by the generator.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEMPLATES, templateFor } from "../site/org/templates.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let n = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); process.exit(1); } n++; };
const norm = (s) => String(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9']+/g, " ").trim();
// The generator joins some form questions into one; each sentence is checked on its own.
const sentences = (q) => q.replace(/^Description of the activities, for each activity of this work package: /, "").split(/(?<=[?.])\s+/).map(norm).filter((x) => x.split(" ").length > 2);

for (const [key, file, deadline] of [["KA220", "KA220-YOU.txt", "09 Mar 2027"], ["KA210", "KA210-ADU.txt", "09 Mar 2027"]]) {
  const raw = readFileSync(path.join(ROOT, "test/fixtures/erasmus-forms-2027", file), "utf8");
  ok(raw.includes("Call 2027 - Round 1") && raw.includes(deadline), `${file} is the 2027 form`);
  const form = norm(raw.replace(/\n/g, " "));
  const tpl = TEMPLATES[key];
  ok(tpl.source.title === `Erasmus+ 2027 template application form (${key})` && tpl.source.version === "Call 2027", `${key} cites the 2027 form`);
  ok(/\/2027-template-application-form-/.test(tpl.source.url), `${key} links the 2027 form page`);
  const qs = tpl.units.flatMap((u) => u.questions.map((q) => q.q));
  for (const q of qs) for (const s of sentences(q)) ok(form.includes(s), `${key}: "${s}" is in the 2027 form`);
  // the other direction: the form's questions (lines ending with "?") are all asked
  const asked = norm(qs.join(" "));
  const formQs = raw.replace(/\n(?=[a-z(])/g, " ").split("\n").map((l) => l.trim()).filter((l) => /\?$/.test(l) && l.length > 25);
  ok(formQs.length >= (key === "KA220" ? 30 : 15), `${key}: ${formQs.length} form questions read`);
  for (const q of formQs) ok(asked.includes(norm(q)), `${key}: form question asked by the generator: "${q}"`);
}
// 2027 changes, pinned
ok(TEMPLATES.KA210.units.some((u) => u.questions.some((q) => q.q.startsWith("How does the project address the horizontal aspects of inclusion and diversity"))), "KA210 2027 wording of the horizontal question");
ok(!JSON.stringify(TEMPLATES.KA210).includes("horizontal priorities?"), "KA210 2026 wording gone");
// routing unchanged: national-agency rounds use these structures, EACEA calls their Portal form
ok(templateFor("ERASMUS-NA-2027-KA220-2027-03-09", null, null, null).key === "KA220", "KA220 round");
ok(templateFor("ERASMUS-NA-2027-KA210-2027-10-05", null, null, null).key === "KA210", "KA210 round");
console.log(`erasmus forms: ${n} checks passed`);
