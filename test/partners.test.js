// Partner suggestions from public EU project data: the CORDIS ingest (ingest/partners.py), the ranking and the
// endpoint (src/org/partners.js). No AI; read only.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { rankPartners, termsOf, suggestPartners, _resetPartners, partnerCacheState } from "../src/org/partners.js";
import { placePartner, placeRequirements, participants, cleanFacts } from "../site/org/templates.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const ROOT = fileURLToPath(new URL("..", import.meta.url));

await t("the ingest reads a CORDIS zip: one file per country, kinds, links, words; EL and UK become GR and GB", () => {
  const dir = mkdtempSync(join(tmpdir(), "partners-"));
  const py = `
import io, zipfile, sys
sys.path.insert(0, ${JSON.stringify(join(ROOT, "ingest"))})
import partners as P
P.OUT = ${JSON.stringify(join(dir, "out"))}
b = io.BytesIO(); z = zipfile.ZipFile(b, "w")
z.writestr("project.csv", '"id";"acronym";"status";"title";"startDate";"topics";"masterCall";"keywords";"objective"\\n"1";"YOUTHNET";"SIGNED";"Youth participation and civic engagement in local democracy";"2025-01-01";"HORIZON-CL2-2024-DEMOCRACY-01-03";"HORIZON-CL2-2024-DEMOCRACY-01";"youth, democracy, participation";"Young people take part in local decisions."\\n"2";"GRIDAI";"SIGNED";"Artificial intelligence for electricity grids";"2024-01-01";"HORIZON-CL5-2023-D3-01-01";"HORIZON-CL5-2023-D3-01";"grid, energy";"Grid data."\\n')
z.writestr("organization.csv", '"projectID";"organisationID";"name";"shortName";"SME";"activityType";"city";"country";"organizationURL";"role"\\n"1";"9";"CENTAR ZA MLADE";"CZM";"false";"OTH";"NOVI SAD";"RS";"https://czm.example";"coordinator"\\n"1";"8";"PANEPISTIMIO";"";"false";"HES";"ATHINA";"EL";"";"participant"\\n"2";"7";"GRID LTD";"";"true";"PRC";"LONDON";"UK";"";"participant"\\n')
z.close()
out, idf, n = P.build(b.getvalue())
P.write(out, idf, n, "test")
`;
  execFileSync("python3", ["-c", py]);
  const rs = JSON.parse(readFileSync(join(dir, "out", "RS.json"), "utf8")).orgs[0];
  assert.deepEqual([rs.name, rs.kind, rs.city, rs.n, rs.coord, rs.url], ["CENTAR ZA MLADE", "other", "Novi Sad", 1, 1, "https://czm.example"]);
  assert.ok(rs.terms.split(" ").includes("youth") && rs.projects[0].topic.startsWith("HORIZON-CL2"));
  assert.ok(existsSync(join(dir, "out", "GR.json")) && existsSync(join(dir, "out", "GB.json")), "EL and UK as GR and GB");
  const idx = JSON.parse(readFileSync(join(dir, "out", "index.json"), "utf8"));
  assert.equal(idx.countries.RS, 1); assert.equal(idx.source.licence, "CC BY 4.0");
});

const orgs = [
  { name: "Youth Centre", kind: "other", terms: "youth democracy participation civic local", n: 3, coord: 1, projects: [{ topic: "HORIZON-CL2-2024-DEMOCRACY-01-03" }] },
  { name: "Grid Lab", kind: "research", terms: "grid energy electricity artificial", n: 12, coord: 0, projects: [{ topic: "HORIZON-CL5-2023-D3-01-01" }] },
  { name: "Youth Uni", kind: "university", terms: "youth education school", n: 2, coord: 0, projects: [{ topic: "HORIZON-CL6-2024-01" }] },
];
await t("ranking: shared words first, then the same part of Horizon Europe and experience; kind filter; own partners left out", () => {
  const r = rankPartners(orgs, { query: "Young people's participation in local democracy and civic life", callId: "HORIZON-CL2-2027-DEMOCRACY-01", idf: { democracy: 3, youth: 2 } });
  assert.deepEqual(r.map((x) => x.o.name), ["Youth Centre"], "words: participation, democracy, civic, local (young is not youth)");
  assert.equal(r[0].same, 1);
  assert.deepEqual(rankPartners(orgs, { query: "youth education", kind: "university" }).map((x) => x.o.name), ["Youth Uni"]);
  assert.deepEqual(rankPartners(orgs, { query: "youth", exclude: ["youth centre"] }).map((x) => x.o.name), ["Youth Uni"]);
  assert.deepEqual(termsOf("The Projects on Grids and Participation"), ["grid", "particip"], "the same light stem as the ingest");
});

