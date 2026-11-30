// node test/rank.test.js
// The assistant's call ranking (src/core.js rank, src/concepts.js) on a small made-up index, so the checks do not
// depend on which calls are open today. Real-data retrieval quality: test/eval/retrieval-eval.mjs.
import assert from "node:assert/strict";
import { rank, analyze, buildMessages, cleanRequest, roleLine, detectCountry, prepare, conceptLevels } from "../src/core.js";
import { conceptVersion } from "../src/concepts.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const NOW = Date.parse("2026-11-30T09:00:00Z");
const COUNTRIES = ["DE", "FR", "RS", "UK"];
let n = 0;
// e: eligibility per country in COUNTRIES order (Y, P, N, C).
const call = (o) => ({ id: o.id || "TEST-" + ++n, t: o.t, p: o.p || "HORIZON", dl: ["2027-03-01"], ty: o.ty || "grant", st: "open", s: o.s || ["research"], a: o.a || ["organisation"], pt: o.pt || "consortium", e: o.e || "YYYN", r: [0, 0, 0, 0], rs: [""], k: o.k || [], x: o.x || "", u: "https://ec.europa.eu/x", ta: o.ta, sc: o.sc, ab: o.ab });
const mk = (calls) => ({ generated: "2026-11-30T08:00:00Z", countries: COUNTRIES, countryNames: { DE: ["Germany"], FR: ["France"], RS: ["Serbia", "Srbija"], UK: ["United Kingdom"] }, calls });
const ids = (hits) => hits.map((h) => h.c.id);

await t("a call described in other words is found: PhD training finds doctoral networks", () => {
  const ix = mk([
    call({ id: "DN", t: "Doctoral Networks 2027", ta: "TMA MSCA Doctoral Networks", s: ["research", "education"], x: "For supported doctoral candidates: new research and transferable skills, improved employability." }),
    ...Array.from({ length: 30 }, (_, i) => call({ t: `Industry partners training programme ${i}`, x: "Training for students and industry partners in other countries, cooperation with industry." })),
  ]);
  const hits = rank(ix, { query: "Our faculty wants to train PhD students together with industry partners in other countries.", country: "RS", now: NOW });
  assert.ok(ids(hits).slice(0, 3).includes("DN"), ids(hits).join(" "));
  assert.ok(hits.find((h) => h.c.id === "DN").why.concepts.includes("doctoral training"));
});

await t("singular and plural forms match although the index stems them differently", () => {
  const ix = mk([call({ id: "S", t: "Support for startups", s: ["startups"] }), call({ id: "O", t: "Other topic" })]);
  assert.deepEqual(ids(rank(ix, { query: "startup", country: "RS", now: NOW })), ["S"]);
});

await t("a call written for another world region drops below a general one; naming the region brings it back", () => {
  const ix = mk([
    call({ id: "AFR", t: "Renewable energy valleys in Africa", x: "Renewable energy, solar, energy access." }),
    call({ id: "GEN", t: "Renewable energy communities", x: "Solar energy, citizens." }),
  ]);
  assert.equal(ids(rank(ix, { query: "renewable energy solar association", country: "RS", now: NOW }))[0], "GEN");
  const h = rank(ix, { query: "renewable energy solar association", country: "RS", now: NOW }).find((x) => x.c.id === "AFR");
  assert.ok(!h || h.why.notes.some((x) => /africa/.test(x)));
  assert.equal(ids(rank(ix, { query: "renewable energy solar in Africa", country: "RS", now: NOW }))[0], "AFR");
});

await t("Western Balkans calls are no other region for a Serbian applicant", () => {
  const ix = mk([call({ id: "WB", t: "Capacity building in the field of youth in Western Balkans", s: ["youth"] }), call({ id: "SSA", t: "Capacity building in the field of youth in Sub-Saharan Africa", s: ["youth"] })]);
  const hits = rank(ix, { query: "youth organisation, youth exchanges", country: "RS", now: NOW });
  assert.equal(ids(hits)[0], "WB");
});

