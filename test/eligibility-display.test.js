// node test/eligibility-display.test.js
// Applicant-type restrictions (site/org/rules.js applicantCheck) and the "Highly compatible (70%+)" rule (isHigh):
// a restriction makes a call ineligible only when the call data supports it, and a call that is not eligible is never
// counted or listed as a strong match, whatever its thematic score. Synthetic profiles and calls only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./mocks.js";
import { assess as assess0, assessAll as assessAll0, isHigh, HIGH, applicantBasis, applicantRestriction, restrictionInText, individualRestriction } from "../site/org/rules.js";
import { memberInput } from "../site/org/schema.js";

// Remediation 12 (review F-11): a profile without provenance records is no longer read as the member's own. These test
// profiles stand for values a member entered, so a profile given here without _meta is marked as member input
// (memberInput). Profiles that carry _meta are passed unchanged, so the trust-filter cases still test the records.
const asInput = (p) => (p && typeof p === "object" && !p._meta && !p._trusted ? memberInput({ ...p }) : p);
const assess = (p, ...a) => assess0(asInput(p), ...a);
const assessAll = (p, ...a) => assessAll0(asInput(p), ...a);

const NOW = Date.parse("2026-12-01T12:00:00Z");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

const base = {
  country: "RS", city: "Novi Sad", yearEstablished: 2012, employees: 12, euFunding: "partner",
  description: "Digital skills training and innovation support for young people and small businesses.",
  objectives: "Digital skills, innovation, youth employment.", activityAreas: ["digital", "innovation", "youth", "education"],
  targetGroups: ["youth", "smes"], partnerCountries: ["HR", "SI"],
};
const prof = (orgType) => ({ ...base, name: "Test " + orgType, orgType });
const NGO = prof("ngo"), UNI = prof("university"), MUNI = prof("public-authority"), SME = prof("sme"), STARTUP = prof("startup"),
  COMPANY = prof("company"), VET = prof("vet"), RESEARCH = prof("research"), INFORMAL = prof("informal-group"), PUBBODY = prof("public-body"),
  BIGUNI = { ...prof("university"), employees: 1200 }, BIGNGO = { ...prof("ngo"), employees: 400 };

const KEYWORDS = "Derived from keywords in the call text.", SOURCE = "From the source's target groups; check the call page.",
  GENERIC = "Any eligible legal entity, unless the call conditions say otherwise.";
const call = (o = {}) => ({
  id: "SYN-1", title: "Digital skills and innovation for young people", programme: "TEST", programmeName: "Test programme",
  keywords: ["digital skills", "innovation", "youth"], description: "Projects that build digital skills and innovation capacity of young people.",
  conditions: "", sectors: ["digital", "innovation", "youth", "education"], applicants: ["organisation"], applicantNote: GENERIC,
  partnership: "unspecified", eligibility: { RS: ["Y", 0], GB: ["Y", 0] }, reasons: [""], funding: { maxPerGrant: 60000 },
  nextDeadline: "2027-03-05", url: "https://example.org/call", ...o,
});
const SME_TEXT = "Applications must be submitted by individual enterprises qualifying as micro, small or medium-sized enterprises under Commission Recommendation 2003/361/EC.";
const smeOnly = (o = {}) => call({ applicants: ["sme", "startup"], applicantNote: KEYWORDS, conditions: SME_TEXT, ...o });
const startupOnly = (o = {}) => call({ applicants: ["sme", "startup"], applicantNote: KEYWORDS, conditions: "Only start-ups registered in an eligible country can apply.", ...o });
const uniOnly = (o = {}) => call({ applicants: ["researcher"], applicantNote: KEYWORDS, conditions: "Applicants must be higher education institutions established in an eligible country.", ...o });
const appl = (r) => r.checks.find((x) => x.id === "applicant");

