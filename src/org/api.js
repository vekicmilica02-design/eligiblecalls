// Organization Intelligence API. One router for /api/auth/*, /api/me, /api/orgs/*, /api/admin/*.
// Every organisation route checks membership and role first; another organisation's data is never read.

import { nextReset } from "../budget.js";
import { userAllowance } from "./ai.js";
import { json, fail, HttpError, readJson, checkCsrf, randomId, taxonomy, bump, utcDay } from "./http.js";
import { requestLink, verifyLink, currentUser, logout, cleanEmail, googleStart, googleCallback } from "./auth.js";
import { sendEmail, mailText } from "./email.js";
import { cleanProfile, contextFrom, changedFields, completeness, FIELD, cleanSource, RELATIONS, sameValue } from "../../site/org/schema.js";
import { extractFromText, researchUrl, publicFields, checkPublicUrl, fetchPage, robotsChecker, siteIdentity } from "./extract.js";
import { fetchSiteDocument, onboardState } from "./onboard.js";
import { generateIdeas, listIdeas, updateIdea, explainFit, improveIdea, translateIdea } from "./ideas.js";
import { listProjects, createProject, getProject, updateProject, developProject, getRevision, deleteProject } from "./projects.js";
import { requireAccess, accessOf, isAdmin, userAccessRoute, adminRoute } from "./access.js";
import { makeProposal, getProposal, writeSection, editDraft, repairPlan } from "./proposal.js";
import { suggestPartners } from "./partners.js";
import { evaluateIdea } from "./evaluate.js";
import { resolveIdentity, profileIdentity, sourceIdentity, sourceKey, conflictRecord, releasedParts, identityConflicts, documentDecision, anchorsOf, identityRev, nextIdentityRev } from "./identity.js";
import { latestRun, latestRunId, runComplete, documentStates, dropOldFingerprints, documentEvidence, confirmable, memberConfirmedTags, MAX_CONFIRMATIONS, namesDigest, apvOf } from "./doctrust.js";
import { sentenceTag, passageWords, memberConfirmation, memberConfirmationOk, masterKey, runHmac, fieldOwnSealOk } from "./fingerprint.js";
import { sentencePieces } from "./subject.js";
import { readProfile, applyProfileEdit, buildProfileVersion, writeVersion, identityHighWater, record } from "./trust.js";
import { claimsView, confirmClaim, confirmLegacy, attestSentence, attestSource, dismissAssistantClaim, runDependents, ORG_TABLES_R12, latestReading, memberDecision, runKeyOf } from "./memberactions.js";
import { gateProfile } from "./modelgate.js";
import { derivedFrom } from "./derived.js";
import { sha256Hex } from "../../site/org/canon.js";
import { CLIENT_VERSION } from "./policy.js";
import { quotaReserve, quotaRelease } from "./quota.js";
import { migrationRoute } from "./migrate.js";
import { reportsRoute } from "./reports.js";
import { officialRoute } from "./official.js";
import { translationRoute, loadTranslations, translationView } from "./translate.js";
import { assistantRoute } from "./assistant.js";

export const ROLES = { viewer: 1, editor: 2, owner: 3 };

// Remediation 12 (IA-09): a write that changes trust, decisions or attestations is accepted only from the current page
// (header x-ec-client); an older page that sends whole profiles or pre-filled lists is refused and reloads.
// The request a page key names (review F-13): the fields that decide what a generation does.
const requestHashOf = (o) => sha256Hex(JSON.stringify(o));
function requireClient(request) {
  if (request.headers.get("x-ec-client") !== CLIENT_VERSION) throw new HttpError(409, "client_outdated", { expected: CLIENT_VERSION });
}

async function membership(db, orgId, userId) {
  return db.prepare("SELECT m.role, o.id, o.name, o.profile_version FROM org_members m JOIN organizations o ON o.id = m.org_id WHERE m.org_id = ? AND m.user_id = ?").bind(orgId, userId).first();
}
export async function requireRole(db, orgId, user, min) {
  if (!user) throw new HttpError(401, "signin");
  if (!/^[0-9a-f]{24}$/.test(orgId || "")) throw new HttpError(404, "not_found");
  const m = await membership(db, orgId, user.id);
  if (!m) throw new HttpError(404, "not_found"); // same answer as a missing organisation
  if (ROLES[m.role] < ROLES[min]) throw new HttpError(403, "role");
  return m;
}

async function currentProfile(db, org) {
  if (!org.profile_version) return { version: 0, profile: {} };
  const v = await db.prepare("SELECT profile, created_at, changed_by FROM profile_versions WHERE org_id = ? AND version = ?").bind(org.id, org.profile_version).first();
  return { version: org.profile_version, profile: readProfile(v ? v.profile : {}), updatedAt: v && v.created_at };
}

// Remediation 12 (A-08): every profile version is built by src/org/trust.js buildProfileVersion (identity revision from
// the organisation's high-water mark, semantic change list, decision rebinding, _schema) and written by writeVersion
// (per-write token, read-back; no decision depends on meta.changes). rebind/runId: the one decision the write carries to
// the new identity revision and anchors (a confirmation of a value of that run).
async function saveProfile(db, org, user, profileIn, baseVersion, note, now, known = null, { rebind = null, runId = null } = {}) {
  const prev = known || await currentProfile(db, org);
  if (baseVersion !== undefined && baseVersion !== prev.version) throw new HttpError(409, "version_conflict", { version: prev.version });
  const built = buildProfileVersion(prev.profile, profileIn, { highWater: await identityHighWater(db, org.id), rebind, runId });
  if (!built.write) return { version: prev.version, changed: built.changed };
  const w = await writeVersion(db, { orgId: org.id, base: prev.version, profile: built.profile, changed: built.changed, userId: user.id, note, now });
  return { version: w.version, changed: built.changed, profile: built.profile };
}

async function aiLeft(env, user, now) {
  const a = await userAllowance(env, user.id, now);
  return { used: a.used, limit: a.limit, left: Math.max(0, a.limit - a.used), resetAt: nextReset(now) };
}

async function deleteOrg(db, orgId) {
  await db.batch(["profile_versions", "extractions", "project_ideas", "reports", "official_checks", "profile_translations", "org_invites", "org_members"].map((t) => db.prepare(`DELETE FROM ${t} WHERE org_id = ?`).bind(orgId))
    .concat([db.prepare("DELETE FROM organizations WHERE id = ?").bind(orgId)]));
  // Stored AI answers (migration 0008); separate, so a database without the table still deletes the organisation.
  await db.prepare("DELETE FROM ai_cache WHERE org_id = ?").bind(orgId).run().catch(() => {});
  // Remediation 12 (D9 default): the organisation's claim records, assistant answers, attestations and quota records.
  await db.batch(ORG_TABLES_R12.map((t) => db.prepare(`DELETE FROM ${t} WHERE org_id = ?`).bind(orgId)));
}

