// Blind set 2 (PR #48 review, 30 Nov 2026): relevance (P@5, R@10 against the judged pool) and, separately, formal eligibility of the top 10 for the
// scenario's own country (Y, P, C, N from the frozen index), plus the country the ranker detected.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
//   node test/eval/blind2/eval-blind2.mjs <core.js> [<core.js> ...]   (for example main and the branch, each from a git worktree)
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "../../..");
const L = JSON.parse(readFileSync(path.join(HERE, "labels-blind2.json"), "utf8"));
const cores = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(ROOT, "src/core.js")];
const indexText = execFileSync("git", ["-C", ROOT, "show", `${L.indexCommit}:site/data/index.json`], { maxBuffer: 64 << 20 }).toString("utf8");
const now = Date.parse(L.now);
for (const core of cores) {
  const dir = path.dirname(path.dirname(path.resolve(core)));
  const C = await import(pathToFileURL(path.resolve(core)).href);
  const { parseGlossary } = await import(pathToFileURL(dir + "/site/org/query.js").href);
  const gloss = parseGlossary(JSON.parse(readFileSync(dir + "/site/org/glossary-sr-en.json", "utf8")));
  const index = JSON.parse(indexText); const by = Object.fromEntries(index.calls.map((c) => [c.id, c]));
  console.log(`\n== ${core}`);
  const T = { p5: 0, r10: 0, r10e: 0, ne: 0, n: 0, el: { Y: 0, P: 0, C: 0, N: 0 }, hits: 0, relN: 0 };
  for (const s of L.scenarios) {
    const b = C.buildMessages(index, C.cleanRequest({ messages: [{ role: "user", content: s.q }], profile: {}, lang: s.lang }), now, { gloss });
    const hits = b.hits.slice(0, 10), ci = index.countries.indexOf(s.country);
    const rel = (id) => (s.relevant[id] || 0) > 0, open = Object.keys(s.relevant).filter((id) => by[id]);
    const p5 = hits.slice(0, 5).filter(rel).length / 5, r10 = open.length ? hits.filter(rel).length / open.length : 0;
    const openE = open.filter((id) => by[id].e[ci] !== "N");   // relevant and not closed to the scenario's country
    if (openE.length) { T.r10e += hits.filter((id) => openE.includes(id)).length / openE.length; T.ne++; }
    const el = { Y: 0, P: 0, C: 0, N: 0 }; for (const id of hits) el[by[id].e[ci]]++;
    const miss = open.filter((id) => !hits.includes(id)).map((id) => `${id}(g${s.relevant[id]}, ${by[id].e[ci]})`);
    T.p5 += p5; T.r10 += r10; T.n++; T.hits += hits.length; for (const k in el) T.el[k] += el[k];
    console.log(`  ${s.id.padEnd(24)} detected ${String(b.country).padEnd(4)} calls ${String(b.hits.length).padStart(2)} P@5 ${p5.toFixed(2)} R@10 ${r10.toFixed(2)} | top10 for ${s.country}: Y${el.Y} P${el.P} C${el.C} N${el.N}${miss.length ? " | missed: " + miss.join(", ") : ""}`);
  }
  console.log(`  blind2 (${T.n}): calls ${(T.hits / T.n).toFixed(1)}  P@5 ${(T.p5 / T.n).toFixed(2)}  R@10 ${(T.r10 / T.n).toFixed(2)}  R@10 over relevant calls open to the country ${(T.r10e / T.ne).toFixed(2)} (${T.ne} scenarios)  | top-10 eligibility for the scenario country: Y ${T.el.Y}  P ${T.el.P}  C ${T.el.C}  N ${T.el.N}`);
}
