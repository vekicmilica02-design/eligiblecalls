// node test/geo-text.test.js: a call's geographic focus in matching and ideas (site/org/geo.js), and text cleaners that
// must stay fast on any model answer (site/org/templates.js tidyText, src/texttr.js parseNumbered).
import assert from "node:assert/strict";
import { assess as assess0 } from "../site/org/rules.js";
import { memberInput } from "../site/org/schema.js";
import { callRegion, profileInRegion, mentionsRegion, REGION } from "../site/org/geo.js";
import { tidyText } from "../site/org/templates.js";
import { parseNumbered } from "../src/texttr.js";
import { checkIdea, callBlock } from "../src/org/ideas.js";
import { prepare } from "../src/core.js";
import { readFileSync } from "node:fs";

// Remediation 12 (review F-11): a profile without provenance records is no longer read as the member's own. These test
// profiles stand for values a member entered, so a profile given here without _meta is marked as member input
// (memberInput). Profiles that carry _meta are passed unchanged, so the trust-filter cases still test the records.
const asInput = (p) => (p && typeof p === "object" && !p._meta && !p._trusted ? memberInput({ ...p }) : p);
const assess = (p, ...a) => assess0(asInput(p), ...a);

const NOW = Date.parse("2026-12-01T00:00:00Z");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

// A Serbian energy company (the 30 Nov case) and two calls on the same theme, one with a stated region.
const company = {
  name: "MT-KOMEX", orgType: "sme", country: "RS", description: "Energy engineering company in Belgrade: solar plants, heat pumps, energy audits for industry and municipalities.",
  objectives: "Renewable energy, energy efficiency and electricity market services.", activityAreas: ["energy"], targetGroups: ["companies"], employees: 25,
  euFunding: "none", partnerCountries: ["MK", "BA"],
};
const call = (o = {}) => ({
  id: "HORIZON-TEST-1", title: "Renewable energy valleys for energy security", callTitle: "", programme: "HORIZON", programmeName: "Horizon Europe",
  keywords: ["renewable energy", "energy access"], description: "Renewable energy valleys: regional ecosystems of renewable energy production, storage and consumption, plants and electricity markets.",
  conditions: "", sectors: ["energy"], applicants: ["company", "organisation"], partnership: "consortium",
  eligibility: { RS: ["Y", 0] }, reasons: [""], funding: { maxPerGrant: 4500000 }, nextDeadline: "2027-03-31", ...o,
});
const africa = call({ id: "HORIZON-CL5-2027-02-D3-10", title: "Renewable Energy Valleys in Africa to increase energy security and energy access in Africa" });

t("region: read from the title only; African swine fever is not Africa", () => {
  assert.equal(callRegion(africa).id, "africa");
  assert.equal(callRegion({ t: "Renewable Energy Valleys in Africa" }).id, "africa", "server index calls (t) too");
  assert.equal(callRegion(call()), null);
  assert.equal(callRegion(call({ title: "Control of African swine fever in wild boar" })), null);
  assert.equal(callRegion(call({ title: "Green transition in the Western Balkans" })).id, "westernBalkans");
  assert.equal(callRegion(call({ title: "Energy grids", description: "Pilots in Africa and Asia." })), null, "the description is not read");
  assert.equal(callRegion(call({ title: "Living labs for soil health in Continental, Black Sea and Pannonian biogeographical regions" })), null, "a list of biogeographical regions is no focus");
  assert.equal(callRegion(call({ title: "Capacity Building in Higher Education: South Mediterranean" })).id, "southMed");
});

t("matching: a Serbian company with no link to Africa gets 'to verify' and a score of at most 60; the same theme elsewhere stays high", () => {
  const plain = assess(company, call(), { now: NOW });
  assert.ok(plain.score > 60, "the theme alone gives a high score: " + plain.score);
  assert.equal(plain.checks.some((x) => x.id === "geo"), false);
  const r = assess(company, africa, { now: NOW });
  const g = r.checks.find((x) => x.id === "geo");
  assert.equal(g.result, "unknown"); assert.equal(g.code, "geo.outside"); assert.equal(g.params.region, "africa"); assert.equal(g.params.cc, "RS");
  assert.equal(r.score, 60); assert.equal(r.geoCap, true);
  assert.notEqual(r.status, "ineligible", "the country stays eligible: only the place of the work is to verify");
  assert.ok(r.next.some((x) => x.code === "rec.geo" && x.params.region === "africa"));
});

