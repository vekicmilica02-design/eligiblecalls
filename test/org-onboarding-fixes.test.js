// node test/org-onboarding-fixes.test.js  (no network, no real AI: D1 emulated on node:sqlite, scripted models)
// Quick setup follow-up (16 December 2026): readings whose model answer is cut or malformed, the organisation's other
// names (another language, abbreviations) and Serbian grammatical cases in attribution.
// What must hold (Remediation 12 unchanged):
//   - an answer cut at the output limit or one JSON cannot read whole is never read in part: the next provider is asked
//     (Workers AI first once more with a larger limit); when none answers usably, the request fails and nothing is stored;
//   - other names count only when a member saved them (member_declared); one ordinary word is refused;
//   - an abbreviation counts for the organisation only where the text defines it right after the organisation's own name;
//   - a declined name is a possible match the member decides, never an automatic identity match;
//   - nothing is confirmed or elevated automatically; one confirmation changes one field.
// Synthetic organisations and data only.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { complete, readJsonAnswer, readingAnswerProblem } from "../src/org/ai.js";
import { CLIENT_VERSION } from "../src/org/policy.js";
import { attributeText, definedAbbreviations, quoteOwnership } from "../src/org/subject.js";
import { profileIdentity, resolveIdentity, declinedName } from "../src/org/identity.js";
import { FIELD, cleanValue, trustOfRecord, memberInput } from "../site/org/schema.js";
import { TEXT } from "../site/org/onboard.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

// ---------- 1. reading answers ----------
await t("readJsonAnswer: encoding repaired (line breaks in strings, stray backslashes, trailing commas); content never changed", () => {
  const a = readJsonAnswer('Here it is:\n```json\n{"fields": {"mission": {"value": "Pomoć\nugroženima", "evidence": "C:\\Users path", "confidence": "high"},}, "missing": ["oid",]}\n```');
  assert.equal(a.why, null);
  assert.equal(a.value.fields.mission.value, "Pomoć\nugroženima");
  assert.equal(a.value.fields.mission.evidence, "C:\\Users path");
  assert.deepEqual(a.value.missing, ["oid"]);
  assert.equal(readJsonAnswer('{"a": "x, }"}').value.a, "x, }", "a comma and bracket inside a string stay");
});
await t("readJsonAnswer: straight quotes inside a quote and a missing comma (real Workers AI faults) are repaired, characters kept", () => {
  const a = readJsonAnswer('{"fields": {"previousProjects": {"value": "Projekat "Jače veze, jača zajednica" povezuje", "evidence": "Projekat NSHC-a "Jače veze" se bavi", "confidence": "high"} "volunteers": {"value": 40, "evidence": "40 volontera"}}, "missing": ["oid" "pic"]}');
  assert.equal(a.why, null);
  assert.equal(a.value.fields.previousProjects.value, 'Projekat "Jače veze, jača zajednica" povezuje');
  assert.equal(a.value.fields.previousProjects.evidence, 'Projekat NSHC-a "Jače veze" se bavi');
  assert.equal(a.value.fields.volunteers.value, 40);
  assert.deepEqual(a.value.missing, ["oid", "pic"]);
  const b = readJsonAnswer('{"fields": {"yearEstablished": {"value": 1998. godine, "evidence": „osnovala 1998. godine“, "confidence": high}, "mission": {"value": \'Humano društvo\', "evidence": "Prvi deo." ... "Drugi deo."}}, "missing": [oid]}');
  assert.equal(b.why, null);
  assert.deepEqual(b.value.fields.yearEstablished, { value: "1998. godine", evidence: "osnovala 1998. godine", confidence: "high" }, "bare words and typographic quotes become strings");
  assert.equal(b.value.fields.mission.value, "Humano društvo");
  assert.equal(b.value.fields.mission.evidence, "Prvi deo. ... Drugi deo.", "quotes joined outside the string: one string");
  assert.deepEqual(b.value.missing, ["oid"]);
});
await t("readJsonAnswer: a cut, missing or wrong-shaped answer is refused with a reason and no answer text", () => {
  assert.equal(readJsonAnswer('{"fields": {"mission": {"value": "Pomoć ugrože').why, "incomplete");
  assert.equal(readJsonAnswer("No JSON here.").why, "no_object");
  const bad = readJsonAnswer('{"fields": {"geheim": {"value": "tajna" : "x"}}}');
  assert.match(bad.why, /^syntax/);
  assert.ok(!/geheim|tajna/.test(bad.why), "the reason carries no answer text: " + bad.why);
  assert.equal(readingAnswerProblem('{"name": {"value": "X"}}'), "no_fields", "another shape: its values would be dropped silently");
  assert.equal(readingAnswerProblem('{"fields": []}'), "fields_not_object");
  assert.equal(readingAnswerProblem("{}"), null, "an empty object: the source states nothing");
  assert.equal(readingAnswerProblem('{"fields": {}, "missing": ["name"]}'), null);
});

