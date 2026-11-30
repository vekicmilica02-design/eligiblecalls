// Retrieval quality of the assistant's call ranking against judged scenarios. Not part of npm test: the open calls
// change every two hours, so the numbers hold for the index the judgements were made on (see retrieval-labels.json).
//   node test/eval/retrieval-eval.mjs [index.json] [core.js]
// Prints, per scenario, the calls passed to the model, P@5, precision of the passed list, recall@10 (relevant = judged 1 or 2) and the
// negative checks: calls not open to Serbia, calls written for another world region, procurement or programme
// co-fund calls offered to an applicant that cannot apply for them, cancelled topics.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const [idxPath = path.join(ROOT, "site/data/index.json"), corePath = path.join(ROOT, "src/core.js")] = process.argv.slice(2);
const { buildMessages, cleanRequest } = await import(path.resolve(corePath));
const { parseGlossary } = await import(path.join(ROOT, "site/org/query.js"));
const index = JSON.parse(readFileSync(idxPath, "utf8"));
const gloss = parseGlossary(JSON.parse(readFileSync(path.join(ROOT, "site/org/glossary-sr-en.json"), "utf8")));
const L = JSON.parse(readFileSync(path.join(ROOT, "test/eval/retrieval-labels.json"), "utf8"));
const now = Date.parse(L.now);
const byId = Object.fromEntries(index.calls.map((c) => [c.id, c]));
const rs = index.countries.indexOf("RS");
const REGION = /\b(africa|african|sub-saharan|latin america|caribbean|asia|pacific|neighbo(u)?rhood east|south mediterranean|eastern partnership|ukraine|moldova|canada)\b/i;
const tot = { p5: 0, p10: 0, r10: 0, n: 0, rel: 0, irr: 0, hits: 0, notRS: 0, region: 0, proc: 0, cancelled: 0, chars: 0 };
for (const s of L.scenarios) {
  if (!s.relevant) continue;
  const req = cleanRequest({ messages: [{ role: "user", content: s.q }], profile: {}, lang: "en" });
  const b = buildMessages(index, req, now, { gloss });
  const hits = b.hits.slice(0, 10);
  const rel = (id) => (s.relevant[id] || 0) > 0;
  const open = Object.keys(s.relevant).filter((id) => byId[id]);
  // P@5 over the first five; Prec: share of relevant calls among all calls passed (up to 10), since the old ranking
  // passed 8 and the new one passes between 3 and 10.
  const p5 = hits.slice(0, 5).filter(rel).length / 5, p10 = hits.length ? hits.filter(rel).length / hits.length : 0;
  const r10 = open.length ? hits.filter(rel).length / open.length : 1;
  const notRS = hits.filter((id) => byId[id] && byId[id].e[rs] === "N").length;
  const region = hits.filter((id) => byId[id] && REGION.test(byId[id].t) && !/western balkans/i.test(byId[id].t)).length;
  const proc = hits.filter((id) => byId[id] && /Procurement|^Programme Cofund/.test(byId[id].ta || "") && !/municipal/i.test(s.q)).length;
  const cancelled = hits.filter((id) => /CANCELLED/i.test(id)).length;
  Object.assign(tot, { p5: tot.p5 + p5, p10: tot.p10 + p10, r10: tot.r10 + r10, n: tot.n + 1, rel: tot.rel + hits.filter(rel).length, irr: tot.irr + hits.filter((id) => !rel(id)).length, hits: tot.hits + hits.length, notRS: tot.notRS + notRS, region: tot.region + region, proc: tot.proc + proc, cancelled: tot.cancelled + cancelled, chars: tot.chars + b.messages[0].content.length });
  console.log(`${s.id.padEnd(13)} calls ${String(b.hits.length).padStart(2)}  P@5 ${p5.toFixed(2)}  Prec ${p10.toFixed(2)}  R@10 ${r10.toFixed(2)}  relevant ${hits.filter(rel).length}/${open.length}  notRS ${notRS} region ${region} proc ${proc} cancelled ${cancelled}  prompt ${b.messages[0].content.length} chars  country ${b.country}`);
}
const m = (x) => (x / tot.n).toFixed(2);
console.log(`MEAN          calls ${(tot.hits / tot.n).toFixed(1)}  P@5 ${m(tot.p5)}  Prec ${m(tot.p10)}  R@10 ${m(tot.r10)}  relevant ${tot.rel}  irrelevant ${tot.irr}  notRS ${tot.notRS} region ${tot.region} proc ${tot.proc} cancelled ${tot.cancelled}  prompt ${Math.round(tot.chars / tot.n)} chars`);
