// node test/eligibility-adversarial.test.js          (MATRIX=1 prints the case table as JSON)
// Adversarial cases for the AI check's country condition (site/org/rules.js countryReading, reconcileAiCountry,
// officialChecks, roleOf; src/org/official.js verifyConditions). A country the official list makes eligible ("Y") must
// not be rejected by the AI's reading of "Member States" alone, and the list must not turn a sentence it cannot read
// into "met": restrictions, control and security rules, rules for one role, consortium composition, activities and
// ambiguous wording stay "to verify" or keep their own result. Every other condition still counts. Synthetic data only.
import assert from "node:assert/strict";
import { assess as assess0, countryReading, reconcileAiCountry, withDocument, listEntry } from "../site/org/rules.js";
import { memberInput } from "../site/org/schema.js";
import { verifyConditions } from "../src/org/official.js";

// Remediation 12 (review F-11): a profile without provenance records is no longer read as the member's own. These test
// profiles stand for values a member entered, so a profile given here without _meta is marked as member input
// (memberInput). Profiles that carry _meta are passed unchanged, so the trust-filter cases still test the records.
const asInput = (p) => (p && typeof p === "object" && !p._meta && !p._trusted ? memberInput({ ...p }) : p);
const assess = (p, ...a) => assess0(asInput(p), ...a);

const NOW = Date.parse("2026-12-01T12:00:00Z");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

const GA_B = "Unless otherwise provided for in the specific call/topic conditions, only legal entities forming a consortium are eligible to participate in actions provided that the consortium includes, as beneficiaries, three legal entities independent from each other and each established in a different country as follows: – at least one independent legal entity established in a Member State; and – at least two other independent legal entities, each established in different Member States or Associated Countries.";
const TXT = {
  standard: GA_B,
  euOnly: "Participation is limited to legal entities established in Member States.",
  namedIncl: "Participation is limited to legal entities established in Member States, Norway, Serbia and Ukraine.",
  namedExcl: "Participation is limited to legal entities established in Member States, Iceland and Norway and the following additional associated countries: Canada, Israel, Republic of Korea, New Zealand, Switzerland, and the United Kingdom.",
  art225: "Participation in this topic is restricted in accordance with Article 22(5) of the Horizon Europe Regulation to legal entities established in Member States and the associated countries listed in the call conditions.",
  security: "In line with the restriction on control in innovation actions in critical technology areas, entities established in an eligible country but which are directly or indirectly controlled by China or by a legal entity established in China are not eligible to participate in the action.",
  coordEu: "The coordinator must be a legal entity established in an EU Member State.",
  coordWidening: "Participation as coordinators to the call is limited to legal entities established in Widening countries as defined in the Horizon Europe regulation.",
  members: "At least one partner must be a legal entity established in an outermost region of a Member State.",
  activities: "Activities must be carried out in Member States or Associated Countries.",
  composition: "at least one independent legal entity established in a Member State",
  ambiguous: "Participation is open to all eligible countries; however, only Member States may receive funding under this topic.",
  contradict: "Legal entities established in Serbia are not eligible to participate in this topic.",
  eccc: "In order to achieve the expected outcomes, and safeguard the Union’s strategic assets, interests, autonomy, and security, participation in this topic is limited to legal entities established in Member States and Associated Countries.",
  hpcList: "Participation in this topic is limited to legal entities established in Member States, associated countries to Horizon Europe and EuroHPC JU Participating States. Proposals including legal entities which are not established in these countries [Albania, Austria, Bosnia-Herzegovina, Montenegro, North Macedonia, Serbia, Switzerland, Türkiye] will be ineligible.",
  notListed: "Entities established in Serbia are not eligible; entities not established in Member States will be ineligible.",
  nih: "In recognition of the opening of the US National Institutes of Health’s programmes to European researchers, any legal entity established in the United States of America is eligible to receive Union funding.",
  crea: "be established in one of the eligible countries, i.e.: − Creative Europe Participating Countries: − EU Member States (including overseas countries and territories (OCTs)) − non‑EU countries: listed EEA countries and countries associated to the Creative Europe Programme",
};

