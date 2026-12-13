// Remediation 12: the single place where profile values change trust and where profile versions are written.
//
// Who may set which trust (architecture section 2.1, trust model section 2):
//   member_declared   a member saves a value that is not equivalent to the stored one (profile save), or confirms one
//                     legacy value (legacy confirmation); the status migration for a member save it can prove
//   member_confirmed  a member confirms one claim (claim confirmation); nothing else
//   legacy_unverified the status migration; a record without trust reads so
//   registry_verified no writer
// No request field (trust, status, verified, source, _meta, _sources, _identityRev) is ever read for any of these.
//
// Every profile version is built by buildProfileVersion and written by writeVersion (A-08): the identity revision,
// the decision rebinding rule, the semantic change list, the organisation name and the per-write token are the same for
// the profile save, the source decisions, the member confirmations and the status migration.

import { FIELDS, FIELD, cleanValue, TRUST_LEVELS, trustOfRecord } from "../../site/org/schema.js";
import { canon, equivalent, changedFieldsCanon, valueHash } from "../../site/org/canon.js";
import { nextIdentityRev, identityRev, anchorsOf } from "./identity.js";
import { HttpError, randomId } from "./http.js";

export const R12_SCHEMA = 12;

// A stored profile as the server reads it: always with a _meta object (so a record-less stored profile never reads as
// the member's own, site/org/schema.js metaStatus).
export function readProfile(json) {
  let p = {};
  try { p = typeof json === "string" ? JSON.parse(json) : json || {}; } catch { p = {}; }
  if (!p || typeof p !== "object" || Array.isArray(p)) p = {};
  if (!p._meta || typeof p._meta !== "object" || Array.isArray(p._meta)) p._meta = {};
  // PC-01 (Phase C independent audit): a _trusted key is never profile data; it is dropped where every stored profile is
  // read (the API's current profile and versions, saves, claim and legacy confirmation, attribution, the status migration),
  // so it is not sent to the page and the next write stores the profile without it. Trust comes from the _meta records.
  if (Object.prototype.hasOwnProperty.call(p, "_trusted")) delete p._trusted;
  return p;
}

const STATUS_OF = { legacy_unverified: "unverified", member_declared: "user_confirmed", member_confirmed: "user_confirmed", registry_verified: "independently_verified" };
// A provenance record with the Remediation 12 key and the compatibility keys of earlier code (architecture 2.2).
export function record(trust, extra = {}) {
  if (!TRUST_LEVELS.includes(trust)) throw new Error("bad trust " + trust);
  return { ...extra, trust, status: STATUS_OF[trust], verified: trust !== "legacy_unverified" };
}
export const trustOf = (profile, id) => trustOfRecord(((profile || {})._meta || {})[id]);
const hasValue = (f, v) => canon(f, v).state !== "empty";

