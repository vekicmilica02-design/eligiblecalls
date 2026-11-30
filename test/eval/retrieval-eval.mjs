// Retrieval quality of the assistant's call ranking against judged scenarios. Not part of npm test: the open calls
// change every two hours, so the judgements hold for one frozen index (the labels file's "indexCommit"; the script
// reads it from git unless an index file is given).
//   node test/eval/retrieval-eval.mjs [--labels file.json] [--index index.json] [--core src/core.js ...] [--set dev|tune|test]
//                                     [--verbose] [--missed] [--by]
// Label files: test/eval/retrieval-labels.json (sets dev, tune, test; used for tuning) and test/eval/retrieval-v2.json
// (one blind set, written before the search-quality changes and not used for tuning).
// Several --core arguments compare rankings (for example main and the branch, each from a git worktree).
// Per scenario: calls passed to the model, P@5 and P@10 (relevant calls among the first 5 and 10 places, a fixed
// denominator), precision of the passed list, recall@10 (relevant = graded 1 or 2, against the judged pool), relevant
// calls missed, calls never judged, and the negative checks: calls not open to Serbia, calls written for another world
// region, procurement or programme co-fund calls for an applicant that cannot apply, cancelled topics.
// AI-generated labels ("relevant") and person-verified labels ("verified") are reported separately; --by breaks the
// results down by organisation type and sector (scenarios that carry orgType and sector).
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const opt = (k) => { const out = []; argv.forEach((a, i) => { if (a === k && argv[i + 1]) out.push(argv[i + 1]); }); return out; };
const L = JSON.parse(readFileSync(opt("--labels")[0] || path.join(ROOT, "test/eval/retrieval-labels.json"), "utf8"));
const indexText = opt("--index")[0] ? readFileSync(opt("--index")[0], "utf8")
  : execFileSync("git", ["-C", ROOT, "show", `${L.indexCommit}:site/data/index.json`], { maxBuffer: 64 << 20 }).toString("utf8");
const cores = opt("--core").length ? opt("--core") : [path.join(ROOT, "src/core.js")];
const allSets = [...new Set(L.scenarios.map((s) => s.set || "blind"))];
const sets = opt("--set").length ? opt("--set") : allSets;
const verbose = argv.includes("--verbose"), showMissed = argv.includes("--missed"), byGroup = argv.includes("--by");
const now = Date.parse(L.now);
const REGION = /\b(africa|african|sub-saharan|latin america|caribbean|asia|pacific|neighbo(u)?rhood east|south mediterranean|eastern partnership|ukraine|moldova|canada)\b/i;
const fx = (v) => v.toFixed(2);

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
      const groups = new Map();
      const tot = () => ({ p5: 0, p10: 0, prec: 0, r10: 0, n: 0, rel: 0, irr: 0, unj: 0, hits: 0, missed: 0, notRS: 0, region: 0, proc: 0, cancelled: 0, chars: 0, neg: 0, negHits: 0, unlabelled: 0 });
      const all = tot();
      const add = (t, k, v) => { t[k] += v; };
      for (const s of L.scenarios.filter((x) => (x.set || "blind") === set)) {
        const labels = which === "ai" ? s.relevant : s.verified;
        const keys = [all, ...(byGroup && s.orgType ? [["type " + s.orgType], ["sector " + s.sector]].map(([g]) => { if (!groups.has(g)) groups.set(g, tot()); return groups.get(g); }) : [])];
        if (!labels) { if (which === "ai") all.unlabelled++; continue; }
        const req = cleanRequest({ messages: [{ role: "user", content: s.q }], profile: {}, lang: s.lang || "en" });
        const b = buildMessages(index, req, now, { gloss });
        const hits = b.hits.slice(0, 10);
        const rel = (id) => (labels[id] || 0) > 0;
        const judged = new Set([...(s.judged || []), ...Object.keys(labels)]);
        const notRS = hits.filter((id) => byId[id] && byId[id].e[rs] === "N").length;
        const region = hits.filter((id) => byId[id] && REGION.test(byId[id].t) && !/western balkans/i.test(byId[id].t)).length;
        const proc = hits.filter((id) => byId[id] && /Procurement|^Programme Cofund/.test(byId[id].ta || "") && !/municipal|hospital|bolnic|public (utility|body)|javno komunalno|opstin|opštin/i.test(s.q)).length;
        const cancelled = hits.filter((id) => /CANCELLED/i.test(id)).length;
        const unj = hits.filter((id) => !judged.has(id)).length;
        for (const t of keys) Object.entries({ notRS, region, proc, cancelled, unj, chars: b.messages[0].content.length }).forEach(([k, v]) => add(t, k, v));
        const open = Object.keys(labels).filter((id) => labels[id] > 0 && byId[id]);
        if (!open.length) {   // nothing relevant is open: fewer calls passed is better
          for (const t of keys) { t.neg++; t.negHits += hits.length; }
          if (verbose) console.log(`  ${s.id.padEnd(24)} calls ${String(b.hits.length).padStart(2)}  (no relevant call open)  unjudged ${unj}  notRS ${notRS} region ${region} proc ${proc}`);
          continue;
        }
        const got = hits.filter(rel).length, miss = open.filter((id) => !hits.includes(id));
        const p5 = hits.slice(0, 5).filter(rel).length / 5, p10 = got / 10, prec = hits.length ? got / hits.length : 0, r10 = got / open.length;
        for (const t of keys) Object.entries({ p5, p10, prec, r10, n: 1, rel: got, irr: hits.filter((id) => judged.has(id) && !rel(id)).length, hits: hits.length, missed: miss.length }).forEach(([k, v]) => add(t, k, v));
        if (verbose) console.log(`  ${s.id.padEnd(24)} calls ${String(b.hits.length).padStart(2)}  P@5 ${fx(p5)}  P@10 ${fx(p10)}  Prec ${fx(prec)}  R@10 ${fx(r10)}  relevant ${got}/${open.length}  unjudged ${unj}  notRS ${notRS} region ${region} proc ${proc}  country ${b.country}`);
        if (showMissed && miss.length) console.log(`      missed: ${miss.map((id) => `${id} (${labels[id]})`).join(", ")}`);
      }
      const line = (name, t) => {
        const m = (x) => fx(t.n ? x / t.n : 0);
        return `  ${name} (${t.n} scored${t.neg ? `, ${t.neg} with nothing relevant open: ${(t.negHits / t.neg).toFixed(1)} calls passed` : ""}): calls ${(t.hits / Math.max(1, t.n)).toFixed(1)}  P@5 ${m(t.p5)}  P@10 ${m(t.p10)}  Prec ${m(t.prec)}  R@10 ${m(t.r10)}  relevant ${t.rel}  missed ${t.missed}  judged-irrelevant ${t.irr}  unjudged ${t.unj}  notRS ${t.notRS} region ${t.region} proc ${t.proc} cancelled ${t.cancelled}`;
      };
      if (!all.n && !all.neg) {
        if (which === "verified") console.log(`  ${set}: no scenario has person-verified labels`);
        else if (all.unlabelled) console.log(`  ${set}: ${all.unlabelled} scenarios without labels yet`);
        continue;
      }
      console.log(line(`${set} ${which === "ai" ? "AI labels" : "VERIFIED"}`, all) + `  prompt ${Math.round(all.chars / Math.max(1, all.n + all.neg))} chars`);
      if (byGroup) for (const [g, t] of [...groups].sort()) if (t.n || t.neg) console.log("    " + line(g, t).trim());
    }
  }
}
