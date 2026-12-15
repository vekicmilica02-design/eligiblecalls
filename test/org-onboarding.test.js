// node test/org-onboarding.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model)
// Quick setup (onboarding, December 2026): the wider website reading, documents linked on the organisation's own website,
// the onboarding AI allowance, and the review list of site/org/onboard.js on real claims.
// What must hold (Remediation 12 unchanged):
//   - a reading proposes claims only; no value, record or trust changes until a member confirms ONE claim;
//   - a confirmation writes member_confirmed for that one field, with its source; typed values are member_declared;
//   - another organisation's reading or document is never reachable; a viewer cannot read sources;
//   - the onboarding allowance decides who pays for a model call, nothing else.
// Synthetic organisations and data only.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION } from "../src/org/policy.js";
import { identityLinks, documentLinks, aboutLinks } from "../src/org/extract.js";
import { MAX_DOC_BYTES } from "../src/org/onboard.js";
import { FIELDS, trustOfRecord } from "../site/org/schema.js";
import { reviewModel, sourcesToDecide, interviewPlan, websiteFromEmail, ot, TEXT, sameValue, MATCH_FIELDS } from "../site/org/onboard.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-15T09:00:00Z");
let script = () => "{}";
let aiCalls = 0, aiFail = false;
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "20", MAX_ORGS_PER_USER: "500",
  AI: { run: async (model, input) => { aiCalls++; if (aiFail) throw new Error("provider down"); return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const db = env.DB._db;
// The network as the server sees it: web pages and files registered here; everything else is not found.
const web = {}, files = {}, robots = {};
const fetchImpl = async (u, o = {}) => {
  const s = String(u), url = new URL(s);
  if (url.pathname === "/robots.txt") return new Response(robots[url.host] || "User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  if (files[s]) { const f = files[s]; if (f.redirect) return new Response("", { status: 302, headers: { location: f.redirect } }); return new Response(f.body, { headers: { "content-type": f.type, ...(f.len ? { "content-length": String(f.len) } : {}) } }); }
  if (web[s] !== undefined) return new Response(web[s], { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response("nf", { status: 404, headers: { "content-type": "text/html" } });
};
async function call(method, path, { body, cookie, client = true, raw = false } = {}) {
  NOW += 1000;
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.91", "x-requested-with": "eligiblecalls", ...(client ? { "x-ec-client": CLIENT_VERSION } : {}) };
  if (cookie) h.cookie = cookie;
  const r = await handleApi({ request: new Request(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, now: NOW, fetchImpl });
  if (raw) return r;
  const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; }
  return { status: r.status, j };
}
async function signIn(email) {
  const a = await call("POST", "/api/auth/request", { body: { email, accept: true } });
  const r = await handleApi({ request: new Request(BASE + "/api/auth/verify", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ token: a.j.devLink.split("#signin=")[1] }) }), env, now: NOW, fetchImpl });
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await signIn("onb-owner@example.org");
const other = await signIn("onb-other@example.org");
const viewer = await signIn("onb-viewer@example.org");
const q = (value, evidence, confidence = "high") => ({ value, evidence, confidence });
const NAME = "Udruženje Zeleni Most";
const ID_TEXT = `${NAME}, matični broj 28123456, Kraljevo, Republika Srbija.`;
const IDB = { legalName: { value: NAME, evidence: `${NAME}, matični broj 28123456` }, registrationNumber: { value: "28123456", evidence: `${NAME}, matični broj 28123456` }, country: { value: "RS", evidence: "Republika Srbija" } };
const S_VOL = `${NAME} ima 25 volontera i vodi radionice u školama.`;
const S_YEAR = `${NAME} je osnovano 2011. godine u Kraljevu.`;
const S_VOL_DOC = `${NAME} ima 30 volontera prema izveštaju za 2025. godinu.`;
let n = 0;
// A new organisation with its identity typed by the member (quick setup step 0)
async function newOrg(cookie = owner, typed = {}) {
  n++;
  const org = (await call("POST", "/api/orgs", { cookie, body: { name: NAME } })).j.id;
  const v = (await call("GET", `/api/orgs/${org}`, { cookie })).j.version;
  const host = `zelenimost-onb${n}.example.org`, url = `https://${host}`;
  const r = await call("PUT", `/api/orgs/${org}/profile`, { cookie, body: { profile: { orgType: "ngo", country: "RS", website: url, legalName: NAME, registrationNumber: "28123456", city: "Kraljevo", ...typed }, baseVersion: v } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return { org, host, url };
}
function site(url, extraLinks = "") {
  web[url + "/"] = `<html><head><title>${NAME}</title></head><body><h1>${NAME}</h1><p>${S_VOL}</p><a href="/o-nama">O nama</a> <a href="/kontakt">Kontakt</a> <a href="/privatnost">Politika privatnosti</a>
    <a href="/dokumenta/statut.pdf">Statut udruženja</a> <a href="https://other.example.net/report.pdf">Tuđi izveštaj</a> <a href="/slika.jpg">Slika</a>${extraLinks}</body></html>`;
  web[url + "/o-nama"] = `<html><body><p>${S_YEAR}</p><a href="/dokumenta/izvestaj-2025.pdf">Godišnji izveštaj 2025</a></body></html>`;
  web[url + "/kontakt"] = `<html><body><p>${ID_TEXT}</p></body></html>`;
  web[url + "/privatnost"] = `<html><body><p>Google Ireland Limited, registration number 368047.</p></body></html>`;
}
const webAnswer = () => JSON.stringify({ identity: IDB, fields: { volunteers: q(25, `${NAME} ima 25 volontera`), yearEstablished: q(2011, `${NAME} je osnovano 2011. godine`) } });
async function readSite(s, cookie = owner) {
  site(s.url);
  script = webAnswer;
  const r = await call("POST", `/api/orgs/${s.org}/research`, { cookie, body: { url: s.url } });
  return r;
}
const profileOf = async (org, cookie = owner) => (await call("GET", `/api/orgs/${org}`, { cookie })).j;
const metaJSON = (p) => JSON.stringify(Object.fromEntries(Object.entries(p._meta || {}).sort()));
const userCount = (email) => { const u = db.prepare("SELECT id FROM users WHERE email = ?").get(email); const r = u && db.prepare("SELECT SUM(count) AS c FROM ai_usage WHERE user_id = ?").get(u.id); return r && r.c ? r.c : 0; };
const orgCount = (org) => { const r = db.prepare("SELECT SUM(count) AS c FROM visitor_usage WHERE vhash = ?").get("onboard:org:" + org); return r && r.c ? r.c : 0; };

await t("website reading: the imprint/contact page is read, privacy pages and other hosts are not; linked documents are listed", async () => {
  const base = new URL("https://a.example.org/");
  const html = '<a href="/o-nama">O nama</a><a href="/kontakt">Kontakt</a><a href="/impressum">Impressum</a><a href="/privacy">Privacy</a><a href="https://b.example.org/contact">x</a><a href="/files/statut.pdf">Statut</a><a href="/files/plan.docx">Plan</a><a href="/files/a.zip">zip</a><a href="https://b.example.org/x.pdf">x</a>';
  assert.deepEqual(identityLinks(html, base, aboutLinks(html, base)), ["https://a.example.org/kontakt", "https://a.example.org/impressum"]);
  assert.deepEqual(documentLinks(html, base).map((d) => [d.u, d.t]), [["https://a.example.org/files/statut.pdf", "Statut"], ["https://a.example.org/files/plan.docx", "Plan"]]);
  const s = await newOrg();
  const r = await readSite(s);
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.ok(r.j.pages.some((p) => p.endsWith("/kontakt")), "the contact page is read");
  assert.ok(!r.j.pages.some((p) => p.endsWith("/privatnost")), "the privacy page is not read");
  assert.deepEqual(r.j.documents.map((d) => d.u).sort(), [`${s.url}/dokumenta/izvestaj-2025.pdf`, `${s.url}/dokumenta/statut.pdf`], "own-host PDFs from the home and About pages");
  const stored = db.prepare("SELECT json_extract(fields, '$._docs') AS d FROM extractions WHERE id = ?").get(r.j.id);
  assert.equal(JSON.parse(stored.d).length, 2);
});

await t("no trust elevation: a reading and a source decision change no profile value or record; one confirmation changes one field", async () => {
  const s = await newOrg();
  const before = await profileOf(s.org);
  const r = await readSite(s);
  assert.equal(r.status, 200);
  let p = await profileOf(s.org);
  assert.equal(p.profile.volunteers, undefined, "nothing applied by the reading");
  assert.equal(metaJSON(p.profile), metaJSON(before.profile), "no record changed by the reading");
  let v = (await call("GET", `/api/orgs/${s.org}/claims`, { cookie: owner })).j;
  const mine = v.claims.filter((c) => c.originId === r.j.id);
  assert.ok(mine.length >= 2 && mine.every((c) => c.state === "decision_required"), JSON.stringify(mine.map((c) => [c.field, c.state, c.reason])));
  // the member decides the source is the organisation's own: still nothing applied
  const d = await call("POST", `/api/orgs/${s.org}/extractions/${r.j.id}/identity`, { cookie: owner, body: { decision: "same" } });
  assert.equal(d.status, 200, JSON.stringify(d.j));
  p = await profileOf(s.org);
  assert.equal(p.profile.volunteers, undefined);
  assert.equal(p.profile.yearEstablished, undefined);
  v = (await call("GET", `/api/orgs/${s.org}/claims`, { cookie: owner })).j;
  const vol = v.claims.find((c) => c.originId === r.j.id && c.field === "volunteers");
  assert.equal(vol.state, "pending", JSON.stringify(vol));
  // a request naming several fields is refused (one claim per request)
  assert.equal((await call("POST", `/api/orgs/${s.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: r.j.id, field: ["volunteers", "yearEstablished"], valueHash: vol.hash, baseVersion: p.version } })).status, 400);
  assert.equal((await call("POST", `/api/orgs/${s.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: r.j.id, field: "volunteers", valueHash: vol.hash, baseVersion: p.version, trust: "registry_verified" } })).status, 400, "no trust in the request");
  const c = await call("POST", `/api/orgs/${s.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: r.j.id, field: "volunteers", valueHash: vol.hash, baseVersion: p.version } });
  assert.equal(c.status, 200, JSON.stringify(c.j));
  p = await profileOf(s.org);
  assert.equal(p.profile.volunteers, 25);
  assert.equal(trustOfRecord(p.profile._meta.volunteers), "member_confirmed");
  assert.equal(p.profile._meta.volunteers.source, "web", "the source is kept with the value");
  assert.equal(p.profile.yearEstablished, undefined, "the other value still waits");
  assert.equal(trustOfRecord(p.profile._meta.orgType), "member_declared", "typed identity values are the member's own");
});

await t("onboarding allowance: a new organisation's readings use it instead of the member's actions; then the member's actions; never after the window", async () => {
  env.ORG_ONBOARD_PER_DAY = "2";
  const s = await newOrg();
  const u0 = userCount("onb-owner@example.org");
  site(s.url); script = webAnswer;
  for (let i = 0; i < 2; i++) assert.equal((await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: s.url, fresh: true } })).j.onboarding, true);
  assert.equal(userCount("onb-owner@example.org"), u0, "the member's daily actions are untouched");
  assert.equal(orgCount(s.org), 2);
  const third = await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: s.url, fresh: true } });
  assert.equal(third.j.onboarding, false);
  assert.equal(userCount("onb-owner@example.org"), u0 + 1, "after the allowance: one of the member's actions");
  const st = (await profileOf(s.org)).onboarding;
  assert.equal(st.active, true); assert.equal(st.left, 0);
  // a stored answer uses nothing
  const cached = await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: s.url } });
  assert.equal(cached.j.cached, true); assert.equal(cached.j.onboarding, false);
  delete env.ORG_ONBOARD_PER_DAY;
  // after the onboarding window the member's actions apply
  const s2 = await newOrg();
  NOW += 15 * 864e5;
  const u1 = userCount("onb-owner@example.org");
  site(s2.url);
  const late = await call("POST", `/api/orgs/${s2.org}/research`, { cookie: owner, body: { url: s2.url } });
  assert.equal(late.j.onboarding, false);
  assert.equal((await profileOf(s2.org)).onboarding.active, false);
  assert.equal(userCount("onb-owner@example.org") - u1, 1);
});

await t("failed extraction: an unreachable website or a failed model stores no reading and gives the allowance back", async () => {
  const s = await newOrg();
  const runs0 = db.prepare("SELECT COUNT(*) n FROM extractions WHERE org_id = ?").get(s.org).n;
  const r = await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: "https://nowhere-onb.example.org" } });
  assert.equal(r.status, 502); assert.equal(r.j.error, "page_unavailable");
  site(s.url); aiFail = true;
  const warn = console.warn; console.warn = () => {};
  const f = await call("POST", `/api/orgs/${s.org}/research`, { cookie: owner, body: { url: s.url } });
  console.warn = warn; aiFail = false;
  assert.equal(f.status, 503, JSON.stringify(f.j));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM extractions WHERE org_id = ?").get(s.org).n, runs0, "no reading stored");
  assert.equal(orgCount(s.org), 0, "the allowance was given back");
  const p = await profileOf(s.org);
  assert.equal(p.profile.volunteers, undefined);
});

await t("website documents: only a listed document of this organisation's reading, same host, PDF or DOCX, size-limited; isolation and roles", async () => {
  const s = await newOrg();
  const r = await readSite(s);
  const pdf = `${s.url}/dokumenta/statut.pdf`;
  files[pdf] = { body: "%PDF-1.4\n" + "x".repeat(500), type: "application/pdf" };
  const ok = await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: pdf }, raw: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-type"), "application/pdf");
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.ok((await ok.text()).startsWith("%PDF"));
  // not on the reading's list (even on the same host)
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: `${s.url}/drugo.pdf` } })).j.error, "not_listed");
  // the other host's PDF linked from the page was never listed
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: "https://other.example.net/report.pdf" } })).j.error, "not_listed");
  // another organisation cannot use this reading; the answer is the same as for a missing reading
  const o2 = (await call("POST", "/api/orgs", { cookie: other, body: { name: "Druga organizacija" } })).j.id;
  const iso = await call("POST", `/api/orgs/${o2}/website-document`, { cookie: other, body: { run: r.j.id, url: pdf } });
  assert.equal(iso.status, 404); assert.equal(iso.j.error, "not_found");
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: other, body: { run: r.j.id, url: pdf } })).status, 404, "not a member");
  // a viewer does not read sources
  const inv = await call("POST", `/api/orgs/${s.org}/members`, { cookie: owner, body: { email: "onb-viewer@example.org", role: "viewer" } });
  assert.ok(inv.status === 200 || inv.status === 201, JSON.stringify(inv.j));
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: viewer, body: { run: r.j.id, url: pdf } })).status, 403);
  // the page version is required
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, client: false, body: { run: r.j.id, url: pdf } })).j.error, "client_outdated");
  // type, size, redirects, robots.txt
  const rep = `${s.url}/dokumenta/izvestaj-2025.pdf`;
  files[rep] = { body: "<html>not a pdf</html>", type: "text/html" };
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: rep } })).j.error, "unsupported_type", "an HTML page behind a .pdf address that says html");
  files[rep] = { body: "<html>" + "y".repeat(300) + "</html>", type: "application/pdf" };
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: rep } })).j.error, "unsupported_type", "a PDF content type on a file that is not a PDF");
  files[rep] = { body: "%PDF", type: "application/pdf", len: MAX_DOC_BYTES + 1 };
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: rep } })).j.error, "document_too_large");
  files[rep] = { redirect: "https://other.example.net/x.pdf" };
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: rep } })).j.error, "url_not_allowed", "a redirect to another host");
  files[rep] = { redirect: "http://127.0.0.1/x.pdf" };
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: rep } })).j.error, "url_not_allowed", "a redirect to a private address");
  robots[s.host] = "User-agent: *\nDisallow: /dokumenta/\n";
  assert.equal((await call("POST", `/api/orgs/${s.org}/website-document`, { cookie: owner, body: { run: r.j.id, url: pdf } })).j.error, "robots_disallow");
  delete robots[s.host];
  // nothing about the profile changed
  assert.equal((await profileOf(s.org)).profile.volunteers, undefined);
});

await t("review list on real claims: source attribution, a conflict between the website and a document, a duplicate value shown once", async () => {
  const s = await newOrg();
  const w = await readSite(s);
  await call("POST", `/api/orgs/${s.org}/extractions/${w.j.id}/identity`, { cookie: owner, body: { decision: "same" } });
  // a document stating another number of volunteers and the same founding year
  const text = `Godišnji izveštaj. ${ID_TEXT} ${S_VOL_DOC} ${S_YEAR}`;
  script = () => JSON.stringify({ identity: IDB, fields: { volunteers: q(30, `${NAME} ima 30 volontera`), yearEstablished: q(2011, `${NAME} je osnovano 2011. godine`) } });
  const d = await call("POST", `/api/orgs/${s.org}/extract`, { cookie: owner, body: { sourceName: "Izvestaj-2025.pdf", text, part: 1, parts: 1, sourceHash: "onbdoc" + n } });
  assert.equal(d.status, 200, JSON.stringify(d.j));
  await call("POST", `/api/orgs/${s.org}/extractions/${d.j.id}/identity`, { cookie: owner, body: { decision: "same" } });
  const o = await profileOf(s.org), view = (await call("GET", `/api/orgs/${s.org}/claims`, { cookie: owner })).j;
  const groups = { identity: ["name", "orgType", "country", "yearEstablished"], capacity: ["employees", "volunteers"] };
  const m = reviewModel({ fields: FIELDS, groups, profile: o.profile, view, trustOf: trustOfRecord });
  const vol = m.items.volunteers, year = m.items.yearEstablished;
  assert.equal(vol.status, "conflict");
  assert.deepEqual(vol.options.map((x) => x.value).sort(), [25, 30]);
  assert.deepEqual(vol.options.map((x) => x.sources[0].kind).sort(), ["document", "web"], "each value keeps its source");
  assert.ok(vol.options.every((x) => x.sources[0].evidence), "with its quote");
  assert.ok(vol.options.every((x) => x.confirmClaim), "each can be confirmed on its own");
  assert.equal(year.status, "ready");
  assert.equal(year.options.length, 1, "the same value from two sources is one option");
  assert.deepEqual(year.sources = year.options[0].sources.map((x) => x.kind).sort(), ["document", "web"]);
  assert.equal(year.options[0].confirmClaim.kind, "document", "a document's claim is confirmed before the website's");
  assert.equal(m.items.employees.status, "missing");
  assert.equal(m.items.orgType.status, "done");
  assert.deepEqual(m.sections[0].items.map((i) => i.status), ["ready", "done", "done", "done"], "ready values first, values already in the profile last");
  // the member picks the document's value: one confirmation, the conflict ends, the website's value stays a suggestion
  const c = vol.options.find((x) => x.value === 30).confirmClaim;
  assert.equal((await call("POST", `/api/orgs/${s.org}/claims/confirm`, { cookie: owner, body: { origin: "run", originId: c.originId, field: "volunteers", valueHash: c.hash, baseVersion: o.version } })).status, 200);
  const o2 = await profileOf(s.org), v2 = (await call("GET", `/api/orgs/${s.org}/claims`, { cookie: owner })).j;
  const m2 = reviewModel({ fields: FIELDS, groups, profile: o2.profile, view: v2, trustOf: trustOfRecord });
  assert.equal(o2.profile.volunteers, 30);
  assert.equal(m2.items.volunteers.current.label, "confirmedDoc");
  assert.equal(m2.items.volunteers.status, "conflict", "the website still says 25: shown, not hidden");
  assert.equal(o2.profile.yearEstablished, undefined, "confirming one field confirmed nothing else");
});

await t("missing information: the interview asks only empty fields; answers are the member's own (member_declared); a legacy value is never overwritten", async () => {
  const s = await newOrg();
  const o = await profileOf(s.org);
  const m = reviewModel({ fields: FIELDS, groups: { all: FIELDS.map((f) => f.id) }, profile: o.profile, view: { claims: [], legacy: [], assistant: [] }, trustOf: trustOfRecord });
  const plan = interviewPlan(m).map((x) => x.field);
  assert.ok(!plan.includes("orgType") && !plan.includes("country"), "typed values are not asked again");
  assert.ok(plan.includes("employees") && plan.includes("targetGroups") && plan.includes("description"));
  const r = await call("PUT", `/api/orgs/${s.org}/profile`, { cookie: owner, body: { profile: { employees: 3, targetGroups: ["youth"], description: "Radimo sa mladima u Kraljevu." }, baseVersion: o.version } });
  assert.equal(r.status, 200);
  const p = (await profileOf(s.org)).profile;
  for (const k of ["employees", "targetGroups", "description"]) assert.equal(trustOfRecord(p._meta[k]), "member_declared", k);
  // a legacy value: the save without the replace list is refused (R12 D3 unchanged)
  const seed = { ...p, mission: "Ranija misija.", _meta: { ...p._meta, mission: { source: "document", verified: true } } };
  db.prepare("UPDATE profile_versions SET profile = ? WHERE org_id = ? AND version = (SELECT profile_version FROM organizations WHERE id = ?)").run(JSON.stringify(seed), s.org, s.org);
  const o3 = await profileOf(s.org);
  assert.equal(trustOfRecord(o3.profile._meta.mission), "legacy_unverified");
  const m3 = reviewModel({ fields: FIELDS, groups: { all: FIELDS.map((f) => f.id) }, profile: o3.profile, view: { claims: [], legacy: [{ field: "mission", value: "Ranija misija.", hash: "h", confirmable: true }], assistant: [] }, trustOf: trustOfRecord });
  assert.equal(m3.items.mission.status, "legacy");
  assert.ok(!interviewPlan(m3).some((x) => x.field === "mission"), "a legacy value is confirmed or replaced, not asked");
  assert.equal((await call("PUT", `/api/orgs/${s.org}/profile`, { cookie: owner, body: { profile: { mission: "Nova misija." }, baseVersion: o3.version } })).j.error, "legacy_field_locked");
});

await t("review list units: decisions pending, rejected claims, skipped fields, assistant answers, readiness and the essentials count", async () => {
  const groups = { g: ["name", "orgType", "country", "volunteers", "employees", "mission", "targetGroups"] };
  const md = { trust: "member_declared", status: "user_confirmed", verified: true, source: "manual" };
  const profile = { name: "X", orgType: "ngo", targetGroups: ["youth"], _meta: { name: md, orgType: md, targetGroups: md } };
  const view = { claims: [
      { originId: "a".repeat(24), field: "volunteers", kind: "web", source: "x.org", state: "decision_required", value: 5, hash: "h5", evidence: "5 volontera" },
      { originId: "b".repeat(24), field: "employees", kind: "document", source: "statut.pdf", state: "rejected", reason: "other_organisation" },
      { originId: "b".repeat(24), field: "country", kind: "document", source: "statut.pdf", state: "pending", value: "RS", hash: "hRS", evidence: "Republika Srbija" },
      { originId: "c".repeat(24), field: "targetGroups", kind: "web", source: "x.org", state: "pending", value: ["youth"], hash: "hy", evidence: "mladi" }],
    legacy: [], assistant: [{ originId: "d".repeat(24), field: "mission", value: "Misija.", hash: "hm", state: "pending", quotes: [{ quote: "Naša misija" }] }] };
  const m = reviewModel({ fields: FIELDS, groups, profile, view, trustOf: trustOfRecord, skipped: new Set(["employees"]) });
  assert.equal(m.items.volunteers.status, "decide");
  assert.equal(m.items.volunteers.options[0].confirmClaim, null, "nothing to confirm before the decision");
  assert.equal(m.items.employees.status, "skipped");
  assert.equal(m.items.employees.options.length, 0); assert.equal(m.items.employees.rejected.length, 1, "a rejected value is counted, not offered");
  assert.equal(m.items.country.status, "ready");
  assert.equal(m.items.targetGroups.status, "done", "a source agreeing with the profile is not a conflict");
  assert.equal(m.items.mission.status, "ready"); assert.equal(m.items.mission.options[0].confirmClaim.origin, "assistant");
  assert.equal(m.items.mission.options[0].sources[0].kind, "assistant");
  assert.equal(m.ready, false, "country not admitted yet");
  assert.equal(m.essentials.total, MATCH_FIELDS.length); assert.equal(m.essentials.done, 2);
  assert.ok(sameValue(["b", "a"], ["a", "b"]) && sameValue(" Text ", "text") && !sameValue(1, 2));
  // sources waiting for a decision: the latest reading of each source, without the ones decided
  const runs = [{ id: "r2", fields: { _key: "web:x.org" } }, { id: "r1", fields: { _key: "web:x.org" } }, { id: "r3", fields: { _key: "doc:abc" } }, { id: "r4", fields: { _key: "doc:def" }, identity: { decision: "stale" } }];
  const prof = { _sources: { "doc:abc": { decision: "same", run: "r3" }, "doc:def": { decision: "same", run: "r4" } } };
  assert.deepEqual(sourcesToDecide(runs, prof).map((r) => r.id), ["r2", "r4"], "a stale decision is asked again; an older reading is not");
});

await t("texts: English and Serbian have the same keys; website suggestion from an organisation's e-mail only", async () => {
  const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, p + k + ".") : [p + k])).sort();
  assert.deepEqual(keys(TEXT.sr), keys(TEXT.en));
  const en = ot("en"), sr = ot("sr");
  for (const k of keys(TEXT.en)) { const a = en(k, 1, 2), b = sr(k, 1, 2); assert.ok(typeof a === "string" && a.length && typeof b === "string" && b.length, k); }
  assert.equal(en("st.conflict"), "sources disagree"); assert.equal(sr("st.conflict"), "izvori se ne slažu");
  assert.equal(sr("progress", 3, 12), "Polja za usklađenost: popunjeno 3 od 12.");
  assert.equal(ot("de")("confirm"), "Confirm", "any other language falls back to English");
  for (const k of keys(TEXT.sr)) assert.ok(!/[—]/.test(String(sr(k, 1, 2))) && !/[—]/.test(String(en(k, 1, 2))), "no em dash: " + k);
  assert.equal(websiteFromEmail("info@zelenimost.org.rs"), "https://zelenimost.org.rs");
  assert.equal(websiteFromEmail("ana@gmail.com"), null);
  assert.equal(websiteFromEmail("ana@eunet.rs"), null);
  assert.equal(websiteFromEmail("not an address"), null);
});

console.log(`\n${pass} onboarding tests passed`);