const orgSummary = async (db, m) => {
  const cur = await currentProfile(db, m);
  return { id: m.id, name: m.name, role: m.role, version: cur.version, completeness: completeness(cur.profile).pct, updatedAt: cur.updatedAt || null };
};

// Key of an extraction run's source in profile._sources: the document's fingerprint or the website's host; runs stored
// before fingerprints existed are keyed by their own id.
function runKey(run, fields) {
  return fields._key || (run.kind === "web" && run.source_url ? sourceKey("web", run.source_url) : "doc:run-" + run.id);
}

// Record a decision about a source in profile._sources (a new profile version; field values unchanged).
// A document whose parts disagree on identity: the decision keeps a conflict record (src/org/identity.js conflictRecord),
// computed here from the stored run whatever route the decision came from, so no request can release such a document as a
// whole. runFields: the run's fields when the caller has them; otherwise the run is looked up by the source key.
async function runForKey(db, orgId, key) {
  return latestRun(db, orgId, key);   // the latest complete reading of the document (src/org/doctrust.js)
}
async function saveSourceDecision({ db, m, user, now, key, kind, name, decision, relation, identity, run = null, approve = null }) {
  for (let attempt = 0; attempt < 2; attempt++) {
    m = (await membership(db, m.id, user.id)) || m;               // the latest version, also after a concurrent save
    const cur = await currentProfile(db, m);
    const next = JSON.parse(JSON.stringify(cur.profile));
    const id = {};
    // Items on which the source's own parts disagree are not recorded as an identity anchor, even when a member decides
    // "same": the decision lets the source be used, but neither of its conflicting values may identify the organisation.
    // Values taken only from the source's other extracted fields (identity.fallback) are not anchors either.
    // Remediation 7: a member's decision records the identity block's values even without subject evidence (the member
    // vouches for the source); values from the extracted fields only are still not recorded.
    const unsure = new Set([...((identity && identity.inconsistent) || []).map((x) => x.key), ...((identity && (identity.fromFields || identity.fallback)) || [])]);
    for (const k of ["legalName", "registrationNumber", "registeredOffice", "country"]) if (identity && identity[k] && !unsure.has(k)) id[k] = String(identity[k]);
    const src = run || await runForKey(db, m.id, key);
    let conflict = src ? conflictRecord(src.id, src.fields, cur.profile) : null;
    // Parts a member approves one by one (POST .../extractions/:id/parts) are added to the decision already stored, only
    // while that decision still applies to this run under the current anchors (a stale decision keeps no approval).
    const prevRec = (cur.profile._sources || {})[key];
    const prevConflict = prevRec && prevRec.conflict;
    const prevOk = !!(prevRec && src && documentDecision(prevRec, cur.profile, src).state === "ok");
    if (conflict && approve) {
      const kept = prevOk && prevConflict && prevConflict.run === conflict.run ? prevConflict.approved || [] : [];
      const add = approve.filter((n) => conflict.parts[n] && conflict.parts[n] !== "agrees" && !kept.some((a) => a.part === n)).map((n) => ({ part: n, by: user.id, at: new Date(now).toISOString() }));
      conflict = { ...conflict, approved: [...kept, ...add] };
    }
    next._sources = { ...(next._sources || {}), [key]: { kind: kind === "web" ? "web" : "document", name: String(name || "").slice(0, 160), decision,
      ...(decision === "related" && RELATIONS.includes(relation) ? { relation } : {}), ...(Object.keys(id).length ? { identity: id } : {}), at: new Date(now).toISOString(), by: user.id,
      // F7: a document decision names the reading it was made on and the profile's identity anchors at that moment.
      // Remediation 12 (IA-04): a website decision is bound to its reading too; a new reading is decided again.
      ...(src ? { run: src.id, rev: identityRev(cur.profile), anchors: anchorsOf(cur.profile), read: Object.keys(src.fields._parts || {}).length || 1 } : {}),
      ...(conflict ? { conflict } : {}) } };
    const c = cleanSource(next._sources[key]); if (c) next._sources[key] = c; else delete next._sources[key];
    if (!next.name) next.name = m.name;
    try {
      const saved = await saveProfile(db, m, user, next, cur.version, `source ${decision}: ${String(name || key).slice(0, 120)}`, now);
      if (kind !== "web" && src && decision === "same") await dropOldFingerprints(db, m.id, key, src.id);
      return saved;
    }
    catch (e) { if (!(e instanceof HttpError && e.code === "version_conflict") || attempt) throw e; }
  }
}

// A5-7: only the latest complete reading of a document may be applied, decided or have parts approved; an older reading
// (a newer complete one exists) is refused. A newer incomplete reading does not replace a complete one. The order is the
// server's; the request only names a reading.
async function requireLatest(db, orgId, run, fields) {
  if (!fields._key) return;
  // Remediation 12 (IA-04): websites too: only the latest reading of a host is decided.
  const latest = await latestReading(db, orgId, run.kind === "web" ? "web" : "document", fields._key);
  if (latest && latest !== run.id) throw new HttpError(409, "newer_reading", { latest });
}

// Apply a stored extraction run to the profile. The source's identity is settled first: its values enter the profile
// only when the source is identified as this organisation (identity.js "match") or a member decided "same"; otherwise
// nothing is written and the result says why (blocked, with the reasons). A "related" or "different" decision blocks too.
// Remediation 8 (A7-4): what happens to an extracted value, from the organisation its quote belongs to (own).
const RELATIONAL_FIELDS = new Set(["partnerships", "previousProjects", "euFunding", "erasmus", "fundingDetails"]);
// Remediation 9 (A7-4): the outcome of one extracted value from the attribution of its quote alone (never from the
// document's identity decision): "subject" (positive evidence that the sentence is the organisation's) is applied;
// "mixed" (the quote names the organisation and the sentence another party) is applied only for a relational field
// (partnerships and the like are about the organisation and its partners); "other" is rejected for every field (no "Use
// anyway"); "ambiguous", "unlocated" or a missing attribution (a reading before Remediation 8) needs a member's review.
// Remediation 10 (A8-3): "mixed" is never applied automatically, for any field (relational fields included): the
// sentence also states another organisation's facts, so the member decides on the value ("Use anyway").
// Remediation 10 (A8-7): "subject" is applied only when the attribution stored on the value is the one the server sealed
// when it read the source (verified: src/org/extract.js fieldOwnSeal); an unsealed or altered "subject" needs review.
// "other" is rejected whether sealed or not (an unverified "other" only ever blocks).
void RELATIONAL_FIELDS;
export function factOutcome(k, e, verified = false) {
  const o = e && e.own;
  if (o === "other") return "rejected";
  if (o === "subject" && verified) return "applied";
  return "needs_review";
}
// Remediation 12: applyRun, the automatic fill and "Use anyway" are removed. A value of a reading enters the profile only
// through the confirmation of that one claim by a member (src/org/memberactions.js confirmClaim).