// ---------- 2. provider fallback ----------
const aiEnv = (answers, seen) => ({ DB: mockD1(), AI: { run: async (model, input) => { const k = seen.length; seen.push(input.max_tokens); const a = answers[Math.min(k, answers.length - 1)]; return sseStream([{ response: a.text }, { response: "", usage: { prompt_tokens: 900, completion_tokens: a.out } }]); } } });
const msgs = [{ role: "system", content: "Extract." }, { role: "user", content: "Source text." }];
const GOOD = JSON.stringify({ fields: { volunteers: { value: 12, evidence: "12 volontera", confidence: "high" } } });
await t("Workers AI answer cut at the limit: asked once more with the larger limit; the cut answer is never used", async () => {
  const seen = [];
  const env = aiEnv([{ text: GOOD.slice(0, 60), out: 1800 }, { text: GOOD, out: 300 }], seen);
  const r = await complete({ env, userId: "u1", messages: msgs, agent: "extract", maxOut: 1800, maxOutLong: 4000, whole: true, check: readingAnswerProblem, charge: false });
  assert.deepEqual(seen, [1800, 4000]);
  assert.equal(r.text, GOOD);
});
await t("an answer that parses but reached the output limit is refused as cut (whole)", async () => {
  const seen = [];
  const env = aiEnv([{ text: "{}", out: 1800 }, { text: GOOD, out: 200 }], seen);
  const r = await complete({ env, userId: "u1", messages: msgs, agent: "extract", maxOut: 1800, maxOutLong: 4000, whole: true, check: readingAnswerProblem, charge: false });
  assert.equal(r.text, GOOD); assert.equal(seen.length, 2);
});
await t("malformed Workers AI answers fall back to the next provider (Groq); unusable everywhere is ai_bad_answer", async () => {
  const seen = [], groqSeen = [];
  const env = { ...aiEnv([{ text: '{"fields": {"a": 1 "b"', out: 300 }], seen), GROQ_API_KEY: "test", GROQ_MODELS: "test-model:100000:30000" };
  const fetchImpl = async (u, init) => { groqSeen.push(JSON.parse(init.body).max_tokens); return new Response(sseStream([{ choices: [{ delta: { content: GOOD } }] }, { choices: [{ delta: {}, finish_reason: "stop" }], x_groq: { usage: { prompt_tokens: 900, completion_tokens: 200 } } }]), { headers: { "content-type": "text/event-stream" } }); };
  const r = await complete({ env, userId: "u1", messages: msgs, agent: "extract", maxOut: 1800, maxOutLong: 4000, whole: true, check: readingAnswerProblem, charge: false, fetchImpl });
  assert.equal(r.provider, "groq"); assert.equal(r.text, GOOD);
  assert.deepEqual(seen, [1800, 4000], "Workers AI once more with the larger limit first");
  assert.deepEqual(groqSeen, [1800], "the hosted provider keeps the normal limit (its per-minute limits)");
  const env2 = aiEnv([{ text: "Sorry, I cannot.", out: 20 }], []);
  await assert.rejects(complete({ env: env2, userId: "u1", messages: msgs, agent: "extract", maxOut: 1800, maxOutLong: 4000, whole: true, check: readingAnswerProblem, charge: false }), (e) => e.status === 502 && e.message === "ai_bad_answer");
});

