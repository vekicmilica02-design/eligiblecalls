// Remediation 12: generation quota as one record per request (quota_requests, migration 0010). States:
//
//   (none) --reserve--> reserved --commit (same batch as the generated rows)--> committed
//                          |  \--release (failure, no result)--> released
//                          \--stale (older than QUOTA_STALE_MS, no commit)--> released by the next reservation
//
// One request uses at most one row, whatever limits it counts against: the organisation's daily limit (op ideas or
// project, org_day) and, for a free idea generation (uses_idea_run 1), the user's free runs. The free-run count is the
// stored users.idea_runs (runs committed so far, as before Remediation 12) plus the user's rows still reserved; a commit
// adds one to users.idea_runs in the same batch, so a committed row is never counted twice.
//
// Idempotency is per organisation (IA-15): the key is the organisation id joined with the page's request key, so the
// same page key used in two organisations names two requests, and a key is never looked up across organisations.
// Outcomes are decided by reading back the row of the request key, never by meta.changes or RETURNING (IA-14).
// Membership is checked again in the commit statement (R-D8): a member removed during generation commits nothing.

import { HttpError, randomId, utcDay } from "./http.js";

export const QUOTA_STALE_MS = 15 * 60 * 1000;   // D11 default
const KEY = /^[A-Za-z0-9_-]{8,64}$/;

// Remediation 12 (review F-13): the uniqueness key and the lookup key are the same tuple: (user_id, op, idem_key), with
// idem_key = organisation id, target (the project of a development; "-" for idea generation) and the page's key. A key
// reused for another organisation, another project or another operation names another request. A key reused for the
// same target with a different request body is refused (request_hash), so it can never return or change other work.
export function requestKey(orgId, clientKey, targetId = null) {
  if (clientKey !== undefined && clientKey !== null && !KEY.test(String(clientKey))) throw new HttpError(400, "invalid", { field: "requestKey" });
  return orgId + ":" + (targetId ? String(targetId) : "-") + ":" + (clientKey ? String(clientKey) : randomId());
}

// Reserve. Returns {id, state: "reserved"} or throws: 409 already_running (the same key is reserved), 409 request_ended
// (the same key was released), 402 premium_required (no free run left), 429 <op>_limit (organisation's daily limit).
// A key already committed returns {id, state: "committed"} so the caller answers with the stored result.
export async function quotaReserve(db, { op, userId, orgId, clientKey, targetId = null, requestHash = "", usesIdeaRun, freeRuns, orgLimit, now, staleMs = QUOTA_STALE_MS, feature = "ideas", status = null }) {
  const idem = requestKey(orgId, clientKey, op === "project" ? targetId : null);
  const id = randomId(), day = utcDay(now), uses = usesIdeaRun ? 1 : 0;
  await db.batch([
    db.prepare(`UPDATE quota_requests SET status = 'released', updated_at = ?1 WHERE status = 'reserved' AND created_at < ?2
      AND ((org_id = ?3 AND op = ?4) OR (?5 = 1 AND user_id = ?6 AND uses_idea_run = 1))`).bind(now, now - staleMs, orgId, op, uses, userId),
    db.prepare(`INSERT INTO quota_requests (id, idem_key, op, user_id, org_id, target_id, uses_idea_run, org_day, status, commit_token, request_hash, created_at, updated_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'reserved', NULL, ?12, ?9, ?9
      WHERE (SELECT count(*) FROM quota_requests WHERE org_id = ?5 AND op = ?3 AND org_day = ?8 AND status IN ('reserved', 'committed')) < ?10
        AND (?7 = 0 OR COALESCE((SELECT idea_runs FROM users WHERE id = ?4), 0) + (SELECT count(*) FROM quota_requests WHERE user_id = ?4 AND uses_idea_run = 1 AND status = 'reserved') < ?11)
      ON CONFLICT (user_id, op, idem_key) DO NOTHING`)
      .bind(id, idem, op, userId, orgId, op === "project" ? String(targetId || "") || null : null, uses, day, now, orgLimit, Number.isInteger(freeRuns) ? freeRuns : 0, String(requestHash || "")),
  ]);
  const back = await db.prepare("SELECT id, status, org_id, target_id, request_hash FROM quota_requests WHERE user_id = ?1 AND op = ?2 AND idem_key = ?3").bind(userId, op, idem).first();
  if (back && back.id === id && back.status === "reserved") return { id, state: "reserved", idem };
  if (back && back.id !== id) {
    if (back.org_id !== orgId || (back.target_id || null) !== (op === "project" ? String(targetId || "") || null : null) || back.request_hash !== String(requestHash || "")) throw new HttpError(409, "idempotency_key_reused");
    if (back.status === "committed") return { id: back.id, state: "committed", idem };
    throw new HttpError(409, back.status === "reserved" ? "already_running" : "request_ended");
  }
  // Not inserted: decide which limit refused it (read-only counts; the decision was made by the INSERT).
  if (uses) {
    const u = await db.prepare("SELECT COALESCE((SELECT idea_runs FROM users WHERE id = ?1), 0) + (SELECT count(*) FROM quota_requests WHERE user_id = ?1 AND uses_idea_run = 1 AND status = 'reserved') AS n").bind(userId).first();
    if (!u || u.n >= freeRuns) throw new HttpError(402, "premium_required", { feature, status, freeIdeaRuns: freeRuns });
  }
  throw new HttpError(429, op === "ideas" ? "ideas_limit" : "projects_limit", { limit: orgLimit });
}