await t("kind of applicant: procurement and research actions move down for an NGO, not for a public body or a university", () => {
  const ix = mk([
    call({ id: "PCP", t: "Climate neutral cities energy", ta: "Pre-commercial Procurement" }),
    call({ id: "RIA", t: "Climate neutral cities energy research", ta: "Research and Innovation Actions" }),
    call({ id: "IA", t: "Climate neutral cities energy", ta: "Coordination and Support Actions" }),
  ]);
  assert.equal(ids(rank(ix, { query: "We are an association. Climate neutral cities and energy.", country: "RS", now: NOW }))[0], "IA");
  assert.equal(ids(rank(ix, { query: "We are a municipality. Climate neutral cities and energy.", country: "RS", now: NOW }))[0], "PCP");
  assert.notEqual(ids(rank(ix, { query: "We are a university. Climate neutral cities and energy research.", country: "RS", now: NOW }))[0], "PCP");
});

await t("the kind of applicant comes from the self-description, not from groups the text mentions", () => {
  assert.deepEqual(analyze("We are an association promoting solar energy. We advise municipalities.").types, ["ngo"]);
  assert.deepEqual(analyze("We are a startup. We run a pilot with hospitals and schools.").types, ["startup"]);
  assert.deepEqual(analyze("Mi smo opština u Srbiji.").types, ["public"]);
  assert.deepEqual(analyze("renewable energy please").types, []);
});

await t("near duplicates are spread out, the count follows the fit, never more than the limit", () => {
  const same = Array.from({ length: 12 }, (_, i) => call({ id: "CB" + i, p: "ERASMUS", ta: "Lump Sum Grants", t: `Capacity building in the field of youth ${["in Caribbean", "in Asia", "in Pacific"][i % 3]} ${i}`, s: ["youth"] }));
  const ix = mk([...same, call({ id: "YT", p: "ERASMUS", ta: "Lump Sum Grants", t: "European Youth Together", s: ["youth"], x: "Youth organisations, young people." }), call({ id: "FAR", t: "Unrelated quantum physics", x: "youth" })]);
  const hits = rank(ix, { query: "youth organisation young people", country: "RS", now: NOW, limit: 6 });
  assert.ok(hits.length <= 6);
  assert.equal(ids(hits)[0], "YT");
  const one = rank(mk([call({ id: "ONLY", t: "Youth exchanges" }), call({ id: "X", t: "Steel production" })]), { query: "youth exchanges", country: "RS", now: NOW });
  assert.deepEqual(ids(one), ["ONLY"], "no padding with calls that do not match");
});

await t("cancelled topics and calls not open to the country are never offered", () => {
  const ix = mk([call({ id: "HORIZON-X-CANCELLED", t: "Startup Europe - CANCELLED" }), call({ id: "UKONLY", t: "Startup Europe", e: "NNNY" }), call({ id: "OK", t: "Startup Europe" })]);
  assert.deepEqual(ids(rank(ix, { query: "startup europe", country: "RS", now: NOW })), ["OK"]);
});

await t("role lines: only what the data or the programme rules say", () => {
  const y = { status: "Y", reason: "" };
  assert.match(roleLine(call({ t: "x", ta: "Research and Innovation Actions" }), y), /may coordinate or join as a partner.*General Annex B/);
  assert.match(roleLine(call({ id: "HORIZON-MSCA-2027-DN-01-01", t: "x" }), y), /does not say who may coordinate/);
  assert.match(roleLine(call({ t: "x", ta: "Pre-commercial Procurement" }), y), /public buyers.*subcontractors/);
  assert.match(roleLine(call({ t: "x", ta: "Programme Cofund Actions" }), y), /fund research and innovation programmes/);
  assert.match(roleLine(call({ id: "CREA-MEDIA-2027-DEVSLATE", p: "CREA", t: "x" }), y), /companies only.*production companies/);
  assert.match(roleLine(call({ p: "ERASMUS", t: "x" }), y), /does not say who may coordinate/);
  assert.match(roleLine(call({ p: "HORIZON", t: "x" }), { status: "C", reason: "" }), /does not say who may coordinate/);
  assert.equal(roleLine(call({ t: "x" }), { status: "N", reason: "" }), null);
});