// ---------------------------------------------------------------------------------------------------------------------
// Profile save (R-09). body.profile holds only the fields the member changed (a missing field is unchanged, IA-09);
// body.clear lists fields the member emptied (clearing is explicit); body.replace lists legacy fields the member
// replaced with the Replace control (D3). Only the fields an operation changes are validated (IA-06).
// Returns { profile, changed } with records set here, or throws HttpError.
export function applyProfileEdit(prev, body, ctx, { userId, now }) {
  const at = new Date(now).toISOString();
  const input = body && body.profile && typeof body.profile === "object" && !Array.isArray(body.profile) ? body.profile : {};
  const clear = new Set(Array.isArray(body && body.clear) ? body.clear.filter((k) => typeof k === "string" && FIELD[k]) : []);
  const replace = new Set(Array.isArray(body && body.replace) ? body.replace.filter((k) => typeof k === "string" && FIELD[k]) : []);
  const next = JSON.parse(JSON.stringify(prev || {}));
  next._meta = { ...(prev && prev._meta) };
  const errors = {};
  for (const f of FIELDS) {
    const k = f.id;
    const sent = Object.prototype.hasOwnProperty.call(input, k);
    if (!sent && !clear.has(k)) continue;                                   // not part of this save: unchanged
    const n = clear.has(k) ? null : input[k];
    const p = prev ? prev[k] : undefined;
    if (equivalent(f, p, n, ctx)) {
      // Same value (spacing, order, duplicates, number or address form): the stored record stays exactly as it is. The
      // new formatting is kept only when it is a valid value of the field.
      if (canon(f, n, ctx).state === "value") { const r = cleanValue(f, n, ctx); if (r.ok && r.value !== null && JSON.stringify(r.value) !== JSON.stringify(p)) next[k] = r.value; }
      continue;
    }
    if (!hasValue(f, n)) {
      if (!clear.has(k)) { errors[k] = "clear_not_explicit"; continue; }   // an empty value clears only when named
      if (hasValue(f, p) && trustOf(prev, k) === "legacy_unverified" && !replace.has(k)) throw new HttpError(409, "legacy_field_locked", { field: k });
      delete next[k]; delete next._meta[k];
      continue;
    }
    const r = cleanValue(f, n, ctx);
    if (!r.ok || r.value === null) { errors[k] = r.error || "invalid"; continue; }
    if (hasValue(f, p) && trustOf(prev, k) === "legacy_unverified" && !replace.has(k)) throw new HttpError(409, "legacy_field_locked", { field: k });
    next[k] = r.value;
    next._meta[k] = record("member_declared", { source: "manual", at, confirmedAt: at, confirmedBy: userId });
  }
  const bad = Object.keys(errors).filter((k) => errors[k] !== "clear_not_explicit");
  if (bad.length) throw new HttpError(400, "invalid", { fields: Object.fromEntries(bad.map((k) => [k, errors[k]])) });
  const unclear = Object.keys(errors);
  if (unclear.length) throw new HttpError(409, "clear_not_explicit", { fields: unclear });
  if (!next.name || !String(next.name).trim()) throw new HttpError(400, "invalid", { fields: { name: "required" } });
  return next;
}

// ---------------------------------------------------------------------------------------------------------------------
// The one version builder. prev: stored profile; next: the profile to store (values and records already set by the
// caller); highWater: organizations.identity_rev (never below any revision ever stored). rebind: the key of the one
// document or website decision this write carries to the new revision and anchors (the decision of the run whose claim
// was confirmed), only when it is a member "same" decision bound to runId.
export function buildProfileVersion(prev, next, { highWater = 0, rebind = null, runId = null } = {}) {
  const base = Math.max(identityRev(prev), Number.isInteger(highWater) ? highWater : 0);
  const out = { ...next, _schema: R12_SCHEMA };
  out._identityRev = base + (nextIdentityRev({ ...prev, _identityRev: 0 }, next) > 0 ? 1 : 0);
  if (rebind && out._sources && out._sources[rebind] && out._sources[rebind].decision === "same" && out._sources[rebind].run === runId) {
    out._sources = { ...out._sources, [rebind]: { ...out._sources[rebind], rev: out._identityRev, anchors: anchorsOf(out) } };
  }
  if (!out._meta || typeof out._meta !== "object") out._meta = {};
  // A record belongs to a value: a record without a value is dropped
  for (const k of Object.keys(out._meta)) if (!FIELD[k] || !hasValue(FIELD[k], out[k])) delete out._meta[k];
  const changed = changedFieldsCanon(FIELDS, prev, out);
  const metaChanged = JSON.stringify((prev && prev._meta) || {}) !== JSON.stringify(out._meta)
    || JSON.stringify((prev && prev._sources) || {}) !== JSON.stringify(out._sources || {})
    || FIELDS.some((f) => JSON.stringify((prev || {})[f.id] ?? null) !== JSON.stringify(out[f.id] ?? null));
  const revChanged = out._identityRev !== identityRev(prev) || (prev && prev._schema) !== R12_SCHEMA;
  return { profile: out, changed, write: changed.length > 0 || metaChanged || revChanged };
}

