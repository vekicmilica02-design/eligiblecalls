// Renders a stored application draft (the JSON of GET /api/orgs/<org>/ideas/<idea>/proposal, or a test fixture) to
// the same PDF the page downloads (site/org/apppdf.js appPdfDoc), with pdfmake 0.2.10 in Node.
//
//   npm install --prefix /tmp/pm pdfmake@0.2.10
//   PDFMAKE_DIR=/tmp/pm/node_modules/pdfmake node tools/render-app-pdf.mjs draft.json out.pdf [en|sr]
//
// Used to check the rendered file itself (text extraction, ligatures, Gantt chart, tables), not only the document
// model. pdfmake is not a dependency of the site: the page loads it from cdnjs.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { appPdfDoc } from "../site/org/apppdf.js";

const [, , inFile, outFile, lang0] = process.argv;
if (!inFile || !outFile || !process.env.PDFMAKE_DIR) { console.error("usage: PDFMAKE_DIR=<.../node_modules/pdfmake> node tools/render-app-pdf.mjs draft.json out.pdf [en|sr]"); process.exit(2); }
const require = createRequire(import.meta.url);
const pdfMake = require(process.env.PDFMAKE_DIR + "/build/pdfmake.js");
const vfs = require(process.env.PDFMAKE_DIR + "/build/vfs_fonts.js");
pdfMake.vfs = vfs.pdfMake ? vfs.pdfMake.vfs : vfs;

const raw = JSON.parse(readFileSync(inFile, "utf8"));
const d = raw.proposal || raw;
const lang = lang0 || (d.facts && d.facts.lang) || "en";
// The document's labels are the page's (site/org/app.js S.<lang>.app.doc): read from the source so this stays in step.
const app = readFileSync(new URL("../site/org/app.js", import.meta.url), "utf8");
const starts = [...app.matchAll(/\n      doc: \{/g)].map((m) => m.index + 7);
const block = (i) => { let depth = 0, j = i; for (; j < app.length; j++) { if (app[j] === "{") depth++; else if (app[j] === "}" && --depth === 0) break; } return app.slice(i + 5, j + 1); };
const L2 = Function("return " + block(starts[lang === "sr" ? 1 : 0]))();
const fmtInt = (n, l) => new Intl.NumberFormat((l || lang) === "sr" ? "sr-Latn-RS" : "en-GB", { maximumFractionDigits: 0 }).format(n);
L2.money = (n) => fmtInt(n, lang);
pdfMake.createPdf(appPdfDoc(d, L2, fmtInt)).getBuffer((b) => { writeFileSync(outFile, Buffer.from(b)); console.log("written", outFile, b.length, "bytes"); });
