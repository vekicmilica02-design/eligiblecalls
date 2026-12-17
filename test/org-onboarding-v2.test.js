// node test/org-onboarding-v2.test.js  (no network, no real AI: D1 emulated on node:sqlite, a scripted model)
// Onboarding v2 (December 2026): the whole website in one reading (more pages, menus once, several model requests merged),
// the documents a website links to (ranked, the organisation's own subdomains), and the basics suggested from a statute
// and a website before anything is read. What must hold (Remediation 12 unchanged):
//   - a reading still only proposes claims; nothing enters the profile until a member confirms one claim;
//   - a request whose answer cannot be read whole is never filled in: the start page's group fails the reading (nothing
//     stored, allowance returned), a later group is reported as not read;
//   - another organisation's statements on a partner page are still another organisation's;
//   - the basics are suggestions; only what the member saves is stored (member_declared).
// Synthetic organisations and data only.
import assert from "node:assert/strict";
import { handleApi } from "../src/org/api.js";
import { CLIENT_VERSION } from "../src/org/policy.js";
import { siteLinks, pageScore, chooseSitePages, dropRepeatedLines, webChunks, mergeAnswers, documentRank, documentLinks, siteIdentity, pageKey, CHUNK_CHARS } from "../src/org/extract.js";
import { suggestBasics, latinOf, ot } from "../site/org/onboard.js";
import { mockD1, mockAssets, sseStream, TEST_FINGERPRINT_KEY } from "./mocks.js";

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };
const BASE = "https://eligiblecalls.pages.dev";
let NOW = Date.parse("2026-12-17T09:00:00Z");
let script = () => "{}";
let aiCalls = 0;
const env = {
  DB: mockD1(), ASSETS: mockAssets(), ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY, DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: BASE, ORG_AI_PER_USER: "50", MAX_ORGS_PER_USER: "500",
  AI: { run: async (model, input) => { aiCalls++; return sseStream([{ response: script(input) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } },
};
const db = env.DB._db;
const web = {}, files = {};
const fetchImpl = async (u) => {
  const s = String(u), url = new URL(s);
  if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  if (files[s]) return new Response(files[s].body, { headers: { "content-type": files[s].type } });
  if (web[s] !== undefined) return new Response(web[s], { headers: { "content-type": "text/html; charset=utf-8" } });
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
const owner = await signIn("v2-owner@example.org");
const stranger = await signIn("v2-stranger@example.org");
const q = (value, evidence, confidence = "high") => ({ value, evidence, confidence });
async function newOrg(name, site) {
  const o = await call("POST", "/api/orgs", { body: { name }, cookie: owner });
  const g = await call("GET", "/api/orgs/" + o.j.id, { cookie: owner });
  await call("PUT", `/api/orgs/${o.j.id}/profile`, { body: { profile: { orgType: "ngo", country: "RS", website: site }, baseVersion: g.j.version }, cookie: owner });
  return o.j.id;
}
const usage = (k) => { const r = db.prepare("SELECT count FROM visitor_usage WHERE vhash = ?").get(k); return r ? r.count : 0; };

// ---------- 1. which pages are read ----------
await t("pages: about, goals, areas, projects, partners and reports first; news, archives, tags and legal pages never", () => {
  const h = `<a href="/o-nama/">O nama</a><a href="/vesti/">Vesti</a><a href="/2024/05/dogadjaj/">Događaj</a><a href="/tag/mladi/">mladi</a>
    <a href="/projekti/">Projekti</a><a href="/donatori-i-partneri/">Donatori i partneri</a><a href="/politika-privatnosti/">Privatnost</a>
    <a href="/oblasti-rada/">Oblasti rada</a><a href="/godisnji-izvestaji/">Godišnji izveštaji</a><a href="/galerija/">Galerija</a><a href="https://drugi.example.org/o-nama">Drugi sajt</a>
    <a href="/kontakt/">Kontakt</a><a href="/wp-login.php">Prijava</a><a href="/?page_id=7">x</a>`;
  const base = new URL("https://www.udruzenje-v2.example.org/");
  const got = chooseSitePages(siteLinks(h, base), base.href, { have: [base.href], max: 10 }).map((u) => new URL(u).pathname);
  assert.equal(got[0], "/o-nama/", "who the organisation is, first");
  for (const p of ["/oblasti-rada/", "/projekti/", "/donatori-i-partneri/", "/godisnji-izvestaji/"]) assert.ok(got.includes(p), p);
  for (const p of ["/vesti/", "/2024/05/dogadjaj/", "/tag/mladi/", "/politika-privatnosti/", "/galerija/", "/wp-login.php"]) assert.ok(!got.includes(p), p);
  assert.ok(!got.some((u) => u.includes("drugi")), "another site is never read");
  assert.equal(pageScore("https://x.rs/izvestaji", "Godišnji izveštaji"), 3, "diacritics folded");
});
await t("pages: the site's own language section (\"/rs/...\" on a site whose start page is \"/\"); another language last; one page once", () => {
  const h = `<a href="/rs/misija-i-vizija">Misija</a><a href="/rs/ciljevi">Ciljevi</a><a href="/rs/partneri">Partneri</a><a href="/en/mission">Mission</a><a href="/rs/projekti">Projekti</a>
    <a href="https://udruzenje-v2.example.org/rs/ciljevi/">Ciljevi</a>`;
  const base = new URL("https://www.udruzenje-v2.example.org/");
  const got = chooseSitePages(siteLinks(h, base), base.href, { have: [base.href], max: 4 }).map((u) => new URL(u).pathname);
  assert.deepEqual(got, ["/rs/misija-i-vizija", "/rs/ciljevi", "/rs/projekti", "/rs/partneri"]);
  assert.equal(pageKey("https://www.x.rs/a/"), pageKey("http://x.rs/a"));
});
await t("pages: at most three pages of one section (eight project pages leave room for others)", () => {
  const h = [1, 2, 3, 4, 5, 6].map((i) => `<a href="/projekti/p${i}/">Projekat ${i}</a>`).join("") + `<a href="/partneri/">Partneri</a>`;
  const base = new URL("https://udruzenje-v2.example.org/");
  const got = chooseSitePages(siteLinks(h, base), base.href, { max: 10 }).map((u) => new URL(u).pathname);
  assert.equal(got.filter((p) => p.startsWith("/projekti/")).length, 3);
  assert.ok(got.includes("/partneri/"));
});
await t("menus and footers are read once (on the first page), the rest of each page stays", () => {
  const pages = dropRepeatedLines([{ url: "a", text: "Meni\nPočetna\nTekst A\nMB 28123456" }, { url: "b", text: "Meni\nPočetna\nTekst B\nMB 28123456" }]);
  assert.equal(pages[0].text, "Meni\nPočetna\nTekst A\nMB 28123456");
  assert.equal(pages[1].text, "Tekst B");
});
await t("pages are packed into at most the allowed requests; what does not fit is reported", () => {
  const big = (n) => ({ url: `https://x.rs/p${n}`, text: "reč ".repeat(2500) });
  const { chunks, left } = webChunks([big(1), big(2), big(3), big(4), big(5), big(6), big(7)], { max: 3 });
  assert.equal(chunks.length, 3);
  for (const c of chunks) assert.ok(c.reduce((n, p) => n + p.text.length + p.url.length + 12, 0) <= CHUNK_CHARS);
  assert.ok(left.length >= 1);
});

// ---------- 2. merging the answers of several requests ----------
await t("answers merged: the more certain value wins, lists joined, listed projects joined with their quotes (at most three)", () => {
  const m = mergeAnswers([
    { identity: { legalName: { value: "A", evidence: "A" } }, fields: { yearEstablished: q(2011, "osnovano 2011", "medium"), targetGroups: q(["youth"], "mladi"), previousProjects: q("Projekat Jedan", "Projekat Jedan") }, missing: ["employees", "volunteers"] },
    { identity: { legalName: { value: "B", evidence: "B" }, otherEntities: [{ name: "Partner", relation: "partner", evidence: "Partner" }] }, fields: { yearEstablished: q(2012, "osnovano 2012. godine", "high"), targetGroups: q(["women", "youth"], "žene"), previousProjects: q("Projekat Dva", "Projekat Dva"), volunteers: q(5, "5 volontera") } },
  ]);
  assert.equal(m.fields.yearEstablished.value, 2012);
  assert.deepEqual(m.fields.targetGroups.value, ["youth", "women"]);
  assert.equal(m.fields.previousProjects.value, "Projekat Jedan\nProjekat Dva");
  assert.equal(m.fields.previousProjects.evidence, "Projekat Jedan ... Projekat Dva");
  assert.equal(m.identity.legalName.value, "A", "identity: the first request that states it");
  assert.equal(m.identity.otherEntities.length, 1);
  assert.deepEqual(m.missing, ["employees"], "a field found by any request is not missing");
});

// ---------- 3. linked documents ----------
await t("documents: the statute first, then registration, reports; the organisation's own subdomains, never another site", () => {
  const h = `<a href="/docs/politika.pdf">Politika privatnosti</a><a href="https://downloads.udruzenje-v2.example.org/izvestaj-2025.pdf">Godišnji izveštaj 2025</a>
    <a href="/docs/statut.pdf">Статут удружења</a><a href="/docs/resenje.pdf">Rešenje o registraciji</a><a href="https://drugi.example.org/statut.pdf">Statut drugog</a><a href="https://example.org/a.pdf">Roditeljski domen</a>`;
  const docs = documentLinks(h, new URL("https://www.udruzenje-v2.example.org/"));
  assert.ok(!docs.some((d) => /drugi\.example|\/\/example\.org/.test(d.u)), "another site or the parent domain: never");
  const ranked = [...docs].sort((a, b) => documentRank(b) - documentRank(a)).map((d) => d.u.split("/").pop());
  assert.deepEqual(ranked, ["statut.pdf", "resenje.pdf", "izvestaj-2025.pdf", "politika.pdf"]);
});

// ---------- 4. basics suggested before the reading ----------
await t("basics: name from the statute (Latin, Cyrillic, title in the genitive, English), type and country; the website as a fallback", () => {
  assert.deepEqual(suggestBasics({ statute: "STATUT UDRUŽENJA „ZELENI MOST“\nNaziv Udruženja je: Udruženje Zeleni most.\nUdruženje deluje na teritoriji Republike Srbije." }), { name: "Udruženje Zeleni most", nameFrom: "statute", country: "RS", countryFrom: "statute", orgType: "ngo", otherNames: [] });
  assert.equal(suggestBasics({ statute: "Назив удружења гласи: „Новосадски хуманитарни центар“" }).name, "Novosadski humanitarni centar");
  const f = suggestBasics({ statute: "STATUT FONDACIJE ZA RAZVOJ ZAJEDNICE\nČlan 1" });
  assert.deepEqual([f.name, f.orgType], ["Fondacija za razvoj zajednice", "foundation"]);
  assert.equal(suggestBasics({ statute: "The name of the association is: Green Bridge Association." }).name, "Green Bridge Association");
  const w = suggestBasics({ statute: "", site: { siteName: "", title: "NSHC", country: "HR" } });
  assert.deepEqual([w.name, w.nameFrom, w.country, w.countryFrom], ["NSHC", "website", "HR", "website"], "an abbreviation stays as written");
  assert.equal(latinOf("Ђурђевдан Џ"), "Đurđevdan Dž");
});
await t("basics: a real statute layout (Cyrillic, title over three lines, research named before the legal form): name, type ngo, short and English names offered", () => {
  const st = "У складу са одредбама Закона о удружењима усвојен је Статут\n\nСТАТУТ\nудружења\n„Плава река В2“\nЧлан 1.\nУдружење „Плава река В2” (у даљем тексту: ПРВ) је невладино и непрофитно удружење. Циљ је истраживачки рад и образовање.\nНазив и седиште\nПун назив удружења је: Плава река В2.\nСкраћени назив је: ПРВ.\nПун назив удружења на енглеском језику је: Blue River V2, док је скраћени назив BRV.\nУдружење делује на територији Републике Србије.";
  const b = suggestBasics({ statute: st });
  assert.deepEqual([b.name, b.orgType, b.country], ["Plava reka V2", "ngo", "RS"]);
  assert.deepEqual(b.otherNames, ["PRV", "Blue River V2"]);
});
await t("documents: a file address without an extension on a download host counts when its link names a statute or report; a page link does not", () => {
  const h = `<a href="https://downloads.udruzenje-v2.example.org/Izvestaji/statut">Statut udruženja</a><a href="https://downloads.udruzenje-v2.example.org/Izvestaji/ir2021">Godišnji izveštaj 2021</a>
    <a href="/rs/izvestaji-i-dokumenti">Izveštaji i dokumenti</a><a href="https://downloads.udruzenje-v2.example.org/misc/logo">Logo</a>`;
  const docs = documentLinks(h, new URL("https://www.udruzenje-v2.example.org/")).map((d) => d.u.split("/").pop());
  assert.deepEqual(docs, ["statut", "ir2021"]);
});
await t("basics: the website's start page (site-identity) gives its name, registration number and country; signed in only; limited", async () => {
  const h = `<html><head><title>Zeleni most – udruženje</title><meta property="og:site_name" content="Udruženje Zeleni most"></head><body><footer>Udruženje Zeleni most, Matični broj: 28123456, PIB 101234567</footer></body></html>`;
  const s = siteIdentity(h, "https://www.zelenimost-v2.example.rs/", "Udruženje Zeleni most, Matični broj: 28123456, PIB 101234567");
  assert.deepEqual([s.siteName, s.title, s.registrationNumber, s.taxNumber, s.country, s.host], ["Udruženje Zeleni most", "Zeleni most", "28123456", "101234567", "RS", "zelenimost-v2.example.rs"]);
  web["https://zelenimost-v2.example.rs/"] = h;
  const r = await call("POST", "/api/me/site-identity", { body: { url: "zelenimost-v2.example.rs" }, cookie: owner });
  assert.equal(r.status, 200);
  assert.deepEqual([r.j.siteName, r.j.registrationNumber, r.j.country], ["Udruženje Zeleni most", "28123456", "RS"]);
  assert.equal((await call("POST", "/api/me/site-identity", { body: { url: "zelenimost-v2.example.rs" } })).status, 401);
  assert.equal((await call("POST", "/api/me/site-identity", { body: { url: "http://localhost/x" }, cookie: owner })).status, 400);
  for (let i = 0; i < 30; i++) await call("POST", "/api/me/site-identity", { body: { url: "zelenimost-v2.example.rs" }, cookie: stranger });
  assert.equal((await call("POST", "/api/me/site-identity", { body: { url: "zelenimost-v2.example.rs" }, cookie: stranger })).status, 429);
  assert.ok(ot("sr")("basicsTitle") && ot("en")("allWebsite", 2) === "Website: 2 pages read.");
});

// ---------- 5. one reading of the whole website ----------
const NAME = "Udruženje Plava Reka V2", SITE = "https://plavareka-v2.example.org";
const long = (s) => (s + " ").repeat(Math.ceil(5000 / (s.length + 1)));
web[SITE + "/"] = `<html><head><title>${NAME}</title></head><body><nav><a href="/o-nama/">O nama</a> <a href="/projekti/">Projekti</a> <a href="/partneri/">Partneri</a> <a href="/vesti/">Vesti</a></nav><p>${NAME} ima 25 volontera.</p><p>${long("Uvodni tekst o radu sa zajednicom.")}</p></body></html>`;
const NAV = `<nav><a href="/o-nama/">O nama</a> <a href="/projekti/">Projekti</a> <a href="/partneri/">Partneri</a> <a href="/vesti/">Vesti</a></nav>`;
web[SITE + "/o-nama/"] = `<html><body>${NAV}<p>${NAME} je osnovano 2011. godine.</p><p>${long("Opis istorije i rada organizacije.")}</p></body></html>`;
web[SITE + "/projekti/"] = `<html><body>${NAV}<p>${NAME} je sproveo projekat Čista Reka 2024.</p><p>${long("Detalji projekata i aktivnosti.")}</p></body></html>`;
web[SITE + "/partneri/"] = `<html><body><p>Fondacija Drugi Breg ima 400 volontera.</p><p>${long("Spisak partnera i donatora.")}</p></body></html>`;
web[SITE + "/vesti/"] = `<html><body><p>Vest.</p></body></html>`;
const ask = (input) => input.messages[1].content;
await t("the whole website: one reading of several pages, read in more than one request, merged into one source to decide", async () => {
  const id = await newOrg(NAME, SITE);
  const seen = [];
  script = (input) => {
    const c = ask(input); seen.push(c);
    const f = {};
    if (c.includes("ima 25 volontera")) f.volunteers = q(25, `${NAME} ima 25 volontera`);
    if (c.includes("osnovano 2011")) f.yearEstablished = q(2011, `${NAME} je osnovano 2011. godine`);
    if (c.includes("Čista Reka")) f.previousProjects = q("projekat Čista Reka 2024", `${NAME} je sproveo projekat Čista Reka 2024`);
    if (c.includes("Drugi Breg")) f.employees = q(400, "Fondacija Drugi Breg ima 400 volontera");
    return JSON.stringify({ fields: f });
  };
  const before = aiCalls;
  const r = await call("POST", `/api/orgs/${id}/research`, { body: { url: SITE }, cookie: owner });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.ok(aiCalls - before >= 2 && r.j.calls === aiCalls - before, "more than one request, each counted");
  assert.ok(!r.j.pages.some((u) => u.includes("/vesti")), "news not read");
  assert.equal(seen.join("\n").split("O nama").length - 1, 1, "the menu is sent once, not with every page");
  const runs = (await call("GET", `/api/orgs/${id}/extractions`, { cookie: owner })).j.extractions;
  assert.equal(runs.length, 1, "one reading, one source to decide");
  const cl = (await call("GET", `/api/orgs/${id}/claims`, { cookie: owner })).j.claims;
  const st = Object.fromEntries(cl.map((c) => [c.field, c.state]));
  for (const k of ["volunteers", "yearEstablished", "previousProjects"]) assert.ok(st[k] && st[k] !== "rejected", `${k}: ${st[k]}`);
  assert.equal(st.employees, "rejected", "another organisation's statement on the partner page stays another organisation's");
  const prof = (await call("GET", `/api/orgs/${id}`, { cookie: owner })).j.profile;
  assert.equal(prof.volunteers, undefined, "nothing entered the profile");
  assert.equal(prof.yearEstablished, undefined);
});
await t("a later request whose answer cannot be read is reported as not read, never filled in; its allowance is given back", async () => {
  const id = await newOrg(NAME + " B", SITE);
  script = (input) => (ask(input).includes("Drugi Breg") || ask(input).includes("Detalji projekata") ? "not json at all" : JSON.stringify({ fields: { volunteers: q(25, `${NAME} ima 25 volontera`) } }));
  const r = await call("POST", `/api/orgs/${id}/research`, { body: { url: SITE, fresh: true }, cookie: owner });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.ok(r.j.notRead.length >= 1, "pages not read are named");
  assert.ok(r.j.calls >= 1);
  assert.equal(usage("onboard:org:" + id), r.j.calls, "only the requests that were read are paid");
});
await t("the start page's group cannot be read but a later group can: the later group's values are proposed, the start page's pages reported as not read", async () => {
  const id = await newOrg(NAME + " F", SITE);
  script = (input) => (ask(input).includes("ima 25 volontera") ? "not json at all" : JSON.stringify({ fields: { previousProjects: q("projekat Čista Reka 2024", `${NAME} je sproveo projekat Čista Reka 2024`) } }));
  const r = await call("POST", `/api/orgs/${id}/research`, { body: { url: SITE, fresh: true }, cookie: owner });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.ok(r.j.notRead.includes(SITE + "/"), "the start page is named as not read");
  const cl = (await call("GET", `/api/orgs/${id}/claims`, { cookie: owner })).j.claims;
  assert.ok(cl.some((c) => c.field === "previousProjects"));
  assert.ok(!cl.some((c) => c.field === "volunteers"), "nothing from the unread group");
});
await t("no group can be read: nothing is stored, every allowance is given back", async () => {
  const id = await newOrg(NAME + " C", SITE);
  script = () => "not json at all";
  const r = await call("POST", `/api/orgs/${id}/research`, { body: { url: SITE, fresh: true }, cookie: owner });
  assert.equal(r.status, 502);
  assert.equal(r.j.error, "ai_bad_answer");
  assert.equal((await call("GET", `/api/orgs/${id}/extractions`, { cookie: owner })).j.extractions.length, 0);
  assert.equal(usage("onboard:org:" + id), 0);
});
await t("a document on the organisation's own subdomain can be fetched from a reading's list; a stranger cannot", async () => {
  const S2 = "https://sivareka-v2.example.org";
  web[S2 + "/"] = `<html><body><p>Udruženje Siva Reka V2 radi sa mladima.</p><a href="https://downloads.sivareka-v2.example.org/statut.pdf">Statut</a></body></html>`;
  files["https://downloads.sivareka-v2.example.org/statut.pdf"] = { body: "%PDF-1.4\n" + "x".repeat(400), type: "application/pdf" };
  const id = await newOrg("Udruženje Siva Reka V2", S2);
  script = () => JSON.stringify({ fields: {} });
  const r = await call("POST", `/api/orgs/${id}/research`, { body: { url: S2 }, cookie: owner });
  assert.equal(r.status, 200);
  assert.equal(r.j.documents[0].r, 6, "the statute, ranked first");
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.92", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION };
  const get = async (cookie) => handleApi({ request: new Request(BASE + `/api/orgs/${id}/website-document`, { method: "POST", headers: { ...h, cookie }, body: JSON.stringify({ run: r.j.id, url: r.j.documents[0].u }) }), env, now: NOW, fetchImpl });
  assert.equal((await get(owner)).status, 200);
  assert.equal((await get(stranger)).status, 404);
});

await t("basics from a website alone: a generic page title part is skipped; an abbreviated title gets the full name the page repeats", () => {
  const a = siteIdentity(`<title>Naslovna | Beogradska otvorena &scaron;kola</title>`, "https://www.bos-v2.example.rs/", "LJUDI. ZNANJE. DELA.");
  assert.equal(a.title, "Beogradska otvorena škola");
  const t = "Meni\nNovosadski humanitarni centar\nNovosadski humanitarni centar radi od 1998.\nNovosadski humanitarni centar\nNovi Sad Humanitarian\nPartneri";
  const b = siteIdentity(`<title>NSHC</title>`, "https://nshc-v2.example.rs/", t);
  assert.equal(b.longName, "Novosadski humanitarni centar");
  const s = suggestBasics({ statute: "", site: b });
  assert.deepEqual([s.name, s.otherNames], ["Novosadski humanitarni centar", ["NSHC"]]);
  const c = siteIdentity(`<title>ABC</title>`, "https://abc-v2.example.rs/", "Udruženje Bele Crte (ABC) radi sa mladima.");
  assert.equal(c.longName, "Udruženje Bele Crte", "the name the page defines for the abbreviation");
});
await t("Workers' six open connections: every response body is read or closed (redirects, missing robots.txt, error pages), never more than six open", async () => {
  const S3 = "https://redirects-v2.example.org";
  let open = 0, max = 0;
  const body = (text) => { open++; max = Math.max(max, open); let done = false; const close = () => { if (!done) { done = true; open--; } };
    return new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode(text)); c.close(); close(); }, cancel() { close(); } }, { highWaterMark: 0 }); };
  const pages = ["o-nama", "misija", "ciljevi", "projekti", "partneri", "izvestaji", "oblasti", "tim"];
  const strict = async (u) => {
    if (open >= 6) throw new Error("seventh open connection: the Worker would wait forever");
    const url = new URL(String(u));
    if (url.pathname === "/robots.txt") return new Response(body("not found"), { status: 404, headers: { "content-type": "text/html" } });
    const slug = url.pathname.replace(/^\/|\/$/g, "");
    if (!url.pathname.endsWith("/") && slug) return new Response(body("moved"), { status: 301, headers: { location: url.pathname + "/", "content-type": "text/html" } });
    if (url.pathname === "/") return new Response(body(`<html><body>${pages.map((p) => `<a href="/${p}">${p}</a>`).join(" ")}<p>Udruženje Preusmerenja V2 radi sa mladima.</p></body></html>`), { headers: { "content-type": "text/html" } });
    if (url.pathname === "/tim/") return new Response(body("gone"), { status: 500, headers: { "content-type": "text/html" } });
    return new Response(body(`<html><body><p>Udruženje Preusmerenja V2 opisuje ovde svoj rad: ${slug}, sa primerima i rezultatima.</p></body></html>`), { headers: { "content-type": "text/html" } });
  };
  const id = await newOrg("Udruženje Preusmerenja V2", S3);
  script = () => JSON.stringify({ fields: {} });
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.92", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION, cookie: owner };
  const r = await handleApi({ request: new Request(BASE + `/api/orgs/${id}/research`, { method: "POST", headers: h, body: JSON.stringify({ url: S3 }) }), env, now: NOW, fetchImpl: strict });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.ok(j.pages.length >= 6, "the pages behind redirects were read: " + j.pages.length);
  assert.ok(max <= 6, "never more than six open: " + max);
  assert.equal(open, 0, "every body read or closed");
});

