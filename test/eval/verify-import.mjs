// Loads relevance grades checked by a person into a label file's "verified" field.
//   node test/eval/verify-import.mjs <grades.csv> [test/eval/retrieval-v2.json]
// The CSV is the verification table (one row per scenario and call) exported after a person filled in the columns
// person_grade (0, 1 or 2) and verified_by (their name). Grades: 2 = the call fits the organisation's main stated
// activity and it can apply or be a core partner; 1 = related theme or minor partner role; 0 = not relevant, not open
// to the organisation's country or kind of organisation, or for another region.
// A scenario counts as verified only when every row of it has a person grade; partly filled scenarios are listed and
// left as they are. AI grades ("relevant") are never changed, so both sets of results stay available.
import { readFileSync, writeFileSync } from "node:fs";

const [csvPath, labelsPath = "test/eval/retrieval-v2.json"] = process.argv.slice(2);
if (!csvPath) { console.error("usage: node test/eval/verify-import.mjs <grades.csv> [labels.json]"); process.exit(2); }

// RFC 4180 CSV (quoted fields with commas, quotes and line breaks).
function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const [head, ...rows] = parseCsv(readFileSync(csvPath, "utf8").replace(/^﻿/, ""));
const col = (name) => { const i = head.findIndex((h) => h.trim().toLowerCase() === name); if (i < 0) throw new Error("missing column " + name); return i; };
const [cS, cC, cP, cV] = ["scenario", "call_id", "person_grade", "verified_by"].map(col);
const L = JSON.parse(readFileSync(labelsPath, "utf8"));
const byScenario = new Map();
for (const r of rows) {
  const id = r[cS].trim(); if (!id) continue;
  (byScenario.get(id) || byScenario.set(id, []).get(id)).push({ call: r[cC].trim(), grade: r[cP].trim(), by: r[cV].trim() });
}
let done = 0; const partial = [], bad = [];
for (const s of L.scenarios) {
  const rs = byScenario.get(s.id);
  if (!rs) continue;
  if (rs.some((x) => x.grade === "")) { if (rs.some((x) => x.grade !== "")) partial.push(s.id); continue; }
  const wrong = rs.filter((x) => !["0", "1", "2"].includes(x.grade));
  if (wrong.length) { bad.push(`${s.id}: ${wrong.map((x) => x.call + "=" + x.grade).join(", ")}`); continue; }
  const names = [...new Set(rs.map((x) => x.by).filter(Boolean))];
  if (!names.length) { bad.push(`${s.id}: verified_by is empty`); continue; }
  s.verified = Object.fromEntries(rs.filter((x) => x.grade !== "0").map((x) => [x.call, +x.grade]));
  s.verifiedBy = names.join(", ");
  s.judged = [...new Set([...(s.judged || []), ...rs.map((x) => x.call)])].filter((id) => !(id in s.verified) && !(id in (s.relevant || {})));
  done++;
}
L.verifiedCount = L.scenarios.filter((s) => s.verified).length;
writeFileSync(labelsPath, JSON.stringify(L, null, 1) + "\n");
console.log(`verified scenarios: ${done} imported now, ${L.verifiedCount} in total`);
if (partial.length) console.log("partly graded (not imported): " + partial.join(", "));
if (bad.length) { console.log("not imported:\n  " + bad.join("\n  ")); process.exitCode = 1; }
