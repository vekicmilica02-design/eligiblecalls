// Adds each call's concept matches to site/data/index.json (run after ingest/build.py, in the refresh workflow):
//   cmv            concept version (src/concepts.js conceptVersion), at the top level
//   calls[].cm     [concept position, level, ...]: level 1 only in the excerpt, 2 in the keywords, 3 in the title
// src/core.js uses them when the version agrees, so a cold Worker does not match 50 concepts against call texts on its
// first question. With another version (concepts changed after the last data build) it matches the text itself, with
// the same result. Usage: node ingest/precompute.mjs [path/to/index.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepare, conceptLevels } from "../src/core.js";
import { conceptVersion } from "../src/concepts.js";

const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "site", "data", "index.json");
const raw = JSON.parse(readFileSync(file, "utf8"));
const work = prepare(JSON.parse(JSON.stringify(raw)));   // a copy: prepare() adds its own fields
delete work.cmv;                                          // match the texts, never earlier stored values
let n = 0;
raw.calls.forEach((c, i) => {
  const cm = conceptLevels(work, i);
  if (cm.length) { c.cm = cm; n++; } else delete c.cm;
});
raw.cmv = conceptVersion();
writeFileSync(file, JSON.stringify(raw));
console.log(`precompute: concept matches for ${n} of ${raw.calls.length} calls, version ${raw.cmv}`);
