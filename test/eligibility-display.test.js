// node test/eligibility-display.test.js
// Applicant-type restrictions (site/org/rules.js applicantCheck) and the "Highly compatible (70%+)" rule (isHigh):
// a restriction makes a call ineligible only when the call data supports it, and a call that is not eligible is never
// counted or listed as a strong match, whatever its thematic score. Synthetic profiles and calls only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./mocks.js";
import { assess, assessAll, isHigh, HIGH, applicantBasis, applicantRestriction, restrictionInText } from "../site/org/rules.js";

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
  COMPANY = prof("company"), VET = prof("vet"), RESEARCH = prof("research"), INFORMAL = prof("informal-group");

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
t("SME-only call (quoted call text) + NGO: ineligible, reason quotes the sentence", () => {
  const r = assess(NGO, smeOnly(), { now: NOW });
  assert.equal(r.status, "ineligible");
  assert.equal(appl(r).code, "applicant.restricted");
  assert.deepEqual(appl(r).params.allowed, ["sme"]);
  assert.equal(appl(r).params.quote, SME_TEXT);
  assert.equal(appl(r).params.basis, "text");
});
t("SME-only call + university: ineligible", () => assert.equal(assess(UNI, smeOnly(), { now: NOW }).status, "ineligible"));
t("SME-only call + municipality: ineligible", () => assert.equal(assess(MUNI, smeOnly(), { now: NOW }).status, "ineligible"));
t("SME-only call + SME and startup: applicant condition met", () => {
  assert.equal(appl(assess(SME, smeOnly(), { now: NOW })).result, "pass");
  assert.equal(appl(assess(STARTUP, smeOnly(), { now: NOW })).result, "pass");
});
t("SME-only call + large company: ineligible; + VET provider: to verify (a provider can be a company)", () => {
  assert.equal(assess(COMPANY, smeOnly(), { now: NOW }).status, "ineligible");
  const r = assess(VET, smeOnly(), { now: NOW });
  assert.equal(r.status, "potential");
  assert.equal(appl(r).code, "applicant.restrictedCheck");
});
t("SME-only list from the source's own target groups + NGO: ineligible, basis named", () => {
  const r = assess(NGO, call({ applicants: ["sme"], applicantNote: SOURCE }), { now: NOW });
  assert.equal(r.status, "ineligible");
  assert.equal(appl(r).params.basis, "source");
});
t("Startup-only call + NGO: ineligible; + SME: to verify, not ineligible", () => {
  assert.equal(assess(NGO, startupOnly(), { now: NOW }).status, "ineligible");
  const r = assess(SME, startupOnly(), { now: NOW });
  assert.equal(r.status, "potential");
  assert.equal(appl(r).code, "applicant.restrictedCheck");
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
t("Individuals only: ineligible for a prize; to verify for researcher lists (host institution, keywords)", () => {
  assert.equal(assess(NGO, call({ applicants: ["individual"], applicantNote: "Prize: see rules of contest." }), { now: NOW }).status, "ineligible");
  const erc = assess(UNI, call({ applicants: ["researcher"], applicantNote: "ERC grants: a Principal Investigator applies with a host institution." }), { now: NOW });
  assert.equal(erc.status, "potential");
  assert.equal(appl(erc).code, "applicant.individualsMentioned");
  assert.equal(assess(UNI, call({ applicants: ["researcher"], applicantNote: KEYWORDS }), { now: NOW }).status, "potential");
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
  const res = assessAll(NGO, calls, { now: NOW });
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
});
t("ingest notes the rule engine relies on are still written by ingest/build.py", () => {
  const src = readFileSync(path.join(ROOT, "ingest/build.py"), "utf8");
  for (const s of [KEYWORDS, SOURCE.slice(0, 30), GENERIC]) assert.ok(src.includes(s), s);
});

console.log(`\n${pass} eligibility display tests passed`);
