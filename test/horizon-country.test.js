// node test/horizon-country.test.js
// Country eligibility of the AI check against the official list of participating countries (site/org/rules.js
// reconcileAiCountry, src/org/official.js). Serbia is not an EU Member State but is associated to Horizon Europe
// ("EU Grants: List of participating countries (HE)", V4.2, 07.10.2026): the matching takes this from the list, and
// the AI check must not turn it into a rejection because "Serbia is not a Member State". Topic restrictions in the
// data stay rejections; a restriction only the AI reads is "to verify". Other programmes keep their own lists.
// Synthetic profiles, calls and AI answers only: no live call data is read.
import assert from "node:assert/strict";
import { assess, reconcileAiCountry, countryRestrictive, listEntry, isHigh, mandatorySummary, isOpen, isCountryCondition, isConsortiumCondition } from "../site/org/rules.js";
import { officialMessages, verifyConditions, countryLines } from "../src/org/official.js";
import { evaluationMessages } from "../src/org/evaluate.js";
import { callBlock } from "../src/org/ideas.js";

const NOW = Date.parse("2026-12-01T12:00:00Z");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

// ---------- official texts (quoted from Horizon Europe General Annex B, Portal topic conditions, call documents) ----------
const GA_B = "Unless otherwise provided for in the specific call/topic conditions, only legal entities forming a consortium are eligible to participate in actions provided that the consortium includes, as beneficiaries, three legal entities independent from each other and each established in a different country as follows: – at least one independent legal entity established in a Member State; and – at least two other independent legal entities, each established in different Member States or Associated Countries.";
const HE_TOPIC = "A number of non-EU/non-Associated Countries that are not automatically eligible for funding have made specific provisions for making funding available for their participants in Horizon Europe projects.";
const RESTRICT_6 = "Participation is limited to legal entities established in Member States, Iceland and Norway and the following additional associated countries: Canada, Israel, Republic of Korea, New Zealand, Switzerland, and the United Kingdom.";
const EU_ONLY = "Participation is limited to legal entities established in Member States.";
const COORD_EU = "The coordinator must be a legal entity established in an EU Member State.";
const CREA_Q = "be established in one of the eligible countries, i.e.: − Creative Europe Participating Countries: − EU Member States (including overseas countries and territories (OCTs)) − non‑EU countries: listed EEA countries and countries associated to the Creative Europe Programme";
const SO3 = "For actions under Specific Objective 3, participation is restricted to legal entities established in Member States.";
const EU4H_Q = "be established in one of the eligible countries, i.e.: EU Member States and countries associated to the EU4Health Programme";
const INTERREG_Q = "Lead partners must be located in the programme area: the eligible regions of Hungary and Serbia listed in the Interreg programme.";

// ---------- fixtures ----------
const base = {
  city: "Novi Sad", yearEstablished: 2012, employees: 40, euFunding: "partner",
  description: "Applied research and innovation in artificial intelligence and digital services for public administrations.",
  objectives: "Artificial intelligence, digital innovation, research.", activityAreas: ["digital", "innovation", "research", "ai"],
  targetGroups: ["public"], partnerCountries: ["HR", "SI", "DE"],
};
const org = (orgType, country = "RS") => ({ ...base, name: `Test ${orgType} ${country}`, orgType, country });
const HE_REASONS = ["", "Associated to Horizon Europe.", "Liechtenstein does not intend to associate to Horizon Europe.", "Not associated."];
const heElig = { DE: ["Y", 0], NO: ["Y", 1], UA: ["Y", 1], RS: ["Y", 1], ME: ["Y", 1], LI: ["N", 2], US: ["N", 3] };
const call = (o = {}) => ({
  id: "HORIZON-SYN-01", title: "Trustworthy artificial intelligence for public services", programme: "HORIZON", programmeName: "Horizon Europe",
  keywords: ["artificial intelligence", "digital innovation"], description: "Research and innovation in artificial intelligence for public administrations.",
  conditions: "", sectors: ["digital", "innovation", "research", "ai"], applicants: ["organisation"], applicantNote: "Any eligible legal entity, unless the call conditions say otherwise.",
  partnership: "consortium", eligibility: heElig, reasons: HE_REASONS, ruleSource: "programme-list", funding: { maxPerGrant: 3000000 },
  nextDeadline: "2027-03-18", url: "https://example.org/topic", ...o,
});
const FRAMEWORKS = { "HE-GA-B": { id: "HE-GA-B", title: "Horizon Europe Work Programme 2026-2027, General Annexes, B - Eligibility", url: "https://example.org/ga.pdf", consortium: { minApplicants: 3, minCountries: 3, quote: GA_B } } };
const heEntry = { status: "verified", title: "Portal topic conditions and General Annex B", conditions: [{ type: "minApplicants", value: 3, ref: "HE-GA-B" }, { type: "minCountries", value: 3, ref: "HE-GA-B" }], framework: "HE-GA-B" };
const eligFor = (id, entry = heEntry) => ({ calls: { [id]: entry }, frameworks: FRAMEWORKS });
const ai = (result, quote, o = {}) => ({ id: "c1", condition: "Eligible countries", quote, appliesTo: "applicant", result, field: "country", reason: "RS is not an EU Member State.", ...o });
const run = (p, c, aiConds, entry) => assess(p, c, { now: NOW, elig: eligFor(c.id, entry), ai: aiConds ? { [c.id]: aiConds } : null });
const aiChk = (r) => r.checks.filter((x) => x.source === "official-ai");
const failsOf = (r) => r.checks.filter((x) => x.result === "fail").map((x) => x.id);

