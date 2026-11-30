// Local test server for the organisation pages (not used in production, not part of npm test).
//   node test/e2e/server.mjs [port]
// Serves site/ and answers /api/* with the real API code (src/org/api.js) on an in-memory D1 (node:sqlite) and a
// scripted stand-in for the model: it builds its answers from the text in the request, so the pages, the server checks
// and the storage can be exercised end to end without an AI provider. It says nothing about the quality of real model
// answers. Sign-in uses the development link (DEV_LOGIN_LINKS=1).
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { handleApi } from "../../src/org/api.js";
import { mockD1, mockAssets, sseStream, ROOT } from "../mocks.js";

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
  return "{}";
}
const env = {
  DB: mockD1(), ASSETS: mockAssets(), DEV_LOGIN_LINKS: "1", EMAIL_LOGIN: "1", SITE_URL: `http://localhost:${port}`, ADMIN_EMAILS: process.env.ADMIN_EMAILS || "",
  AI: { run: async (model, input) => { seen.push(input); return sseStream([{ response: answer(input) }, { response: "", usage: { prompt_tokens: 2000, completion_tokens: 500 } }]); } },
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname.startsWith("/api/") && !/^\/api\/(chat|health|pass|query-en|translate-text)$/.test(url.pathname)) {
    const body = ["GET", "HEAD"].includes(req.method) ? undefined : await new Promise((ok) => { const b = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(Buffer.concat(b))); });
    const r = await handleApi({ request: new Request(url, { method: req.method, headers: req.headers, body }), env, now: Date.now() });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  if (url.pathname === "/__seen") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(seen.map((s) => s.messages))); return; }
  let p = path.join(ROOT, "site", decodeURIComponent(url.pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!existsSync(p)) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); res.end(readFileSync(p));
}).listen(port, () => console.log("local test server on http://localhost:" + port));
