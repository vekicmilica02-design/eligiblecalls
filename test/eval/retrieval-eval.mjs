// Retrieval quality of the assistant's call ranking against judged scenarios. Not part of npm test: the open calls
// change every two hours, so the judgements hold for one frozen index (retrieval-labels.json "indexCommit"; the
// script reads it from git unless an index file is given).
//   node test/eval/retrieval-eval.mjs [--index index.json] [--core src/core.js ...] [--set dev|tune|test] [--verbose]
// Several --core arguments compare rankings (for example main and the branch, each from a git worktree).
// Per scenario: calls passed to the model, P@5, precision of the passed list, recall@10 (relevant = graded 1 or 2,
// recall against the judged pool), calls in the top 10 that were never judged, and the negative checks: calls not open
// to Serbia, calls written for another world region, procurement or programme co-fund calls for an applicant that
// cannot apply, cancelled topics. AI-generated and person-verified labels are reported separately.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const opt = (k) => { const out = []; argv.forEach((a, i) => { if (a === k && argv[i + 1]) out.push(argv[i + 1]); }); return out; };
const L = JSON.parse(readFileSync(path.join(ROOT, "test/eval/retrieval-labels.json"), "utf8"));
const indexText = opt("--index")[0] ? readFileSync(opt("--index")[0], "utf8")
  : execFileSync("git", ["-C", ROOT, "show", `${L.indexCommit}:site/data/index.json`], { maxBuffer: 64 << 20 }).toString("utf8");
const cores = opt("--core").length ? opt("--core") : [path.join(ROOT, "src/core.js")];
const sets = opt("--set").length ? opt("--set") : ["dev", "tune", "test"];
const verbose = argv.includes("--verbose");
const now = Date.parse(L.now);
const REGION = /\b(africa|african|sub-saharan|latin america|caribbean|asia|pacific|neighbo(u)?rhood east|south mediterranean|eastern partnership|ukraine|moldova|canada)\b/i;

for (const core of cores) {
  const coreDir = path.dirname(path.dirname(path.resolve(core)));
  const { buildMessages, cleanRequest } = await import(pathToFileURL(path.resolve(core)).href);
  const { parseGlossary } = await import(pathToFileURL(path.join(coreDir, "site/org/query.js")).href);
  const gloss = parseGlossary(JSON.parse(readFileSync(path.join(coreDir, "site/org/glossary-sr-en.json"), "utf8")));
  const index = JSON.parse(indexText);   // a fresh copy per ranking: rank() adds its own fields to the index
  const byId = Object.fromEntries(index.calls.map((c) => [c.id, c]));
  const rs = index.countries.indexOf("RS");
  console.log(`\n== ${core}`);
  for (const set of sets) {
    for (const which of ["ai", "verified"]) {
      const tot = { p5: 0, p10: 0, r10: 0, n: 0, rel: 0, irr: 0, unj: 0, hits: 0, notRS: 0, region: 0, proc: 0, cancelled: 0, chars: 0, neg: 0, negHits: 0 };
      for (const s of L.scenarios.filter((x) => x.set === set)) {
        const labels = which === "ai" ? s.relevant : s.verified;
        if (!labels) continue;
        const req = cleanRequest({ messages: [{ role: "user", content: s.q }], profile: {}, lang: s.lang || "en" });
        const b = buildMessages(index, req, now, { gloss });
        const hits = b.hits.slice(0, 10);
        const rel = (id) => (labels[id] || 0) > 0;
        const judged = new Set([...(s.judged || []), ...Object.keys(labels)]);
        const notRS = hits.filter((id) => byId[id] && byId[id].e[rs] === "N").length;
        const region = hits.filter((id) => byId[id] && REGION.test(byId[id].t) && !/western balkans/i.test(byId[id].t)).length;
        const proc = hits.filter((id) => byId[id] && /Procurement|^Programme Cofund/.test(byId[id].ta || "") && !/municipal|public (hospital|utility)|javno komunalno/i.test(s.q)).length;
        const cancelled = hits.filter((id) => /CANCELLED/i.test(id)).length;
        const unj = hits.filter((id) => !judged.has(id)).length;
        Object.assign(tot, { notRS: tot.notRS + notRS, region: tot.region + region, proc: tot.proc + proc, cancelled: tot.cancelled + cancelled, unj: tot.unj + unj, chars: tot.chars + b.messages[0].content.length });
        const open = Object.keys(labels).filter((id) => labels[id] > 0 && byId[id]);
        if (!open.length) {   // nothing relevant is open: fewer calls passed is better
          tot.neg++; tot.negHits += hits.length;
          if (verbose) console.log(`  ${s.id.padEnd(18)} calls ${String(b.hits.length).padStart(2)}  (no relevant call open)  unjudged ${unj}`);
          continue;
        }
        const p5 = hits.slice(0, 5).filter(rel).length / 5, p10 = hits.length ? hits.filter(rel).length / hits.length : 0;
        const r10 = hits.filter(rel).length / open.length;
        Object.assign(tot, { p5: tot.p5 + p5, p10: tot.p10 + p10, r10: tot.r10 + r10, n: tot.n + 1, rel: tot.rel + hits.filter(rel).length, irr: tot.irr + hits.filter((id) => judged.has(id) && !rel(id)).length, hits: tot.hits + hits.length });
        if (verbose) console.log(`  ${s.id.padEnd(18)} calls ${String(b.hits.length).padStart(2)}  P@5 ${p5.toFixed(2)}  Prec ${p10.toFixed(2)}  R@10 ${r10.toFixed(2)}  relevant ${hits.filter(rel).length}/${open.length}  unjudged ${unj}  notRS ${notRS} region ${region} proc ${proc}  country ${b.country}`);
      }
      const n = tot.n + tot.neg;
      if (!n) { if (which === "verified") console.log(`  ${set}: no scenario has person-verified labels`); continue; }
      const m = (x) => (tot.n ? x / tot.n : 0).toFixed(2);
      console.log(`  ${set} ${which === "ai" ? "AI labels" : "VERIFIED"} (${tot.n} scored${tot.neg ? `, ${tot.neg} with nothing relevant open: ${(tot.negHits / tot.neg).toFixed(1)} calls passed` : ""}): calls ${(tot.hits / Math.max(1, tot.n)).toFixed(1)}  P@5 ${m(tot.p5)}  Prec ${m(tot.p10)}  R@10 ${m(tot.r10)}  relevant ${tot.rel}  judged-irrelevant ${tot.irr}  unjudged ${tot.unj}  notRS ${tot.notRS} region ${tot.region} proc ${tot.proc} cancelled ${tot.cancelled}  prompt ${Math.round(tot.chars / n)} chars`);
    }
  }
}