await t("endpoint: the idea and the call text as the query, countries from the data, links to CORDIS; no AI", async () => {
  _resetPartners();
  const files = { "/org/partners/index.json": { source: { name: "CORDIS" }, countries: { RS: 1, HU: 1 }, idf: { youth: 2 } },
    "/org/partners/RS.json": { country: "RS", orgs: [{ id: "9", name: "CENTAR ZA MLADE", city: "Novi Sad", kind: "other", n: 1, coord: 1, terms: "youth democracy participation", projects: [{ id: "1", a: "YOUTHNET", t: "Youth participation", topic: "HORIZON-CL2-2024-DEMOCRACY-01-03", y: "2025", coord: true }] }] },
    "/org/partners/HU.json": { country: "HU", orgs: [{ id: "5", name: "GRID KFT", city: "Budapest", kind: "company", n: 4, coord: 0, terms: "grid energy", projects: [] }] } };
  const env = { ASSETS: { fetch: async (u) => { const p = new URL(u).pathname; return files[p] ? new Response(JSON.stringify(files[p])) : new Response("", { status: 404 }); } } };
  const row = { idea: JSON.stringify({ title: "Youth democracy lab", concept: "Young people's participation" }), call_id: "", call_title: "Citizens' participation", proposal: null };
  const db = { prepare: () => ({ bind: () => ({ first: async () => row }) }) };
  const r = await (await suggestPartners({ env, db, orgId: "o", ideaId: "i", url: "https://x.test/api/orgs/o/ideas/i/partners?country=RS,HU,XX" })).json();
  assert.deepEqual(r.countries, ["RS", "HU"], "only countries the data has");
  assert.deepEqual(r.partners.map((p) => p.name), ["CENTAR ZA MLADE"], "grid companies do not match a youth idea");
  assert.equal(r.partners[0].recent[0].link, "https://cordis.europa.eu/project/id/1"); assert.equal(r.partners[0].recent[0].coordinator, true);
  await assert.rejects(suggestPartners({ env, db, orgId: "o", ideaId: "i", url: "https://x.test/p?country=" }), /country_required/);
});

await t("loading: only the countries searched are read, once; the memory cache is bounded by size and keeps the countries in use", async () => {
  _resetPartners();
  const big = (cc, n) => ({ country: cc, orgs: Array.from({ length: n }, (_, i) => ({ id: cc + i, name: `${cc} ORG ${i}`, kind: "other", n: 1, coord: 0, terms: "youth " + "x".repeat(40), projects: [] })) });
  const files = { "/org/partners/index.json": { source: {}, countries: { RS: 1, HU: 1, DE: 1, ES: 1, FR: 1 }, idf: {} }, "/org/partners/RS.json": big("RS", 3), "/org/partners/HU.json": big("HU", 3),
    "/org/partners/DE.json": big("DE", 60000), "/org/partners/ES.json": big("ES", 60000), "/org/partners/FR.json": big("FR", 60000) };
  const read = [];
  const env = { ASSETS: { fetch: async (u) => { const p = new URL(u).pathname; read.push(p); return files[p] ? new Response(JSON.stringify(files[p])) : new Response("", { status: 404 }); } } };
  const row = { idea: JSON.stringify({ title: "Youth" }), call_id: "", call_title: "", proposal: null };
  const db = { prepare: () => ({ bind: () => ({ first: async () => row }) }) };
  const ask = (cc) => suggestPartners({ env, db, orgId: "o", ideaId: "i", url: "https://x.test/p?country=" + cc });
  await ask("RS");
  assert.deepEqual(read, ["/org/partners/index.json", "/org/partners/RS.json"], "the index and the one country searched");
  read.length = 0; await ask("RS"); await ask("RS,HU");
  assert.deepEqual(read, ["/org/partners/HU.json"], "a country already read is not read again");
  read.length = 0; await ask("DE,ES,FR");
  const st = partnerCacheState();
  assert.ok(st.bytes <= 12e6, "the cache stays within its budget: " + st.bytes);
  assert.deepEqual(st.files, ["FR"], "after the search the least recently used countries leave memory first");
});