await t("a model request that never answers ends the reading of its pages within the time limit: the start page's group fails the reading, a later group is reported as not read", async () => {
  const id = await newOrg(NAME + " D", SITE);
  const slowEnv = { ...env, WEB_AI_MS: "1500", AI: { run: async (model, input) => { if (input.messages[1].content.includes("Drugi Breg") || input.messages[1].content.includes("Detalji projekata")) return new Promise(() => {}); aiCalls++; return sseStream([{ response: JSON.stringify({ fields: { volunteers: q(25, `${NAME} ima 25 volontera`) } }) }, { response: "", usage: { prompt_tokens: 300, completion_tokens: 100 } }]); } } };
  const h = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.92", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION, cookie: owner };
  const t0 = Date.now();
  const r = await handleApi({ request: new Request(BASE + `/api/orgs/${id}/research`, { method: "POST", headers: h, body: JSON.stringify({ url: SITE, fresh: true }) }), env: slowEnv, now: NOW, fetchImpl });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.ok(Date.now() - t0 < 15000, "ended within the limit");
  assert.ok(j.notRead.length >= 1);
  const id2 = await newOrg(NAME + " E", SITE);
  const stuck = { ...env, WEB_AI_MS: "1000", AI: { run: async () => new Promise(() => {}) } };
  const r2 = await handleApi({ request: new Request(BASE + `/api/orgs/${id2}/research`, { method: "POST", headers: h, body: JSON.stringify({ url: SITE, fresh: true }) }), env: stuck, now: NOW, fetchImpl });
  assert.equal(r2.status, 504);
  assert.equal(usage("onboard:org:" + id2), 0, "the allowance is given back");
});

console.log(`${pass} onboarding v2 tests passed`);
