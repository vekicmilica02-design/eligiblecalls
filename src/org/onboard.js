// Onboarding of a new organisation (December 2026): an AI allowance for the first readings of the organisation's own
// sources, and the fetch of documents linked on the organisation's own website.
//
// Onboarding allowance. While an organisation is new (ONBOARD_DAYS after it was created, default 14), the readings of
// its website and documents do not use the member's daily AI actions (ORG_AI_PER_USER). Instead they count against
//   - the organisation's onboarding allowance: ORG_ONBOARD_PER_DAY model calls a day (default 10), and
//   - the member's onboarding allowance across all organisations: ORG_ONBOARD_USER_PER_DAY calls a day (default 12).
// When either is used up, the reading falls back to the member's own daily actions, as before. The site's provider
// budgets (ORG_BUDGET_SHARE of each daily allowance) apply in every case. A stored answer (src/org/ai.js cache) uses
// nothing. The counters live in visitor_usage (no new table); their keys name the organisation or the user id, never an
// e-mail address.
//
// Nothing here changes what a reading may do: a reading proposes claims, and only a member's confirmation of one claim
// writes a value (src/org/memberactions.js). The allowance decides who pays for the model call, nothing else.

import { visitorHit, visitorUndo } from "../budget.js";
import { HttpError, utcDay } from "./http.js";
import { checkPublicUrl, robotsChecker } from "./extract.js";

const num = (v, d) => (v !== undefined && v !== "" && !isNaN(+v) ? +v : d);

export function onboardLimits(env) {
  return { days: num(env.ONBOARD_DAYS, 14), org: num(env.ORG_ONBOARD_PER_DAY, 10), user: num(env.ORG_ONBOARD_USER_PER_DAY, 12) };
}

// Whether the organisation is still in its onboarding window, and how many onboarding calls are left today (for the page).
export async function onboardState({ db, env, orgId, userId, now }) {
  const lim = onboardLimits(env);
  const o = await db.prepare("SELECT created_at FROM organizations WHERE id = ?").bind(orgId).first();
  const until = o ? o.created_at + lim.days * 864e5 : 0;
  if (!o || now >= until || lim.org <= 0 || lim.user <= 0) return { active: false, left: 0, until: until || null };
  const day = utcDay(now);
  const read = async (k) => { const r = await db.prepare("SELECT count FROM visitor_usage WHERE day = ? AND vhash = ?").bind(day, k).first(); return r ? r.count : 0; };
  const left = Math.max(0, Math.min(lim.org - (await read("onboard:org:" + orgId)), lim.user - (await read("onboard:user:" + userId))));
  return { active: true, left, until };
}

// Reserve one onboarding call for a model request of a reading. Returns { charge, release }:
//   charge false: the call uses the onboarding allowance (pass charge: false to complete()); release() gives it back
//                 when no model answered, or when the answer came from the cache.
//   charge true:  the allowance does not apply; the member's own daily actions are used, as before.
//   reason (with charge true): "window" when the organisation is past its onboarding window (or the allowance is off),
//                 "used" when today's onboarding allowance is used up.
// setup: a reading started from Quick setup (December 2026). While the onboarding window lasts it never falls back to the
// member's daily actions: when today's allowance is used up only a stored answer may be used (free); anything else is
// refused (429 setup_allowance_used) before a model is asked, and the page says the rest is read tomorrow. After the
// window a Quick setup reading is paid like any other.
export async function reserveOnboarding({ db, env, orgId, userId, now, setup = false }) {
  // blocked: a setup reading whose allowance is used up: only a stored answer may be used (the onlyCache option of the model call),
  // which costs nothing; otherwise it is refused with setup_allowance_used.
  const none = (reason) => ({ charge: true, reason, blocked: !!(setup && reason === "used"), release: async () => {} });
  const lim = onboardLimits(env);
  const o = await db.prepare("SELECT created_at FROM organizations WHERE id = ?").bind(orgId).first();
  if (!o || now >= o.created_at + lim.days * 864e5 || lim.org <= 0 || lim.user <= 0) return none("window");
  const day = utcDay(now), ko = "onboard:org:" + orgId, ku = "onboard:user:" + userId;
  const co = await visitorHit(db, day, ko);
  if (co > lim.org) { await visitorUndo(db, day, ko); return none("used"); }
  const cu = await visitorHit(db, day, ku);
  if (cu > lim.user) { await visitorUndo(db, day, ku); await visitorUndo(db, day, ko); return none("used"); }
  let done = false;
  return { charge: false, release: async () => { if (done) return; done = true; await visitorUndo(db, day, ko); await visitorUndo(db, day, ku); } };
}

