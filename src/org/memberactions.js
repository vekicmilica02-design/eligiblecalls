// Remediation 12: the member actions that change trust or admit source text, one item per request.
//
//   GET    /api/orgs/:id/claims                              pending claims of the latest readings, legacy values,
//                                                            assistant answers (R-07)
//   POST   /api/orgs/:id/claims/confirm                      confirm ONE claim of a reading or of an assistant answer
//                                                            (R-01): the value becomes member_confirmed
//   POST   /api/orgs/:id/profile/legacy-confirm              confirm ONE legacy value as typed (R-02): member_declared
//   POST   /api/orgs/:id/extractions/:run/sentences/attest   attest ONE sentence (R-03); DELETE withdraws it (R-04)
//   POST   /api/orgs/:id/sources/attest                      SA1 for one document or website (R-05); DELETE (R-06)
//   POST   /api/orgs/:id/assistant-claims/:cid/dismiss       dismiss ONE assistant answer (R-08)
//
// No request can confirm more than one claim or value, attest more than one sentence, or name a trust, status, source,
// seal or attribution: everything the server needs is read from the stored run, profile or answer. A claim's key is
// (organisation, origin, origin id, field); the location of its value is the sealed run, never the request (A-07).
//
// Preconditions of a claim confirmation (each with its own refusal code; tests: test/org-r12-member.test.js):
//   P0  editor role                                   403 role / 404 not_found (src/org/api.js requireRole)
//   P1  the page is the current version               409 client_outdated (src/org/api.js)
//   P2  body types exactly as specified               400 invalid
//   P3  the run belongs to the organisation           404 not_found (same answer for a foreign or missing id)
//   P4  the reading is complete                       409 document_incomplete
//   P5  the reading is the latest of its source       409 newer_reading
//   P6  the reading was made under the current APV    409 stale_reading
//   P7  a member "same" decision bound to this run,   409 decision_required (a "matched" decision does not count,
//       still valid for the identity revision and         R-D6; a decision of another reading is never inherited)
//       anchors
//   P8  the field is a profile field the run holds    404 no_claim
//   P9  the value's quote was found in the source     409 not_confirmable (reason quote_not_found)
//   P10 the value is not another organisation's       409 not_confirmable (reason other_organisation)
//   P11 every part the value comes from is released   409 not_confirmable (reason held_part)
//   P12 the attribution seal holds under the names    409 stale_claim (reason seal / names_changed)
//   P13 the value is a valid value of the field       409 not_confirmable (reason malformed)
//   P14 the value hash equals the one shown           409 value_changed
//   P15 the profile version equals the one shown      409 version_conflict
// A different value already in the profile is replaced only with replace: true (409 replace_required).

import { FIELD, FIELDS, cleanValue, ADMITTED, trustOfRecord } from "../../site/org/schema.js";
import { canon, equivalent, valueHash } from "../../site/org/canon.js";
import { HttpError, json, randomId } from "./http.js";
import { APV, GATE_POLICY, ATTEST_STATEMENT, SOURCE_STATEMENT } from "./policy.js";
import { record, buildProfileVersion, writeVersion, identityHighWater, readProfile } from "./trust.js";
import { documentDecision, identityRev, anchorsOf, releasedParts, identityConflicts, sourceKey, sourceIdentity, profileIdentity, resolveIdentity, ownNamesOf } from "./identity.js";
import { runComplete, latestRunId, namesDigest, documentEvidence, verifiedTags, apvOf } from "./doctrust.js";
import { masterKey, runHmac, fieldOwnSealOk, sentenceTag, passageWords, hasTag, pageSealOk } from "./fingerprint.js";
import { sentencePieces, tokenize, orgMentions } from "./subject.js";

const ORG_ID = /^[0-9a-f]{24}$/;
const RUN_ID = /^[0-9a-f]{24}$/;
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const clip = (s, n) => String(s ?? "").slice(0, n);

// Key of a run's source in profile._sources (as src/org/api.js runKey).
export function runKeyOf(run, fields) {
  return fields._key || (run.kind === "web" && run.source_url ? sourceKey("web", run.source_url) : "doc:run-" + run.id);
}

// The latest complete reading of a source: documents by src/org/doctrust.js; websites by the newest reading of the host.
export async function latestReading(db, orgId, kind, key) {
  if (kind === "document") return latestRunId(db, orgId, key);
  const row = await db.prepare("SELECT id FROM extractions WHERE org_id = ?1 AND kind = 'web' AND json_extract(fields, '$._key') = ?2 ORDER BY created_at DESC, rowid DESC LIMIT 1").bind(orgId, key).first();
  return row ? row.id : null;
}