// ---------- 1-5: Serbian organisations of every type, standard Horizon Europe collaborative topic ----------
for (const type of ["ngo", "sme", "university", "research", "public-body"]) {
  t(`Horizon, Serbian ${type}: an AI "not an EU Member State" fail on the general rule is settled by the list as met`, () => {
    const c = call();
    const before = run(org(type), c, null);
    const r = run(org(type), c, [ai("fail", GA_B)]);
    assert.equal(r.checks.find((x) => x.id === "country").result, "pass");
    assert.notEqual(r.status, "ineligible");
    assert.equal(r.status, before.status, "the AI check on the country does not change the status the list gives");
    const a = aiChk(r)[0];
    assert.equal(a.result, "pass"); assert.equal(a.code, "off.ai.country.list"); assert.equal(a.params.aiResult, "fail");
    assert.equal(a.params.listReason, "Associated to Horizon Europe.");
    assert.deepEqual(failsOf(r), []);
  });
}

// ---------- 6-7: coordinator and partner ----------
t("Horizon, Serbian organisation as coordinator and as partner: both possible when the list and the AI agree", () => {
  const r = run(org("research"), call(), [ai("fail", GA_B)]);
  assert.equal(r.status, "eligible");
  assert.deepEqual([r.role.coordinator, r.role.partner, r.role.code], ["yes", "yes", "role.horizon"]);
});
t("Horizon, the AI's 'unknown' on Serbia (\"may or may not be a Member State or Associated Country\") no longer downgrades an eligible call", () => {
  const before = run(org("company"), call(), null);
  const r = run(org("company"), call(), [ai("unknown", HE_TOPIC, { reason: "The organisation is from Serbia (RS), which may not be automatically eligible for funding." })]);
  assert.equal(before.status, "eligible");
  assert.equal(r.status, "eligible");
  assert.deepEqual([r.role.coordinator, r.role.partner], ["yes", "yes"]);
});
t("Horizon, consortium country rule with the AI's remark \"RS, which is not a Member State\": a requirement for the consortium, not 'to verify'", () => {
  const r = run(org("company"), call(), [ai("unknown", "established in a Member State", { appliesTo: "consortium", reason: "The organisation is established in RS, which is not a Member State." })]);
  const a = aiChk(r)[0];
  assert.equal(a.result, "req"); assert.equal(a.code, "off.ai.country.consortium"); assert.equal(a.params.listReason, "Associated to Horizon Europe.");
  assert.equal(r.status, "eligible");
  // an organisation in a Member State fills the Member State place itself
  const de = aiChk(run(org("company", "DE"), call(), [ai("unknown", "established in a Member State", { appliesTo: "consortium", reason: "DE." })]))[0];
  assert.equal(de.result, "pass");
});
t("Horizon, coordinator restricted to EU Member States in the text: coordinator not possible, partner still possible, no rejection", () => {
  const r = run(org("ngo"), call(), [ai("fail", COORD_EU, { appliesTo: "coordinator", condition: "Coordinator established in a Member State" })]);
  const a = aiChk(r)[0];
  assert.equal(a.result, "warn"); assert.equal(a.code, "off.ai.coordinator");
  assert.equal(r.status, "potential");
  assert.deepEqual([r.role.coordinator, r.role.code], ["no", "role.aiCoordinator"]);
  assert.notEqual(r.role.partner, "no");
});