await t("prompt: the first calls with excerpt, the rest short; why and role lines; Serbian city gives the country", () => {
  const ix = mk(Array.from({ length: 12 }, (_, i) => call({ id: "E" + i, t: `Energy communities and solar ${i}`, x: "Citizen energy communities, solar for households, energy poverty. ".repeat(3) })));
  const b = buildMessages(ix, cleanRequest({ messages: [{ role: "user", content: "We are an association from Novi Sad. Solar energy communities and energy poverty." }] }), NOW);
  const sys = b.messages[0].content;
  assert.equal(b.country, "RS");
  assert.equal(b.hits.length, 10);
  assert.equal((sys.match(/^Excerpt: /gm) || []).length, 5);
  assert.equal((sys.match(/^Why retrieved: .*energy communities/gm) || []).length, 10);
  assert.equal((sys.match(/^Role: /gm) || []).length, 10);
  assert.match(sys, /the first 5 with an excerpt, the rest in short form/);
  prepare(ix);
  assert.equal(detectCountry(ix, "udruženje iz Niša"), "RS");
  assert.equal(detectCountry(ix, "a company in Lyon"), null);
  assert.equal(detectCountry(ix, "An agency from eastern Serbia looking for projects with Germany and France"), "RS", "the country named first, not a partner country");
  assert.equal(detectCountry(ix, "A German company looking for partners in Serbia"), "DE");
});

await t("calls of one programme are not pushed down below unrelated calls (no spreading across programmes)", () => {
  const ix = mk([
    ...["Small-scale partnerships", "Cooperation partnerships", "Not-for-profit European sport events"].map((t, i) => call({ id: "SPORT" + i, p: "ERASMUS", t, ta: "Lump Sum Grants", k: ["Grassroots sport", "Dual careers of athletes"], s: ["sport"], x: "Sport organisations and clubs." })),
    ...Array.from({ length: 4 }, (_, i) => call({ id: "SOC" + i, t: `Social inclusion and inequalities ${i}`, ta: "Research and Innovation Actions", x: "Social inclusion of vulnerable groups." })),
  ]);
  const top = ids(rank(ix, { query: "Sports club working with children. A social inclusion project through sport with clubs from the EU.", country: "RS", now: NOW })).slice(0, 4);
  assert.ok(["SPORT0", "SPORT1", "SPORT2"].every((x) => top.includes(x)), top.join(" "));
});

await t("calls tagged only for other kinds of applicant move down (SME vouchers for a research institute)", () => {
  const ix = mk([call({ id: "VOUCH", t: "AI vouchers", a: ["sme"], x: "Artificial intelligence vouchers." }), call({ id: "RIA", t: "Artificial intelligence research", ta: "Research and Innovation Actions" })]);
  const hits = rank(ix, { query: "We are a research institute working on artificial intelligence.", country: "RS", now: NOW });
  assert.equal(ids(hits)[0], "RIA");
  assert.ok(hits.find((h) => h.c.id === "VOUCH").why.notes.some((x) => /for sme only/.test(x)));
});

await t("Serbian 'prirodnog jezika' (natural language) is language technology, not nature", () => {
  const q = analyze("Naučni institut. Istražujemo veštačku inteligenciju i obradu prirodnog jezika.");
  assert.ok(q.concepts.some((k) => k.id === "language-tech"));
  assert.ok(!q.concepts.some((k) => k.id === "environment"));
  assert.ok(analyze("Udruženje za zaštitu prirode i životne sredine.").concepts.some((k) => k.id === "environment"));
});