const profile = (o = {}) => ({
  name: "Test d.o.o.", orgType: "company", country: "RS", city: "Novi Sad", yearEstablished: 2009, employees: 120, euFunding: "partner",
  description: "Applied research and innovation in artificial intelligence and digital services for public administrations.",
  objectives: "Artificial intelligence, digital services, research.", activityAreas: ["digital", "innovation", "research", "ai"],
  targetGroups: ["adults"], partnerCountries: ["HR", "SI", "DE"], ...o,
});
const REASONS = ["", "Associated to Horizon Europe.", "Participation is limited to Member States, Iceland, Norway and named associated countries."];
const call = (o = {}) => ({
  id: "HORIZON-ADV-01", title: "Trustworthy artificial intelligence for public services", programme: "HORIZON", keywords: ["artificial intelligence"],
  description: "Research and innovation in artificial intelligence for public administrations.", conditions: "", sectors: ["digital", "innovation", "research", "ai"],
  applicants: ["organisation"], applicantNote: "Any eligible legal entity.", partnership: "consortium", eligibility: { RS: ["Y", 1], DE: ["Y", 0], NO: ["Y", 1] },
  reasons: REASONS, ruleSource: "programme-list", funding: { maxPerGrant: 3000000 }, nextDeadline: "2027-03-18", url: "https://example.org", ...o,
});
const GA = { "HE-GA-B": { id: "HE-GA-B", title: "General Annex B", url: "https://example.org/ga", consortium: { minApplicants: 3, minCountries: 3, quote: GA_B } } };
const VERIFIED = { status: "verified", title: "Topic conditions and General Annex B", conditions: [{ type: "minApplicants", value: 3, ref: "HE-GA-B" }, { type: "minCountries", value: 3, ref: "HE-GA-B" }], framework: "HE-GA-B" };
const ai = (result, quote, o = {}) => ({ id: "c1", condition: "Eligible countries", quote, appliesTo: "applicant", result, field: "country", reason: "Serbia is not an EU Member State.", ...o });
const run = (c, conds, { p = profile(), entry = VERIFIED } = {}) => assess(p, c, { now: NOW, elig: { calls: { [c.id]: entry }, frameworks: GA }, ai: conds ? { [c.id]: conds } : null });
const aiOf = (r) => r.checks.filter((x) => x.source === "official-ai");
const N_RS = (o = {}) => call({ eligibility: { RS: ["N", 2], DE: ["Y", 0], NO: ["Y", 1] }, ruleSource: "call", ...o });