// A member "same" decision bound to this run and still valid (R-D6, IA-04). A "matched" decision, a decision without a
// run, of another run, or made under another identity revision or other anchors does not count.
export function memberDecision(profile, key, run) {
  const rec = ((profile && profile._sources) || {})[key];
  if (!rec) return { ok: false, state: "none" };
  if (rec.decision !== "same") return { ok: false, state: rec.decision === "matched" ? "matched_not_member" : rec.decision };
  if (rec.run !== run.id) return { ok: false, state: rec.run ? "other_run" : "legacy" };
  const d = documentDecision(rec, profile, run);
  return d.state === "ok" ? { ok: true, rec } : { ok: false, state: d.state };
}

// Everything the server knows about one stored reading, for claims and attestations.
export async function runContext({ db, env, orgId, profile, runId }) {
  if (!RUN_ID.test(runId || "")) throw new HttpError(404, "not_found");
  const row = await db.prepare("SELECT id, kind, source_name, source_url, json_remove(fields, '$._fp') AS f, (SELECT count(*) FROM json_each(fields) WHERE key = '_apv') AS apvn FROM extractions WHERE id = ?1 AND org_id = ?2").bind(runId, orgId).first();
  if (!row) throw new HttpError(404, "not_found");
  let fields; try { fields = JSON.parse(row.f); } catch { fields = {}; }
  fields._apv = apvOf(row.f, fields, row.apvn);   // Remediation 12 final (PCF-01): a repeated _apv key counts as no policy version
  const run = { id: row.id, kind: row.kind, fields };
  const key = runKeyOf(row, fields);
  const complete = runComplete(fields);
  // A reading without a source key (no fingerprint was sent) is its own source: it is the latest of it.
  const latest = complete ? (fields._key ? await latestReading(db, orgId, row.kind, key) : row.id) : null;
  const decision = memberDecision(profile, key, run);
  const master = masterKey(env);
  const fh = master ? runHmac(master, { org: orgId, key: row.kind === "document" && !fields._key ? "doc:run-" + row.id : key, run: row.id }) : null;
  // Parts released by the decision: all parts, unless the parts disagree on identity; then only parts a member approved.
  let released = null;
  if (row.kind === "document") {
    const of = fields._of || 1;
    const conflicted = identityConflicts(fields._identity || {}).length > 0;
    const rec = decision.ok ? decision.rec : null;
    released = conflicted ? (rec && rec.conflict && rec.conflict.run === row.id ? releasedParts(rec.conflict) || new Set() : new Set()) : new Set(Array.from({ length: of }, (_, i) => i + 1));
  }
  return { row, run, fields, key, complete, latest, isLatest: !!latest && latest === row.id, apvOk: fields._apv === APV, decision, fh, released, nm: namesDigest(profile), names: ownNamesOf(profile), competing: competingOf(profile, fields) };
}

// Remediation 12 (review F-07): the organisation a source's own identity block names when it is not this organisation
// (another legal name, a different registration number or country; a copied registration number next to another name
// counts as another name). A member's "same" decision does not change what the document says about itself: in such a
// source only sentences that name this organisation (tier E, own "subject") stay confirmable or attestable; sentences
// that name no one (tier C) are rejected (competing_organisation). Identity match, source authority and claim
// attribution stay three separate answers.
const COMPETING = new Set(["name_differs", "legal_name_differs", "registration_differs", "country_differs", "registration_owner_unclear"]);   // a similar name (a short name of the same organisation) is not another organisation
export function competingOf(profile, fields) {
  const f = fields || {};
  const s = sourceIdentity(f);
  if (!s) return null;
  // the document states another organisation's identity (a name with a registration number) and gives no subject
  // evidence for the name it was read under (src/org/identity.js sourceIdentity competing; scope.claims counts such
  // statements over all parts): the model's identity answer alone does not make the document ours
  const sc = f._identity && typeof f._identity === "object" && f._identity.scope && typeof f._identity.scope === "object" ? f._identity.scope : null;
  const ln = f._identity && f._identity.legalName;
  if (s.competing || (sc && Number.isInteger(sc.claims) && sc.claims > 0 && !(ln && ln.subject === true))) return s.legalName && !(ln && ln.subject === true) ? s.legalName : "another organisation";
  if (!s.legalName && !s.registrationNumber) return null;
  const r = resolveIdentity(profileIdentity(profile), s);
  return (r.reasons || []).some((x) => COMPETING.has(x.code)) ? (s.legalName || s.registrationNumber || "another organisation") : null;
}