// ---------- 8-9: EU-only and security restrictions ----------
t("Horizon topic limited to Member States (restriction in the data): ineligible, the AI fail stays", () => {
  const c = call({ id: "HORIZON-SYN-EUONLY", eligibility: { ...heElig, RS: ["N", 3], NO: ["N", 3], UA: ["N", 3] }, ruleSource: "call", conditions: EU_ONLY });
  const r = run(org("sme"), c, [ai("fail", EU_ONLY)]);
  assert.equal(r.status, "ineligible");
  assert.ok(failsOf(r).includes("country"));
  assert.equal(aiChk(r)[0].result, "fail"); assert.equal(aiChk(r)[0].code, "off.ai");
  assert.equal(isHigh(r), false);
});
t("Horizon topic with a strategic restriction (Article 22(5)) in the data: Serbia ineligible, Norway eligible", () => {
  const el = { ...heElig, RS: ["N", 3], UA: ["N", 3], ME: ["N", 3], NO: ["Y", 1] };
  const c = call({ id: "HORIZON-SYN-RESTRICT", eligibility: el, ruleSource: "call", conditions: RESTRICT_6 });
  assert.equal(run(org("company"), c, [ai("fail", RESTRICT_6)]).status, "ineligible");
  assert.notEqual(run(org("company", "NO"), c, [ai("pass", RESTRICT_6)]).status, "ineligible");
});
t("Horizon topic restriction the data does not have, read by the AI: to verify (neither confirmed nor a rejection)", () => {
  const r = run(org("company"), call(), [ai("fail", RESTRICT_6)]);
  assert.equal(aiChk(r)[0].result, "unknown"); assert.equal(aiChk(r)[0].code, "off.ai.country.restrict");
  assert.equal(r.status, "potential");
  // and an AI "pass" on such a sentence is not taken as confirmation either
  assert.equal(aiChk(run(org("company"), call(), [ai("pass", RESTRICT_6)]))[0].result, "unknown");
});

// ---------- 10: documentation insufficient ----------
t("Horizon topic whose official text was not read: Serbia stays 'to verify' through the document, never ineligible", () => {
  const r = run(org("ngo"), call(), null, { status: "not_researched" });
  assert.equal(r.status, "potential");
  assert.equal(r.checks.find((x) => x.id === "official").result, "unknown");
  assert.equal(r.checks.find((x) => x.id === "country").result, "pass");
});

// ---------- other countries ----------
t("EU Member State (DE): unaffected, eligible", () => {
  const r = run(org("university", "DE"), call(), [ai("pass", GA_B, { reason: "Germany is a Member State." })]);
  assert.equal(r.status, "eligible"); assert.equal(aiChk(r)[0].code, "off.ai");
});
t("Other associated countries (NO, UA, ME): the same rule as Serbia", () => {
  for (const cc of ["NO", "UA", "ME"]) {
    const r = run(org("research", cc), call(), [ai("fail", GA_B, { reason: `${cc} is not an EU Member State.` })]);
    assert.notEqual(r.status, "ineligible", cc);
    assert.equal(aiChk(r)[0].result, "pass", cc);
  }
});
t("Non-associated countries (LI, US): still ineligible, the AI pass does not make them eligible", () => {
  for (const cc of ["LI", "US"]) {
    const r = run(org("research", cc), call(), [ai("pass", GA_B, { reason: "Assumed eligible." })]);
    assert.equal(r.status, "ineligible", cc);
    assert.ok(failsOf(r).includes("country"), cc);
  }
});