// ---------- 3. other names ----------
await t("Other names: semicolon list; two name words or a 3-8 letter abbreviation; one ordinary word refused; at most 4", () => {
  const f = FIELD.otherNames;
  assert.equal(f.noExtract, true, "never read from a source by the model");
  assert.deepEqual(cleanValue(f, "Novi Sad Humanitarian Centre;NSHC\nNSHC", {}), { ok: true, value: "Novi Sad Humanitarian Centre; NSHC" });
  assert.equal(cleanValue(f, "BOŠ", {}).ok, true);
  for (const bad of ["Centar", "Udruženje", "NS", "A; B; C; D; E F", "x".repeat(130) + " y"]) assert.equal(cleanValue(f, bad, {}).ok, false, bad);
});
await t("profileIdentity: other names count only when admitted, never as a legal name; a generic core is dropped", () => {
  const meta = (trust) => ({ source: "manual", trust, status: "user_confirmed", verified: true, at: "2026-12-16T00:00:00Z" });
  const p = { name: "Novi Sad Humanitarian Centre", otherNames: "Novosadski humanitarni centar; NSHC; Udruženje Centar", _meta: { name: meta("member_declared"), otherNames: meta("member_declared") } };
  const id = profileIdentity(p);
  assert.deepEqual(id.names, ["Novi Sad Humanitarian Centre", "Novosadski humanitarni centar", "NSHC"]);
  assert.deepEqual(id.strongNames, []);
  assert.deepEqual(profileIdentity({ ...p, _meta: { name: meta("member_declared") } }).names, ["Novi Sad Humanitarian Centre"], "an unrecorded value adds no name");
  assert.deepEqual(profileIdentity({ ...p, _meta: { name: meta("member_declared"), otherNames: { source: "web", trust: "legacy_unverified" } } }).names, ["Novi Sad Humanitarian Centre"], "a legacy value adds no name");
});
await t("identity: a name the member added agrees with the source; a declined name is only a possible match, never a match", () => {
  const pid = { names: ["Novi Sad Humanitarian Centre"], strongNames: [], country: "RS" };
  const src = { legalName: "Novosadski humanitarni centar", country: "RS", block: true };
  assert.ok(resolveIdentity(pid, src).reasons.some((r) => r.code === "name_differs"));
  const with2 = resolveIdentity({ ...pid, names: [...pid.names, "Novosadski humanitarni centar"] }, src);
  assert.ok(!with2.reasons.some((r) => r.code === "name_differs"));
  assert.ok(with2.agree.includes("name"));
  assert.ok(declinedName("Novosadski humanitarni centar", "Novosadskog humanitarnog centra"));
  assert.ok(!declinedName("Zeleni Most", "Plavi Most"));
  const dec = resolveIdentity({ names: ["Novosadski humanitarni centar"], strongNames: [], country: "RS", registeredOffice: "Novi Sad" }, { legalName: "Novosadskog humanitarnog centra", country: "RS", registeredOffice: "Novi Sad", block: true });
  assert.ok(dec.reasons.some((r) => r.code === "name_similar_only"), JSON.stringify(dec.reasons));
  assert.notEqual(dec.status, "match");
});

// ---------- 4. attribution ----------
const st = (text, names) => { const a = attributeText(text, names); return a.sentences.map((s) => s.status); };
await t("an abbreviation defined right after the organisation's own name names it in that text", () => {
  assert.deepEqual(st("Novosadski humanitarni centar (NSHC) je neprofitna organizacija. NSHC pruža usluge psiho-socijalne podrške.", ["Novosadski humanitarni centar"]), ["subject", "subject"]);
  assert.deepEqual(st("Beogradska otvorena škola (BOŠ) je osnovana 1993. BOŠ razvija i umrežava pokretače promena.", ["Beogradska otvorena škola"]), ["subject", "subject"]);
});
await t("no abbreviation for another organisation, and none whose letters are not the name's", () => {
  assert.deepEqual(st("Crveni krst Novog Sada (CKNS) sarađuje sa nama. CKNS ima 40 volontera.", ["Novosadski humanitarni centar"]).slice(1), ["other"]);
  assert.deepEqual(st("Novosadski humanitarni centar (UNDP) je partner. UNDP finansira projekat.", ["Novosadski humanitarni centar"]).slice(1), ["other"]);
  assert.deepEqual(st("NSHC pruža usluge.", ["Novosadski humanitarni centar"]), ["other"], "an abbreviation the text does not define stays another organisation's");
});
await t("Serbian cases: the name declined after the sentence's first word is unclear (member decides), never another organisation's, never the organisation's own", () => {
  assert.deepEqual(st("Misija Novosadskog humanitarnog centra je humano društvo.", ["Novosadski humanitarni centar"]), ["ambiguous"]);
  assert.deepEqual(st("Prijatelji Novosadskog humanitarnog centra imaju 10 članova.", ["Novosadski humanitarni centar"]), ["ambiguous"], "possibly another group: not the organisation's own");
  assert.deepEqual(st("Misija Plavog Talasa je pomoć ugroženima.", ["Novosadski humanitarni centar"]), ["other"], "another organisation's name is unchanged");
  assert.deepEqual(st("Novosadski humanitarni centar ima 5 zaposlenih. U radu Novosadskog humanitarnog centra učestvuje 20 volontera.", ["Novosadski humanitarni centar"]), ["subject", "subject"]);
});