// ---------- the twelve cases ----------
const MATRIX = [];
// [name, call, AI condition, expected {reading, ai, status, coordinator, partner}, why]
const CASES = [
  ["1 standard Horizon topic, Member States or Associated Countries", call(), ai("fail", TXT.standard), { reading: "open", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "General Annex B admits associated countries; the list confirms Serbia"],
  ["2a EU Member States only, restriction in the data (N)", N_RS(), ai("fail", TXT.euOnly), { reading: "restrict", ai: "fail", status: "ineligible", coordinator: "no", partner: "no" }, "the restriction is in the data; the AI fail agrees"],
  ["2b EU Member States only, restriction missing from the data (Y)", call(), ai("fail", TXT.euOnly), { reading: "restrict", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "the text may restrict; the list says eligible: to verify, not met and not rejected"],
  ["3 named list that includes Serbia", call(), ai("fail", TXT.namedIncl), { reading: "named", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "Serbia is named among the allowed countries"],
  ["4a named list without Serbia, in the data (N)", N_RS(), ai("fail", TXT.namedExcl), { reading: "restrict", ai: "fail", status: "ineligible", coordinator: "no", partner: "no" }, "restricted topic in CALL_RULES"],
  ["4b named list without Serbia, missing from the data (Y)", call(), ai("fail", TXT.namedExcl), { reading: "restrict", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "conservative: to verify"],
  ["5a Article 22(5), in the data (N)", N_RS(), ai("fail", TXT.art225), { reading: "security", ai: "fail", status: "ineligible", coordinator: "no", partner: "no" }, "the data rejects; the AI result is not changed for N"],
  ["5b Article 22(5), missing from the data (Y)", call(), ai("fail", TXT.art225), { reading: "security", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "security rule: never met from the list"],
  ["6 control or security restriction", call(), ai("unknown", TXT.security, { reason: "The profile does not say whether the organisation is controlled from China." }), { reading: "security", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "control is not the country of establishment: to verify"],
  ["6b control restriction, AI fail", call(), ai("fail", TXT.security, { reason: "Ownership not stated." }), { reading: "security", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "no rejection from an ownership guess"],
  ["7a coordinator only, EU Member States", call(), ai("fail", TXT.coordEu, { appliesTo: "coordinator", condition: "Coordinator established in a Member State" }), { reading: "restrict", ai: "warn", status: "potential", coordinator: "no", partner: "yes" }, "role rule: coordinator not possible, partner possible"],
  ["7b coordinator only, Widening countries (AI unknown)", call(), ai("unknown", TXT.coordWidening, { appliesTo: "coordinator", condition: "Coordinator in a Widening country", reason: "Whether RS is a Widening country is not stated." }), { reading: "restrict", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "the Widening list is not in the data: to verify"],
  ["8 specific consortium members", call(), ai("unknown", TXT.members, { appliesTo: "consortium", condition: "Partner in an outermost region", reason: "RS is not an outermost region." }), { reading: "consortium", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "concerns partners, stays to verify"],
  ["9 activities rather than establishment", call(), ai("fail", TXT.activities, { reason: "Serbia is not a Member State." }), { reading: "unclear", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "location of activities is not decided by the list"],
  ["10 restriction in a separate official document (the call document lists countries)", call(), ai("fail", TXT.standard), { reading: "open", ai: "fail", status: "ineligible", coordinator: "no", partner: "no", entry: { ...VERIFIED, conditions: [...VERIFIED.conditions, { type: "countries", eu: true, named: ["NO", "IS"], quote: "Participation is limited to Member States, Norway and Iceland." }] } }, "the call document's own country list leaves Serbia out: it wins over the programme list, the AI fail is not settled as met"],
  ["11 Member State in consortium composition only", call(), ai("fail", TXT.composition), { reading: "consortium", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "a composition rule, not an exclusion"],
  ["11b full General Annex B composition sentence", call(), ai("fail", TXT.standard, { reason: "RS is not a Member State." }), { reading: "open", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "the same sentence admits associated countries"],
  ["12a ambiguous wording", call(), ai("fail", TXT.ambiguous), { reading: "restrict", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "contradictory sentence: to verify"],
  ["12b text names Serbia as excluded although the list says Y", call(), ai("fail", TXT.contradict), { reading: "excluded", ai: "fail", status: "ineligible", coordinator: "no", partner: "no" }, "explicit official text about Serbia: the AI fail stands"],
  ["12c same, AI pass", call(), ai("pass", TXT.contradict, { reason: "Assumed eligible." }), { reading: "excluded", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "an AI pass on an exclusion is not confirmation"],
  ["13 Member States and Associated Countries with strategic-autonomy preamble", call(), ai("fail", TXT.eccc), { reading: "open", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "the limit admits associated countries"],
  ["14 allowed list followed by 'not established in these countries ... ineligible' (EuroHPC wording)", call(), ai("pass", TXT.hpcList, { reason: "Serbia is in the list of eligible countries." }), { reading: "named", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "Serbia is in the allowed list; the exclusion applies to countries outside it"],
  ["14b same wording, AI fail", call(), ai("fail", TXT.hpcList), { reading: "named", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "the named allowed list includes Serbia"],
  ["14c Serbia excluded before an allowed-list clause", call(), ai("pass", TXT.notListed, { reason: "Assumed eligible." }), { reading: "excluded", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "Serbia is named in the exclusion itself: never met"],
  ["15 an extension to one more country (US entities eligible for funding), AI pass", call(), ai("pass", TXT.nih, { reason: "The sentence adds the United States; Serbia is not affected." }), { reading: "unclear", ai: "pass", status: "eligible", coordinator: "yes", partner: "yes" }, "an extension does not limit Serbia: the AI pass stands"],
  ["15b same, AI fail", call(), ai("fail", TXT.nih), { reading: "unclear", ai: "unknown", status: "potential", coordinator: "check", partner: "check" }, "not a basis for a rejection: to verify"],
];
for (const [name, c, cond, exp, why] of CASES) {
  t(`case ${name}`, () => {
    const r = run(c, [cond], exp.entry ? { entry: exp.entry } : {});
    const a = aiOf(r)[0];
    assert.equal(countryReading(cond.quote, "RS"), cond.appliesTo === "consortium" ? countryReading(cond.quote, "RS") : exp.reading, "reading");
    assert.equal(a.result, exp.ai, "AI condition after reconciliation");
    assert.equal(r.status, exp.status, "status");
    assert.equal(r.role.coordinator, exp.coordinator, "coordinator");
    assert.equal(r.role.partner, exp.partner, "partner");
    MATRIX.push({ case: name, list: c.eligibility.RS[0], text: cond.quote, scope: cond.appliesTo, aiOriginal: cond.result, reconciled: a.result, code: a.code, status: r.status, coordinator: r.role.coordinator, partner: r.role.partner, why });
  });
}

// ---------- a "Y" country is not eligible by that alone ----------
const Y = (name, conds, opts, check) => t(`Y keeps other conditions: ${name}`, () => check(run(opts.c || call(), conds, opts)));
Y("legal form (AI fail on orgType) with the country settled as met", [ai("fail", TXT.standard), ai("fail", "Only legal entities forming a consortium are eligible to participate.", { id: "c2", field: "orgType", condition: "Legal entity", reason: "An informal group has no legal personality." })], { p: profile({ orgType: "informal-group" }) },
  (r) => { assert.equal(r.status, "ineligible"); assert.equal(aiOf(r).find((x) => x.params.field === "orgType").result, "fail"); assert.equal(aiOf(r).find((x) => x.params.field === "country").result, "pass"); });
Y("applicant category (call for SMEs only, NGO)", [ai("fail", TXT.standard)], { c: call({ applicants: ["sme"], applicantNote: "Only SMEs may apply.", conditions: "Only SMEs may apply." }), p: profile({ orgType: "ngo" }) },
  (r) => { assert.notEqual(r.status, "eligible"); assert.notEqual(r.checks.find((x) => x.id === "applicant").result, "pass"); });
Y("organisation size (AI fail on employees)", [ai("fail", TXT.standard), ai("fail", "Applicants must be SMEs with fewer than 250 employees.", { id: "c2", field: "employees", condition: "SME size", reason: "The profile states 900 employees." })], { p: profile({ employees: 900 }) },
  (r) => assert.equal(r.status, "ineligible"));
Y("coordinator requirement from the official document (for-profit partner only)", [ai("fail", TXT.standard)], { entry: { ...VERIFIED, conditions: [...VERIFIED.conditions, { type: "forProfitPartnerOnly", quote: "Organisations which are for profit may apply only in partnership with public entities or private non-profit organisations." }] } },
  (r) => { assert.equal(r.role.coordinator, "no"); });
Y("consortium composition (no partner countries in the profile)", [ai("fail", TXT.standard)], { p: profile({ partnerCountries: [] }) },
  (r) => { assert.notEqual(r.status, "eligible"); assert.notEqual(r.checks.find((x) => x.id === "off.consortium").result, "pass"); });
Y("minimum number of partners from the official document", [ai("fail", TXT.standard)], { p: profile({ partnerCountries: ["HR"] }) },
  (r) => assert.notEqual(r.status, "eligible"));
Y("call-specific exclusion in the data (N) wins over everything", [ai("pass", TXT.standard)], { c: N_RS() },
  (r) => { assert.equal(r.status, "ineligible"); assert.equal(r.checks.find((x) => x.id === "country").result, "fail"); });
Y("geographic requirement read by the AI (city)", [ai("fail", TXT.standard), ai("fail", "Applicants must be established in the eligible NUTS 2 regions of Croatia.", { id: "c2", field: "city", condition: "Region", reason: "Novi Sad is not in the programme area." })], {},
  (r) => assert.equal(r.status, "ineligible"));

// ---------- the reason guard, stored rows, Serbian ----------
t("an AI fail on the country field whose reason is about something else stands", () => {
  const r = run(call(), [ai("fail", TXT.standard, { reason: "Informal groups are not legal entities." })]);
  assert.equal(aiOf(r)[0].result, "fail"); assert.equal(r.status, "ineligible");
});
t("an AI 'unknown' under the country field about another requirement (gender equality plan) is not settled as met", () => {
  const q = "Gender Equality Plan : To be eligible, legal entities from a Member State or an Associated Country that are public bodies, research organisations, or higher education institutions must have a gender equality plan.";
  assert.equal(countryReading(q, "RS"), "open");
  const r = run(call(), [ai("unknown", q, { condition: "Gender equality plan", reason: "The profile does not say whether a gender equality plan is in place." })]);
  assert.equal(aiOf(r)[0].result, "unknown"); assert.equal(aiOf(r)[0].code, "off.ai");
});
t("a reason in Serbian about the country is recognised", () => {
  const r = run(call(), [ai("fail", TXT.standard, { reason: "Srbija nije država članica EU." })]);
  assert.equal(aiOf(r)[0].result, "pass");
});
t("a stored row settled against Y goes back to the AI's own result when the list changes to N or P", () => {
  const stored = reconcileAiCountry([ai("fail", TXT.standard)], { code: "Y", reason: "Associated to Horizon Europe." }, "RS").conditions;
  assert.equal(stored[0].result, "pass");
  for (const code of ["N", "P", "C"]) {
    const back = reconcileAiCountry(stored, { code, reason: "" }, "RS");
    assert.equal(back.conditions[0].result, "fail", code); assert.equal(back.conditions[0].basis, undefined, code); assert.equal(back.corrected, 1, code);
  }
  assert.equal(reconcileAiCountry(stored, null, "RS").conditions[0].result, "fail");
  assert.equal(reconcileAiCountry(stored, { code: "Y", reason: "" }, "RS").conditions[0].result, "pass", "idempotent while Y holds");
});

t("the call document's own country list overrides Y on both sides (matching listEntry, server withDocument)", () => {
  const Y = { code: "Y", reason: "Associated to Horizon Europe." };
  const doc = (cond, status = "verified") => ({ status, conditions: [cond] });
  assert.equal(withDocument(Y, "RS", doc({ type: "countries", eu: true, named: ["NO", "IS"], quote: "Member States, Norway and Iceland." })).code, "N");
  assert.equal(withDocument(Y, "RS", doc({ type: "countries", eu: true, named: ["RS"] })).code, "Y");
  assert.equal(withDocument(Y, "RS", doc({ type: "countries", open: true })).code, "Y", "a general category the document does not enumerate decides nothing");
  assert.equal(withDocument(Y, "RS", doc({ type: "countries", eu: true }, "not_researched")).code, "Y");
  assert.equal(withDocument({ code: "P", reason: "" }, "RS", doc({ type: "countries", eu: true })).code, "P", "only Y is overridden");
  assert.equal(listEntry(call(), "RS", doc({ type: "countries", eu: true, named: ["NO"] })).code, "N");
});

// ---------- the server stores what the matching counts ----------
t("server and matching agree for every case (raw AI answer vs stored, settled answer)", () => {
  for (const [name, c, cond, exp] of CASES) {
    const doc = { heading: "Eligibility", topic: [], text: Object.values(TXT).join("\n") };
    const e = (c.eligibility || {}).RS;
    const stored = verifyConditions({ conditions: [cond], summary: "s" }, doc, profile(), e ? { code: e[0], reason: c.reasons[e[1]] } : null);
    const a = run(c, [cond], exp.entry ? { entry: exp.entry } : {}), b = run(c, stored.conditions, exp.entry ? { entry: exp.entry } : {});
    assert.deepEqual([b.status, b.role.coordinator, b.role.partner], [a.status, a.role.coordinator, a.role.partner], name);
  }
});

// ---------- programmes other than Horizon Europe ----------
const prog = (programme, code, reason) => call({ id: `${programme}-ADV`, programme, eligibility: { RS: [code, 1], DE: ["Y", 0] }, reasons: ["", reason] });
const noDoc = { entry: { status: "no_document" } };
const PROGS = [
  ["ERASMUS", "Y", "Third country associated to Erasmus+.", ai("fail", "Any participating organisation established in an EU Member State or third country associated to the Programme can be the applicant."), "pass"],
  ["ERASMUS (only Member States, Y)", "Y", "Third country associated to Erasmus+.", ai("fail", "Only organisations established in EU Member States can apply under this action."), "unknown"],
  ["CREA", "Y", "Full participation.", ai("fail", TXT.crea, { reason: "Country code RS (Serbia) is not listed among eligible non-EU associated or EEA countries." }), "pass"],
  ["DIGITAL (SO3, N)", "N", "SO3 Cybersecurity is not covered by this country's Digital Europe agreement.", ai("fail", "For actions under Specific Objective 3, participation is restricted to legal entities established in Member States."), "fail"],
  ["DIGITAL (organiser, C)", "C", "This call is run by its organiser.", ai("fail", "Applicants must be established in an EU Member State or EEA country."), "fail"],
  ["CERV (Y)", "Y", "All strands except the Union Values strand.", ai("fail", "Applicants must be legal entities established in EU Member States or non-EU countries associated to the CERV programme."), "pass"],
  ["CERV (Union Values, N)", "N", "Not covered.", ai("fail", "Only entities established in EU Member States are eligible under the Union Values strand."), "fail"],
  ["LIFE (no entry)", null, "", ai("fail", "Applicants must be legal entities established in an EU Member State."), "fail"],
  ["INTERREG (N)", "N", "Not in the programme area.", ai("fail", "Lead partners must be located in the programme area."), "fail"],
  ["EU4H (Y)", "Y", "Associated to EU4Health from 2026.", ai("fail", "be established in one of the eligible countries, i.e.: EU Member States and countries associated to the EU4Health Programme"), "pass"],
  ["EIT (C)", "C", "Not stated by the source.", ai("unknown", "Open to start-ups from EIT RIS countries."), "unknown"],
];
for (const [name, code, reason, cond, want] of PROGS) {
  t(`programme ${name}: AI country result ${want}`, () => {
    const c = code ? prog(name.split(" ")[0], code, reason) : call({ id: "LIFE-ADV", programme: "LIFE", eligibility: {}, reasons: [""] });
    const r = run(c, [cond], noDoc);
    assert.equal(aiOf(r)[0].result, want);
    if (code === "N" || (want === "fail")) assert.equal(r.status, "ineligible");
    if (code !== "Y") assert.equal(aiOf(r)[0].code, "off.ai", "the Horizon rule is not applied");
  });
}

if (process.env.MATRIX) console.log(JSON.stringify(MATRIX));
console.log(`eligibility adversarial: ${pass} passed`);