await t("adding a suggested partner: an open place is filled only when the organisation meets its country, type and other stated requirements", () => {
  const ta = "(partner to be confirmed) |  | University research groups, EU: grid planning and operation expertise | \n(partner to be confirmed) |  | Grid operators, EU: access to grid data | \n(partner to be confirmed) |  | Software development companies, EU: open-source software development expertise | ";
  const add = (p, names, country) => placePartner(ta, p, { names, country });
  const places = (txt) => txt.split("\n").filter((l) => /^\(partner to be confirmed\)/.test(l));
  // the case found in validation: a Serbian research institute and the place "University research groups, EU"
  const pupin = add({ name: "INSTITUT MIHAJLO PUPIN", country: "RS", kind: "research" }, ["Serbia", "Srbija"], "Serbia");
  assert.equal(pupin.filled, false); assert.deepEqual(pupin.why.sort(), ["country", "kind"]);
  assert.deepEqual(places(pupin.text), places(ta), "every open place is unchanged");
  assert.match(pupin.text.split("\n").pop(), /^INSTITUT MIHAJLO PUPIN \| Serbia \| research \| role to be agreed, not yet confirmed$/);
  // country mismatch alone: a Swiss university and a place for EU university research groups
  const eth = add({ name: "ETH Zurich", country: "CH", kind: "university" }, ["Switzerland"], "Switzerland");
  assert.equal(eth.filled, false); assert.deepEqual(eth.why, ["country"]); assert.deepEqual(places(eth.text), places(ta));
  // organisation type mismatch alone: an Austrian research organisation and a university place
  const ait = add({ name: "AIT", country: "AT", kind: "research" }, ["Austria"], "Austria");
  assert.equal(ait.filled, false); assert.deepEqual(ait.why, ["kind"]); assert.deepEqual(places(ait.text), places(ta));
  // both met: an Austrian university fills the university place, keeps its description, stays unconfirmed
  const tu = add({ name: "TU Wien", country: "AT", kind: "university" }, ["Austria"], "Austria");
  assert.equal(tu.filled, true);
  assert.equal(tu.text.split("\n")[0], "TU Wien | Austria | University research groups, EU: grid planning and operation expertise | role to be agreed, not yet confirmed");
  assert.equal(places(tu.text).length, 2);
  // a company fills the company place, not the grid operators' place (a kind the platform cannot check)
  const soft = add({ name: "Soft GmbH", country: "DE", kind: "company", sme: true }, ["Germany"], "Germany");
  assert.equal(soft.filled, true); assert.match(soft.text.split("\n")[2], /^Soft GmbH \| Germany \| Software development companies, EU/);
  assert.match(soft.text.split("\n")[1], /^\(partner to be confirmed\) \|  \| Grid operators/);
  // a named country; Erasmus+ groups and regions; the same-region requirement is never filled
  const ua = "(partner to be confirmed) | Ukraine | NGO | ";
  assert.equal(placePartner(ua, { name: "X", country: "MD", kind: "other" }, { names: ["Moldova"] }).filled, false);
  assert.equal(placePartner(ua, { name: "X", country: "UA", kind: "other" }, { names: ["Ukraine", "Ukrajina"] }).filled, true);
  const prog = "(partner to be confirmed) |  | organisation from an EU Member State or a third country associated to the Programme | ";
  assert.equal(placePartner(prog, { name: "X", country: "RS", kind: "other" }, { names: ["Serbia"] }).filled, true, "Serbia is associated");
  assert.equal(placePartner(prog, { name: "X", country: "UA", kind: "other" }, { names: ["Ukraine"] }).filled, false);
  const third = "(partner to be confirmed) |  | organisation from an eligible third country not associated to the Programme (same region as the other such partners) | ";
  const tr = placePartner(third, { name: "X", country: "UA", kind: "other" }, { names: ["Ukraine"] });
  assert.equal(tr.filled, false); assert.deepEqual(tr.why, ["unchecked"]);
  assert.deepEqual(placeRequirements("(partner to be confirmed) |  | SMEs from the Western Balkans | ").regions, [1]);
  assert.equal(placePartner("(partner to be confirmed) |  | SMEs from the Western Balkans | ", { name: "X", country: "AL", kind: "company", sme: false }, { names: ["Albania"] }).filled, false, "SME required");
  // a place with no stated requirement is filled; no open place: a new line
  assert.equal(placePartner("(partner to be confirmed) |  |  | ", { name: "X", country: "RS", kind: "other" }, { names: ["Serbia"] }).filled, true);
  const none = placePartner("Org A | Serbia | NGO | lead", { name: "X", country: "HU", kind: "other" }, { names: ["Hungary"], country: "Hungary" });
  assert.equal(none.filled, false); assert.equal(none.text, "Org A | Serbia | NGO | lead\nX | Hungary | other | role to be agreed, not yet confirmed");
  // the added partner is an ordinary named participant of the idea: no confirmation or verification of any kind
  const ps = participants({ name: "Omterra", country: "Germany" }, cleanFacts({ partners: pupin.text }, {}, {}, null), { minParticipants: 1 });
  const added = ps.find((x) => x.name === "INSTITUT MIHAJLO PUPIN");
  assert.ok(added && !("verified" in added) && !("trust" in added) && !("confirmedAt" in added) && /not yet confirmed/.test(added.role));
});

await t("the published files: every country file is listed in the index and small enough for the server", () => {
  const idx = JSON.parse(readFileSync(join(ROOT, "site/org/partners/index.json"), "utf8"));
  assert.ok(Object.keys(idx.countries).length > 100 && idx.countries.RS > 0);
  for (const cc of Object.keys(idx.countries)) {
    const raw = readFileSync(join(ROOT, `site/org/partners/${cc}.json`));
    assert.ok(raw.length < 5e6, cc + " under 5 MB");
  }
});

console.log(`\n${pass} passed`);