// ---------------------------------------------------------------------------------------------------------------------
// Writing a version (IA-14): no decision depends on meta.changes. The first statement writes the version row with a
// per-write token, only if the organisation is still at the base version; the second moves the organisation, only if
// the row with this token exists. The outcome is read back by token. An error that may have happened after the write
// (not a constraint or syntax error) is followed by up to two read-backs before 503 outcome_unknown.
// pre: statements to run first in the same batch (for example a claim record); each must make the version row depend
// on the same token (the caller writes it into its own row).
export const isDefiniteError = (e) => /constraint|SQLITE_CONSTRAINT|syntax|no such|RAISE|r12_write_guard|datatype mismatch/i.test(String((e && e.message) || e));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function writeVersion(db, { orgId, base, profile, changed, userId, note, now, token = randomId(), pre = [], post = [], guardToken = null, sleepMs = 250 }) {
  const v = base + 1;
  const rev = Number.isInteger(profile._identityRev) ? profile._identityRev : 0;
  // guardToken: the version row is written only when another statement of this batch wrote a row with this token
  // (claim_confirmations), so a failed precondition there writes nothing here.
  const guard = guardToken ? " AND EXISTS (SELECT 1 FROM claim_confirmations WHERE org_id = ?1 AND write_token = ?8)" : "";
  const stmts = [
    ...pre,
    db.prepare(`INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at, write_token) SELECT ?1, ?2 + 1, ?3, ?4, ?5, ?6, ?7, ?8
      WHERE (SELECT profile_version FROM organizations WHERE id = ?1) = ?2${guard}`)
      .bind(orgId, base, JSON.stringify(profile), JSON.stringify(changed || []), userId, note ? String(note).slice(0, 200) : null, now, token),
    db.prepare(`UPDATE organizations SET profile_version = ?2 + 1, updated_at = ?3, name = COALESCE(?4, name), identity_rev = MAX(identity_rev, ?5)
      WHERE id = ?1 AND profile_version = ?2 AND EXISTS (SELECT 1 FROM profile_versions WHERE org_id = ?1 AND version = ?2 + 1 AND write_token = ?6)`)
      .bind(orgId, base, now, profile.name ? String(profile.name).slice(0, 200) : null, rev, token),
    ...post,
  ];
  let uncertain = null;
  try { await db.batch(stmts); }
  catch (e) { if (isDefiniteError(e)) { const rb = await readBack(db, orgId, v, token); if (rb === "ours") return { version: v, token }; throw new HttpError(rb === "none" ? 409 : 409, "version_conflict", { version: await currentVersion(db, orgId) }); } uncertain = e; }
  for (let i = 0; i < (uncertain ? 3 : 1); i++) {
    if (i) await sleep(sleepMs);
    const rb = await readBack(db, orgId, v, token).catch(() => "unreadable");
    if (rb === "ours") return { version: v, token };
    if (rb === "other") throw new HttpError(409, "version_conflict", { version: await currentVersion(db, orgId) });
    if (rb === "none" && !uncertain) throw new HttpError(409, "version_conflict", { version: await currentVersion(db, orgId) });
  }
  throw new HttpError(503, "outcome_unknown");
}
async function currentVersion(db, orgId) {
  const r = await db.prepare("SELECT profile_version FROM organizations WHERE id = ?1").bind(orgId).first().catch(() => null);
  return r ? r.profile_version : null;
}
// "ours": the version row carries this token and the organisation moved to it; "other": the version number is taken by
// another write; "none": no row; a row with our token while the organisation did not move cannot persist (one batch).
async function readBack(db, orgId, v, token) {
  const row = await db.prepare("SELECT v.write_token AS t, o.profile_version AS pv FROM organizations o LEFT JOIN profile_versions v ON v.org_id = o.id AND v.version = ?2 WHERE o.id = ?1").bind(orgId, v).first();
  if (!row) return "none";
  if (row.t === token && row.pv >= v) return "ours";
  if (row.t !== null && row.t !== undefined && row.t !== token) return "other";
  if (row.t === null && row.pv >= v) return "other";   // a version written by code without tokens
  return "none";
}

// Identity revision high-water mark of an organisation (organizations.identity_rev, migration 0009).
export async function identityHighWater(db, orgId) {
  const r = await db.prepare("SELECT identity_rev FROM organizations WHERE id = ?1").bind(orgId).first().catch(() => null);
  return r && Number.isInteger(r.identity_rev) ? r.identity_rev : 0;
}

export { valueHash };
