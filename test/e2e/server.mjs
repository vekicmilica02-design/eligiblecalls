// Local test server for the organisation pages (not used in production, not part of npm test).
//   node test/e2e/server.mjs [port]
// Serves site/ and answers /api/* with the real API code (src/org/api.js) on an in-memory D1 (node:sqlite) and a
// scripted stand-in for the model: it builds its answers from the text in the request, so the pages, the server checks
// and the storage can be exercised end to end without an AI provider. It says nothing about the quality of real model
// answers. Sign-in uses the development link (DEV_LOGIN_LINKS=1).
import http from "node:http";
import { readFileSync, existsSync, statSync, appendFileSync } from "node:fs";
import path from "node:path";
import { handleApi } from "../../src/org/api.js";
import { mockD1, mockAssets, sseStream, ROOT, TEST_FINGERPRINT_KEY, TEST_FINGERPRINT_KEY_2 } from "../mocks.js";

const port = +(process.argv[2] || 8799);
const seen = [];
const sentences = (s) => String(s).split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
function answer(input) {
  const sys = input.messages[0].content, user = input.messages[1] ? input.messages[1].content : "";
  if (/extract facts about one organisation/.test(sys)) {
    const src = (user.match(/<source>\n([\s\S]*)\n<\/source>/) || [])[1] || "";
    const S = sentences(src), find = (re) => S.find((x) => re.test(x));
    const f = {};
    const name = find(/^Naziv udru/); if (name) f.name = { value: name.split(":").slice(1).join(":").replace(/\.$/, "").trim(), evidence: name, confidence: "high" };
    const city = find(/^Sedi/); if (city) f.city = { value: (city.match(/gradu ([A-ZČĆŠŽĐ][a-zčćšžđ]+)/) || [])[1], evidence: city, confidence: "high" };
    if (city) f.country = { value: "RS", evidence: city, confidence: "medium" };
    const year = find(/osnovano/); if (year) f.yearEstablished = { value: +(year.match(/\b(19|20)\d\d\b/) || [0])[0], evidence: year, confidence: "high" };
    f.orgType = { value: "ngo", evidence: name || S[0], confidence: "medium" };
    const goals = find(/^Ciljevi udru/); if (goals) f.objectives = { value: goals.split(":").slice(1).join(":").trim(), evidence: goals, confidence: "high" };
    const act = find(/^Udruženje ostvaruje/); if (act) f.description = { value: act, evidence: act, confidence: "medium" };
    return JSON.stringify({ fields: f, missing: [] });
  }
  if (/develop its own project idea/.test(sys)) {
    const sub = (user.match(/<submission>\n([\s\S]*?)\n<\/submission>/) || [])[1] || "";
    const line = (k) => ((sub.match(new RegExp("^" + k + ": (.*)$", "m")) || [])[1] || "");
    const title = line("Title") || "Community project", desc = line("Description"), prob = line("Problem it addresses") || desc;
    const groups = line("Target groups");
    return JSON.stringify({ fields: {
      title: { t: title, src: "user" }, problem: { t: prob || "To be described", src: prob ? "user" : "ai" },
      objectives: [{ t: "Reach 150 participants within 12 months", src: "ai" }, { t: "Run 10 workshops by month 9", src: "ai" }, { t: "The organisation already runs this activity every year", src: "profile" }],
      targetGroups: groups ? [{ t: groups, src: "user" }] : [{ t: "Young people aged 15 to 25", src: "ai" }],
      solution: { t: desc || "A programme of workshops and public events", src: desc ? "user" : "ai" },
      activities: [{ t: "Workshops with the target groups", src: "ai" }, { t: "Final public event", src: "ai" }],
      results: [{ t: "A guide for practitioners", src: "ai" }], indicators: [{ t: "Number of participants (target 150)", src: "ai" }],
      impact: { t: "Lasting cooperation between local institutions and civil society", src: "ai" },
      partners: [{ t: "Local school, RS: hosts workshops", src: "ai" }, { t: "Partner from Croatia already agreed to co-organise", src: "user" }],
      duration: { t: "12 months, one full school year", src: "ai" }, budget: [{ t: "Staff: coordination and trainers", src: "ai" }, { t: "Travel: 4,000 EUR", src: "ai" }],
    }, questions: [{ q: "Which partner organisations have already agreed to take part?", field: "partners" }, { q: "How many people does your organisation reach each year now?", field: "targetGroups" }] });
  }
  if (/project ideation agent/.test(sys)) {
    const id = (sys.match(/copied from this list: (\S+?)\./) || [])[1];
    return JSON.stringify({ ideas: [{ callId: id, title: "Local skills lab", concept: "A skills lab run with schools and the municipality.", problem: "Few training places for young people.", solution: "Weekly lab sessions.", objectives: ["Train 120 young people by month 12", "Open 1 lab by month 3"], targetGroups: ["young people"], activities: ["Lab sessions"], expectedResults: ["Lab open"], potentialPartners: ["School (RS)"], whyItFits: "Matches the call's focus on skills.", fit: { alignment: 4, priorities: 3, feasibility: 4, impact: 3, reasons: "Concrete and small." } }] });
  }
  if (/You score ONE award criterion/.test(sys)) {
    // The scripted evaluator quotes the first long sentence of the first two parts it was given; the criterion on
    // sustainability gets no quote and is marked insufficient, so the page shows both cases.
    const m = sys.match(/CRITERION: (.+?) \(score 0 to (\d+(?:\.\d)?)/) || [];
    const max = +m[2] || 5, name = m[1] || "criterion";
    const app = (user.match(/<application>\n([\s\S]*?)\n<\/application>/) || [])[1] || "";
    const parts = [...app.matchAll(/^\[([^\]]+)\][^\n]*\n([^\n]+)/gm)].map((x) => ({ part: x[1], text: x[2] }));
    const evidence = parts.map((p) => ({ part: p.part, quote: (sentences(p.text).find((x) => x.split(/\s+/).length >= 10) || "").replace(/\.$/, "") })).filter((x) => x.quote).slice(0, 2);
    const weak = /^Sustainability/.test(name);
    return JSON.stringify({ score: weak ? Math.round(max * 0.45) : Math.round(max * 0.7), justification: `Scripted assessment of ${name}.`,
      evidence: weak ? [] : evidence, strengths: weak ? [] : ["The objectives are quantified."], weaknesses: ["Scripted weakness for " + name + "."], missing: weak ? ["A financing plan for the labs after the project."] : [],
      assumptions: ["The internship agreements are signed in the first year."], insufficient: weak, recommendations: ["Name how each result is financed after month 36."],
      headline: `Scripted headline for ${name}.`, fixes: parts.slice(0, 1).map((p) => ({ part: p.part, change: "State who pays for the labs after the project and from which budget." })) });
  }
  return "{}";
}
// Test only: answers queued by a browser test (POST /__script) are given first, in order, to the next model requests.
const queued = [];
// Test only (PC-02): websites a browser test registers (POST /__site {url, html}); the server reads them instead of the
// network. PCFA-10 (AUD09-N06): any other address is refused like an unreachable host (TypeError "fetch failed"), never
// fetched; with E2E_OUTBOUND_LOG set, each refused address is logged ("refused\t<host>") for the browser runner's report.
const SITES = new Map();
const outbound = (host) => { if (process.env.E2E_OUTBOUND_LOG) try { appendFileSync(process.env.E2E_OUTBOUND_LOG, `refused\t${host}\n`); } catch {} };
const isLocal = (host) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/i.test(host);
// The test server never reaches the network: every fetch of this process to a host that is not localhost is refused.
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => {
  let host = ""; try { host = new URL(u instanceof Request ? u.url : String(u)).host; } catch {}
  if (!isLocal(host)) { outbound(host || String(u).slice(0, 80)); return Promise.reject(new TypeError("fetch failed (test server: network refused)")); }
  return realFetch(u, o);
};
const siteFetch = async (u, o) => {
  const s = String(u), host = (() => { try { return new URL(s).host; } catch { return ""; } })();
  if (![...SITES.keys()].some((k) => new URL(k).host === host)) return fetch(u, o);   // refused above unless localhost
  if (new URL(s).pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
  // a registered value is HTML text, or (onboarding journey) {body, type} for a file such as a PDF linked on the site
  const v = SITES.get(s);
  if (v && typeof v === "object") return new Response(v.body, { headers: { "content-type": v.type || "application/octet-stream" } });
  return SITES.has(s) ? new Response(v, { headers: { "content-type": "text/html; charset=utf-8" } }) : new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
};
const env = {
  DB: mockD1(), ASSETS: mockAssets(), DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: `http://localhost:${port}`, ADMIN_EMAILS: process.env.ADMIN_EMAILS || "",
  // the daily AI allowance per user (default 20 in src/org/usage.js); a longer browser journey sets a higher one
  ...(process.env.ORG_AI_PER_USER ? { ORG_AI_PER_USER: process.env.ORG_AI_PER_USER } : {}),
  // Test-only fingerprint secret (src/org/fingerprint.js); E2E_NO_FP_KEY=1 starts the server without one (fail-closed check).
  ...(process.env.E2E_NO_FP_KEY === "1" ? {} : { ORG_FINGERPRINT_KEY: TEST_FINGERPRINT_KEY }),
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: queued.length ? queued.shift() : answer(input) }, { response: "", usage: { prompt_tokens: 2000, completion_tokens: 500 } }]); } },
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  // Test only (PCFA-09): with E2E_REQUEST_LOG set, every request this server answers is logged (status, method, path), so the
  // browser runner can report the localhost requests of a suite next to the blocked external ones.
  if (process.env.E2E_REQUEST_LOG) res.on("finish", () => { try { appendFileSync(process.env.E2E_REQUEST_LOG, `${res.statusCode}\t${req.method}\t${url.pathname}\n`); } catch {} });
  if (url.pathname.startsWith("/api/") && !/^\/api\/(chat|health|pass|query-en|translate-text)$/.test(url.pathname)) {
    const body = ["GET", "HEAD"].includes(req.method) ? undefined : await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b))); });
    const r = await handleApi({ request: new Request(url, { method: req.method, headers: req.headers, body }), env, now: Date.now(), fetchImpl: siteFetch });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  // Test only: a complete CBHE application (test/fixtures/cbhe-application-2027.json) as a saved idea of the user's first organisation.
  if (url.pathname === "/__seed-cbhe" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    const { rubricFor } = await import("../../site/org/rubric.js");
    const { templateFor, unitsOf } = await import("../../site/org/templates.js");
    const rd = (f) => JSON.parse(readFileSync(path.join(ROOT, f), "utf8"));
    const fx = rd("test/fixtures/cbhe-application-2027.json"), crit = rd("site/org/criteria.json"), forms = rd("site/org/forms.json"), g27 = rd("test/fixtures/site/org/erasmus-2027.json");
    const rb = rubricFor({ id: fx.callId, programme: "ERASMUS" }, crit, { 2027: g27 });
    const tpl = templateFor(fx.callId, crit, forms, rb), units = unitsOf(tpl, fx.plan, "en"), now = Date.now();
    const sections = Object.fromEntries(units.map((u) => [u.key, { title: u.title, text: fx.sections[u.key] || "" }]));
    // Remediation 12 (closure 2026-12-09): stamp: true seeds a draft as current code makes it (gate stamp, X5); without it
    // the draft is one made before Remediation 12, which the evaluation refuses (409 stale_artifact).
    const { GATE_POLICY } = await import("../../src/org/policy.js");
    const draft = { ...(q.noRubric ? {} : { rubric: rb }), ...(q.stamp ? { gp: GATE_POLICY } : {}), v: 2, template: tpl.key, tpl, lang: "en", facts: { lang: "en", partners: [], trl: {}, durationMonths: 36 }, participants: fx.participants,
      plan: fx.plan, sections, runs: units.length, allowance: units.length * 2 + 4, at: now, title: fx.title, call: { id: fx.callId, title: "Capacity building in the field of higher education - Neighbourhood East", programme: "ERASMUS", deadline: "2027-02-09" } };
    const user = env.DB._db.prepare("SELECT id FROM users WHERE email = ?").get(q.email);
    const org = env.DB._db.prepare("SELECT org_id FROM org_members WHERE user_id = ? LIMIT 1").get(user.id);
    const id = "idea-cbhe-" + now;
    env.DB._db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at, proposal) VALUES (?, ?, 'seed', ?, 1, 'saved', ?, ?, 'en', ?, ?, ?, ?, ?, ?)")
      .run(id, org.org_id, fx.callId, JSON.stringify({ callId: fx.callId, title: fx.plan.title, concept: fx.plan.summary, objectives: fx.plan.objectives.map((o) => o.text) }), JSON.stringify({ score: 80, status: "potential" }),
        q.profileVersion || 2, draft.call.title, user.id, now, now, JSON.stringify(draft));
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id, units: units.map((u) => u.key) })); return;
  }
  // Test only (Remediation 12, IA-01 browser test): an idea for the CBHE call, made by current code (gate stamp), with
  // no application draft yet, so the page offers the applicant's facts form.
  if (url.pathname === "/__seed-idea" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    const { GATE_POLICY } = await import("../../src/org/policy.js");
    const fx = JSON.parse(readFileSync(path.join(ROOT, "test/fixtures/cbhe-application-2027.json"), "utf8"));
    const user = env.DB._db.prepare("SELECT id FROM users WHERE email = ?").get(q.email);
    const org = q.orgId ? { org_id: q.orgId } : env.DB._db.prepare("SELECT org_id FROM org_members WHERE user_id = ? LIMIT 1").get(user.id);
    const id = "idea-r12-" + Date.now(), now = Date.now();
    env.DB._db.prepare("INSERT INTO project_ideas (id, org_id, batch_id, call_id, rank, status, idea, match, lang, profile_version, call_title, created_by, created_at, updated_at) VALUES (?, ?, 'seed', ?, 1, 'saved', ?, ?, 'en', ?, ?, ?, ?, ?)")
      .run(id, org.org_id, fx.callId, JSON.stringify({ callId: fx.callId, title: fx.plan.title, concept: fx.plan.summary, objectives: fx.plan.objectives.map((o) => o.text), gp: GATE_POLICY }), JSON.stringify({ score: 80, status: "potential" }),
        q.profileVersion || 2, "Capacity building in the field of higher education - Neighbourhood East", user.id, now, now);
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id })); return;
  }
  // Test only: a stored profile version written as the earlier production code wrote it (legacy records, no statuses),
  // and optionally an official check stored without the trust-policy marker, for the given organisation.
  if (url.pathname === "/__seed-profile" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    const d = env.DB._db, now = Date.now();
    const owner = d.prepare("SELECT user_id FROM org_members WHERE org_id = ? AND role = 'owner'").get(q.orgId).user_id;
    const v = d.prepare("SELECT profile_version AS v FROM organizations WHERE id = ?").get(q.orgId).v + 1;
    d.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)").run(q.orgId, v, JSON.stringify(q.profile), JSON.stringify(Object.keys(q.profile).filter((k) => !k.startsWith("_"))), owner, now);
    d.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(v, q.orgId);
    if (q.check) d.prepare("INSERT INTO official_checks (org_id, call_id, profile_version, source_url, source_title, source_verified, result, model, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(q.orgId, q.check.callId, v, q.check.url || "", q.check.title || "", "", JSON.stringify(q.check.result), "seeded", owner, now - 3600000);
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ version: v })); return;
  }
  // Test only (PCFA-10): the browser runner's probe checks that this server refuses the network (198.51.100.1 is TEST-NET-2).
  if (url.pathname === "/__outbound-probe") {
    let result; try { await fetch("http://198.51.100.1/isolation-probe"); result = "reached"; } catch (e) { result = /network refused/.test(String(e && e.message)) ? "refused" : "error: " + String(e && e.message).slice(0, 80); }
    res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ result }));
  }
  if (url.pathname === "/__script" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    if (q.reset === true) queued.length = 0;   // a scenario that starts with no leftover answers of earlier scenarios
    for (const a of q.answers || []) queued.push(typeof a === "string" ? a : JSON.stringify(a));
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ queued: queued.length })); return;
  }
  // Test only (remediation 6, A5-5): switch the server's fingerprint key to the second test key, or remove it, so a
  // browser test can read a document under one key and check the page under another. {key: 1 | 2 | null}.
  if (url.pathname === "/__key" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    if (q.key === 1) env.ORG_FINGERPRINT_KEY = TEST_FINGERPRINT_KEY; else if (q.key === 2) env.ORG_FINGERPRINT_KEY = TEST_FINGERPRINT_KEY_2; else delete env.ORG_FINGERPRINT_KEY;
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ key: q.key ?? null })); return;
  }
  if (url.pathname === "/__site" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    SITES.set(q.url, q.file ? { body: q.file, type: q.type } : q.html);
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ sites: SITES.size })); return;
  }
  // Test only (PC-02): set the attribution policy version a stored reading was made under ({run, apv}; apv null removes
  // it; a string is stored as a string), as a reading made by earlier code would carry.
  if (url.pathname === "/__run-apv" && req.method === "POST") {
    const q = JSON.parse(await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b).toString() || "{}")); }));
    const d = env.DB._db;
    if (q.apv === null) d.prepare("UPDATE extractions SET fields = json_remove(fields, '$._apv') WHERE id = ?").run(q.run);
    else d.prepare("UPDATE extractions SET fields = json_set(fields, '$._apv', ?) WHERE id = ?").run(q.apv, q.run);
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(d.prepare("SELECT json_extract(fields, '$._apv') AS apv, json_type(fields, '$._apv') AS t FROM extractions WHERE id = ?").get(q.run))); return;
  }
  if (url.pathname === "/__seen") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(seen.map((s) => s.messages))); return; }
  let p = path.join(ROOT, "site", decodeURIComponent(url.pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!existsSync(p)) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); res.end(readFileSync(p));
}).listen(port, () => console.log("local test server on http://localhost:" + port));
