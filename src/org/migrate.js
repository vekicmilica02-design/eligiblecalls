// Remediation 12 status migration and roll-forward (architecture section 5; A-01, A-03, IA-05, IA-10, IA-11).
//
// POST /api/admin/r12-migrate  {dryRun: boolean, after: "<org id>" | null, limit: 1..15, batch: "<label>"}
// Site administrators only (ADMIN_EMAILS). Never run by deployment: an operator runs it, dry run first (runbook
// docs/r12/runbooks.md). Organisations are taken in id order after `after` (keyset pagination); the answer names the
// last organisation handled (`next`), so an interrupted run resumes where it stopped. A run stops before the D1 Free plan
// limit of 50 queries per invocation (QUERY_BUDGET counts every statement and batch this route makes).
//
// Which organisations: those never migrated (r12_migrated_at IS NULL), and those whose current version was written by
// code without Remediation 12 (its profile has no _schema 12): the roll-forward after a rollback (IA-05).
//
// Per current value of a schema field (the 28 ids of site/org/schema.js FIELDS; keys such as _identityRev are never
// values), in this order:
//   R0  roll-forward: the latest Remediation 12 version holds an equivalent value with a trust record -> that record
//       (a value that went A -> B -> A during a rollback gets A's record back only when the value is A's again)
//   R1  a record that already carries a valid trust (written by Remediation 12 code) -> kept
//   R2  malformed value (not a valid value of the field) -> legacy_unverified, class malformed
//   R3  introducing save not in the loaded history (more than HISTORY versions, or a gap) -> legacy_unverified, history_gap
//   R4  introducing save is a member save: no note, the field in its server-computed changed list, and the record
//       stored in that save is {source: "manual", verified: true} or {status: "user_confirmed"} -> member_declared
//       (or: the field is name and the introducing save has the note "created")
//   R5  everything else -> legacy_unverified, with the class of the introducing save (automatic fill, review flow,
//       assistant, extracted value saved by a member, not listed as changed, member save without a manual record,
//       unexplained)
// The introducing save is the first version of the unbroken run of versions whose value is equivalent to the current
// one (site/org/canon.js equivalent: a whitespace-only or order-only save never introduces a value, A-03).
// member_confirmed is never produced. Source decisions are kept as they are (a "matched" decision counts for nothing).
// The identity revision continues from organizations.identity_rev (never lower than any revision stored).

import { FIELDS, FIELD, TRUST_LEVELS, legacyReview } from "../../site/org/schema.js";
import { canon, equivalent } from "../../site/org/canon.js";
import { HttpError, json, randomId } from "./http.js";
import { readProfile, record, buildProfileVersion, writeVersion, R12_SCHEMA } from "./trust.js";

export const QUERY_BUDGET = 45;   // below the Free plan's 50 queries per invocation
export const HISTORY = 200;       // versions read per organisation
const PER_ORG = 5;                // history read; version batch, read-backs (writeVersion, up to 4) per organisation

export function classOfSave(v) {
  const note = v.note || "";
  if (/^automatic fill/i.test(note)) return "automatic_fill";
  if (/^confirmed:/i.test(note)) return "review_flow";
  if (/assistant/i.test(note)) return "assistant";
  if (/^source /i.test(note)) return "source_decision";
  if (note) return "unexplained";
  return null;
}

