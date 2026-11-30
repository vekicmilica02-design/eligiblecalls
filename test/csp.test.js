// node test/csp.test.js: the Content-Security-Policy in site/_headers allows every inline script the pages have, by hash,
// and nothing else inline ('unsafe-inline' is not used for scripts). Fails, with the hash to use, after an inline script
// has been edited without updating script-src.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "site");
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("ok  ", name); } catch (e) { console.log("FAIL", name); throw e; } };

const headers = readFileSync(path.join(SITE, "_headers"), "utf8");
const csp = (headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m) || [])[1] || "";
const directive = (name) => (csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(name + " ")) || "").split(/\s+/).slice(1);
const scriptSrc = directive("script-src");

// Executable inline scripts: <script> without src and without a data type (JSON-LD and JSON blocks are not run).
function inlineScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] || "";
    if (/\ssrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\stype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (type && !/^(text\/javascript|module)$/i.test(type)) continue;
    out.push(m[2]);
  }
  return out;
}
const sha = (s) => "'sha256-" + createHash("sha256").update(s, "utf8").digest("base64") + "'";
const pages = ["index.html", "404.html"].filter((f) => existsSync(path.join(SITE, f)));
const callDir = path.join(SITE, "call");
const oneCall = existsSync(callDir) ? readdirSync(callDir).find((d) => existsSync(path.join(callDir, d, "index.html"))) : null;
if (oneCall) pages.push(path.join("call", oneCall, "index.html"));

t("script-src has no 'unsafe-inline'", () => {
  assert.ok(scriptSrc.length, "no script-src in site/_headers");
  assert.ok(!scriptSrc.includes("'unsafe-inline'"), scriptSrc.join(" "));
});

t("every inline script is allowed by its hash", () => {
  for (const f of pages) {
    for (const body of inlineScripts(readFileSync(path.join(SITE, f), "utf8"))) {
      const h = sha(body);
      // CRLF line endings come from the checkout, not from an edit: the deployed page (LF, from git) still matches, so
      // the hash must not be changed. .gitattributes keeps the pages LF; a copy checked out before it needs a fresh checkout.
      assert.ok(!body.includes("\r"), `${f}: the inline script has CRLF line endings (a Windows checkout with core.autocrlf), so its hash differs from the deployed page. Do not change the hash in site/_headers: check the page out again with LF (see .gitattributes).`);
      assert.ok(scriptSrc.includes(h), `${f}: an inline script is not in script-src. Put ${h} in the Content-Security-Policy in site/_headers (and remove the old hash).`);
    }
  }
});

t("no hash in script-src without its script (left over after an edit)", () => {
  const all = new Set(pages.flatMap((f) => inlineScripts(readFileSync(path.join(SITE, f), "utf8")).map(sha)));
  for (const h of scriptSrc.filter((x) => x.startsWith("'sha256-"))) assert.ok(all.has(h), `${h} matches no inline script`);
});

t("no inline event handlers or javascript: links in the pages and the page code", () => {
  for (const f of [...pages, "app.js"]) {
    const s = readFileSync(path.join(SITE, f), "utf8");
    assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=\s*["']/i.test(s), `${f}: an on...= attribute would be blocked by the policy`);
    assert.ok(!/href\s*=\s*["']javascript:/i.test(s), `${f}: a javascript: link would be blocked by the policy`);
  }
});

t("script-src has no 'unsafe-eval', and pdf.js never compiles fonts with eval (CVE-2024-4367)", () => {
  assert.ok(!scriptSrc.includes("'unsafe-eval'"), scriptSrc.join(" "));
  for (const f of ["app.js", "org/app.js"]) {
    const calls = readFileSync(path.join(SITE, f), "utf8").match(/getDocument\(\{.*?\}\)\.promise/g) || [];
    assert.ok(calls.length, `${f}: no pdf.js getDocument call found`);
    for (const c of calls) assert.match(c, /isEvalSupported:\s*false/, `${f}: ${c}`);
  }
});

t("Organization Intelligence: the sign-in page does not wait for the call data; signed-in views do", () => {
  const page = readFileSync(path.join(SITE, "app.js"), "utf8"), org = readFileSync(path.join(SITE, "org/app.js"), "utf8");
  const renderOrg = page.slice(page.indexOf("function renderOrg("), page.indexOf("\n}\n", page.indexOf("function renderOrg(")));
  assert.ok(!/needConditions|META/.test(renderOrg), "renderOrg must not wait for the call data");
  assert.match(page, /\(function preOrg\(\)/, "an org address is drawn before load() resolves");
  assert.match(page, /needConditions, get dataReady\(\) \{ return startData\(\); \}/, "the bridge gives the module the data promises and starts the load on demand");
  assert.match(page, /if \(!\(h === "org" \|\| h\.startsWith\("org\/"\) \|\| h\.startsWith\("signin="\)\)\) return startData\(\);/, "every other page loads the call list at once");
  const r = org.slice(org.indexOf("async function render(h)"));
  const login = r.indexOf("if (!me.user) return renderLogin("), wait = r.indexOf("await EC.needConditions()");
  assert.ok(login > 0 && wait > login, "the module waits for the data only after the signed-in check");
});
console.log(`\n${pass} tests passed`);