// ---------- cross-programme: each programme keeps its own list ----------
const prog = (programme, code, reason, o = {}) => call({ id: `${programme}-SYN`, programme, eligibility: { RS: [code, 1], DE: ["Y", 0] }, reasons: ["", reason], ...o });
const noDoc = { status: "no_document" };
t("Creative Europe: Serbia participates (list V10.0); the AI fail on 'countries associated to the Creative Europe Programme' is settled as met", () => {
  const r = run(org("ngo"), prog("CREA", "Y", "Full participation."), [ai("fail", CREA_Q, { reason: "Country code RS (Serbia) is not listed among eligible non-EU associated or EEA countries." })], noDoc);
  assert.notEqual(r.status, "ineligible"); assert.equal(aiChk(r)[0].result, "pass");
});
t("Erasmus+: Serbia is a programme country (Y): the list decides, as in Horizon Europe", () => {
  const r = run(org("school"), prog("ERASMUS", "Y", "Third country associated to Erasmus+ (Programme Guide, Part A)."), [ai("fail", "Any participating organisation established in an EU Member State or third country associated to the Programme can be the applicant.")], noDoc);
  assert.notEqual(r.status, "ineligible"); assert.equal(aiChk(r)[0].result, "pass");
});
t("EU4Health: Serbia associated from 2026 (call data Y): settled as met", () => {
  const r = run(org("public-body"), prog("EU4H", "Y", "Associated to EU4Health from 2026."), [ai("fail", EU4H_Q)], noDoc);
  assert.notEqual(r.status, "ineligible"); assert.equal(aiChk(r)[0].result, "pass");
});
t("Digital Europe: Serbia only in SO1, 2, 4, 5 (P): an AI fail on an SO3 restriction stays a fail", () => {
  const r = run(org("sme"), prog("DIGITAL", "P", "Participates only in Specific Objectives 1, 2, 4 and 5."), [ai("fail", SO3)], noDoc);
  assert.equal(r.status, "ineligible"); assert.equal(aiChk(r)[0].code, "off.ai");
});
t("Interreg, LIFE and EIT with no list entry for Serbia (C or none): the Horizon rule is not applied, the AI result stands", () => {
  const ir = run(org("public-authority"), prog("INTERREG", "C", "Programme area: check the call."), [ai("fail", INTERREG_Q)], noDoc);
  assert.equal(ir.status, "ineligible"); assert.equal(aiChk(ir)[0].code, "off.ai");
  const life = run(org("ngo"), call({ id: "LIFE-SYN", programme: "LIFE", eligibility: {}, reasons: [""] }), [ai("fail", "Applicants must be legal entities established in an EU Member State.")], noDoc);
  assert.equal(aiChk(life)[0].result, "fail");
  const eit = run(org("startup"), call({ id: "EIT-SYN", programme: "EIT", eligibility: { RS: ["C", 1] }, reasons: ["", "Not stated by the source."] }), [ai("unknown", "Open to start-ups from EIT RIS countries.")], noDoc);
  assert.equal(aiChk(eit)[0].result, "unknown"); assert.equal(aiChk(eit)[0].code, "off.ai");
});
t("CERV Union Values (P for Serbia): the AI fail stays", () => {
  const r = run(org("ngo"), prog("CERV", "P", "All strands except the Union Values strand."), [ai("fail", "Only entities established in EU Member States are eligible under the Union Values strand.")], noDoc);
  assert.equal(r.status, "ineligible");
});

// ---------- the restriction reader ----------
t("countryRestrictive: general rules are open, named or EU-only lists are restrictive unless they name the country", () => {
  for (const q of [GA_B, HE_TOPIC, CREA_Q, EU4H_Q, "Legal entities established in Member States and Associated Countries are eligible."]) assert.equal(countryRestrictive(q, "RS"), false, q.slice(0, 60));
  for (const q of [RESTRICT_6, EU_ONLY, COORD_EU, SO3, "Participation is open to entities from Member States, Norway and Iceland."]) assert.equal(countryRestrictive(q, "RS"), true, q.slice(0, 60));
  assert.equal(countryRestrictive("Participation is limited to legal entities established in Member States, Serbia and Ukraine.", "RS"), false);
  assert.equal(countryRestrictive(RESTRICT_6, "NO"), false);
});
t("reconcileAiCountry: only the organisation's country conditions, only list code Y; other fields untouched", () => {
  const conds = [ai("fail", GA_B), ai("unknown", GA_B, { id: "c2", appliesTo: "consortium" }), ai("fail", "Legal form.", { id: "c3", field: "orgType" })];
  const y = reconcileAiCountry(conds, { code: "Y", reason: "Associated to Horizon Europe." }, "RS");
  assert.equal(y.corrected, 2);
  assert.deepEqual(y.conditions.map((x) => x.result), ["pass", "pass", "fail"]);
  assert.deepEqual(y.conditions.map((x) => x.basis), ["list", "list", undefined], "General Annex B admits Associated Countries: the list decides for the consortium-scoped country condition too");
  for (const code of ["P", "C", "N"]) assert.equal(reconcileAiCountry(conds, { code, reason: "" }, "RS").corrected, 0, code);
  assert.equal(reconcileAiCountry(conds, null, "RS").corrected, 0);
  assert.deepEqual(listEntry(call(), "RS"), { code: "Y", reason: "Associated to Horizon Europe." });
});