// Classify the current profile of one organisation. versions: [{version, profile (parsed), changed (array), note}],
// ascending, the last one current. Returns {profile (next), classes: {field: class}, counts}.
export function classify(versions, ctx = null) {
  const cur = versions[versions.length - 1];
  const p = readProfile(cur.profile);
  const next = JSON.parse(JSON.stringify(p));
  const lastR12 = [...versions].reverse().find((v) => v.profile && v.profile._schema === R12_SCHEMA && v !== cur) || null;
  const classes = {};
  for (const f of FIELDS) {
    const k = f.id, val = p[k];
    if (canon(f, val, ctx).state === "empty") { delete next._meta[k]; continue; }
    const m = p._meta[k];
    // R0
    if (lastR12) {
      const rm = ((lastR12.profile._meta) || {})[k];
      if (rm && TRUST_LEVELS.includes(rm.trust) && equivalent(f, lastR12.profile[k], val, ctx) && !(m && TRUST_LEVELS.includes(m.trust))) {
        next._meta[k] = rm; classes[k] = "R0:" + rm.trust; continue;
      }
    }
    // R1
    if (m && TRUST_LEVELS.includes(m.trust)) { classes[k] = "R1:" + m.trust; continue; }
    const legacy = (cls) => { next._meta[k] = record("legacy_unverified", { ...(m || {}), trust: undefined, status: undefined, verified: undefined, legacy: { class: cls, source: (m && m.source) || null } }); classes[k] = "legacy:" + cls; };
    // R2
    { const cv = canon(f, val, ctx); if (cv.state !== "value" || !cv.valid) { legacy("malformed"); continue; } }
    // the introducing save
    let i = versions.length - 1;
    while (i > 0 && versions[i - 1].profile && equivalent(f, versions[i - 1].profile[k], val, ctx) && versions[i - 1].version === versions[i].version - 1) i--;
    const intro = versions[i];
    const gap = i === 0 && intro.version !== 1;
    // R3
    if (gap) { legacy("history_gap"); continue; }
    // R4
    const rec = ((intro.profile && intro.profile._meta) || {})[k];
    const listed = Array.isArray(intro.changed) && intro.changed.includes(k);
    // Remediation 12 closure (2026-12-09): the legacy list rule (site/org/schema.js legacyReview) holds here too. A
    // {source: "manual", verified: true} record without a status on activityAreas, targetGroups or partnerCountries
    // may have been written by the earlier profile form for a list the member never typed; it is not a member's record
    // (R5, class earlier_form_list). R11 read such lists as unverified until a member confirmed them.
    const earlierFormList = !!rec && legacyReview(rec, k);
    const manualRec = !!rec && !earlierFormList && ((rec.source === "manual" && rec.verified === true) || rec.status === "user_confirmed");
    if (k === "name" && intro.note === "created") { next._meta[k] = record("member_declared", { ...(m || {}), source: "manual", legacy: { class: "created", source: "manual" } }); classes[k] = "member_declared:created"; continue; }
    const cls = classOfSave(intro);
    if (!cls && listed && manualRec) { next._meta[k] = record("member_declared", { ...(m || {}), legacy: { class: "member_save", source: (m && m.source) || "manual" } }); classes[k] = "member_declared:member_save"; continue; }
    // R5
    legacy(cls || (!listed ? "not_listed" : !rec ? "member_save_without_record" : earlierFormList ? "earlier_form_list" : rec.source && rec.source !== "manual" ? "extracted_saved_by_member" : "member_save_without_manual_record"));
  }
  for (const k of Object.keys(next._meta)) if (!FIELD[k]) delete next._meta[k];
  const counts = {};
  for (const c of Object.values(classes)) counts[c] = (counts[c] || 0) + 1;
  return { profile: next, classes, counts };
}