await t("abbreviations a page defines are recorded for the member; on another page they count only after a member saved them", () => {
  assert.deepEqual(definedAbbreviations("Novosadski humanitarni centar (NSHC) je organizacija. NSHC radi.", ["Novosadski humanitarni centar"]), ["NSHC"]);
  assert.deepEqual(definedAbbreviations("Crveni krst (CKNS) radi.", ["Novosadski humanitarni centar"]), []);
  const missionPage = "Misija Novosadskog humanitarnog centra – NSHC\nNSHC doprinosi stvaranju humanog društva kroz podršku ugroženima.";
  assert.deepEqual(st(missionPage, ["Novosadski humanitarni centar"]), ["ambiguous", "other"], "undefined on this page: another organisation's");
  assert.notEqual(st(missionPage, ["Novosadski humanitarni centar", "NSHC"])[1], "other", "after the member saved NSHC");
});

await t("a heading or breadcrumb with the declined name: the quote is unclear (member decides), never another organisation's", () => {
  const names = ["Novosadski humanitarni centar", "NSHC"];
  const page = "Misija Novosadskog humanitarnog centra – NSHC\nHome / O nama / Misija Novosadskog humanitarnog centra\nMisija Novosadskog humanitarnog centra\nDoprinos stvaranju humanog društva kroz stručan rad.";
  const a = attributeText(page, names);
  assert.notEqual(quoteOwnership(a.toks, a.sentences, "Misija Novosadskog humanitarnog centra", a.mentions), "other");
  const b = attributeText("Partner Plavi Talas i NSHC rade zajedno. Plavi Talas ima 77 volontera.", names);
  assert.equal(quoteOwnership(b.toks, b.sentences, "Plavi Talas ima 77 volontera", b.mentions), "other", "another organisation's quote is unchanged");
});

await t("the real NSHC mission page (breadcrumb, heading with its author and date): the heading is unclear, the mission sentence the organisation's", () => {
  const names = ["Novosadski humanitarni centar", "NSHC"];
  const page = "O NAMA MISIJA OBLASTI RADA KONTAKT\nHome / O nama / Misija Novosadskog humanitarnog centra\nMisija Novosadskog humanitarnog centra Igor 2020-11-07T22:15:09+01:00\nNovosadski humanitarni centar stručnim radom i organizovanim delovanjem doprinosi izgradnji humanog građanskog društva, kroz pružanje pomoći i podrške socijalno ugroženim grupama.\nNSHC okuplja posvećene ljude.";
  const a = attributeText(page, names);
  assert.equal(quoteOwnership(a.toks, a.sentences, "Misija Novosadskog humanitarnog centra", a.mentions), "ambiguous");
  assert.equal(quoteOwnership(a.toks, a.sentences, "Novosadski humanitarni centar stručnim radom i organizovanim delovanjem doprinosi izgradnji humanog građanskog društva", a.mentions), "subject");
});
await t("civil society is no company; the declined name followed by another capitalised word stays unclear, never the organisation's", () => {
  const n = ["Novosadski humanitarni centar"];
  assert.deepEqual(st("Novosadski humanitarni centar doprinosi razvoju civilnog društva.", n), ["subject"]);
  assert.deepEqual(st("Novosadski humanitarni centar doprinosi izgradnji humanog društva.", n), ["mixed"], "any other adjective: still another party possible");
  assert.deepEqual(st("Novosadski humanitarni centar sarađuje sa jednim društvom.", n), ["mixed"]);
  assert.deepEqual(st("Prijatelji Novosadskog humanitarnog centra Novi Sad imaju 50 volontera.", n), ["ambiguous"], "possibly another group: the member decides, never automatic");
  assert.deepEqual(st("Plavi Talas ima 77 volontera.", n), ["other"]);
});