// ---------- applicant types ----------
t("SME-only call (quoted call text) + municipality and public body: ineligible, reason quotes the sentence", () => {
  for (const p of [MUNI, PUBBODY]) {
    const r = assess(p, smeOnly(), { now: NOW });
    assert.equal(r.status, "ineligible");
    assert.equal(appl(r).code, "applicant.restricted");
    assert.deepEqual(appl(r).params.allowed, ["sme"]);
    assert.equal(appl(r).params.quote, SME_TEXT);
    assert.equal(appl(r).params.basis, "text");
  }
});
// Commission Recommendation 2003/361/EC: an entity of any legal form engaged in an economic activity, fewer than 250 staff.
t("SME-only call + NGO or university under 250 staff: to verify against the SME definition, not ineligible", () => {
  for (const p of [NGO, UNI, RESEARCH, prof("foundation")]) {
    const r = assess(p, smeOnly(), { now: NOW });
    assert.equal(r.status, "potential", p.orgType);
    assert.equal(appl(r).code, "applicant.smeCheck", p.orgType);
  }
});
t("SME-only call + NGO or university with 250 or more staff: ineligible (above the SME staff limit)", () => {
  assert.equal(assess(BIGUNI, smeOnly(), { now: NOW }).status, "ineligible");
  assert.equal(assess(BIGNGO, smeOnly(), { now: NOW }).status, "ineligible");
  assert.equal(assess({ ...SME, employees: 300 }, smeOnly(), { now: NOW }).status, "ineligible");
});
t("SME-only call + SME and startup: applicant condition met", () => {
  assert.equal(appl(assess(SME, smeOnly(), { now: NOW })).result, "pass");
  assert.equal(appl(assess(STARTUP, smeOnly(), { now: NOW })).result, "pass");
});
t("SME-only call + large company: ineligible; + VET provider: to verify (a provider can be a company)", () => {
  assert.equal(assess(COMPANY, smeOnly(), { now: NOW }).status, "ineligible");
  const r = assess(VET, smeOnly(), { now: NOW });
  assert.equal(r.status, "potential");
  assert.equal(appl(r).code, "applicant.smeCheck");
});
t("SME-only list from the source's own target groups + municipality: ineligible, eligibility sentence quoted", () => {
  const c = call({ applicants: ["sme"], applicantNote: SOURCE, conditions: "Podobni podnosioci prijave Podobni su podnosioci koji: - su registrovana i aktivna mikro, mala ili srednja preduzeća u Republici Srbiji; - su u većinskom privatnom vlasništvu" });
  const r = assess(MUNI, c, { now: NOW });
  assert.equal(r.status, "ineligible");
  assert.equal(appl(r).params.basis, "source");
  assert.match(appl(r).params.quote, /mikro, mala ili srednja preduzeća/);
  assert.equal(assess(NGO, c, { now: NOW }).status, "potential");
});
t("Startup-only call + municipality and large company: ineligible; + NGO and SME: to verify", () => {
  assert.equal(assess(MUNI, startupOnly(), { now: NOW }).status, "ineligible");
  assert.equal(assess(COMPANY, startupOnly(), { now: NOW }).status, "ineligible");
  for (const p of [NGO, SME]) {
    const r = assess(p, startupOnly(), { now: NOW });
    assert.equal(r.status, "potential", p.orgType);
    assert.equal(appl(r).code, "applicant.smeCheck", p.orgType);
  }
});
t("Target-audience and selection wording is not a restriction (FSTP-14063, EIT SME Market Expansion, Women TechEU)", () => {
  assert.equal(restrictionInText("The Open call is addressed to SMEs working in the MTA ecosystem and located in EU Member States or SMP associated countries."), null);
  assert.equal(restrictionInText("Who can apply? This Call is a mono-beneficiary call addressed to small and medium enterprises (SMEs) that are supported by an end client."), null);
  assert.equal(restrictionInText("This programme is dedicated to SMEs in the region."), null);
  assert.equal(restrictionInText("Only the eligible startups will be invited to submit the Full Proposal."), null);
  assert.equal(assess(NGO, call({ applicants: ["sme", "startup"], applicantNote: KEYWORDS, conditions: "The Open call is addressed to SMEs working in the MTA ecosystem." }), { now: NOW }).status, "potential");
  assert.deepEqual(restrictionInText("The call is open only to SMEs established in an eligible country.").cats, ["sme"]);
});
t("University-only call + SME: ineligible; + research organisation: met", () => {
  assert.equal(assess(SME, uniOnly(), { now: NOW }).status, "ineligible");
  assert.equal(appl(assess(RESEARCH, uniOnly(), { now: NOW })).result, "pass");
  assert.equal(assess(SME, call({ applicants: ["university"], applicantNote: SOURCE }), { now: NOW }).status, "ineligible");
});
t("Generic organisation call + NGO and + SME: never restricted, even when the text names one type", () => {
  for (const p of [NGO, SME]) {
    const r = assess(p, call({ conditions: "Only SMEs may apply." }), { now: NOW });
    assert.notEqual(r.status, "ineligible");
    assert.equal(appl(r).result, "pass");
  }
  assert.equal(applicantRestriction(call({ conditions: "Only SMEs may apply." })), null);
});
t("Mixed applicant categories: no restriction inferred", () => {
  const mixed = call({ applicants: ["sme", "startup", "researcher"], applicantNote: KEYWORDS, conditions: "This competition is open to start-ups, spin-outs, universities and SMEs." });
  assert.equal(applicantRestriction(mixed), null);
  assert.equal(assess(NGO, mixed, { now: NOW }).status, "potential");
  assert.equal(restrictionInText("Only SMEs and universities can apply."), null);
  assert.equal(restrictionInText("Beneficiaries must be individual entities: SMEs, startups, mid-caps, large companies, or Research and Technology Organisations."), null);
});
t("Keyword list without a restricting sentence: to verify, never ineligible", () => {
  const r = assess(NGO, call({ applicants: ["sme", "startup"], applicantNote: KEYWORDS, conditions: "Support for innovative SMEs and start-ups in the region." }), { now: NOW });
  assert.equal(r.status, "potential");
  assert.equal(appl(r).code, "applicant.notListed");
});
t("Missing applicant information: never negative", () => {
  assert.equal(assess(NGO, call({ applicants: [], applicantNote: "" }), { now: NOW }).status, "potential");
  assert.equal(appl(assess(NGO, call({ applicants: ["sme"], applicantNote: "" }), { now: NOW })).result, "unknown");
  assert.equal(assess({ ...NGO, orgType: undefined }, smeOnly(), { now: NOW }).status, "insufficient");
  assert.equal(applicantBasis({ applicants: ["sme"] }), "keywords");
});
t("Negated, lead-only and later-mentioned types are not restrictions on the organisation", () => {
  assert.equal(restrictionInText("SMEs are not eligible to apply as coordinators."), null);
  assert.equal(restrictionInText("SMEs only need to submit a short form."), null);
  const lead = call({ applicants: ["sme", "startup"], applicantNote: KEYWORDS, conditions: "The lead applicant must be an SME." });
  const r = assess(NGO, lead, { now: NOW });
  assert.equal(r.status, "potential");
  assert.equal(appl(r).code, "applicant.leadOnly");
});
// ---------- individuals only ----------
const PRIZE = "Prize: see rules of contest.";
const PRIZE_TEXT = "Other Eligibility Conditions In order to be eligible, the applicants must: - be a woman; - apply as a natural person; - be the founder or co-founder of the company or organisation. [2] The applicant must apply only as a natural person and not as a legal entity. Applications submitted by a legal entity (with the PIC of the legal entity) will be considered ineligible.";
const indCall = (apps, conditions, note = KEYWORDS) => call({ applicants: apps, applicantNote: note, conditions });
t("Genuine individuals-only calls: explicit natural-person wording makes organisations ineligible, quoted", () => {
  const prize = indCall(["individual"], PRIZE_TEXT, PRIZE);
  for (const p of [NGO, SME, UNI, COMPANY]) {
    const r = assess(p, prize, { now: NOW });
    assert.equal(r.status, "ineligible", p.orgType);
    assert.equal(appl(r).code, "applicant.individualsOnly");
    assert.match(appl(r).params.quote, /only as a natural person and not as a legal entity/);
  }
  assert.equal(individualRestriction(prize).strength, "explicit");
  // Person-only wording and nothing about organisations (scholarships, tuition waivers).
  assert.equal(assess(NGO, indCall(["researcher", "student"], "Nationality eligibility - Applicants must be nationals of an EU Member State or an associated country. Applicants must submit a CV."), { now: NOW }).status, "ineligible");
  assert.equal(assess(UNI, indCall(["student"], "Tuition waivers for the 2-year MSc programme.\nWho: EU/EEA/associated-country nationals admitted to the programme."), { now: NOW }).status, "ineligible");
});
t("Calls that mention researchers or students but have an organisation as applicant, host or consortium member: to verify", () => {
  const cases = [
    ["researcher", "This opportunity is open to organisations with standard eligibility. Who is eligible to apply: researchers at any career stage."],
    ["researcher", "Project leads must be based at a UK research institution eligible for funding. The lead organisation submits the application."],
    ["researcher", "Consortia must comprise at least two organisations from different countries. Researchers and students are welcome."],
    ["student", "Scholarships for students. The host institution must confirm the placement. Applicants must be nationals of an EU Member State."],
    ["researcher", "UK registered organisations and charities can apply for up to 7 million."],
    ["student", "Grants available to eligible students in accordance with the eligibility criteria of this call."],
  ];
  for (const [a, text] of cases) {
    const r = assess(UNI, indCall([a], text), { now: NOW });
    assert.equal(r.status, "potential", text);
    assert.equal(appl(r).code, "applicant.individualsMentioned", text);
  }
  const erc = assess(UNI, indCall(["researcher"], "It must be submitted by a Principal Investigator. The Host Institution must confirm its support.", "ERC grants: a Principal Investigator applies with a host institution."), { now: NOW });
  assert.equal(erc.status, "potential");
  // The list alone (prize rule, keywords) is not evidence: no text, no restriction.
  assert.equal(assess(NGO, indCall(["individual"], "", PRIZE), { now: NOW }).status, "potential");
  assert.equal(assess(NGO, indCall(["researcher"], "Support for researchers in quantum science."), { now: NOW }).status, "potential");
  assert.equal(individualRestriction(indCall(["researcher"], "Natural persons are not eligible.")), null);
});
t("Individuals-only wording never applies to generic or mixed lists", () => {
  assert.equal(individualRestriction(call({ conditions: PRIZE_TEXT })), null);
  assert.equal(individualRestriction(call({ applicants: ["sme", "researcher"], applicantNote: KEYWORDS, conditions: PRIZE_TEXT })), null);
  assert.equal(assess(NGO, call({ conditions: PRIZE_TEXT }), { now: NOW }).status, "eligible");
});
t("Informal group: ineligible for an SME-only call, to verify for a generic call", () => {
  assert.equal(assess(INFORMAL, smeOnly(), { now: NOW }).status, "ineligible");
  assert.equal(assess(INFORMAL, call(), { now: NOW }).status, "potential");
});