// ---------- server: prompt and stored result ----------
const doc = { title: "Portal topic conditions and General Annex B", heading: "Eligible countries", topic: [HE_TOPIC], text: GA_B };
const RS = { cc: "RS", name: "Serbia", status: "Y", reason: "Associated to Horizon Europe." };
t("official check prompt: Serbia's status from the list, and no rejection only for not being an EU Member State", () => {
  const sys = officialMessages({ call: { id: "H", title: "T", programme: "HORIZON" }, doc, profile: "Country: RS", lang: "en", country: RS })[0].content;
  assert.match(sys, /Country of the organisation: Serbia \(RS\)\. Official list of participating countries of HORIZON: eligible\. Associated to Horizon Europe\./);
  assert.match(sys, /Serbia is not an EU Member State, but the official list of participating countries makes it eligible/);
  assert.match(sys, /Do not fail a condition only because Serbia is not an EU Member State/);
  assert.match(sys, /only when the quoted sentence limits this call to named countries, or to EU Member States only/);
  assert.doesNotMatch(officialMessages({ call: { id: "H", title: "T", programme: "HORIZON" }, doc, profile: "", lang: "en", country: { cc: "DE", name: "Germany", status: "Y", reason: "" } })[0].content, /not an EU Member State/);
  const p = countryLines({ cc: "RS", name: "Serbia", status: "P", reason: "Participates only in Specific Objectives 1, 2, 4 and 5." }, "DIGITAL");
  assert.equal(p.length, 1); assert.match(p[0], /eligible with a condition/);
  assert.deepEqual(countryLines(null, "HORIZON"), []);
});
t("official check stored: the AI's 'not a Member State' fail is stored as met, with the AI's reading kept and its summary dropped", () => {
  const answer = { conditions: [ai("fail", GA_B), ai("unknown", "Unless otherwise provided for in the specific call/topic conditions, only legal entities forming a consortium are eligible", { field: "", condition: "Consortium", appliesTo: "consortium" })], summary: "The organisation is not eligible because Serbia is not an EU Member State." };
  const v = verifyConditions(answer, doc, { country: "RS", orgType: "ngo" }, { code: "Y", reason: "Associated to Horizon Europe." });
  assert.equal(v.conditions[0].result, "pass"); assert.equal(v.conditions[0].aiResult, "fail"); assert.equal(v.conditions[0].basis, "list");
  assert.equal(v.summary, "");
  const p = verifyConditions(answer, doc, { country: "RS", orgType: "ngo" }, { code: "P", reason: "" });
  assert.equal(p.conditions[0].result, "fail"); assert.match(p.summary, /not eligible/);
  const none = verifyConditions(answer, doc, { country: "RS", orgType: "ngo" });
  assert.equal(none.conditions[0].result, "fail");
});
t("matching and stored check agree: the status is the same from the raw AI answer and from the stored, settled one", () => {
  const raw = [ai("fail", GA_B)];
  const stored = verifyConditions({ conditions: raw }, doc, { country: "RS" }, { code: "Y", reason: "Associated to Horizon Europe." }).conditions;
  for (const type of ["ngo", "company", "university"]) assert.equal(run(org(type), call(), raw).status, run(org(type), call(), stored).status, type);
});

// ---------- other prompts that mention eligibility ----------
t("evaluation prompt: eligibility is not judged, and not being an EU Member State is never a weakness", () => {
  const rubric = { sourceTitle: "Test annex", criteria: [{ id: "excellence", name: "Excellence", max: 5, min: 3, aspects: ["Clarity of objectives"] }], half: true };
  const m = evaluationMessages({ rubric, call: { id: "H", title: "T", programme: "HORIZON" }, idea: { title: "Idea" }, profile: "Country: RS", lang: "en" });
  assert.match(m[0].content, /Never state or imply that the organisation is ineligible, or weaker, because its country is not an EU Member State/);
});
t("idea and proposal call block: the country status in words, from the official list", () => {
  const index = { countries: ["DE", "RS"], countryNames: { RS: ["Serbia"] }, _cidx: { DE: 0, RS: 1 }, calls: [] };
  const c = { id: "H", t: "T", p: "HORIZON", dl: ["2027-03-18"], ty: "research-funding", pt: "consortium", s: ["ai"], a: ["organisation"], e: "YY", r: [0, 1], rs: ["", "Associated to Horizon Europe."], x: "Text" };
  const b = callBlock(index, c, "RS", NOW, { score: 80, status: "eligible" });
  assert.match(b, /Eligibility for applicants from Serbia \(RS\) \(official list of participating countries\): eligible\. Associated to Horizon Europe\./);
});