// The tier and state of one extracted value of a reading (claims view and confirmation). Returns
// {state: "pending" | "rejected" | "stale" | "decision_required", reason, tier, value, hash}.
export function claimOf(rc, field, ctx) {
  const e = rc.fields[field];
  const f = FIELD[field];
  if (!f || !isObj(e)) return null;
  if (!rc.complete) return { state: "stale", reason: "document_incomplete" };
  if (!rc.isLatest) return { state: "stale", reason: "newer_reading" };
  if (!rc.apvOk) return { state: "stale", reason: "stale_reading" };
  // Phase C (audit F-01): without an admitted legal name or name nothing of a reading is the organisation's own (the
  // attribution had no own name to read); a member declares or confirms the name first
  if (!rc.names || !rc.names.length) return { state: "rejected", reason: "no_admitted_name" };
  if (e.found === false) return { state: "rejected", reason: "quote_not_found" };
  if (e.own === "other") return { state: "rejected", reason: "other_organisation" };
  if (rc.released && !(Array.isArray(e.parts) && e.parts.length && e.parts.every((n) => rc.released.has(n)))) return { state: "rejected", reason: "held_part" };
  if (!rc.fh || !fieldOwnSealOk(rc.fh, field, e)) return { state: "stale", reason: "seal" };
  if (e.onm !== rc.nm) return { state: "stale", reason: "names_changed" };
  const r = cleanValue(f, e.value, ctx);
  if (!r.ok || r.value === null || canon(f, r.value, ctx).state !== "value") return { state: "rejected", reason: "malformed" };
  if (!rc.decision.ok) return { state: "decision_required", reason: rc.decision.state, value: r.value, hash: valueHash(f, r.value, ctx) };
  if (rc.competing && e.own !== "subject") return { state: "rejected", reason: "competing_organisation", competing: rc.competing };
  return { state: "pending", ...(rc.competing ? { competing: rc.competing } : {}), tier: e.own === "subject" ? "E" : "C", own: typeof e.own === "string" ? e.own : "unchecked", value: r.value, hash: valueHash(f, r.value, ctx) };
}

// ---------------------------------------------------------------------------------------------------------------------
// R-07: the review list. One entry per claim; nothing pre-selected; the page confirms one entry per action.
export async function claimsView({ db, env, orgId, profile, ctx }) {
  const rows = (await db.prepare("SELECT id, kind, source_name, json_extract(fields, '$._key') AS k, created_at FROM extractions WHERE org_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT 50").bind(orgId).all()).results || [];
  const seen = new Set(), claims = [];
  const confirmed = new Set(((await db.prepare("SELECT origin_id, field FROM claim_confirmations WHERE org_id = ?1 AND origin = 'run'").bind(orgId).all()).results || []).map((r) => r.origin_id + "|" + r.field));
  for (const r of rows) {
    const k = r.k || r.id;
    if (seen.has(k)) continue;              // the latest reading of each source only
    seen.add(k);
    const rc = await runContext({ db, env, orgId, profile, runId: r.id });
    for (const f of FIELDS) {
      const c = claimOf(rc, f.id, ctx);
      if (!c) continue;
      const e = rc.fields[f.id];
      claims.push({ origin: "run", originId: r.id, field: f.id, kind: r.kind, source: r.source_name, ...c,
        evidence: clip(e.evidence, 600), confidence: e.confidence || null, confirmed: confirmed.has(r.id + "|" + f.id),
        current: profile[f.id] === undefined ? null : profile[f.id], currentTrust: profile[f.id] === undefined ? null : trustOfRecord((profile._meta || {})[f.id]) });
    }
  }
  const legacy = FIELDS.filter((f) => profile[f.id] !== undefined && profile[f.id] !== null && trustOfRecord((profile._meta || {})[f.id]) === "legacy_unverified").map((f) => {
    const c = canon(f, profile[f.id], ctx);
    const m = (profile._meta || {})[f.id] || {};
    const ok = c.state === "value" && c.valid && cleanValue(f, profile[f.id], ctx).ok;
    return { field: f.id, value: profile[f.id], hash: valueHash(f, profile[f.id], ctx), confirmable: ok,
      ...(!ok ? { reason: "malformed" } : {}), origin: (m.legacy && m.legacy.class) || m.legacyClass || null, source: m.source || null, sourceName: m.sourceName || null };
  });
  const ac = ((await db.prepare("SELECT id, field, value, value_hash, quotes, sources, status, gp, supported, created_at FROM assistant_claims WHERE org_id = ?1 AND status = 'pending' ORDER BY created_at DESC LIMIT 50").bind(orgId).all()).results || [])
    .map((x) => ({ origin: "assistant", originId: x.id, field: x.field, value: x.value, hash: x.value_hash, state: x.gp !== GATE_POLICY ? "stale" : x.supported === 1 ? "pending" : "unsupported", quotes: safeJson(x.quotes, []), sources: safeJson(x.sources, []), at: x.created_at }));
  return { claims, legacy, assistant: ac, policy: { apv: APV, gp: GATE_POLICY } };
}
const safeJson = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// ---------------------------------------------------------------------------------------------------------------------
// R-01: confirm one claim.
function checkBody(body, keys) {
  if (!isObj(body)) throw new HttpError(400, "invalid");
  for (const k of Object.keys(body)) if (!keys[k]) throw new HttpError(400, "invalid", { field: k });
  for (const [k, t] of Object.entries(keys)) {
    const v = body[k];
    if (t.req && v === undefined) throw new HttpError(400, "invalid", { field: k });
    if (v === undefined) continue;
    if (t.type === "int" && !Number.isInteger(v)) throw new HttpError(400, "invalid", { field: k });
    if (t.type === "str" && (typeof v !== "string" || !t.re.test(v))) throw new HttpError(400, "invalid", { field: k });
    if (t.type === "bool" && typeof v !== "boolean") throw new HttpError(400, "invalid", { field: k });
  }
}
const HASH = /^[0-9a-f]{64}$/;
const CONFIRM_BODY = { origin: { req: true, type: "str", re: /^(run|assistant)$/ }, originId: { req: true, type: "str", re: /^[0-9a-f]{24}$/ }, field: { req: true, type: "str", re: /^[A-Za-z]{2,40}$/ },
  valueHash: { req: true, type: "str", re: HASH }, baseVersion: { req: true, type: "int" }, replace: { type: "bool" } };