// ---------- "Highly compatible (70%+)" ----------
const ELIG = { calls: { "SYN-1": { status: "verified", title: "Call document", docUrl: "https://example.org/doc", conditions: [] } }, frameworks: {} };
const elig90 = assess(SME, call(), { now: NOW, elig: ELIG });
const pot90 = assess(SME, call({ eligibility: { RS: ["C", 0] }, reasons: ["Check the call: associated country."] }), { now: NOW });
const inel90 = assess(SME, call({ eligibility: { RS: ["N", 0] }, reasons: ["Not an eligible country."] }), { now: NOW });
t("synthetic results: eligible, potential and ineligible calls with the same high thematic score", () => {
  assert.equal(elig90.status, "eligible");
  assert.equal(pot90.status, "potential");
  assert.equal(inel90.status, "ineligible");
  for (const r of [elig90, pot90, inel90]) assert.ok(r.score >= HIGH, `score ${r.score}`);
  assert.equal(inel90.score, pot90.score, "the thematic score itself is unchanged");
});
t("Ineligible call with a high score: not highly compatible", () => assert.equal(isHigh(inel90), false));
t("Eligible call with a high score: highly compatible", () => assert.equal(isHigh(elig90), true));
t("Potential call with a high score: highly compatible", () => assert.equal(isHigh(pot90), true));
t("90% results: only the eligibility status decides", () => {
  assert.equal(isHigh({ status: "ineligible", score: 90 }), false);
  assert.equal(isHigh({ status: "eligible", score: 90 }), true);
  assert.equal(isHigh({ status: "potential", score: 90 }), true);
  assert.equal(isHigh({ status: "insufficient", score: 90 }), true);
  assert.equal(isHigh({ status: "eligible", score: HIGH - 1 }), false);
  assert.equal(isHigh(null), false);
});
t("dashboard count and 70%+ filter on a list: ineligible calls never counted", () => {
  const calls = [call({ id: "A" }), call({ id: "B", eligibility: { RS: ["N", 0] } }), smeOnly({ id: "C" }), call({ id: "D", eligibility: { RS: ["C", 0] } })];
  const res = assessAll(MUNI, calls, { now: NOW });
  const high = res.filter(isHigh);
  assert.ok(res.filter((r) => r.score >= HIGH).length > high.length, "the old rule counted ineligible calls");
  assert.deepEqual(high.map((r) => r.callId).sort(), ["A", "D"]);
  assert.ok(high.every((r) => r.status !== "ineligible"));
});