t("matching: a profile with partners or work in the region is not capped", () => {
  const withWork = { ...company, previousProjects: "Solar mini-grids with a partner in Kenya (2024)." };
  const r = assess(withWork, africa, { now: NOW });
  assert.equal(r.checks.find((x) => x.id === "geo").result, "pass"); assert.equal(r.geoCap, false); assert.ok(r.score > 60);
  const wb = assess(company, call({ title: "Clean energy in the Western Balkans" }), { now: NOW });
  assert.equal(wb.checks.find((x) => x.id === "geo").code, "geo.inside", "Serbia is in the Western Balkans");
  assert.equal(profileInRegion({ country: "DE", partnerCountries: ["UA"] }, REGION.ukraine), true, "a partner country in the region counts");
});

t("ideas: the call block names the focus; an idea that never names the region is flagged, one set there is not", () => {
  const idx = prepare(JSON.parse(readFileSync(new URL("../site/data/index.json", import.meta.url), "utf8")));
  const real = idx.calls.find((c) => c.id === africa.id) || idx.calls.find((c) => /\bin Africa\b/.test(c.t));
  assert.ok(real, "an Africa call in the data");
  const block = callBlock(idx, real, "RS", NOW, { score: 60, status: "potential" });
  assert.match(block, /Geographic focus: Africa/);
  const macedonia = { title: "Renewable Energy Valley in North Macedonia", concept: "A renewable energy valley in North Macedonia focused on solar energy.", objectives: ["Install 5 MW of solar"], activities: ["Pilot in Skopje"], potentialPartners: ["Municipality, North Macedonia"] };
  assert.equal(checkIdea(structuredClone(macedonia), { now: NOW, call: { t: africa.title } }).checks.region, "africa");
  const kenya = { ...macedonia, title: "Renewable Energy Valley in Kenya", concept: "A renewable energy valley in Kenya with partners from Kenya and Ghana." };
  const ok = checkIdea(structuredClone(kenya), { now: NOW, call: { t: africa.title } });
  assert.equal(ok.checks && ok.checks.region, undefined);
  assert.equal(checkIdea(structuredClone(macedonia), { now: NOW, call: { t: "Energy valleys" } }).checks, undefined, "no focus, no flag");
  assert.ok(mentionsRegion("Projekat u Keniji i Gani", REGION.africa), "Serbian country names count");
});

t("tidyText: a heading with a long run of spaces or tabs is cleaned in linear time (30 Nov CPU limit)", () => {
  for (const s of ["### Work package 4" + " ".repeat(20000) + "x", "#\t" + "\t".repeat(20000) + "##" + "\t".repeat(20000) + "z", "## Title" + " ".repeat(50000)]) {
    const t0 = performance.now(); tidyText(s, { title: "Work package 4" });
    assert.ok(performance.now() - t0 < 50, "took " + (performance.now() - t0).toFixed(1) + " ms");
  }
  assert.equal(tidyText("## **Objectives** ##   \n\nText."), "### Objectives\n\nText.");
  assert.equal(tidyText("#### Tasks   \nT4.1 Design."), "### Tasks\nT4.1 Design.");
  assert.equal(tidyText("### 3.1 Work plan\n\nBody text of the part.", { title: "Work plan" }), "Body text of the part.", "a first line repeating the heading still goes");
  assert.equal(tidyText("#Not a heading"), "#Not a heading");
});

t("parseNumbered: linear on long space runs; trailing spaces trimmed", () => {
  const t0 = performance.now(); parseNumbered("1. a" + " ".repeat(30000) + "b", ["x".repeat(40000)]);
  assert.ok(performance.now() - t0 < 50);
  assert.deepEqual(parseNumbered("1. Hello  \n2) World\t", ["hello", "world"]), ["Hello", "World"]);
});

console.log(`\n${pass} tests passed`);