export async function confirmClaim({ db, env, m, user, body, now, ctx, readCurrent }) {
  checkBody(body, CONFIRM_BODY);
  const field = body.field;
  if (!FIELD[field]) throw new HttpError(404, "no_claim");
  const cur = await readCurrent();
  const prof = readProfile(cur.profile);
  let value, hash, src, rebindKey = null, runId = null, post = [], originId = body.originId, rowInfo = {};
  if (body.origin === "run") {
    const rc = await runContext({ db, env, orgId: m.id, profile: prof, runId: originId });
    const c = claimOf(rc, field, ctx);
    if (!c) throw new HttpError(404, "no_claim");
    if (c.state === "rejected") throw new HttpError(409, "not_confirmable", { reason: c.reason });
    if (c.state === "stale") throw new HttpError(409, c.reason === "document_incomplete" || c.reason === "newer_reading" || c.reason === "stale_reading" ? c.reason : "stale_claim", { reason: c.reason });
    if (c.state === "decision_required") throw new HttpError(409, "decision_required", { state: c.reason });
    value = c.value; hash = c.hash;
    const e = rc.fields[field];
    src = { source: rc.row.kind === "web" ? "web" : "document", sourceName: clip(rc.row.source_name, 160), ...(rc.row.source_url ? { sourceUrl: clip(rc.row.source_url, 300) } : {}), sourceKey: rc.key,
      evidence: clip(e.evidence, 600), ...(Array.isArray(e.parts) ? { parts: e.parts.slice(0, 20) } : {}) };
    rebindKey = rc.key; runId = rc.row.id;
    rowInfo = { kind: rc.row.kind === "web" ? "web" : "document", name: rc.row.source_name, key: rc.key };
  } else {
    const a = await db.prepare("SELECT * FROM assistant_claims WHERE id = ?1 AND org_id = ?2").bind(originId, m.id).first();
    if (!a || a.field !== field) throw new HttpError(404, "no_claim");
    if (a.status !== "pending") throw new HttpError(409, "not_pending", { status: a.status });
    if (a.gp !== GATE_POLICY || a.apv !== APV) throw new HttpError(409, "stale_claim", { reason: "policy" });
    // review F-15: only an answer whose quotes, sentences and numbers were found in the attested sentences is confirmable.
    if (a.supported !== 1) throw new HttpError(409, "unsupported_answer", { support: safeJson(a.support, {}) });
    // A-09: every attested sentence the answer was written from must still be attested under the current binding.
    if (!(await basisHolds(db, env, m.id, prof, safeJson(a.basis, null)))) throw new HttpError(409, "stale_claim", { reason: "basis" });
    const r = cleanValue(FIELD[field], a.value, ctx);
    if (!r.ok || r.value === null) throw new HttpError(409, "not_confirmable", { reason: "malformed" });
    value = r.value; hash = valueHash(FIELD[field], r.value, ctx);
    src = { source: "assistant", sourceName: "assistant", evidence: clip(safeJson(a.quotes, []).map((q) => q && q.text).filter(Boolean).join(" … "), 600) };
    post = [db.prepare("UPDATE assistant_claims SET status = 'confirmed', updated_at = ?3 WHERE id = ?1 AND org_id = ?2 AND status = 'pending' AND EXISTS (SELECT 1 FROM claim_confirmations WHERE org_id = ?2 AND origin = 'assistant' AND origin_id = ?1)").bind(originId, m.id, now)];
    rowInfo = { kind: "assistant", name: "assistant", key: null };
  }
  // Idempotent: the same claim confirmed again (a retried request, whatever version it names) changes nothing.
  const done = await db.prepare("SELECT new_version, value_hash FROM claim_confirmations WHERE org_id = ?1 AND origin = ?2 AND origin_id = ?3 AND field = ?4").bind(m.id, body.origin, originId, field).first();
  if (done) {
    if (done.value_hash === hash && body.valueHash === hash) return { ok: true, state: "already_confirmed", version: cur.version };
    throw new HttpError(409, "already_confirmed");
  }
  if (hash !== body.valueHash) throw new HttpError(409, "value_changed", { valueHash: hash });
  if (body.baseVersion !== cur.version) throw new HttpError(409, "version_conflict", { version: cur.version });
  const f = FIELD[field];
  const has = canon(f, prof[field], ctx).state !== "empty";
  if (has && !equivalent(f, prof[field], value, ctx) && body.replace !== true) throw new HttpError(409, "replace_required", { current: prof[field], trust: trustOfRecord(prof._meta[field]) });
  const at = new Date(now).toISOString();
  const next = JSON.parse(JSON.stringify(prof));
  next[field] = value;
  next._meta = { ...next._meta, [field]: record("member_confirmed", { ...src, claim: `${body.origin}:${originId}:${field}`, valueHash: hash, apv: APV, gp: GATE_POLICY, at, confirmedAt: at, confirmedBy: user.id }) };
  return await writeWithClaim({ db, m, user, now, cur, prof, next, rebindKey, runId, field, hash, origin: body.origin, originId, rowInfo, resultTrust: "member_confirmed", post, note: `confirmed: ${field}` });
}

