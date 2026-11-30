// Judging pool for the blind2 set, as it was built on 30 Nov 2026 (kept as the record of how the pool was made): top 10 of main and of the PR #48 head, plus the 10 open calls that match most probe
// keywords (title, keywords and excerpt). Printed in a fixed shuffled order without saying which ranking found a call.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
//   node test/eval/blind2/pool.mjs <main checkout> <branch checkout>   (writes pools.json and prints the shuffled pools)
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [MAIN, HEAD] = process.argv.slice(2);
const L = JSON.parse(readFileSync(HEAD + "/test/eval/retrieval-labels.json", "utf8"));
const Q = JSON.parse(readFileSync(path.join(HERE, "questions.json"), "utf8"));
const P = JSON.parse(readFileSync(path.join(HERE, "probe.json"), "utf8"));
const indexText = execFileSync("git", ["-C", HEAD, "show", `${L.indexCommit}:site/data/index.json`], { maxBuffer: 64 << 20 }).toString("utf8");
const now = Date.parse(L.now);
async function ranker(dir) {
  const core = await import(pathToFileURL(dir + "/src/core.js").href);
  const { parseGlossary } = await import(pathToFileURL(dir + "/site/org/query.js").href);
  const gloss = parseGlossary(JSON.parse(readFileSync(dir + "/site/org/glossary-sr-en.json", "utf8")));
  return { core, gloss, index: JSON.parse(indexText) };
}
const m = await ranker(MAIN), h = await ranker(HEAD);
const idx = JSON.parse(indexText);
const open = idx.calls.filter((c) => (c.dl || []).some((d) => Date.parse(String(d).slice(0, 10) + "T23:59:59Z") > now));
const top = (r, s) => r.core.buildMessages(r.index, r.core.cleanRequest({ messages: [{ role: "user", content: s.q }], profile: {}, lang: s.lang }), now, { gloss: r.gloss }).hits.slice(0, 10);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pools = {};
for (const s of Q.scenarios) {
  const txt = (c) => [c.t, (c.k || []).join(" "), c.ta || "", c.x || ""].join(" ").toLowerCase();
  const probe = open.map((c) => [c.id, P[s.id].filter((w) => txt(c).includes(w.toLowerCase())).length]).filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0]);
  const ids = [...new Set([...top(m, s), ...top(h, s), ...probe])].sort().map((id) => [rnd(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  pools[s.id] = ids;
}
writeFileSync(path.join(HERE, "pools.json"), JSON.stringify(pools, null, 1));
const by = Object.fromEntries(idx.calls.map((c) => [c.id, c]));
for (const s of Q.scenarios) {
  console.log(`\n### ${s.id}: ${s.q}`);
  for (const id of pools[s.id]) { const c = by[id]; console.log(`- ${id} | ${c.t.slice(0, 110)} | ${c.ta || ""} | ${String(c.x || "").replace(/\s+/g, " ").slice(0, 170)}`); }
}