// The statements that commit a reservation, to put FIRST in the batch that stores the generated rows. Every statement
// that stores a result must be conditional on own(): the row is committed with this execution's token.
export function quotaCommitStatements(db, { id, token, orgId, userId, now, countRun }) {
  return [
    db.prepare(`UPDATE quota_requests SET status = 'committed', commit_token = ?1, updated_at = ?2 WHERE id = ?3 AND status = 'reserved' AND org_id = ?4
      AND EXISTS (SELECT 1 FROM organizations WHERE id = ?4) AND EXISTS (SELECT 1 FROM org_members WHERE org_id = ?4 AND user_id = ?5 AND role IN ('editor', 'owner'))`).bind(token, now, id, orgId, userId),
    ...(countRun ? [db.prepare("UPDATE users SET idea_runs = idea_runs + 1 WHERE id = ?1 AND EXISTS (SELECT 1 FROM quota_requests WHERE id = ?2 AND status = 'committed' AND commit_token = ?3)").bind(userId, id, token)] : []),
  ];
}
// SQL condition (with its bind values) that holds only when this execution committed the request.
export const ownCommit = (id, token) => ({ sql: "EXISTS (SELECT 1 FROM quota_requests WHERE id = ? AND status = 'committed' AND commit_token = ?)", args: [id, token] });

// After the batch: whether this execution's commit holds.
export async function quotaCommitted(db, id, token) {
  const r = await db.prepare("SELECT status, commit_token FROM quota_requests WHERE id = ?1").bind(id).first();
  return !!(r && r.status === "committed" && r.commit_token === token);
}
export async function quotaCommit(db, args) {
  const token = args.token || randomId();
  await db.batch(quotaCommitStatements(db, { ...args, token }));
  return (await quotaCommitted(db, args.id, token)) ? token : null;
}
// Release a reservation that produced nothing (only from reserved; a committed request is never released).
export async function quotaRelease(db, id, now) {
  await db.prepare("UPDATE quota_requests SET status = 'released', updated_at = ?1 WHERE id = ?2 AND status = 'reserved'").bind(now, id).run();
  const r = await db.prepare("SELECT status FROM quota_requests WHERE id = ?1").bind(id).first();
  return r ? r.status : null;
}