// The version write of a confirmation, with its claim record in the same batch (A-08): the record is written only while
// the organisation is still at the base version, and the version row only when the record was written.
async function writeWithClaim({ db, m, user, now, cur, prof, next, rebindKey, runId, field, hash, origin, originId, rowInfo, resultTrust, post = [], note }) {
  const built = buildProfileVersion(prof, next, { highWater: await identityHighWater(db, m.id), rebind: rebindKey, runId });
  const token = randomId() + randomId();
  const sa = rowInfo.key ? await db.prepare("SELECT 1 AS x FROM source_attestations WHERE org_id = ?1 AND source_key = ?2").bind(m.id, rowInfo.key).first() : null;
  const pre = [db.prepare(`INSERT INTO claim_confirmations (org_id, origin, origin_id, field, value_hash, source_kind, source_name, source_key, sa_level, base_version, new_version, result_trust, apv, gp, rev, anchors, by_user, at, write_token)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10 + 1, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18 WHERE (SELECT profile_version FROM organizations WHERE id = ?1) = ?10`)
    .bind(m.id, origin, originId, field, hash, rowInfo.kind, clip(rowInfo.name, 160) || null, rowInfo.key, sa ? "SA1" : "SA0", cur.version, resultTrust, APV, GATE_POLICY, built.profile._identityRev, anchorsOf(built.profile), user.id, now, token)];
  const w = await writeVersion(db, { orgId: m.id, base: cur.version, profile: built.profile, changed: built.changed, userId: user.id, note, now, token, pre, post, guardToken: token });
  return { ok: true, state: "confirmed", version: w.version, field, trust: resultTrust, valueHash: hash };
}

