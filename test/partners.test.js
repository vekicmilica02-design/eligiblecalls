// Partner suggestions from public EU project data: the CORDIS ingest (ingest/partners.py), the ranking and the
// endpoint (src/org/partners.js). No AI; read only.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { rankPartners, termsOf, suggestPartners, _resetPartners, partnerCacheState } from "../src/org/partners.js";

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

await t("the published files: every country file is listed in the index and small enough for the server", () => {
  const idx = JSON.parse(readFileSync(join(ROOT, "site/org/partners/index.json"), "utf8"));
  assert.ok(Object.keys(idx.countries).length > 100 && idx.countries.RS > 0);
  for (const cc of Object.keys(idx.countries)) {
    const raw = readFileSync(join(ROOT, `site/org/partners/${cc}.json`));
    assert.ok(raw.length < 5e6, cc + " under 5 MB");
  }
});

console.log(`\n${pass} passed`);