// ---------- live data: the restriction only reads explicit statements ----------
t("live calls: no generic list restricts; every restriction comes from a quoted sentence or the source's own list", () => {
  const live = JSON.parse(readFileSync(path.join(ROOT, "site/data/calls.json"), "utf8")).calls;
  let n = 0;
  for (const c of live) {
    const r = applicantRestriction(c);
    if ((c.applicants || []).includes("organisation")) assert.equal(r, null, c.id);
    if (!r) continue;
    n++;
    assert.ok(r.basis === "source" || (r.basis === "text" && r.quote.length >= 15 && (c.conditions + "\n" + c.description).replace(/\s+/g, " ").includes(r.quote)), c.id);
  }
  assert.ok(n < live.length / 10, `restrictions on ${n} of ${live.length} calls`);
  let k = 0;
  for (const c of live) {
    const r = individualRestriction(c);
    if (!(c.applicants || []).every((a) => ["researcher", "student", "individual"].includes(a))) assert.equal(r, null, c.id);
    if (!r) continue;
    k++;
    assert.ok((c.conditions + "\n" + c.description).replace(/\s+/g, " ").includes(r.quote), c.id);
  }
  assert.ok(k < live.length / 50, `individuals-only on ${k} of ${live.length} calls`);
});
t("ingest notes the rule engine relies on are still written by ingest/build.py", () => {
  const src = readFileSync(path.join(ROOT, "ingest/build.py"), "utf8");
  for (const s of [KEYWORDS, SOURCE.slice(0, 30), GENERIC]) assert.ok(src.includes(s), s);
});

console.log(`\n${pass} eligibility display tests passed`);