// ---------------------------------------------------------------------------------------------------------------------
// R-02: confirm one legacy value as typed. IA-07: the guard is null-safe and checks the value is valid for the field.
const LEGACY_BODY = { field: { req: true, type: "str", re: /^[A-Za-z]{2,40}$/ }, valueHash: { req: true, type: "str", re: HASH }, baseVersion: { req: true, type: "int" } };
export async function confirmLegacy({ db, m, user, body, now, ctx, readCurrent }) {
  checkBody(body, LEGACY_BODY);
  const f = FIELD[body.field];
  if (!f) throw new HttpError(404, "no_claim");
  const cur = await readCurrent();
  const prof = readProfile(cur.profile);
  const v = prof[f.id];
  const c = canon(f, v, ctx);
  if (c.state === "empty") throw new HttpError(409, "not_confirmable", { reason: "empty" });
  if (trustOfRecord(prof._meta[f.id]) !== "legacy_unverified") throw new HttpError(409, "not_legacy");
  if (c.state !== "value" || !c.valid) throw new HttpError(409, "not_confirmable", { reason: "malformed" });
  const r = cleanValue(f, v, ctx);
  if (!r.ok || r.value === null) throw new HttpError(409, "not_confirmable", { reason: "malformed" });
  const hash = valueHash(f, v, ctx);
  if (hash !== body.valueHash) throw new HttpError(409, "value_changed", { valueHash: hash });
  if (body.baseVersion !== cur.version) throw new HttpError(409, "version_conflict", { version: cur.version });
  const old = prof._meta[f.id] || {};
  // Remediation 12 final (Phase C audit PC-03): the quote a legacy value rests on is checked again before the member's
  // one-click confirmation. A quote that names another organisation (and not this one) cannot be confirmed as it stands:
  // the member types the value instead (Replace), so another organisation's name or fact is never re-admitted with one
  // click. The quote is kept on the confirmed record (and shown next to the Confirm button on the page).
  const quote = typeof old.evidence === "string" ? old.evidence : "";
  if (quote) {
    const names = ownNamesOf(prof), toks = tokenize(quote), ms = orgMentions(toks, names);
    if (ms.some((x) => !x.ours) && !ms.some((x) => x.ours)) throw new HttpError(409, "not_confirmable", { reason: "evidence_other_organisation" });
  }
  const at = new Date(now).toISOString();
  const next = JSON.parse(JSON.stringify(prof));
  next._meta[f.id] = record("member_declared", { source: old.source || "manual", ...(old.sourceName ? { sourceName: old.sourceName } : {}), ...(quote ? { evidence: quote.slice(0, 500) } : {}),
    legacy: { class: (old.legacy && old.legacy.class) || old.legacyClass || (old.trust === "member_confirmed" ? "earlier_attribution" : "unclassified"), source: old.source || null }, valueHash: hash, at, confirmedAt: at, confirmedBy: user.id });
  return await writeWithClaim({ db, m, user, now, cur, prof, next, rebindKey: null, runId: null, field: f.id, hash, origin: "legacy", originId: "v" + cur.version, rowInfo: { kind: "legacy", name: null, key: null }, resultTrust: "member_declared", note: `legacy confirmed: ${f.id}` });
}

// ---------------------------------------------------------------------------------------------------------------------
// R-03 / R-04: sentence attestation. One whole sentence per request; never a range, never a list.
const ATTEST_BODY = { part: { req: true, type: "int" }, text: { req: true, type: "str", re: /^[\s\S]{1,4000}$/ } };
export async function attestSentence({ db, env, m, user, runId, body, now, remove, readCurrent }) {
  checkBody(body, ATTEST_BODY);
  const cur = await readCurrent();
  const prof = readProfile(cur.profile);
  const rc = await runContext({ db, env, orgId: m.id, profile: prof, runId });
  const pieces = sentencePieces(body.text).filter((x) => passageWords(x.raw).length);
  if (pieces.length !== 1) throw new HttpError(400, "one_sentence");
  const w = passageWords(pieces[0].raw);
  if (w.length < 3) throw new HttpError(400, "sentence_too_short");
  const master = masterKey(env);
  if (!master) throw new HttpError(503, "fingerprint_unavailable");
  const rh = runHmac(master, { org: m.id, key: rc.key, run: rc.row.id });
  const tag = sentenceTag(rh, w);
  if (remove) {
    // Withdrawing only narrows what a model may read: no precondition but the run's organisation.
    await db.prepare("DELETE FROM sentence_attestations WHERE org_id = ?1 AND run_id = ?2 AND part = ?3 AND tag = ?4").bind(m.id, rc.row.id, body.part, tag).run();
    const back = await db.prepare("SELECT 1 AS x FROM sentence_attestations WHERE org_id = ?1 AND run_id = ?2 AND part = ?3 AND tag = ?4").bind(m.id, rc.row.id, body.part, tag).first();
    if (back) throw new HttpError(503, "outcome_unknown");
    return { ok: true, state: "withdrawn" };
  }
  if (!rc.complete) throw new HttpError(409, "document_incomplete");
  if (!rc.isLatest) throw new HttpError(409, "newer_reading");
  if (!rc.apvOk) throw new HttpError(409, "stale_reading");
  if (!rc.decision.ok) throw new HttpError(409, "decision_required", { state: rc.decision.state });
  if (!(await attestable({ db, env, orgId: m.id, profile: prof, rc, part: body.part, tag, rh, raw: pieces[0].raw }))) throw new HttpError(409, "not_attestable");
  const rev = identityRev(prof), anchors = anchorsOf(prof), nm = namesDigest(prof);
  await db.prepare(`INSERT INTO sentence_attestations (org_id, run_id, part, tag, apv, rev, anchors, nm, stmt, by_user, at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11 WHERE EXISTS (SELECT 1 FROM extractions WHERE id = ?2 AND org_id = ?1)
    ON CONFLICT (org_id, run_id, part, tag) DO UPDATE SET apv = excluded.apv, rev = excluded.rev, anchors = excluded.anchors, nm = excluded.nm, stmt = excluded.stmt, by_user = excluded.by_user, at = excluded.at`)
    .bind(m.id, rc.row.id, body.part, tag, APV, rev, anchors, nm, ATTEST_STATEMENT, user.id, now).run();
  const back = await db.prepare("SELECT apv, rev, anchors, nm FROM sentence_attestations WHERE org_id = ?1 AND run_id = ?2 AND part = ?3 AND tag = ?4").bind(m.id, rc.row.id, body.part, tag).first();
  if (!back) throw new HttpError(404, "not_found");   // the run was deleted meanwhile
  if (back.apv !== APV || back.rev !== rev || back.anchors !== anchors || back.nm !== nm) throw new HttpError(409, "concurrent_update");
  return { ok: true, state: "attested", part: body.part };
}