// ---------- the country is decided, the consortium is a requirement (OCEAN-04 report, 2026-12-03) ----------
// The model files the eligible-countries condition under no field or under "partnerCountries", and lists the consortium
// composition and the minimum number of partners as conditions the profile "does not show". None of these may leave a
// Serbian organisation "to verify" on a standard Horizon Europe topic: Serbia is on the list, and the partners are a
// requirement for the consortium.
const DESCRIBED = "described in Annex B of the Work Programme General Annexes.";
const oceanAi = (lang = "en") => [
  ai("unknown", DESCRIBED, { id: "c1", field: "", reason: lang === "sr" ? "Država osnivanja organizacije je RS, koja nije država članica niti pridružena zemlja." : "The organisation's country of establishment is RS, which is not a Member State or Associated Country." }),
  ai("unknown", GA_B, { id: "c2", field: "", condition: lang === "sr" ? "Sastav konzorcijuma" : "Consortium composition", appliesTo: "consortium", reason: "The organisation's profile does not provide information on the consortium composition." }),
  ai("unknown", GA_B, { id: "c3", field: "partnerCountries", condition: lang === "sr" ? "Minimalan broj partnera" : "Minimum number of partners", appliesTo: "all", reason: "The organisation's profile does not provide information on the number of partners." }),
  ai("unknown", GA_B, { id: "c4", field: "partnerCountries", appliesTo: "consortium", reason: "The profile does not provide information on the countries of all consortium members." }),
];
for (const lang of ["en", "sr"]) for (const type of ["company", "ngo", "university", "research", "public-body"]) {
  t(`Horizon, Serbian ${type} (${lang}): eligible countries met from the list, consortium rules are requirements, status eligible`, () => {
    const r = run(org(type), call(), oceanAi(lang));
    const a = aiChk(r);
    assert.deepEqual(a.map((x) => x.result), ["pass", "req", "req", "pass"]);
    assert.deepEqual(a.map((x) => x.code), ["off.ai.country.list", "off.ai.team", "off.ai.team", "off.ai.country.list"]);
    assert.equal(r.status, "eligible");
    assert.equal(mandatorySummary(r.checks).verify, 0); assert.equal(mandatorySummary(r.checks).req, 2);
    assert.deepEqual(r.gaps.filter((x) => x.source === "official-ai"), []);
    assert.equal(r.checks.filter(isOpen).length, 0);
    assert.deepEqual([r.role.coordinator, r.role.partner], ["yes", "yes"]);
  });
}
t("Horizon, the same AI answer for an EU organisation (DE): the same result", () => {
  const r = run(org("company", "DE"), call(), oceanAi());
  assert.deepEqual(aiChk(r).map((x) => x.result), ["pass", "req", "req", "pass"]);
  assert.equal(r.status, "eligible");
});
t("Horizon, Serbian organisation without partners in the profile: the partnership check asks for them, the AI consortium rules do not add 'to verify'", () => {
  const p = { ...org("company"), partnerCountries: undefined, partnerships: undefined };
  const r = run(p, call(), oceanAi());
  assert.equal(r.checks.find((x) => x.id === "off.consortium").result, "missing");
  assert.deepEqual(r.checks.filter((x) => isOpen(x)).map((x) => x.id), ["off.consortium"]);
});
t("restrictions still hold whatever field the AI used: a limit the data lacks stays 'to verify', a restriction in the data stays a rejection", () => {
  const lim = run(org("company"), call(), [ai("fail", RESTRICT_6, { field: "" })]);
  assert.equal(aiChk(lim)[0].result, "unknown"); assert.equal(aiChk(lim)[0].code, "off.ai.country.restrict");
  const limC = run(org("company"), call(), [ai("unknown", EU_ONLY, { field: "partnerCountries", appliesTo: "consortium" })]);
  assert.equal(aiChk(limC)[0].result, "unknown", "a limit scoped to the consortium is not a composition rule");
  const c = call({ id: "HORIZON-SYN-EUONLY", eligibility: { ...heElig, RS: ["N", 3] }, ruleSource: "call", conditions: EU_ONLY });
  const r = run(org("sme"), c, [ai("fail", EU_ONLY, { field: "" })]);
  assert.equal(r.status, "ineligible"); assert.equal(aiChk(r)[0].result, "fail");
});
t("programmes with no 'Y' for the country (Interreg C): the AI country result stands, consortium rules are still requirements", () => {
  const c = call({ id: "INTERREG-SYN", programme: "INTERREG", eligibility: { RS: ["C", 0] }, reasons: ["Programme area only."] });
  const r = run(org("ngo"), c, [ai("unknown", INTERREG_Q, { field: "" }), oceanAi()[1]]);
  assert.deepEqual(aiChk(r).map((x) => x.result), ["unknown", "req"]);
});
t("stored checks settled by the earlier rules are settled again from the AI's own result", () => {
  const old = [{ ...ai("unknown", "established in a Member State", { appliesTo: "consortium" }), basis: "consortium", aiResult: "unknown", listReason: "x" },
    { ...ai("unknown", DESCRIBED), basis: "unclear", aiResult: "unknown", listReason: "x" }, { ...oceanAi()[1] }];
  const y = reconcileAiCountry(old, { code: "Y", reason: "Associated to Horizon Europe." }, "RS");
  assert.deepEqual(y.conditions.map((x) => [x.result, x.basis, x.aiResult]), [["req", "consortium", "unknown"], ["pass", "list", "unknown"], ["req", "team", "unknown"]]);
  assert.equal(y.corrected, 2, "the consortium rule does not count: the AI's summary is not about the country");
  const back = reconcileAiCountry(y.conditions, { code: "N", reason: "" }, "RS").conditions;
  assert.deepEqual(back.map((x) => x.result), ["unknown", "unknown", "req"]);
});
t("which conditions are country and consortium conditions", () => {
  assert.equal(isCountryCondition(ai("unknown", GA_B, { field: "" })), true);
  assert.equal(isCountryCondition(ai("unknown", GA_B, { field: "", condition: "Eligible countries" })), true);
  assert.equal(isCountryCondition(ai("unknown", GA_B, { field: "orgType", condition: "Legal entities from Member States" })), false);
  assert.equal(isConsortiumCondition(ai("unknown", GA_B, { field: "", condition: "Consortium composition", appliesTo: "all" })), true);
  assert.equal(isConsortiumCondition(ai("unknown", GA_B, { field: "", condition: "At least three independent legal entities", appliesTo: "all" })), true);
  assert.equal(isConsortiumCondition(ai("unknown", GA_B, { field: "orgType", condition: "Partner organisations must be public bodies", appliesTo: "all" })), false);
  assert.equal(isConsortiumCondition(ai("unknown", GA_B, { field: "", condition: "Consortium coordinator is a university", appliesTo: "coordinator" })), false);
  assert.equal(isConsortiumCondition(ai("pass", GA_B, { field: "", condition: "Gender equality plan", appliesTo: "all" })), false);
});
t("an AI 'pass' on the consortium stays 'met'; an AI 'unknown' on a non-consortium, non-country condition stays 'to verify'", () => {
  const r = run(org("company"), call(), [{ ...oceanAi()[1], result: "pass", field: "partnerCountries" }, ai("unknown", GA_B, { id: "c9", field: "", condition: "Gender equality plan", reason: "Not in the profile." })]);
  assert.deepEqual(aiChk(r).map((x) => x.result), ["pass", "unknown"]);
  assert.equal(r.status, "potential");
});
t("official check stored: consortium rules stored as requirements, the AI's summary kept when only they changed", () => {
  const answer = { conditions: [oceanAi()[1], ai("pass", GA_B, { id: "c5" })], summary: "Eligible; the consortium must be formed." };
  const v = verifyConditions(answer, doc, { country: "RS", orgType: "ngo", partnerCountries: ["HR"] }, { code: "Y", reason: "Associated to Horizon Europe." });
  assert.deepEqual(v.conditions.map((x) => x.result), ["req", "pass"]);
  assert.equal(v.summary, "Eligible; the consortium must be formed.");
});

console.log(`horizon country: ${pass} passed`);