export async function migrationRoute({ env, db, user, body, now }) {
  const dryRun = body.dryRun !== false;
  const after = typeof body.after === "string" && /^[0-9a-f]{24}$/.test(body.after) ? body.after : "";
  const limit = Math.min(Math.floor((QUERY_BUDGET - 2) / PER_ORG), Math.max(1, Number.isInteger(body.limit) ? body.limit : 10));
  const batch = String(body.batch || "r12-" + new Date(now).toISOString().slice(0, 10)).replace(/[^\w.:-]/g, "").slice(0, 60);
  let queries = 0;
  const q = async (fn) => { if (++queries > QUERY_BUDGET) throw new HttpError(503, "query_budget"); return fn(); };
  const orgs = (await q(() => db.prepare(`SELECT o.id, o.profile_version AS pv, o.identity_rev AS hw FROM organizations o
    LEFT JOIN profile_versions v ON v.org_id = o.id AND v.version = o.profile_version
    WHERE o.id > ?1 AND o.profile_version > 0 AND (o.r12_migrated_at IS NULL OR json_extract(v.profile, '$._schema') IS NOT 12)
    ORDER BY o.id LIMIT ?2`).bind(after, limit).all())).results || [];
  const out = [], totals = {};
  let next = after || null;
  for (const o of orgs) {
    if (queries + PER_ORG + 1 > QUERY_BUDGET) break;   // one statement kept for the reconciliation count
    const rows = ((await q(() => db.prepare("SELECT version, profile, changed, note FROM profile_versions WHERE org_id = ?1 AND version <= ?2 ORDER BY version DESC LIMIT ?3").bind(o.id, o.pv, HISTORY).all())).results || []).reverse();
    const versions = rows.map((r) => ({ version: r.version, profile: safe(r.profile), changed: safe(r.changed, []), note: r.note }));
    if (!versions.length || versions[versions.length - 1].version !== o.pv) { out.push({ id: o.id, state: "skipped", why: "current_version_missing" }); next = o.id; continue; }
    // Remediation 12 (review F-12, invalid input): a current version that is not a JSON object is never replaced by a
    // classified (empty) profile; the organisation is reported and stays counted as remaining for the operator.
    if (!isObj(parsed(rows[rows.length - 1].profile))) { out.push({ id: o.id, state: "skipped", why: "current_version_unreadable" }); next = o.id; continue; }
    const c = classify(versions);
    for (const [k, n] of Object.entries(c.counts)) totals[k] = (totals[k] || 0) + n;
    if (dryRun) { out.push({ id: o.id, state: "dry_run", counts: c.counts }); next = o.id; continue; }
    const built = buildProfileVersion(versions[versions.length - 1].profile, c.profile, { highWater: o.hw || 0 });
    if (!built.write) {
      // Remediation 12 (review F-12): nothing to change (a profile written by Remediation 12 code): the mark only, no
      // empty version; still only while the organisation is at the version that was classified.
      await q(() => db.prepare("UPDATE organizations SET r12_migrated_at = ?2, r12_batch = ?3 WHERE id = ?1 AND profile_version = ?4").bind(o.id, now, batch, o.pv).run());
      const back = await q(() => db.prepare("SELECT r12_migrated_at AS t, profile_version AS pv FROM organizations WHERE id = ?1").bind(o.id).first());
      out.push({ id: o.id, state: back && back.t === now && back.pv === o.pv ? "marked" : "failed", counts: c.counts });
      if (!(back && back.t === now)) return json({ dryRun, batch, done: false, passComplete: false, next, queries, orgs: out, totals, remaining: null });
      next = o.id; continue;
    }
    try {
      // the version and the organisation's migration mark in one batch; the mark only with this write's version row
      const token = randomId() + randomId();
      queries += 3;   // writeVersion: the batch and up to three read-backs
      const w = await q(() => writeVersion(db, { orgId: o.id, base: o.pv, profile: built.profile, changed: built.changed, userId: user.id, note: "r12 migration " + batch, now, token,
        post: [db.prepare("UPDATE organizations SET r12_migrated_at = ?2, r12_batch = ?3 WHERE id = ?1 AND EXISTS (SELECT 1 FROM profile_versions WHERE org_id = ?1 AND write_token = ?4)").bind(o.id, now, batch, token)] }));
      out.push({ id: o.id, state: "migrated", version: w.version, counts: c.counts });
    } catch (e) {
      out.push({ id: o.id, state: "failed", why: (e && e.code) || "error" });
      // a failed organisation stops the run: the next run starts again from it
      return json({ dryRun, batch, done: false, passComplete: false, next, queries, orgs: out, totals, remaining: null });
    }
    next = o.id;
  }
  // Remediation 12 (review F-12): a pass ends when it reaches the last organisation; the migration is complete only when
  // the reconciliation count finds no organisation left to migrate (one more statement, inside the budget). An
  // organisation created or rolled back below the cursor during the pass is counted here, so "done" is never reported
  // while one remains; the operator then starts a new pass from the beginning.
  const passComplete = orgs.length < limit && out.length === orgs.length;
  let remaining = null;
  if (!dryRun && passComplete && queries < QUERY_BUDGET) {
    remaining = (await q(() => db.prepare(`SELECT count(*) AS n FROM organizations o LEFT JOIN profile_versions v ON v.org_id = o.id AND v.version = o.profile_version
      WHERE o.profile_version > 0 AND (o.r12_migrated_at IS NULL OR json_extract(v.profile, '$._schema') IS NOT 12)`).first())).n;
  }
  return json({ dryRun, batch, done: !dryRun && passComplete && remaining === 0, passComplete, next, queries, orgs: out, totals, remaining });
}
const safe = (s, d = {}) => { try { return JSON.parse(s); } catch { return d; } };
const parsed = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