// Whether one sentence of one part may be attested (D13 default, stricter): documents: a released part whose sealed
// records hold the sentence as the organisation's (o) or as unclear (q), and no part of the reading holds the same
// wording with another verdict (x); websites: one of the sentences the server kept for that page (src/org/extract.js
// researchUrl _pages), which applied the same rule.
export async function attestable({ db, env, orgId, profile, rc, part, tag, rh, raw }) {   // exported for test FIN-PC05-01
  if (!rc.names || !rc.names.length) return false;   // Phase C: no admitted name, no own sentence
  if (rc.row.kind === "web") {
    const pg = (Array.isArray(rc.fields._pages) ? rc.fields._pages : []).find((p) => p && p.n === part);
    if (!pg || !Array.isArray(pg.s) || !pageSealOk(rc.fh, pg)) return false;   // Remediation 12 final (F-09): sealed page records only
    const hit = pg.s.find((t) => typeof t === "string" && passageWords(t).length && sentenceTag(rh, passageWords(t)) === tag);
    if (!hit) return false;
    // review F-07 and D13 (the stricter default, as for documents, where every unclear sentence is in the x record): only
    // a sentence the attribution found to be the organisation's own (the page's o list) is attestable; an unclear line
    // (an imprint's register entry, "U Caritasu radi 77 volontera") is not. A reading made before the o list existed:
    // only a sentence that names the organisation. On a site whose reading states another organisation's identity, the
    // sentence must name this organisation in any case.
    const own = Array.isArray(pg.o) ? pg.o.includes(hit) : namesOrganisation(hit, profile);
    if (!own) return false;
    if (rc.competing && !namesOrganisation(hit, profile)) return false;
    return true;
  }
  if (!rc.released || !rc.released.has(part)) return false;
  const ev = await documentEvidence({ db, env, orgId, profile, key: rc.key });
  if (!ev.ok || ev.run !== rc.row.id || !ev.released.includes(part)) return false;
  // Remediation 12 closure (2026-12-09): every record is read with its sealed digest checked (src/org/doctrust.js
  // verifiedTags); a tag string changed without its digest is no record (it was read raw before: a tag added to the own
  // record and removed from the other-verdict record made another organisation's sentence attestable).
  const [o, q] = await verifiedTags(ev, [["o", part], ["q", part]]);
  if (o === null || q === null) return false;
  let inOwn = hasTag(o, tag);
  // Remediation 12 closure (legacy A5-12): an own sentence that runs across the boundary after this part (part and
  // part + 1 released, the boundary's seals holding: src/org/doctrust.js ownBoundaries) is attested under the part it
  // starts in; its tag must be in the boundary's sealed own-sentence record (src/org/extract.js crossingTags: status
  // "subject" only).
  if (!inOwn && Array.isArray(ev.ownBoundaries) && ev.ownBoundaries.includes(part)) {
    const [ob] = await verifiedTags(ev, [["ob", part]]);
    inOwn = ob !== null && hasTag(ob, tag);
  }
  // review F-07: in a source whose identity block names another organisation, an unclear sentence is not attestable
  const inCand = !rc.competing && hasTag(q, tag);
  if (!inOwn && !inCand) return false;
  // D13: a wording any part of the reading holds with another verdict is never attestable; a missing or altered record
  // fails closed
  // (the loop keeps the statement the reviewer's mutant RV-12 removes, test/r12/independent-mutants.json)
  for (const t of await verifiedTags(ev, ev.parts.map((n) => ["x", n]))) {
    const x = t === null ? null : { x: t };
    if (!x || typeof x.x !== "string" || hasTag(x.x, tag)) return false;   // a missing record fails closed
  }
  void raw;
  return true;
}