export async function handleApi({ request, env, now = Date.now(), fetchImpl = fetch, waitUntil = (p) => p }) {
  try {
    if (!env.DB) throw new HttpError(503, "db_unavailable");
    checkCsrf(request);
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) throw new HttpError(404, "not_found");
    const parts = url.pathname.replace(/^\/api\//, "").split("/").filter(Boolean).map(decodeURIComponent);
    const M = request.method;
    const db = env.DB;
    // Remediation 12: a withdrawal (DELETE .../attest) names its sentence or source in the body, like the attestation.
    const body = ["POST", "PUT", "PATCH"].includes(M) || (M === "DELETE" && parts[parts.length - 1] === "attest") ? await readJson(request, parts[2] === "extract" ? 140000 : parts[2] === "assistant" ? 90000 : 64000) : {};

    // ----- sign-in -----
    if (parts[0] === "auth") {
      if (M === "GET" && parts[1] === "google" && !parts[2]) return await googleStart({ request, env });
      if (M === "GET" && parts[1] === "google" && parts[2] === "callback") return await googleCallback({ request, env, now, fetchImpl });
      if (M === "POST" && parts[1] === "request") return await requestLink({ request, env, body, now, fetchImpl });
      if (M === "POST" && parts[1] === "verify") return await verifyLink({ env, body, now });
      if (M === "POST" && parts[1] === "logout") return await logout(env, await currentUser(request, env, now));
      throw new HttpError(404, "not_found");
    }

    const user = await currentUser(request, env, now);

    // ----- account -----
    // AI actions left today for the signed-in user (shown in the workspace and refreshed after AI work).
    if (parts[0] === "me" && parts[1] === "ai" && parts.length === 2 && M === "GET") {
      if (!user) throw new HttpError(401, "signin");
      return json(await aiLeft(env, user, now));
    }
    // Onboarding v2: the start page of the website a new organisation names, read for the basics (siteIdentity). Signed in,
    // from the page only, at most 30 a day per member; nothing stored, no model asked.
    if (parts[0] === "me" && parts[1] === "site-identity" && parts.length === 2 && M === "POST") {
      if (!user) throw new HttpError(401, "signin");
      requireClient(request);
      if ((await bump(db, utcDay(now), "siteid:" + user.id)) > (+env.SITE_ID_PER_DAY || 30)) throw new HttpError(429, "too_many");
      const start = checkPublicUrl(String(body.url || "").trim().match(/^https?:\/\//i) ? String(body.url).trim() : "https://" + String(body.url || "").trim());
      if (!start) throw new HttpError(400, "url_invalid");
      const allowed = robotsChecker(fetchImpl);
      const p = await fetchPage(start, fetchImpl, allowed);
      return json(siteIdentity(p.html, p.url.href, p.text));
    }
    if (parts[0] === "me" && parts.length === 1) {
      if (M === "GET") {
        if (!user) return json({ user: null, signin: { google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), email: env.EMAIL_LOGIN === "1" } });
        const rows = (await db.prepare("SELECT o.id, o.name, o.profile_version, m.role FROM org_members m JOIN organizations o ON o.id = m.org_id WHERE m.user_id = ? ORDER BY o.name").bind(user.id).all()).results || [];
        const orgs = []; for (const r of rows) orgs.push(await orgSummary(db, r));
        const access = await accessOf(db, user.id, now);
        return json({ user: { id: user.id, email: user.email, name: user.name || "", lang: user.lang, news: user.news, createdAt: user.createdAt, admin: isAdmin(env, user) }, orgs, access, ai: await aiLeft(env, user, now) });
      }
      if (!user) throw new HttpError(401, "signin");
      if (M === "PATCH") {
        if (typeof body.news === "boolean") await db.prepare("UPDATE users SET news_opt_in = ?, news_opt_in_at = ? WHERE id = ?").bind(body.news ? 1 : 0, body.news ? now : null, user.id).run();
        if (body.lang === "en" || body.lang === "sr") await db.prepare("UPDATE users SET lang = ? WHERE id = ?").bind(body.lang, user.id).run();
        return json({ ok: true });
      }
      if (M === "DELETE") {
        // Organisations this user owns alone: deleted if nobody else is a member, otherwise ownership must move first.
        const owned = (await db.prepare("SELECT org_id FROM org_members WHERE user_id = ? AND role = 'owner'").bind(user.id).all()).results || [];
        const toDelete = [];
        for (const { org_id } of owned) {
          const other = await db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND user_id != ?").bind(org_id, user.id).first();
          const owners = await db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND role = 'owner' AND user_id != ?").bind(org_id, user.id).first();
          if (other.n === 0) toDelete.push(org_id);
          else if (owners.n === 0) throw new HttpError(409, "transfer_ownership", { orgId: org_id });
        }
        for (const id of toDelete) await deleteOrg(db, id);
        await db.batch([
          db.prepare("DELETE FROM org_members WHERE user_id = ?").bind(user.id),
          db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
          db.prepare("DELETE FROM ai_usage WHERE user_id = ?").bind(user.id),
          db.prepare("DELETE FROM access_requests WHERE user_id = ?").bind(user.id),
          db.prepare("DELETE FROM login_tokens WHERE email = ?").bind(user.email),
          // Remediation 12 (D9 default): records of what the user confirmed or attested in organisations that stay keep the
          // fact, not the person; the user's pending assistant answers and quota records are deleted.
          db.prepare("UPDATE claim_confirmations SET by_user = 'deleted-user' WHERE by_user = ?").bind(user.id),
          db.prepare("UPDATE sentence_attestations SET by_user = 'deleted-user' WHERE by_user = ?").bind(user.id),
          db.prepare("UPDATE source_attestations SET by_user = 'deleted-user' WHERE by_user = ?").bind(user.id),
          db.prepare("DELETE FROM assistant_claims WHERE user_id = ? AND status = 'pending'").bind(user.id),
          db.prepare("UPDATE assistant_claims SET user_id = 'deleted-user' WHERE user_id = ?").bind(user.id),
          db.prepare("DELETE FROM quota_requests WHERE user_id = ?").bind(user.id),
          db.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
        ]);
        return json({ ok: true, deletedOrgs: toDelete.length }, 200, { "set-cookie": "ec_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
      }
      throw new HttpError(405, "method");
    }

    // ----- admin: user list for the site owners (ADMIN_EMAILS, comma separated) -----
    if (parts[0] === "admin") {
      const admins = String(env.ADMIN_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
      if (!user || !admins.includes(user.email)) throw new HttpError(404, "not_found");
      if (M === "GET" && parts[1] === "users.csv") {
        const rows = (await db.prepare("SELECT email, created_at, last_login_at, lang, news_opt_in, news_opt_in_at, terms_version FROM users ORDER BY created_at").all()).results || [];
        const iso = (t) => (t ? new Date(t).toISOString() : "");
        const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
        const csv = ["email,created,last_login,language,news_opt_in,news_opt_in_at,privacy_notice_version",
          ...rows.map((r) => [q(r.email), iso(r.created_at), iso(r.last_login_at), r.lang, r.news_opt_in ? "yes" : "no", iso(r.news_opt_in_at), r.terms_version].join(","))].join("\n");
        return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=eligiblecalls-users.csv", "cache-control": "no-store" } });
      }
      // Remediation 12: the status migration and roll-forward (src/org/migrate.js); run by an operator, dry run first.
      if (M === "POST" && parts[1] === "r12-migrate" && !parts[2]) return await migrationRoute({ env, db, user, body, now });
      return await adminRoute({ env, db, user, M, parts, body, now, fetchImpl });
    }

    // ----- premium access: the user's own status and requests -----
    if (parts[0] === "access") return await userAccessRoute({ env, db, user, M, parts, body, now, fetchImpl, waitUntil });

    if (parts[0] !== "orgs") throw new HttpError(404, "not_found");
    if (!user) throw new HttpError(401, "signin");
    // Remediation 12 (IA-09, review F-02): every write to an organisation comes from the current page: a tab opened
    // before a deployment cannot send facts, drafts or projects built by the older page.
    if (M !== "GET") requireClient(request);

    // ----- organisations -----
    if (parts.length === 1) {
      if (M === "GET") {
        const rows = (await db.prepare("SELECT o.id, o.name, o.profile_version, m.role FROM org_members m JOIN organizations o ON o.id = m.org_id WHERE m.user_id = ? ORDER BY o.name").bind(user.id).all()).results || [];
        const out = []; for (const r of rows) out.push(await orgSummary(db, r));
        return json({ orgs: out });
      }
      if (M === "POST") {
        const name = String(body.name || "").trim().slice(0, 200);
        if (!name) throw new HttpError(400, "name");
        const n = await db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE user_id = ? AND role = 'owner'").bind(user.id).first();
        if (n.n >= (+env.MAX_ORGS_PER_USER || 10)) throw new HttpError(429, "too_many_orgs");
        const id = randomId();
        await db.batch([
          db.prepare("INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES (?, ?, ?, ?, ?, 0)").bind(id, name, user.id, now, now),
          db.prepare("INSERT INTO org_members (org_id, user_id, role, added_by, created_at) VALUES (?, ?, 'owner', ?, ?)").bind(id, user.id, user.id, now),
        ]);
        const org = { id, name, profile_version: 0 };
        const at = new Date(now).toISOString();
        await saveProfile(db, org, user, { name, _meta: { name: record("member_declared", { source: "manual", at, confirmedAt: at, confirmedBy: user.id }) } }, 0, "created", now, { version: 0, profile: readProfile({}) });
        return json({ id, name, role: "owner" }, 201);
      }
      throw new HttpError(405, "method");
    }

    const orgId = parts[1];
    const sub = parts[2] || "";

    if (!sub) {
      if (M === "GET") {
        const m = await requireRole(db, orgId, user, "viewer");
        const cur = await currentProfile(db, m);
        const tr = await loadTranslations(db, m.id);
        return json({ id: m.id, name: m.name, role: m.role, version: cur.version, profile: cur.profile, updatedAt: cur.updatedAt || null, completeness: completeness(cur.profile),
          translation: tr ? translationView(cur.profile, tr) : null, onboarding: await onboardState({ db, env, orgId: m.id, userId: user.id, now }) });
      }
      if (M === "DELETE") {
        await requireRole(db, orgId, user, "owner");
        await deleteOrg(db, orgId);
        return json({ ok: true });
      }
      throw new HttpError(405, "method");
    }

    // Remediation 12 (R-09, A-02, IA-06, IA-09): a save names only the fields the member changed (body.profile), the
    // fields the member emptied (body.clear) and the legacy fields the member replaced (body.replace). Trust is set by the
    // server for changed values only (member_declared); a value equivalent to the stored one keeps its record; a legacy
    // value is never changed without replace; nothing in the request names a trust, status, source or decision.
    if (sub === "profile" && M === "PUT" && !parts[3]) {
      requireClient(request);
      const m = await requireRole(db, orgId, user, "editor");
      const ctx = contextFrom(await taxonomy(env, request.url), new Date(now).getUTCFullYear());
      // A save names the version it was made on (the page always does); without one it applies to the current version,
      // and only the fields it names change.
      if (body.baseVersion !== undefined && !Number.isInteger(body.baseVersion)) throw new HttpError(400, "invalid", { fields: { baseVersion: "integer" } });
      const cur = await currentProfile(db, m);
      if (body.baseVersion !== undefined && body.baseVersion !== cur.version) throw new HttpError(409, "version_conflict", { version: cur.version });
      const next = applyProfileEdit(cur.profile, body, ctx, { userId: user.id, now });
      // Remediation 12 (review F-08): text derived from an assistant answer (the answer with a typo fixed, words added or
      // reordered) is not the member's own statement: it is refused here; the member confirms the answer itself (one
      // claim, only when supported) or writes their own text.
      for (const k of Object.keys(body.profile && typeof body.profile === "object" ? body.profile : {})) {
        const v = next[k];
        if (typeof v !== "string" || v.trim().length < 20 || (cur.profile[k] !== undefined && sameValue(cur.profile[k], v, k))) continue;
        const rows = (await db.prepare("SELECT value FROM assistant_claims WHERE org_id = ? AND field = ? ORDER BY created_at DESC LIMIT 20").bind(m.id, k).all()).results || [];
        if (rows.some((x) => derivedFrom(v, x.value))) throw new HttpError(409, "assistant_text", { field: k });
      }
      const r = await saveProfile(db, m, user, next, cur.version, body.note, now, cur);
      return json({ ok: true, version: r.version, changed: r.changed, completeness: completeness(r.profile || next) });
    }
    // Remediation 12: "Confirm all" and every bulk confirmation are removed (one claim or one legacy value per action).
    if (sub === "profile" && parts[3] === "confirm" && M === "POST") throw new HttpError(410, "confirm_removed");
    if (sub === "profile" && parts[3] === "legacy-confirm" && M === "POST") {
      requireClient(request);
      const m = await requireRole(db, orgId, user, "editor");
      const ctx = contextFrom(await taxonomy(env, request.url), new Date(now).getUTCFullYear());
      return json(await confirmLegacy({ db, m, user, body, now, ctx, readCurrent: () => currentProfile(db, m) }));
    }
    if (sub === "claims" && M === "GET" && !parts[3]) {
      const m = await requireRole(db, orgId, user, "viewer");
      const ctx = contextFrom(await taxonomy(env, request.url), new Date(now).getUTCFullYear());
      const cur = await currentProfile(db, m);
      return json({ version: cur.version, ...(await claimsView({ db, env, orgId: m.id, profile: cur.profile, ctx })) });
    }
    if (sub === "claims" && parts[3] === "confirm" && M === "POST" && !parts[4]) {
      requireClient(request);
      const m = await requireRole(db, orgId, user, "editor");
      const ctx = contextFrom(await taxonomy(env, request.url), new Date(now).getUTCFullYear());
      return json(await confirmClaim({ db, env, m, user, body, now, ctx, readCurrent: () => currentProfile(db, m) }));
    }
    if (sub === "assistant-claims" && parts[3] && parts[4] === "dismiss" && M === "POST") {
      requireClient(request);
      const m = await requireRole(db, orgId, user, "editor");
      return json(await dismissAssistantClaim({ db, m, cid: parts[3], now }));
    }
    if (sub === "sources" && parts[3] === "attest" && (M === "POST" || M === "DELETE")) {
      requireClient(request);
      const m = await requireRole(db, orgId, user, "editor");
      return json(await attestSource({ db, m, user, body, now, remove: M === "DELETE" }));
    }
    // A member's decision about a source that was not read by the extraction (a document added to the assistant, the
    // website): whether it is about this organisation. Only "same" sources are used by the profile assistant.
    if (sub === "sources" && M === "POST" && !parts[3]) {
      requireClient(request);
      const m = await requireRole(db, orgId, user, "editor");
      const kind = body.kind === "web" ? "web" : "document";
      const key = sourceKey(kind, kind === "web" ? String(body.url || "") : String(body.hash || ""));
      const decision = String(body.decision || "");
      if (!key || !["same", "related", "different"].includes(decision)) throw new HttpError(400, "invalid");
      // F3: a document is "ours" only after it was read and its identity checked: "same" needs a complete reading of this
      // document, and is then the same decision as on the Documents page (bound to that reading, values applied).
      // Remediation 12 (review F-10): a website decision is bound to the latest reading of that host, like a document
      // decision; "same" without a reading is refused, and a decision naming an older reading (a replay) is refused.
      {
        const run = kind === "document" ? await runForKey(db, m.id, key) : await (async () => {
          const id = await latestReading(db, m.id, "web", key);
          if (!id) return null;
          const row = await db.prepare("SELECT id, kind, fields, (SELECT count(*) FROM json_each(fields) WHERE key = '_apv') AS apvn FROM extractions WHERE id = ? AND org_id = ?").bind(id, m.id).first();
          if (!row) return null;
          const fields = JSON.parse(row.fields); fields._apv = apvOf(row.fields, fields, row.apvn);   // PCF-01: a repeated _apv counts as none
          return { id: row.id, kind: "web", fields };
        })();
        if (decision === "same" && !run) throw new HttpError(409, kind === "web" ? "website_not_read" : "document_not_read");
        if (body.run !== undefined && (!run || body.run !== run.id)) throw new HttpError(409, "newer_reading", { latest: run ? run.id : null });
        if (run) {
          const row = await db.prepare("SELECT * FROM extractions WHERE id = ? AND org_id = ?").bind(run.id, orgId).first();
          // Remediation 12: a decision is a decision only; no value is applied (each claim is confirmed on its own).
          await saveSourceDecision({ db, m, user, now, key, kind, name: row.source_name, decision, relation: body.relation, identity: sourceIdentity(run.fields), run });
          return json({ ok: true, key, decision, version: (await currentProfile(db, await membership(db, m.id, user.id) || m)).version });
        }
      }
      const r = await saveSourceDecision({ db, m, user, now, key, kind, name: String(body.name || (kind === "web" ? key.slice(4) : "document")), decision, relation: body.relation, identity: null });
      return json({ ok: true, key, decision, version: r.version });
    }
    // The state of the documents the page holds (src/org/doctrust.js documentStates): whether the assistant can use each.
    if (sub === "sources" && M === "GET") {
      const m = await requireRole(db, orgId, user, "viewer");
      const cur = await currentProfile(db, m);
      const keys = String(url.searchParams.get("keys") || "").split(",").map((x) => x.trim()).filter(Boolean);
      return json({ states: await documentStates({ db, env, orgId, profile: cur.profile, keys }) });
    }

    if (sub === "versions" && M === "GET") {
      await requireRole(db, orgId, user, "viewer");
      if (parts[3]) {
        const v = await db.prepare("SELECT version, profile, changed, note, created_at FROM profile_versions WHERE org_id = ? AND version = ?").bind(orgId, +parts[3]).first();
        if (!v) throw new HttpError(404, "not_found");
        // Remediation 12 (review F-11): a stored version is read like the current profile (readProfile: _meta always present).
        return json({ version: v.version, profile: readProfile(v.profile), changed: JSON.parse(v.changed), note: v.note, at: v.created_at });
      }
      const rows = (await db.prepare("SELECT v.version, v.changed, v.note, v.created_at, u.email FROM profile_versions v LEFT JOIN users u ON u.id = v.changed_by WHERE v.org_id = ? ORDER BY v.version DESC LIMIT 100").bind(orgId).all()).results || [];
      return json({ versions: rows.map((r) => ({ version: r.version, changed: JSON.parse(r.changed), note: r.note, at: r.created_at, by: r.email || null })) });
    }

    if (sub === "members") {
      const m = await requireRole(db, orgId, user, M === "GET" ? "viewer" : "owner");
      if (M === "GET") {
        const members = (await db.prepare("SELECT u.id, u.email, m.role, m.created_at FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY m.created_at").bind(orgId).all()).results || [];
        const invites = (await db.prepare("SELECT email, role, created_at FROM org_invites WHERE org_id = ? ORDER BY created_at").bind(orgId).all()).results || [];
        return json({ members, invites });
      }
      if (M === "POST" && !parts[3]) {
        const email = cleanEmail(body.email);
        const role = ROLES[body.role] ? body.role : null;
        if (!email || !role) throw new HttpError(400, "invalid");
        const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
        // Remediation 12 final (audit F-05): adding an existing member again changes their role like PATCH does, so the
        // last owner cannot be demoted here either (409 last_owner); the update also holds the rule in SQL, so two requests
        // at once cannot leave the organisation without an owner.
        if (existing) {
          const cur = await db.prepare("SELECT role FROM org_members WHERE org_id = ? AND user_id = ?").bind(orgId, existing.id).first();
          if (cur && cur.role === "owner" && role !== "owner") {
            const others = await db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND role = 'owner' AND user_id != ?").bind(orgId, existing.id).first();
            if (others.n === 0) throw new HttpError(409, "last_owner");
          }
        }
        if (existing) await db.prepare("INSERT INTO org_members (org_id, user_id, role, added_by, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(org_id, user_id) DO UPDATE SET role = excluded.role WHERE org_members.role != 'owner' OR excluded.role = 'owner' OR EXISTS (SELECT 1 FROM org_members o2 WHERE o2.org_id = org_members.org_id AND o2.role = 'owner' AND o2.user_id != org_members.user_id)").bind(orgId, existing.id, role, user.id, now).run();
        else await db.prepare("INSERT INTO org_invites (org_id, email, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(org_id, email) DO UPDATE SET role = excluded.role").bind(orgId, email, role, user.id, now).run();
        const T = mailText(body.lang);
        const sent = env.DEV_LOGIN_LINKS === "1" ? { sent: false } : await sendEmail(env, { to: email, subject: T.inviteSubject(m.name), text: T.inviteBody(m.name, (env.SITE_URL || url.origin) + "/#org") }, fetchImpl).catch(() => ({ sent: false }));
        return json({ ok: true, added: !!existing, invited: !existing, emailed: sent.sent }, 201);
      }
      if (parts[3] === "invites" && M === "DELETE") {
        await db.prepare("DELETE FROM org_invites WHERE org_id = ? AND email = ?").bind(orgId, String(parts[4] || "").toLowerCase()).run();
        return json({ ok: true });
      }
      const target = parts[3];
      if (target && (M === "PATCH" || M === "DELETE")) {
        const owners = await db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND role = 'owner' AND user_id != ?").bind(orgId, target).first();
        const t = await db.prepare("SELECT role FROM org_members WHERE org_id = ? AND user_id = ?").bind(orgId, target).first();
        if (!t) throw new HttpError(404, "not_found");
        if (t.role === "owner" && owners.n === 0 && (M === "DELETE" || body.role !== "owner")) throw new HttpError(409, "last_owner");
        if (M === "PATCH") {
          if (!ROLES[body.role]) throw new HttpError(400, "invalid");
          await db.prepare("UPDATE org_members SET role = ? WHERE org_id = ? AND user_id = ?").bind(body.role, orgId, target).run();
        } else await db.prepare("DELETE FROM org_members WHERE org_id = ? AND user_id = ?").bind(orgId, target).run();
        return json({ ok: true });
      }
      throw new HttpError(405, "method");
    }

    // Any member may leave, except the last owner.
    if (sub === "leave" && M === "POST") {
      const m = await requireRole(db, orgId, user, "viewer");
      if (m.role === "owner") {
        const owners = await db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND role = 'owner' AND user_id != ?").bind(orgId, user.id).first();
        if (owners.n === 0) throw new HttpError(409, "last_owner");
      }
      await db.prepare("DELETE FROM org_members WHERE org_id = ? AND user_id = ?").bind(orgId, user.id).run();
      return json({ ok: true });
    }

    if (sub === "extract" && M === "POST") {
      const m = await requireRole(db, orgId, user, "editor");
      return await extractFromText({ env, db, org: m, user, body, now, fetchImpl, waitUntil, url: request.url });
    }
    if (sub === "research" && M === "POST") {
      const m = await requireRole(db, orgId, user, "editor");
      return await researchUrl({ env, db, org: m, user, body, now, fetchImpl, waitUntil, url: request.url });
    }
    // Onboarding: one document linked on the organisation's own website, chosen by the member from a stored reading's
    // list, fetched for the member's browser to read like an uploaded file (src/org/onboard.js). Nothing is stored.
    if (sub === "website-document" && M === "POST" && !parts[3]) {
      requireClient(request);
      await requireRole(db, orgId, user, "editor");
      return await fetchSiteDocument({ db, orgId, body, fetchImpl });
    }

    // ----- Project Generator: the organisation's own projects (src/org/projects.js) -----
    if (sub === "projects") {
      const pid = parts[3];
      if (M === "GET") {
        await requireRole(db, orgId, user, "viewer");
        if (!pid) return json({ projects: await listProjects(db, orgId) });
        if (parts[4] === "revisions" && parts[5]) return await getRevision(db, orgId, pid, parts[5]);
        if (!parts[4]) return await getProject(db, orgId, pid);
        throw new HttpError(404, "not_found");
      }
      const m = await requireRole(db, orgId, user, "editor");
      if (M === "POST" && !pid) { const cur = await currentProfile(db, m); return await createProject({ db, org: m, user, version: cur.version, body, now }); }
      if (M === "POST" && pid && parts[4] === "develop" && !parts[5]) {
        const cur = await currentProfile(db, m);
        const q = await quotaReserve(db, { op: "project", userId: user.id, orgId: m.id, clientKey: body.requestKey, targetId: pid, requestHash: requestHashOf({ pid, lang: body.lang }), usesIdeaRun: false, freeRuns: 0,
          orgLimit: Math.max(0, Number(env.ORG_PROJECT_RUNS_PER_DAY) || 10), now });
        if (q.state === "committed") return await getProject(db, orgId, pid);
        let done = false;
        try {
          const res = await developProject({ env, db, org: m, user, profile: gateProfile(cur.profile), version: cur.version, pid, body, now, fetchImpl, waitUntil, quota: { id: q.id, token: randomId() } });
          done = res.status === 200;
          return res;
        } finally { if (!done) await quotaRelease(db, q.id, now); }
      }
      if (M === "PATCH" && pid && !parts[4]) return await updateProject({ db, org: m, user, pid, body, now });
      if (M === "DELETE" && pid && !parts[4]) return await deleteProject(db, orgId, pid);
      throw new HttpError(405, "method");
    }

    // ----- project ideas -----
    if (sub === "ideas") {
      if (M === "GET" && !parts[3]) { await requireRole(db, orgId, user, "viewer"); return json({ ideas: await listIdeas(db, orgId) }); }
      // An organisation's own project (call_id '') is reached only through /projects.
      if (parts[3] && /^[0-9a-f]{24}$/.test(orgId)) {
        const own = await db.prepare("SELECT call_id FROM project_ideas WHERE id = ? AND org_id = ?").bind(parts[3], orgId).first();
        if (own && own.call_id === "") throw new HttpError(404, "not_found");
      }
      if (M === "GET" && parts[4] === "proposal") { await requireRole(db, orgId, user, "viewer"); return await getProposal(db, orgId, parts[3]); }
      // Partner suggestions from public EU project data (CORDIS, src/org/partners.js): no AI, read only.
      if (M === "GET" && parts[3] && parts[4] === "partners" && !parts[5]) { await requireRole(db, orgId, user, "viewer"); return await suggestPartners({ env, db, orgId, ideaId: parts[3], url: request.url }); }
      // The idea and its evaluations in the reader's language (a stored copy; any member may ask for it).
      if (M === "POST" && parts[3] && parts[4] === "translate") {
        const mv = await requireRole(db, orgId, user, "viewer");
        return await translateIdea({ env, db, org: mv, user, ideaId: parts[3], body, now, fetchImpl, waitUntil });
      }
      const m = await requireRole(db, orgId, user, "editor");
      if (M === "POST" && !parts[3]) {
        const acc = await requireAccess(db, user, "ideas", now);   // free generations, then premium only
        // Remediation 12 (quota state machine, src/org/quota.js): one request record reserves the organisation's daily
        // generation and, for a free generation, the user's free run; it is committed in the batch that stores the ideas
        // and released when the run produced nothing or failed. The page's request key makes a retry idempotent.
        const q = await quotaReserve(db, { op: "ideas", userId: user.id, orgId: m.id, clientKey: body.requestKey, requestHash: requestHashOf({ c: (Array.isArray(body.candidates) ? body.candidates : []).map((x) => x && x.id), lang: body.lang }), usesIdeaRun: !acc.active, freeRuns: acc.freeIdeaRuns,
          orgLimit: Math.max(0, Number(env.ORG_IDEAS_PER_DAY) || 5), now, feature: "ideas", status: acc.status });
        if (q.state === "committed") return json({ ideas: await listIdeas(db, orgId), generated: 0, alreadyCompleted: true });
        let done = false;
        try {
          const cur = await currentProfile(db, m);
          const res = await generateIdeas({ env, db, org: m, user, profile: gateProfile(cur.profile), version: cur.version, body, now, fetchImpl, waitUntil, url: request.url, quota: { id: q.id, token: randomId(), countRun: true } });
          const out = await res.clone().json().catch(() => ({}));
          done = out.generated > 0;
          return res;
        } finally {
          if (!done) await quotaRelease(db, q.id, now);
        }
      }
      if (parts[3] && parts[4] === "proposal" && parts[5] === "section" && M === "POST") {
        await requireAccess(db, user, "proposal", now);
        const cur = await currentProfile(db, m);
        return await writeSection({ env, db, org: m, user, profile: gateProfile(cur.profile), ideaId: parts[3], body, now, fetchImpl, waitUntil, url: request.url });
      }
      // Plan check and one repair of the plan before any part is written (site/org/plancheck.js, src/org/proposal.js).
      if (parts[3] && parts[4] === "proposal" && parts[5] === "plan" && M === "POST") {
        await requireAccess(db, user, "proposal", now);
        return await repairPlan({ env, db, org: m, user, ideaId: parts[3], body, now, fetchImpl, waitUntil });
      }
      if (parts[3] && parts[4] === "proposal" && !parts[5] && M === "PATCH") return await editDraft({ db, org: m, ideaId: parts[3], body, now });
      if (parts[3] && parts[4] === "proposal" && !parts[5]) {
        if (M === "GET") return await getProposal(db, orgId, parts[3]);
        if (M === "POST") {
          await requireAccess(db, user, "proposal", now);
          const cur = await currentProfile(db, m);
          return await makeProposal({ env, db, org: m, user, profile: gateProfile(cur.profile), ideaId: parts[3], body, now, fetchImpl, waitUntil, url: request.url });
        }
      }
      if (parts[3] && parts[4] === "fit-explanation" && M === "POST") {
        const cur = await currentProfile(db, m);
        return await explainFit({ env, db, org: m, user, profile: gateProfile(cur.profile), ideaId: parts[3], body, now, fetchImpl, waitUntil, url: request.url });
      }
      // Revise an idea evaluated below the threshold, using that evaluation (premium, like the evaluation itself).
      if (parts[3] && parts[4] === "improve" && M === "POST") {
        await requireAccess(db, user, "evaluation", now);
        const cur = await currentProfile(db, m);
        return await improveIdea({ env, db, org: m, user, profile: gateProfile(cur.profile), version: cur.version, ideaId: parts[3], body, now, fetchImpl, waitUntil, url: request.url });
      }
      if (parts[3] && parts[4] === "evaluate" && M === "POST") {
        await requireAccess(db, user, "evaluation", now);
        const cur = await currentProfile(db, m);
        return await evaluateIdea({ env, db, org: m, user, profile: gateProfile(cur.profile), ideaId: parts[3], body, now, fetchImpl, waitUntil, url: request.url });
      }
      if (M === "PATCH" && parts[3]) return await updateIdea(db, orgId, parts[3], body, now);
      if (M === "DELETE" && parts[3]) {
        await db.prepare("DELETE FROM project_ideas WHERE id = ? AND org_id = ?").bind(parts[3], orgId).run();
        return json({ ok: true });
      }
      throw new HttpError(405, "method");
    }

    // ----- profile assistant: answers for empty profile fields from the statute and website -----
    if (sub === "assistant" && M === "POST") {
      const m = await requireRole(db, orgId, user, "editor");
      const cur = await currentProfile(db, m);
      return await assistantRoute({ env, db, org: m, user, profile: cur.profile, body, now, fetchImpl, waitUntil });
    }

    // ----- English copy of the profile's free text -----
    if (sub === "translation") {
      const m = await requireRole(db, orgId, user, "viewer");
      const cur = await currentProfile(db, m);
      return await translationRoute({ env, db, user, M, body, now, org: orgId, requireRole, profile: cur.profile, version: cur.version, fetchImpl, waitUntil });
    }

    // ----- AI check of the profile against a call's official eligibility text -----
    if (sub === "official-checks") {
      const m = await requireRole(db, orgId, user, "viewer");
      const cur = await currentProfile(db, m);
      return await officialRoute({ env, db, user, M, parts, body, now, org: orgId, requireRole, profile: cur.profile, version: cur.version, fetchImpl, waitUntil, url: request.url });
    }

    // ----- saved reports -----
    if (sub === "reports") return await reportsRoute({ db, user, M, parts, body, now, orgId, requireRole, currentVersion: async (m) => (await currentProfile(db, m)).version });

    if (sub === "extractions") {
      const mx = await requireRole(db, orgId, user, M === "GET" ? "viewer" : "editor");
      if (M === "GET") {
        const rows = (await db.prepare("SELECT id, kind, source_name, source_url, json_remove(fields, '$._fp') AS fields, status, created_at, result FROM extractions WHERE org_id = ? ORDER BY created_at DESC LIMIT 50").bind(orgId).all()).results || [];
        // Remediation 12 closure (2026-12-09, legacy browser journey profile_identity): what each source states about its
        // own identity and how it compares with the profile (src/org/identity.js resolveIdentity), for the page's identity
        // box. The R11 page showed this from the result of the removed fill; without it the box said "not stated" and gave
        // no reason before the member's decision. Informational only: it confirms, decides and admits nothing.
        const prof = (await currentProfile(db, mx)).profile, pid = profileIdentity(prof);
        // decision: whether the member's decision for the source applies to this reading now (src/org/memberactions.js
        // memberDecision): "ok", or why not ("stale" after an identity change, "other_run", "none", ...). The page offers
        // the decision again when it does not apply (legacy browser journey profile_trust6 A5-11).
        const identityOf = (r, f) => {
          const sid = sourceIdentity(f), idr = resolveIdentity(pid, sid), md = memberDecision(prof, runKeyOf(r, f), { id: r.id, fields: f });
          return { status: idr.status, agree: Array.isArray(idr.agree) ? idr.agree.filter((x) => typeof x === "string") : [], named: idr.named === true, reasons: (idr.reasons || []).map((x) => ({ code: x.code, profile: x.profile == null ? null : String(x.profile), source: x.source == null ? null : String(x.source) })),
            source: { legalName: sid.legalName, registrationNumber: sid.registrationNumber, registeredOffice: sid.registeredOffice, country: sid.country }, otherEntities: sid.otherEntities,
            // abbreviations the source defines for the organisation (src/org/subject.js definedAbbreviations): offered as other names
            abbreviations: Array.isArray(f._abbr) ? f._abbr.filter((x) => typeof x === "string").slice(0, 3) : [],
            decision: md.ok ? "ok" : md.state };
        };
        return json({ extractions: rows.map((r) => { const f = JSON.parse(r.fields); return { id: r.id, kind: r.kind, sourceName: r.source_name, sourceUrl: r.source_url, fields: publicFields(f), status: r.status, at: r.created_at, result: r.result ? JSON.parse(r.result) : null, identity: identityOf(r, f) }; }) });
      }
      const eid = parts[3];
      // Remediation 12: the automatic fill ("apply", "Use anyway") and the R11 sentence list (_mc) are removed. A value
      // enters the profile through POST .../claims/confirm (one claim); a sentence reaches a model only after
      // POST .../extractions/:id/sentences/attest (one sentence).
      if (M === "POST" && eid && parts[4] === "apply") throw new HttpError(410, "apply_removed");
      if (eid && parts[4] === "sentences" && parts[5] === "attest" && (M === "POST" || M === "DELETE")) {
        requireClient(request);
        const m = await requireRole(db, orgId, user, "editor");
        return json(await attestSentence({ db, env, m, user, runId: eid, body, now, remove: M === "DELETE", readCurrent: () => currentProfile(db, m) }));
      }
      if (M === "POST" && eid && parts[4] === "sentences" && !parts[5]) throw new HttpError(410, "use_attest");
      // A member's decision on which organisation a source is about: "same" (then its values are applied, unverified),
      // "related" (brand owner, parent, subsidiary, predecessor: kept for reference, nothing applied) or "different".
      if (M === "POST" && eid && parts[4] === "identity") {
        requireClient(request);
        const m = await requireRole(db, orgId, user, "editor");
        const run = await db.prepare("SELECT * FROM extractions WHERE id = ? AND org_id = ?").bind(eid, orgId).first();
        if (!run) throw new HttpError(404, "not_found");
        const decision = String(body.decision || "");
        if (!["same", "related", "different"].includes(decision)) throw new HttpError(400, "invalid");
        const fields = JSON.parse(run.fields);
        const key = runKey(run, fields);
        // A decision is about a whole reading: an incomplete one cannot be decided (F5).
        if (run.kind === "document" && !runComplete(fields)) throw new HttpError(409, "document_incomplete", { parts: fields._of || 1, read: Object.keys(fields._parts || {}).length });
        await requireLatest(db, orgId, run, fields);
        await saveSourceDecision({ db, m, user, now, key, kind: run.kind, name: run.source_name, decision, relation: body.relation, identity: sourceIdentity(fields), run: { id: run.id, fields } });
        // Remediation 12: the decision only; the reading's values stay pending claims (GET .../claims).
        const result = { decided: decision, ...(decision === "related" && RELATIONS.includes(body.relation) ? { relation: body.relation } : {}), filled: [], conflicts: [], notApplied: [], at: now };
        await db.prepare("UPDATE extractions SET status = ?, result = ? WHERE id = ? AND org_id = ?").bind(decision === "same" ? "review" : "discarded", JSON.stringify(result), eid, orgId).run();
        return json({ ok: true, result, version: (await currentProfile(db, await membership(db, m.id, user.id) || m)).version });
      }
      // A member approves held-back parts of a document whose parts disagree on identity, one part at a time: values from
      // an approved part enter the profile as unverified, each marked with the part it comes from, and the assistant may
      // use that part. Only a document already decided "same" can have parts approved.
      if (M === "POST" && eid && parts[4] === "parts") {
        requireClient(request);
        const m = await requireRole(db, orgId, user, "editor");
        const run = await db.prepare("SELECT * FROM extractions WHERE id = ? AND org_id = ?").bind(eid, orgId).first();
        if (!run) throw new HttpError(404, "not_found");
        const fields = JSON.parse(run.fields);
        const key = runKey(run, fields);
        if (!runComplete(fields)) throw new HttpError(409, "document_incomplete", { parts: fields._of || 1, read: Object.keys(fields._parts || {}).length });
        await requireLatest(db, orgId, run, fields);
        const cur = await currentProfile(db, m);
        const dec = (cur.profile._sources || {})[key];
        if (!dec || dec.decision !== "same" || !dec.conflict || dec.conflict.run !== run.id) throw new HttpError(409, "not_decided");
        // F7: approvals only under a decision that still applies (same reading, unchanged anchors).
        const ds = documentDecision(dec, cur.profile, { id: run.id, fields });
        if (ds.state !== "ok") throw new HttpError(409, "identity_review");
        const approve = (Array.isArray(body.approve) ? body.approve : []).filter((n) => Number.isInteger(n) && dec.conflict.parts[n] && dec.conflict.parts[n] !== "agrees").slice(0, 20);
        if (!approve.length) throw new HttpError(400, "invalid");
        const saved = await saveSourceDecision({ db, m, user, now, key, kind: run.kind, name: run.source_name, decision: "same", identity: sourceIdentity(fields), run: { id: run.id, fields }, approve });
        return json({ ok: true, approved: approve, version: saved.version });
      }
      // Remediation 11 (A9-6): a run that is not this organisation's (another organisation's, or none) is "not_found",
      // as on every other route of a run; the organisation-scoped statement decides, so the answer is the same for an id
      // that exists elsewhere and one that exists nowhere (no existence oracle)
      if (M === "PATCH" && eid && ["applied", "discarded", "review"].includes(body.status)) {
        const r = await db.prepare("UPDATE extractions SET status = ? WHERE id = ? AND org_id = ?").bind(body.status, eid, orgId).run();
        if (!(r && r.meta && r.meta.changes > 0)) throw new HttpError(404, "not_found");
        return json({ ok: true });
      }
      if (M === "DELETE" && eid) {
        // Remediation 12: the reading's sentence attestations go with it (claim confirmations stay: they are the record
        // of what members confirmed, and the values they wrote stay member_confirmed).
        const res = await db.batch([db.prepare("DELETE FROM extractions WHERE id = ? AND org_id = ?").bind(eid, orgId), ...runDependents(db, orgId, eid)]);
        if (!(res[0] && res[0].meta && res[0].meta.changes > 0)) throw new HttpError(404, "not_found");
        return json({ ok: true });
      }
      throw new HttpError(405, "method");
    }

    throw new HttpError(404, "not_found");
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code, e.extra);
    console.error("org api", e && e.stack ? e.stack : e);
    return fail(500, "server_error");
  }
}

export { FIELD };