// ---------------------------------------------------------------------------------------------------------------------
// Documents linked on the organisation's own website (POST /api/orgs/:id/website-document {run, url}).
// The server fetches one document a member chose from the list a stored website reading of this organisation found on
// that website (fields._docs, src/org/extract.js documentLinks). The bytes go back to the member's browser, which reads
// them like an uploaded file (the existing document reading, identity decision and claims). Nothing is stored here.
// Limits: the address must be on the list of that reading (so the route is not a general proxy), on the reading's own
// host, public (checkPublicUrl on every redirect), allowed by robots.txt, a PDF or DOCX, and at most MAX_DOC_BYTES.
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
const DOC_TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
// The document kind from the content type (a generic binary type counts only with a matching file extension); the first
// bytes are checked as well (a PDF starts with "%PDF-", a DOCX is a ZIP file starting with "PK").
const kindOf = (u, type) => {
  const t = String(type).toLowerCase();
  if (/application\/pdf/.test(t)) return "pdf";
  if (/wordprocessingml/.test(t)) return "docx";
  if (!t || /application\/(octet-stream|binary|x-download|force-download)/.test(t)) return /\.pdf$/i.test(u.pathname) ? "pdf" : /\.docx$/i.test(u.pathname) ? "docx" : null;
  return null;
};
const magicOk = (kind, buf) => { const b = new Uint8Array(buf, 0, Math.min(5, buf.byteLength)); return kind === "pdf" ? String.fromCharCode(...b) === "%PDF-" : b[0] === 0x50 && b[1] === 0x4b; };
// The website's own host, or a subdomain of it ("downloads.bos.rs" for "bos.rs"): the organisation's own files. Never a
// parent domain or another site.
const sameSite = (a, b) => { const h = a.replace(/^www\./, ""), s = b.replace(/^www\./, ""); return h === s || h.endsWith("." + s); };

export async function fetchSiteDocument({ db, orgId, body, fetchImpl }) {
  if (!body || typeof body.run !== "string" || !/^[0-9a-f]{24}$/.test(body.run) || typeof body.url !== "string" || body.url.length > 600) throw new HttpError(400, "invalid");
  const row = await db.prepare("SELECT kind, json_extract(fields, '$._key') AS k, json_extract(fields, '$._docs') AS d FROM extractions WHERE id = ? AND org_id = ?").bind(body.run, orgId).first();
  if (!row || row.kind !== "web") throw new HttpError(404, "not_found");   // another organisation's reading: the same answer
  let docs = []; try { docs = JSON.parse(row.d || "[]"); } catch { docs = []; }
  const listed = Array.isArray(docs) ? docs.find((x) => x && x.u === body.url) : null;
  if (!listed) throw new HttpError(404, "not_listed");
  const host = String(row.k || "").replace(/^web:/, "");
  let cur = checkPublicUrl(body.url);
  if (!cur || !sameSite(cur.hostname.toLowerCase(), host)) throw new HttpError(400, "url_not_allowed");
  const allowed = robotsChecker(fetchImpl);
  for (let hop = 0; hop < 3; hop++) {
    if (!(await allowed(cur))) throw new HttpError(403, "robots_disallow");
    let r;
    try { r = await fetchImpl(cur.href, { redirect: "manual", headers: { "user-agent": "EligibleCallsBot/1.0 (+https://eligiblecalls.pages.dev/#about; fetches a document a member asked to read)", accept: "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined }); }
    catch { throw new HttpError(502, "document_unavailable"); }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      try { if (r.body) await r.body.cancel(); } catch { /* closed */ }
      const next = checkPublicUrl(new URL(r.headers.get("location"), cur).href);
      if (!next || !sameSite(next.hostname.toLowerCase(), host)) throw new HttpError(400, "url_not_allowed");
      cur = next; continue;
    }
    if (!r.ok) { try { if (r.body) await r.body.cancel(); } catch { /* closed */ } throw new HttpError(502, "document_unavailable", { status: r.status }); }
    const kind = kindOf(cur, r.headers.get("content-type") || "");
    if (!kind) throw new HttpError(415, "unsupported_type");
    const len = +(r.headers.get("content-length") || 0);
    if (len > MAX_DOC_BYTES) throw new HttpError(413, "document_too_large", { max: MAX_DOC_BYTES });
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX_DOC_BYTES) throw new HttpError(413, "document_too_large", { max: MAX_DOC_BYTES });
    if (buf.byteLength < 100) throw new HttpError(502, "document_unavailable");
    if (!magicOk(kind, buf)) throw new HttpError(415, "unsupported_type");
    const name = decodeURIComponent(cur.pathname.split("/").pop() || "document").replace(/[^\w .()-]+/g, "_").slice(0, 120) || "document." + kind;
    return new Response(buf, { status: 200, headers: { "content-type": DOC_TYPES[kind], "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-ec-doc-name": encodeURIComponent(name) } });
  }
  throw new HttpError(502, "too_many_redirects");
}