// Whether a sentence names the organisation: one of its admitted names (src/org/identity.js ownNamesOf, Phase C) stands
// in it as whole words, in order.
function namesOrganisation(sentence, profile) {
  const w = passageWords(sentence).join(" ");
  return ownNamesOf(profile).some((n) => { const nw = passageWords(n).join(" "); return nw.length > 0 && (" " + w + " ").includes(" " + nw + " "); });
}

// The attested sentence tags of one reading that count now (G2), by part: the binding (APV, identity revision, anchors,
// names) must be the current one; anything else is ignored (never re-bound).
export async function attestedTags(db, orgId, runId, profile) {
  const rows = (await db.prepare("SELECT part, tag FROM sentence_attestations WHERE org_id = ?1 AND run_id = ?2 AND apv = ?3 AND rev = ?4 AND anchors = ?5 AND nm = ?6").bind(orgId, runId, APV, identityRev(profile), anchorsOf(profile), namesDigest(profile)).all()).results || [];
  const out = new Map();
  for (const r of rows) { if (!out.has(r.part)) out.set(r.part, new Set()); out.get(r.part).add(r.tag); }
  return out;
}

// A-09: an assistant answer's basis is every attested sentence the model read: [{run, part, tag}], each checked again.
export async function basisHolds(db, env, orgId, profile, basis) {
  if (!Array.isArray(basis) || !basis.length) return false;
  const byRun = new Map();
  for (const b of basis) {
    if (!isObj(b) || !RUN_ID.test(b.run || "") || !Number.isInteger(b.part) || typeof b.tag !== "string") return false;
    if (!byRun.has(b.run)) {
      const rc = await runContext({ db, env, orgId, profile, runId: b.run }).catch(() => null);
      if (!rc || !rc.isLatest || !rc.apvOk || !rc.decision.ok) return false;
      byRun.set(b.run, await attestedTags(db, orgId, b.run, profile));
    }
    const t = byRun.get(b.run).get(b.part);
    if (!t || !t.has(b.tag)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// R-05 / R-06: SA1, a member's statement that a document or website is the organisation's own. It confirms nothing,
// changes no status and admits nothing to a model; it is recorded on claim confirmations as context (sa_level).
const SOURCE_BODY = { kind: { req: true, type: "str", re: /^(document|web)$/ }, ref: { req: true, type: "str", re: /^[\w.:/?&=%#~+-]{3,300}$/ } };
export async function attestSource({ db, m, user, body, now, remove }) {
  checkBody(body, SOURCE_BODY);
  const key = sourceKey(body.kind, body.ref);
  if (!key) throw new HttpError(400, "invalid");
  if (remove) {
    await db.prepare("DELETE FROM source_attestations WHERE org_id = ?1 AND source_key = ?2").bind(m.id, key).run();
    return { ok: true, state: "withdrawn", key };
  }
  await db.prepare(`INSERT INTO source_attestations (org_id, source_key, kind, stmt, apv, by_user, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    ON CONFLICT (org_id, source_key) DO UPDATE SET stmt = excluded.stmt, apv = excluded.apv, by_user = excluded.by_user, at = excluded.at`).bind(m.id, key, body.kind, SOURCE_STATEMENT, APV, user.id, now).run();
  return { ok: true, state: "attested", key, level: "SA1" };
}

// R-08: dismiss one assistant answer (it stays as a record; it can no longer be confirmed).
export async function dismissAssistantClaim({ db, m, cid, now }) {
  if (!RUN_ID.test(cid || "")) throw new HttpError(404, "not_found");
  const r = await db.prepare("UPDATE assistant_claims SET status = 'dismissed', updated_at = ?3 WHERE id = ?1 AND org_id = ?2 AND status = 'pending'").bind(cid, m.id, now).run();
  if (!(r && r.meta && r.meta.changes > 0)) {
    const x = await db.prepare("SELECT status FROM assistant_claims WHERE id = ?1 AND org_id = ?2").bind(cid, m.id).first();
    if (!x) throw new HttpError(404, "not_found");
    return { ok: true, state: x.status };
  }
  return { ok: true, state: "dismissed" };
}

// The rows of a run that go with it (run deletion), and of an organisation (organisation deletion).
export const runDependents = (db, orgId, runId) => [db.prepare("DELETE FROM sentence_attestations WHERE org_id = ?1 AND run_id = ?2").bind(orgId, runId)];
export const ORG_TABLES_R12 = ["claim_confirmations", "assistant_claims", "sentence_attestations", "source_attestations", "quota_requests"];

void ADMITTED; void ORG_ID;