await t("website reading: a quote is never found in a page marker's address, and PAGE is no organisation", async () => {
  const { factOwnership, pageMarkersBlank } = await import("../src/org/extract.js");
  const text = "### PAGE https://nshc.org.rs/\nNovosadski humanitarni centar pomaže.\n\n### PAGE https://nshc.org.rs/o-nama/misija-novosadskog-humanitarnog-centra/\nMisija Novosadskog humanitarnog centra – NSHC\nNovosadski humanitarni centar doprinosi razvoju civilnog društva.";
  assert.equal(pageMarkersBlank(text).length, text.length, "positions kept");
  assert.ok(!/PAGE|misija-novosadskog/.test(pageMarkersBlank(text)));
  const f = { mission: { evidence: "Misija Novosadskog humanitarnog centra" }, description: { evidence: "Novosadski humanitarni centar doprinosi razvoju civilnog društva" }, website: { evidence: "https://nshc.org.rs/" } };
  factOwnership(f, pageMarkersBlank(text), ["Novosadski humanitarni centar", "NSHC"]);
  assert.equal(f.mission.own, "ambiguous", "the title line names the organisation in a case: the member decides");
  assert.equal(f.description.own, "subject");
  assert.notEqual(f.website.own, "other");
  const g = { mission: { evidence: "Misija Novosadskog humanitarnog centra" } };
  factOwnership(g, text, ["Novosadski humanitarni centar", "NSHC"]);
  assert.equal(g.mission.own, "other", "without blanking the marker the quote lands in the address (the fault this fixes)");
});

// ---------- 5. through the API: other names, readings, confirmation ----------
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-16T09:00:00Z");
let answers = [], aiSeen = [];
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "20", MAX_ORGS_PER_USER: "500",
  AI: { run: async (model, input) => { const a = answers[Math.min(aiSeen.length, answers.length - 1)]; aiSeen.push(input.max_tokens); return sseStream([{ response: typeof a.text === "function" ? a.text() : a.text }, { response: "", usage: { prompt_tokens: 900, completion_tokens: a.out } }]); } },
};
const db = env.DB._db;
const web = {};
const fetchImpl = async (u) => {
  const url = new URL(String(u));
  if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  if (web[String(u)] !== undefined) return new Response(web[String(u)], { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.92", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
  if (cookie) h.cookie = cookie;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, now: NOW, fetchImpl });
  const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; }
  return { status: r.status, j };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const r = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env, now: NOW, fetchImpl });
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await signIn("fix-owner@example.org");
const stranger = await signIn("fix-stranger@example.org");
const SR = "Novosadski humanitarni centar";
const PAGE = `${SR} (NSHC) je neprofitna i dobrotvorna organizacija iz Novog Sada. NSHC pruža usluge psiho-socijalne podrške ugroženim grupama. Misija Novosadskog humanitarnog centra je humano društvo.`;
const q = (value, evidence) => ({ value, evidence, confidence: "high" });
const webAnswer = JSON.stringify({ identity: { legalName: { value: SR, evidence: `${SR} (NSHC) je neprofitna` } }, fields: {
  description: q("Neprofitna i dobrotvorna organizacija iz Novog Sada.", `${SR} (NSHC) je neprofitna i dobrotvorna organizacija iz Novog Sada.`),
  targetGroups: q(["fewer-opportunities"], "NSHC pruža usluge psiho-socijalne podrške ugroženim grupama."),
  mission: q("Humano društvo.", "Misija Novosadskog humanitarnog centra je humano društvo.") } });