await t("applicant tags guessed from the call text are uncertain: a note and a small weight, not the individual-only cut", () => {
  const ix = mk([
    call({ id: "GUESS", t: "Biodiversity research call", a: ["researcher"], ab: "k", x: "Consortia study biodiversity; researchers are welcome." }),
    call({ id: "STATED", t: "Biodiversity mobility grants", a: ["researcher", "individual"], ab: "s", x: "Grants for individual biodiversity professionals." }),
  ]);
  const hits = rank(ix, { query: "We are an environmental association working on biodiversity.", country: "RS", now: NOW });
  const g = hits.find((h) => h.c.id === "GUESS"), s = hits.find((h) => h.c.id === "STATED");
  assert.ok(g && g.why.notes.some((x) => /not stated in the data/.test(x)), JSON.stringify(g && g.why));
  assert.ok(!s || s.f < g.f, "a stated individuals-only call ranks below the guessed one");
});

await t("kind of applicant: a public utility company is public, not an SME; a large company is not an SME", () => {
  assert.deepEqual(analyze("Javno komunalno preduzeće za vodovod u jednoj opštini.").types, ["public"]);
  assert.ok(!analyze("We are a large IT services company in Novi Sad.").types.includes("sme"));
  assert.ok(analyze("We are a small IT company in Novi Sad.").types.includes("sme"));
});

await t("new concepts: patient organisations, market expansion, education technology", () => {
  const has = (q, id) => analyze(q).concepts.some((k) => k.id === id);
  assert.ok(has("Udruženje pacijenata obolelih od retkih bolesti.", "health-civil-society"));
  assert.ok(has("We want to scale to the EU market.", "market-expansion"));
  assert.ok(has("Edtech company with a platform that teaches programming.", "edtech"));
  assert.ok(!has("We run awareness campaigns for patients.", "env-education"), "awareness alone is not environmental education");
});

await t("concept matches stored by ingest/precompute.mjs give the same ranking; another version is ignored", () => {
  const calls = () => [call({ id: "A", t: "Wetland restoration and biodiversity", x: "Rivers and wetlands." }), call({ id: "B", t: "Citizen science for water quality", k: ["water pollution"], x: "Monitoring of rivers." }), call({ id: "C", t: "Digital skills", x: "Schools." })];
  const q = { query: "Environmental NGO protecting wetlands and rivers, citizen monitoring of pollution.", country: "RS", now: NOW };
  const plain = rank(mk(calls()), q).map((h) => h.c.id + h.f.toFixed(6));
  const pre = mk(calls()), work = prepare(mk(calls()));
  pre.calls.forEach((c, i) => { const cm = conceptLevels(work, i); if (cm.length) c.cm = cm; });
  pre.cmv = conceptVersion();
  assert.deepEqual(rank(pre, q).map((h) => h.c.id + h.f.toFixed(6)), plain);
  const stale = mk(calls()); stale.calls.forEach((c) => { c.cm = [0, 3]; }); stale.cmv = "old";
  assert.deepEqual(rank(stale, q).map((h) => h.c.id + h.f.toFixed(6)), plain, "stored matches of another concept version are not used");
});

await t("cybersecurity and health questions in English and Serbian name their concepts", () => {
  const has = (q, id) => analyze(q).concepts.some((k) => k.id === id);
  assert.ok(has("We want to join a European research consortium on cybersecurity and trustworthy AI.", "cybersecurity"));
  assert.ok(has("Radimo na sajber bezbednosti za mala preduzeća.", "cybersecurity"));
  assert.ok(has("Startap smo koji razvija aplikaciju za praćenje dijabetesa.", "health-innovation"));
  assert.ok(!has("We organise football tournaments for young people.", "cybersecurity"));
  // A cybersecurity call outranks AI calls that share only general words with the question.
  const ix = mk([
    call({ id: "CS", t: "Artificial Intelligence for Cybersecurity applications", k: ["Cybersecurity Domains"], x: "AI-driven solutions for real-time cyber threat detection." }),
    ...Array.from({ length: 8 }, (_, i) => call({ t: `Large-scale piloting of AI services ${i}`, x: "Large companies and research organisations pilot trustworthy AI services in Europe." })),
  ]);
  assert.equal(ids(rank(ix, { query: "We are a large IT services company and want to join a European research consortium on cybersecurity and trustworthy AI.", country: "RS", now: NOW }))[0], "CS");
});

console.log(`\n${pass} tests passed`);
