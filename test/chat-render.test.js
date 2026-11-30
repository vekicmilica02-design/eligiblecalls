// Assistant answer rendering (site/app.js renderMd): links, call IDs and tables. The function is taken from the page
// script and run in a sandbox with a small call list.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const page = readFileSync(path.join(ROOT, "site/app.js"), "utf8");
const src = page.slice(page.indexOf("let CALL_URLS = null;"), page.indexOf("\nfunction chatEls()"));
const box = {
  CALLS: [
    { id: "HORIZON-CL5-2027-02-D3-08", key: "h1", url: "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/HORIZON-CL5-2027-02-D3-08" },
    { id: "RS-IFOND-ai-vauceri", key: "r1", url: "https://www.inovacionifond.rs/cir/program/ai-vauceri" },
  ],
  ID_RE: null,
  esc: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
};
vm.createContext(box);
vm.runInContext(src + "\nthis.renderMd = renderMd;", box);
const md = box.renderMd;
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log("ok  ", name); };
const anchors = (html) => (html.match(/<a\b/g) || []).length;
const U = box.CALLS[0].url;

t("a markdown link to the Portal is one link; the ID inside it is not linked again", () => {
  const h = md(`Official page: [HORIZON-CL5-2027-02-D3-08](${U})`);
  assert.equal(anchors(h), 1);
  assert.match(h, new RegExp(`<a href="${U.replace(/[.?*+^$()|[\]\\/]/g, "\\$&")}" target="_blank" rel="noopener">HORIZON-CL5-2027-02-D3-08</a>`));
  assert.doesNotMatch(h, /&quot; target=|<a href="#c-[^"]*">[^<]*<a/);
});
t("a bare Portal address becomes a link; a call ID in the text links to the call", () => {
  const h = md(`HORIZON-CL5-2027-02-D3-08: see ${U}.`);
  assert.equal(anchors(h), 2);
  assert.match(h, /<a href="#c-h1" class="cid">HORIZON-CL5-2027-02-D3-08<\/a>: see <a href="https:/);
  assert.match(h, /<\/a>\.<\/p>$/);
});
t("a call's own official page links; any other address stays plain text", () => {
  const h = md("Apply at https://www.inovacionifond.rs/cir/program/ai-vauceri or https://example.com/phish and [here](https://evil.example/x)");
  assert.equal(anchors(h), 1);
  assert.match(h, /href="https:\/\/www\.inovacionifond\.rs\/cir\/program\/ai-vauceri"/);
  assert.match(h, /https:\/\/example\.com\/phish/);
  assert.match(h, /\[here\]\(https:\/\/evil\.example\/x\)/);
});
t("wide tables become one card per row; narrow ones stay tables", () => {
  const h = md("| # | Call | Eligibility | Deadline |\n|---|---|---|---|\n| 1 | RS-IFOND-ai-vauceri | Eligible | 31 Mar 2027 |");
  assert.equal(h, '<div class="md-card"><div class="md-card-t"><span class="md-n">1</span> <a href="#c-r1" class="cid">RS-IFOND-ai-vauceri</a></div><dl><div><dt>Eligibility</dt><dd>Eligible</dd></div><div><dt>Deadline</dt><dd>31 Mar 2027</dd></div></dl></div>');
});
t("markdown tables become tables, blank lines between rows included", () => {
  const h = md(`| Call | Deadline |\n|---|---|\n\n| RS-IFOND-ai-vauceri | 31 Mar 2027 |\n| HORIZON-CL5-2027-02-D3-08 | ${U} |\n\nAfter.`);
  assert.match(h, /^<div class="md-table"><table><tr><th>Call<\/th><th>Deadline<\/th><\/tr><tr><td><a href="#c-r1"/);
  assert.equal((h.match(/<tr>/g) || []).length, 3);
  assert.match(h, /<\/table><\/div><p>After\.<\/p>$/);
});
t("HTML in an answer is escaped", () => {
  const h = md('<img src=x onerror=alert(1)> and <a href="javascript:x">y</a>');
  assert.doesNotMatch(h, /<img|<a href="javascript/);
});
t("headings, bold headings, rules and notes", () => {
  const h = md("### Shortlist\n**Recommendation**\n---\n> All listed calls are *forthcoming*.");
  assert.equal(h, '<h4>Shortlist</h4><h4>Recommendation</h4><hr><p class="md-note">All listed calls are <em>forthcoming</em>.</p>');
});
console.log(`\n${pass} tests passed`);