let n = 0;
async function newOrg(name) {
  n++;
  const org = (await call("POST", "/api/orgs", { cookie: owner, body: { name } })).j.id;
  const v = (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j.version;
  const url = `https://nshc-fix${n}.example.org`;
  assert.equal((await call("PUT", `/api/orgs/${org}/profile`, { cookie: owner, body: { profile: { orgType: "ngo", country: "RS", website: url }, baseVersion: v } })).status, 200);
  web[url + "/"] = `<html><head><title>Novosadski humanitarni centar &ndash; NSHC</title></head><body><p>${PAGE}</p></body></html>`;
  return { org, url };
}
const claims = async (org, run) => (await call("GET", `/api/orgs/${org}/claims`, { cookie: owner })).j.claims.filter((c) => c.originId === run);
const profileOf = async (org) => (await call("GET", `/api/orgs/${org}`, { cookie: owner })).j;

await t("English profile name, Serbian website: values are rejected until the member adds the Serbian name; then confirmable one at a time", async () => {
  const s = await newOrg("Novi Sad Humanitarian Centre");
  answers = [{ text: webAnswer, out: 400 }]; aiSeen = [];
  let r = await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: s.url } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal((await call("GET", `/api/orgs/${s.org}/extractions`, { cookie: owner })).j.extractions[0].sourceName, "Novosadski humanitarni centar – NSHC", "the title's entities decoded");
  assert.deepEqual((await call("GET", `/api/orgs/${s.org}/extractions`, { cookie: owner })).j.extractions[0].identity.abbreviations, [], "no abbreviation recorded under the English name alone");
  let c = await claims(s.org, r.j.id);
  // under the English name alone the abbreviation is undefined: its sentence is another organisation's
  assert.equal(c.find((x) => x.field === "targetGroups").state, "rejected", JSON.stringify(c.map((x) => [x.field, x.state, x.reason])));
  assert.equal(c.find((x) => x.field === "mission").state, "rejected");
  // the member adds the Serbian name (and an ordinary word is refused)
  let p = await profileOf(s.org);
  const bad = await call("PUT", `/api/orgs/${s.org}/profile`, { cookie: owner, body: { profile: { otherNames: "Centar" }, baseVersion: p.version } });
  assert.equal(bad.status, 400); assert.equal(bad.j.fields.otherNames, "names");
  const ok = await call("PUT", `/api/orgs/${s.org}/profile`, { cookie: owner, body: { profile: { otherNames: SR }, baseVersion: p.version } });
  assert.equal(ok.status, 200, JSON.stringify(ok.j));
  p = await profileOf(s.org);
  assert.equal(trustOfRecord(p.profile._meta.otherNames), "member_declared");
  assert.equal(p.profile.description, undefined, "adding a name applies no value");
  // the earlier reading was attributed under the earlier names: stale; read again (the stored answer: no model call)
  c = await claims(s.org, r.j.id);
  assert.ok(c.filter((x) => x.state !== "rejected").every((x) => x.reason === "names_changed"), JSON.stringify(c.map((x) => [x.field, x.state, x.reason])));
  aiSeen = [];
  r = await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: s.url } });
  assert.equal(r.status, 200); assert.equal(r.j.cached, true); assert.equal(aiSeen.length, 0);
  const ex = (await call("GET", `/api/orgs/${s.org}/extractions`, { cookie: owner })).j.extractions.find((x) => x.id === r.j.id);
  assert.deepEqual(ex.identity.abbreviations, ["NSHC"], "the abbreviation the page defines is offered");
  assert.equal((await profileOf(s.org)).profile.otherNames, SR, "offered only: not added by the reading");
  c = await claims(s.org, r.j.id);
  const by = Object.fromEntries(c.map((x) => [x.field, x]));
  assert.equal(by.description.state, "decision_required", JSON.stringify(by.description));
  assert.equal(by.targetGroups.state, "decision_required", "the sentence opened by the defined abbreviation is the organisation's");
  assert.equal(by.mission.state, "decision_required", "the declined name after the opening word: unclear, the member decides");
  // the member decides the source is the organisation's own; still nothing applied
  assert.equal((await call("POST", `/api/orgs/${s.org}/extractions/${r.j.id}/identity`, { cookie: owner, body: { decision: "same" } })).status, 200);
  c = await claims(s.org, r.j.id);
  const td = c.find((x) => x.field === "targetGroups"), ms = c.find((x) => x.field === "mission");
  assert.equal(td.state, "pending"); assert.equal(ms.state, "pending", JSON.stringify(ms));
  p = await profileOf(s.org);
  assert.equal(p.profile.targetGroups, undefined); assert.equal(p.profile.mission, undefined);
  const conf = await call("POST", `/api/orgs/${s.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: r.j.id, field: "targetGroups", valueHash: td.hash, baseVersion: p.version } });
  assert.equal(conf.status, 200, JSON.stringify(conf.j));
  p = await profileOf(s.org);
  assert.deepEqual(p.profile.targetGroups, ["fewer-opportunities"]);
  assert.equal(trustOfRecord(p.profile._meta.targetGroups), "member_confirmed");
  assert.equal(p.profile.mission, undefined, "the other value still waits");
  // another user still reaches nothing of this organisation
  assert.equal((await call("GET", `/api/orgs/${s.org}/claims`, { cookie: stranger })).status, 404);
  assert.equal((await call("PUT", `/api/orgs/${s.org}/profile`, { cookie: stranger, body: { profile: { otherNames: "Plavi Talas Novi Sad" }, baseVersion: p.version } })).status, 404);
});

await t("document part: a cut answer is asked again with the larger limit and stored; unusable answers store nothing and give the allowance back", async () => {
  const s = await newOrg(SR);
  const text = `Statut. ${PAGE} NSHC ima 20 zaposlenih i 40 volontera. `.repeat(3);
  const docAnswer = JSON.stringify({ fields: { volunteers: q(40, "NSHC ima 20 zaposlenih i 40 volontera") } });
  answers = [{ text: docAnswer.slice(0, 50), out: 1800 }, { text: docAnswer, out: 300 }]; aiSeen = [];
  let r = await call("POST", `/api/orgs/${s.org}/extract`, { cookie: owner, body: { sourceName: "statut.pdf", text, part: 1, parts: 1, sourceHash: "fixhash01" } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.deepEqual(aiSeen, [1800, 4000]);
  assert.equal(r.j.fields.volunteers.value, 40);
  const runs0 = db.prepare("SELECT COUNT(*) AS c FROM extractions WHERE org_id = ?").get(s.org).c;
  const used0 = db.prepare("SELECT COALESCE(SUM(count), 0) AS c FROM visitor_usage WHERE vhash = ?").get("onboard:org:" + s.org).c;
  answers = [{ text: "The document describes the association.", out: 30 }]; aiSeen = [];
  r = await call("POST", `/api/orgs/${s.org}/extract`, { cookie: owner, body: { sourceName: "izvestaj.pdf", text: text + " Izveštaj.", part: 1, parts: 1, sourceHash: "fixhash02" } });
  assert.equal(r.status, 502); assert.equal(r.j.error, "ai_bad_answer");
  assert.deepEqual(aiSeen, [1800, 4000], "asked once more with the larger limit, then refused");
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM extractions WHERE org_id = ?").get(s.org).c, runs0, "nothing stored");
  assert.equal(db.prepare("SELECT COALESCE(SUM(count), 0) AS c FROM visitor_usage WHERE vhash = ?").get("onboard:org:" + s.org).c, used0, "the onboarding allowance is given back");
  // the same document can be read again at once (retry)
  answers = [{ text: docAnswer, out: 300 }]; aiSeen = [];
  r = await call("POST", `/api/orgs/${s.org}/extract`, { cookie: owner, body: { sourceName: "izvestaj.pdf", text: text + " Izveštaj.", part: 1, parts: 1, sourceHash: "fixhash02" } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
});

await t("texts: every new quick-setup string exists in English and Serbian", () => {
  for (const k of ["docDone", "docFailed", "docRetry", "readDocAgain", "addName", "addAbbr", "addNameNote", "nameAdded", "nameAddedDoc", "leftOutHint"]) {
    assert.ok(TEXT.en[k] && TEXT.sr[k], k);
  }
  void memberInput;
});

console.log(`\n${pass} onboarding follow-up tests passed`);
