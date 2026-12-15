// Which text of a document the profile assistant may read (security remediation 5: F2, F3, F4, F6, F7; remediation 6,
// 5 December 2026: A5-4, A5-5, A5-7, A5-11, A5-12).
//
// Rule: the assistant may use only text that the server read and recorded for that document, in a reading (run) whose
// identity was checked and decided, under the profile's current identity revision and anchors. Concretely, a passage
// sent under a document key is accepted only when:
//   1. the profile has a member's "same" decision for that key (a stored "matched" decision counts for nothing: R-D6), bound to one run, to the identity revision and to the
//      anchors it was made under, and the decision still applies (src/org/identity.js documentDecision);
//   2. that run is the latest complete reading of the document (a newer complete reading is decided on its own; a newer
//      incomplete reading does not replace it), belongs to this organisation, and every part it announced was read;
//   3. the run's fingerprints were made under the key the server has now (key check), every released part has a valid
//      seal, and the tags read for it match the sealed digest;
//   4. for a document whose parts disagree on identity, the part is released (it agrees with the profile, or a member
//      approved it under the same decision); for any other document every read part is released;
//   5. every run of five words of the passage is among the tags of the released parts, or of the boundary between two
//      adjacent released parts (an allowlist: altered, invented, assembled, unread or held-back text is refused). A
//      passage of fewer than five words cannot be checked: refused.
// The same evaluation (evaluateRun) gives the page its state for each document (documentStates), so the page never shows
// a document as usable when the assistant would refuse it for a reason the server can see without reading tags.
//
// Cost (A5-4): no request parses a run's fingerprints. The part and boundary records are read without their tag strings
// (SQL json_remove); tag strings of released parts are read one by one (SQL json_extract) only when a passage is
// checked, checked against their digest once, and kept for the life of the isolate. Membership is a binary search in the
// sorted tag string; a passage check stops at the first run of five words that was not recorded.

import { documentDecision, identityConflicts, releasedParts, resolveIdentity, profileIdentity, sourceIdentity, identityRev, anchorsOf, ownNamesOf } from "./identity.js";
import { masterKey, runHmac, partSealOk, boundarySealOk, ownSealOk, ownBoundarySealOk, candSealOk, otherSealOk, namesDigestOf, memberConfirmationOk, sentenceTag, tagsMatchDigest, hasTag, passageWords, passageTagIter, keyCheck, SHINGLE, FP_VERSION } from "./fingerprint.js";
import { sentencePieces, joinBreaks } from "./subject.js";
import { APV } from "./policy.js";

const MAX_FP_PARTS = 6;   // the part limit (src/org/extract.js MAX_PARTS)
const J = (path) => `json(json_extract(fields, '${path}'))`;
// The run's fingerprint records without their tag strings: {v, kc, parts: {n: {h, chars, m}}, b: {n: {h, m}}}, built from
// single values (SQLite parses the stored JSON once per statement and copies no tag string).
const FP_META = `CASE WHEN json_type(fields, '$._fp') = 'object' THEN json_object('v', json_extract(fields, '$._fp.v'), 'kc', json_extract(fields, '$._fp.kc'),
  'parts', json_object(${Array.from({ length: MAX_FP_PARTS }, (_, i) => `'${i + 1}', json_object('h', json_extract(fields, '$._fp.parts."${i + 1}".h'), 'm', json_extract(fields, '$._fp.parts."${i + 1}".m'), 'chars', json_extract(fields, '$._fp.parts."${i + 1}".chars'))`).join(", ")}),
  'b', json_object(${Array.from({ length: MAX_FP_PARTS - 1 }, (_, i) => `'${i + 1}', json_object('h', json_extract(fields, '$._fp.b."${i + 1}".h'), 'm', json_extract(fields, '$._fp.b."${i + 1}".m'))`).join(", ")}),
  'o', json_object(${Array.from({ length: MAX_FP_PARTS }, (_, i) => `'${i + 1}', json_object('h', json_extract(fields, '$._fp.o."${i + 1}".h'), 'm', json_extract(fields, '$._fp.o."${i + 1}".m'))`).join(", ")}),
  'ob', json_object(${Array.from({ length: MAX_FP_PARTS - 1 }, (_, i) => `'${i + 1}', json_object('h', json_extract(fields, '$._fp.ob."${i + 1}".h'), 'm', json_extract(fields, '$._fp.ob."${i + 1}".m'))`).join(", ")}),
  'q', json_object(${Array.from({ length: MAX_FP_PARTS }, (_, i) => `'${i + 1}', json_object('h', json_extract(fields, '$._fp.q."${i + 1}".h'), 'm', json_extract(fields, '$._fp.q."${i + 1}".m'))`).join(", ")}),
  'x', json_object(${Array.from({ length: MAX_FP_PARTS }, (_, i) => `'${i + 1}', json_object('h', json_extract(fields, '$._fp.x."${i + 1}".h'), 'm', json_extract(fields, '$._fp.x."${i + 1}".m'))`).join(", ")})) END`;
// The parts of a run the trust policy reads (key, part count, identity per part, the identity fields used as fallback),
// without the fingerprints and without the other extracted values.
const RUN_LITE = `json_object('_key', json_extract(fields, '$._key'), '_apv', json_extract(fields, '$._apv'), '_of', json_extract(fields, '$._of'), '_parts', ${J("$._parts")}, '_identity', ${J("$._identity")}, '_fpMissing', json_extract(fields, '$._fpMissing'),
  ${["legalName", "name", "registrationNumber", "country", "registeredOffice", "city"].map((k) => `'${k}', ${J("$." + k)}`).join(", ")})`;
// A run is complete when it records at least as many parts as it announced; a run stored before parts were recorded (no
// _of and no _parts) counts as complete.
const COMPLETE = `((json_type(fields, '$._of') IS NULL AND json_type(fields, '$._parts') IS NULL) OR (SELECT count(*) FROM json_each(fields, '$._parts')) >= coalesce(json_extract(fields, '$._of'), 1))`;

// A stored run without its fingerprints (fields), and with its fingerprint records but no tag strings on request (fp).
// withFp: the fingerprint records (no tag strings) and only the fields the trust policy reads (RUN_LITE).
export async function loadRun(db, orgId, id, { withFp = false } = {}) {
  if (!id) return null;
  // Remediation 9 (performance): with the fingerprint records, the member confirmations (_mc) are read in the same
  // statement (SQLite parses the stored JSON once per statement), not in a query of their own per document.
  // Remediation 12 final (PCF-01): a stored row with the key _apv more than once is read the same way on every path: as
  // having no policy version (needs_reread). json_extract reads the first copy and JSON.parse the last, so without this a
  // tampered row ("13" then "12") could show one state and be used under another.
  const row = await db.prepare(`SELECT id, kind, status, ${withFp ? `${RUN_LITE} AS f, ${FP_META} AS fp, json_extract(fields, '$._mc') AS mc` : "json_remove(fields, '$._fp') AS f"}, (SELECT count(*) FROM json_each(fields) WHERE key = '_apv') AS apvn FROM extractions WHERE id = ? AND org_id = ?`).bind(id, orgId).first();
  if (!row) return null;
  const f = JSON.parse(row.f);
  if (withFp) for (const k of Object.keys(f)) if (f[k] === null) delete f[k];
  if (row.apvn > 1) f._apv = null;
  return { id: row.id, kind: row.kind, status: row.status, fields: f, fp: row.fp ? JSON.parse(row.fp) : null, ...(withFp ? { mc: typeof row.mc === "string" ? row.mc : null } : {}) };
}
// Every part the run announced was read.
// The same rule for a row read whole (JSON.parse of the stored text): a repeated _apv key means no policy version.
// count: the number of _apv keys as SQLite's json_each reads them (escaped spellings such as "\u005fapv" included);
// the text count is kept as a second check.
export function apvOf(text, parsed, count) { return (Number(count) > 1 || (String(text).match(/"_apv"\s*:/g) || []).length > 1) ? null : parsed._apv; }
export function runComplete(fields) {
  // A run stored before parts were recorded (no _of, no _parts): its completeness is unknown; it may be decided and applied
  // as before, but it gives the assistant nothing (no keyed fingerprints).
  if (fields && !fields._of && !fields._parts) return true;
  const of = (fields && fields._of) || 1;
  const read = new Set(Object.keys((fields && fields._parts) || {}).map(Number));
  for (let n = 1; n <= of; n++) if (!read.has(n)) return false;
  return true;
}
// The id of the latest complete reading of a document (a key "doc:<fingerprint>") of this organisation. The order is the
// server's (creation time, then row order); no request can choose it (A5-7).
export async function latestRunId(db, orgId, key) {
  if (!key || !key.startsWith("doc:")) return null;
  const row = await db.prepare(`SELECT id FROM extractions WHERE org_id = ? AND kind = 'document' AND json_extract(fields, '$._key') = ? AND ${COMPLETE} ORDER BY created_at DESC, rowid DESC LIMIT 1`).bind(orgId, key).first();
  return row ? row.id : null;
}
// The latest complete reading, without fingerprints.
export async function latestRun(db, orgId, key) {
  const id = await latestRunId(db, orgId, key);
  return id ? loadRun(db, orgId, id) : null;
}

// One trust policy for a decided reading (used by the assistant and by the page state). rec: the decision; run: {id,
// kind, fields, fp} (fp without tag strings); latestId: the latest complete reading of the key.
// Returns {ok: false, why} or {ok: true, rh, run, of, conflicted, released: [n], boundaries: [n], held: [n]}.
export function evaluateRun({ env, orgId, key, profile, rec, run, latestId }) {
  if (!rec) return { ok: false, why: "not_confirmed" };
  // R-D6, Phase C (audit F-01): a stored "matched" decision is no decision (src/org/identity.js documentDecision)
  if (rec.decision === "matched") return { ok: false, why: "needs_review" };
  if (rec.decision !== "same") return { ok: false, why: rec.decision };
  if (!rec.run || !rec.anchors || !Number.isInteger(rec.rev)) return { ok: false, why: "needs_reread" };
  if (!run || run.kind !== "document" || run.fields._key !== key) return { ok: false, why: "needs_reread" };
  // PC-02 (Phase C independent audit): a reading made under another attribution policy (APV), or without one, is read
  // again before it is used, as the claims (stale_reading) and the attestation already require; the page shows the same.
  if (run.fields._apv !== APV) return { ok: false, why: "needs_reread" };
  // A newer complete reading of the same document replaces the decided one: it is used only once it is decided itself.
  if (latestId && latestId !== run.id) return { ok: false, why: "undecided" };
  const d = documentDecision(rec, profile, run);
  if (d.state === "stale") return { ok: false, why: "identity_review" };
  if (d.state === "needs_review") return { ok: false, why: "needs_review" };   // remediation 7: an automatic match without subject evidence
  if (d.state !== "ok") return { ok: false, why: "needs_reread" };
  if (!runComplete(run.fields)) return { ok: false, why: "document_incomplete" };
  // Without a valid key nothing can be checked, whatever the reading holds (said first: a re-read would not help).
  const master = masterKey(env);
  if (!master) return { ok: false, why: "fingerprint_unavailable" };
  const fp = run.fp;
  if (!fp || fp.v !== FP_VERSION || !fp.parts) return { ok: false, why: "needs_reread" };
  const rh = runHmac(master, { org: orgId, key, run: run.id });
  // A5-5: fingerprints made under another key (the key was changed after the reading) can never be checked.
  if (typeof fp.kc !== "string" || fp.kc !== keyCheck(rh)) return { ok: false, why: "fingerprint_invalid" };
  const of = run.fields._of || 1;
  const conflicted = identityConflicts(run.fields._identity || {}).length > 0;
  let rel;
  if (conflicted) {
    // A recomputed decision never releases a document whose parts disagree (documentDecision), so the record is the one
    // made for this run under the current revision.
    if (!rec.conflict || rec.conflict.run !== run.id || rec.conflict.legacy) return { ok: false, why: "conflicting_parts_unknown" };
    rel = releasedParts(rec.conflict) || new Set();
  } else rel = new Set(Array.from({ length: of }, (_, i) => i + 1));
  const released = [], held = [], valid = new Set();
  for (let n = 1; n <= of; n++) {
    if (!partSealOk(rh, { part: n, of, rec: fp.parts[n] })) continue;
    valid.add(n);
    (rel.has(n) ? released : held).push(n);
  }
  // A released part whose seal does not hold: the reading cannot be trusted as a whole.
  if ([...rel].some((n) => n <= of && !valid.has(n))) return { ok: false, why: "fingerprint_invalid" };
  if (!released.length) return { ok: false, why: conflicted ? "conflicting_part" : "fingerprint_invalid" };
  // Remediation 8 (A7-4): every released part needs its sealed own-sentence record; a reading made before it existed is
  // read again before the assistant uses it.
  if (released.some((n) => !(fp.o && ownSealOk(rh, { part: n, of, rec: fp.o[n] })))) return { ok: false, why: "needs_reread" };
  // Remediation 9 (legacy fails closed): a reading made under the positive-evidence rules has a sealed record of
  // member-confirmable sentences for every part (empty when none). A reading without one was made before them: its
  // own-sentence records may hold sentences that had no evidence ("U Caritasu radi 77 volontera."), so it is read again.
  if (released.some((n) => !(fp.q && candSealOk(rh, { part: n, of, rec: fp.q[n] })))) return { ok: false, why: "needs_reread" };
  // Remediation 10 (A8-6): every part read (released or held) has a sealed record of the wordings it holds with another
  // verdict than "subject"; a reading made before it existed is read again (fails closed).
  if ([...valid].some((n) => !(fp.x && otherSealOk(rh, { part: n, of, rec: fp.x[n] })))) return { ok: false, why: "needs_reread" };
  // A boundary is released only when both parts next to it are released and its own seal holds (A5-12).
  const boundaries = [];
  for (let n = 1; n < of; n++) if (released.includes(n) && released.includes(n + 1) && fp.b && fp.b[n] && boundarySealOk(rh, { after: n, of, rec: fp.b[n] })) boundaries.push(n);
  const ownBoundaries = boundaries.filter((n) => fp.ob && fp.ob[n] && fp.ob[n].h && ownBoundarySealOk(rh, { after: n, of, rec: fp.ob[n] }));
  return { ok: true, rh, run: run.id, of, conflicted, released, boundaries, ownBoundaries, held, fp, parts: [...valid] };
}

// What the assistant may read of one document: evaluateRun, plus the means to read tag strings lazily.
export async function documentEvidence({ db, env, orgId, profile, key }) {
  const rec = ((profile && profile._sources) || {})[key];
  if (!rec) return { ok: false, why: "not_confirmed" };
  if (rec.decision === "matched") return { ok: false, why: "needs_review" };   // R-D6, Phase C
  if (rec.decision !== "same") return { ok: false, why: rec.decision };
  if (!rec.run || !rec.anchors || !Number.isInteger(rec.rev)) return { ok: false, why: "needs_reread" };
  const run = await loadRun(db, orgId, rec.run, { withFp: true });
  const latestId = run ? await latestRunId(db, orgId, key) : null;
  const ev = evaluateRun({ env, orgId, key, profile, rec, run, latestId });
  if (!ev.ok) return ev;
  return { ...ev, db, orgId, profile, tags: new Map(), mcRaw: run.mc };
}

// Tag strings: the records a check needs are read in one query (SQLite parses the stored JSON once per statement), each
// checked against its sealed digest, and kept for the life of the isolate.
// Remediation 9 (performance): the cache is bounded by the characters it holds (CACHE_CHARS, about 6 MB of strings) and
// by an entry count, not by 48 entries: with the member-confirmable records (q) a question over six documents needs more
// than 48 records, and every request re-read and re-digested the evicted ones. A verified empty record is kept too.
const CACHE = new Map(), CACHE_MAX = 512, CACHE_CHARS = 3_000_000;
let cacheChars = 0;
function cachePut(k, t) {
  if (CACHE.has(k)) return;
  while (CACHE.size && (CACHE.size >= CACHE_MAX || cacheChars + t.length > CACHE_CHARS)) { const [k0, t0] = CACHE.entries().next().value; CACHE.delete(k0); cacheChars -= t0.length; }
  if (t.length <= CACHE_CHARS) { CACHE.set(k, t); cacheChars += t.length; }
}
const recOf = (ev, kind, n) => (kind === "p" ? ev.fp.parts[n] : kind === "o" ? ev.fp.o[n] : kind === "ob" ? ev.fp.ob[n] : kind === "q" ? ev.fp.q[n] : kind === "x" ? ev.fp.x[n] : ev.fp.b[n]);
const PATH = { p: "parts", b: "b", o: "o", ob: "ob", q: "q", x: "x" };
const cacheKey = (ev, kind, n) => `${ev.run}|${kind}|${n}|${recOf(ev, kind, n).h}`;
async function loadTags(ev, list) {
  const need = list.filter(([kind, n]) => !ev.tags.has(kind + n));
  const fetch = [];
  for (const [kind, n] of need) { const t = CACHE.get(cacheKey(ev, kind, n)); if (t !== undefined) ev.tags.set(kind + n, t); else fetch.push([kind, n]); }
  if (fetch.length) {
    const cols = fetch.map((_, i) => `json_extract(fields, ?) AS c${i}`).join(", ");
    const row = await ev.db.prepare(`SELECT ${cols} FROM extractions WHERE id = ? AND org_id = ?`).bind(...fetch.map(([kind, n]) => `$._fp.${PATH[kind]}."${n}".t`), ev.run, ev.orgId).first();
    for (const [i, [kind, n]] of fetch.entries()) {
      const raw = row && row["c" + i];
      // an empty own-sentence record (no sentence of the part is the organisation's) is a valid, empty record
      const ok = typeof raw === "string" && (await tagsMatchDigest(raw, recOf(ev, kind, n).h));
      const t = ok ? raw : "";
      if (ok) cachePut(cacheKey(ev, kind, n), t);   // only a string whose digest holds is kept (a failed check is not)
      ev.tags.set(kind + n, t);
    }
  }
  return list.map(([kind, n]) => ev.tags.get(kind + n));
}

// Remediation 12 closure (2026-12-09): the tag strings of sealed records for one decision, each checked against its
// sealed digest (the record's h, whose seal evaluateRun verified); null for a record that is missing, has no digest or
// whose tag string does not match it. Callers fail closed on null. Not cached: an attestation reads each record once.
export async function verifiedTags(ev, list) {
  if (!list.length) return [];
  const cols = list.map((_, i) => `json_extract(fields, ?) AS c${i}`).join(", ");
  const row = await ev.db.prepare(`SELECT ${cols} FROM extractions WHERE id = ? AND org_id = ?`).bind(...list.map(([kind, n]) => `$._fp.${PATH[kind]}."${n}".t`), ev.run, ev.orgId).first();
  const out = [];
  for (const [i, [kind, n]] of list.entries()) {
    const raw = row && row["c" + i], rec = ev.fp && ev.fp[PATH[kind]] ? ev.fp[PATH[kind]][n] : null;
    out.push(typeof raw === "string" && rec && typeof rec.h === "string" && (await tagsMatchDigest(raw, rec.h)) ? raw : null);
  }
  return out;
}

// Check one passage against a document's evidence: null when every run of five words was read in a released part or
// across the boundary of two adjacent released parts, otherwise the reason. Stops at the first run not recorded.
export async function passageRefusal(ev, text) {
  const words = passageWords(text);
  if (words.length < SHINGLE) return "passage_too_short";
  const sources = await loadTags(ev, [...ev.released.map((n) => ["p", n]), ...ev.boundaries.map((n) => ["b", n])]);
  for (const tag of passageTagIter(ev.rh, words)) {
    if (sources.some((t) => hasTag(t, tag))) continue;
    // Refused: in a held-back part (a part that names another organisation), or not read at all.
    const held = await loadTags(ev, ev.held.map((n) => ["p", n]));
    return held.some((t) => hasTag(t, tag)) ? "conflicting_part" : "not_in_released_part";
  }
  return null;
}

// Remediation 8 (A7-4): the parts of an accepted passage that may be released as the organisation's own: the passage is
// cut into sentences (src/org/subject.js sentencePieces: the same pieces as ownSentences made when the part was read) and only whole sentences whose tag is
// in the own-sentence record of a released part, or of a released boundary for a sentence across it, are kept. Returns
// {segments: [texts of consecutive kept sentences], dropped: number of sentences left out}. A fragment of a sentence (a
// passage cut inside a sentence) is not a recorded sentence and is left out.
export async function ownSegments(ev, text) {
  const own = await loadTags(ev, [...ev.released.map((n) => ["o", n]), ...(ev.ownBoundaries || []).map((n) => ["ob", n])]);
  const src = joinBreaks(String(text || ""));
  const pieces = sentencePieces(src);
  const segments = [];
  let cur = null, dropped = 0, confirmed = 0, mc = null, other = null;
  for (const x of pieces) {
    const w = passageWords(x.raw);
    if (!w.length) continue;
    const tag = sentenceTag(ev.rh, w);
    let ok = own.some((t) => t && hasTag(t, tag)), byMember = false;
    // Remediation 9: a sentence a member confirmed on its own (memberConfirmedTags), never by the document decision
    if (!ok) { if (!mc) mc = await memberConfirmedTags(ev); if (mc.has(tag)) { ok = true; byMember = true; } }
    // Remediation 10 (A8-6): a wording that stands anywhere in the reading with another verdict is released only when a
    // member confirmed every such occurrence (each part where it stands so, released); otherwise the passage may be
    // the occurrence that is not the organisation's
    if (ok) {
      if (!other) other = await loadTags(ev, ev.parts.map((n) => ["x", n]));
      const conflicts = ev.parts.filter((n, i) => other[i] && hasTag(other[i], tag));
      if (conflicts.length) {
        if (!mc) mc = await memberConfirmedTags(ev);
        if (!conflicts.every((n) => ev.released.includes(n) && mc.pairs.has(n + "|" + tag))) { ok = false; byMember = false; }
      }
    }
    if (byMember) confirmed++;
    if (ok) { if (cur) cur.end = x.end; else cur = { start: x.start, end: x.end }; }
    // a dropped piece always ends the segment; only a piece of three words or more (one the model could have been sent,
    // src/org/assistant.js) is reported as dropped, so a heading such as "Deo 1." does not mark the passage as excluded
    else { if (w.length >= 3) dropped++; if (cur) { segments.push(cur); cur = null; } }
  }
  if (cur) segments.push(cur);
  return { segments: segments.map((g) => src.slice(g.start, g.end)), dropped, confirmed };
}

// Remediation 9 (A7-4): the tags of the sentences members confirmed in this reading that may be released now. A
// confirmation counts only when its seal holds (made by the server for this organisation, source and reading), its
// part is released, its sentence is in that part's sealed record of member-confirmable sentences (the part's unclear
// sentences, as read by the server), and the profile's identity revision and anchors are those it was made under.
// Stored in the run as _mc (never sent to the page; src/org/extract.js publicFields), read once per evidence.
export async function memberConfirmedTags(ev) {
  if (ev.mc) return ev.mc;
  const out = new Set();
  out.pairs = new Set();   // "part|tag" of each valid confirmation (Remediation 10: release is checked per occurrence)
  ev.mc = out;
  const raw = ev.mcRaw !== undefined ? ev.mcRaw : (await ev.db.prepare("SELECT json_extract(fields, '$._mc') AS mc FROM extractions WHERE id = ? AND org_id = ?").bind(ev.run, ev.orgId).first() || {}).mc;
  let list; try { list = raw ? JSON.parse(raw) : []; } catch { list = []; }
  if (!Array.isArray(list) || !list.length) return out;
  const rev = identityRev(ev.profile), anchors = anchorsOf(ev.profile), nm = namesDigest(ev.profile);
  const parts = [...new Set(list.map((r) => r && r.part).filter((n) => ev.released.includes(n) && ev.fp.q && ev.fp.q[n] && candSealOk(ev.rh, { part: n, of: ev.of, rec: ev.fp.q[n] })))];
  const cand = new Map((await loadTags(ev, parts.map((n) => ["q", n]))).map((t, i) => [parts[i], t]));
  for (const r of list.slice(0, MAX_CONFIRMATIONS)) {
    if (!memberConfirmationOk(ev.rh, r) || r.rev !== rev || r.anchors !== anchors || r.nm !== nm) continue;
    const t = cand.get(r.part);
    if (t && hasTag(t, r.tag)) { out.add(r.tag); out.pairs.add(r.part + "|" + r.tag); }
  }
  return out;
}
export const MAX_CONFIRMATIONS = 400;
// The organisation's names as the attribution reads them (src/org/extract.js ownNames), as one digest. Remediation 12
// Phase C (audit F-01): the admitted names only, by the same function the attribution uses (src/org/identity.js
// ownNamesOf); a seal or attestation made under any other set of names no longer matches.
export function namesDigest(profile) {
  return namesDigestOf(ownNamesOf(profile || {}));
}
// Whether a sentence (its tag) is in the sealed record of member-confirmable sentences of a released part.
export async function confirmable(ev, part, tag) {
  if (!ev.released.includes(part) || !ev.fp.q || !ev.fp.q[part] || !candSealOk(ev.rh, { part, of: ev.of, rec: ev.fp.q[part] })) return false;
  const [t] = await loadTags(ev, [["q", part]]);
  return !!(t && hasTag(t, tag));
}

// Page states (GET /api/orgs/:id/sources) from the reasons of evaluateRun.
const STATE_OF = { not_confirmed: "undecided", needs_reread: "needs_reread", undecided: "undecided", identity_review: "identity_review", document_incomplete: "incomplete",
  fingerprint_unavailable: "fingerprint_unavailable", fingerprint_invalid: "fingerprint_invalid", conflicting_parts_unknown: "identity_review", conflicting_part: "held",
  needs_review: "needs_review" };

// The state of each document source for the page: whether the assistant can use it, and why not. keys: document keys the
// page holds locally. Cheap: no tag string is read; seals and the key check are.
export async function documentStates({ db, env, orgId, profile, keys }) {
  const out = {};
  // PC-02: the website's state too (one "web:host" key), so the page does not show a website reading as usable from the
  // stored decision alone
  for (const wk of [...new Set((keys || []).filter((k) => typeof k === "string" && /^web:[a-z0-9.-]{1,190}$/.test(k)))].slice(0, 1)) out[wk] = await websiteState({ db, orgId, profile, key: wk });
  const want = [...new Set((keys || []).filter((k) => typeof k === "string" && /^doc:[\w.:-]{6,190}$/.test(k)))].slice(0, 40);
  if (!want.length) return out;
  const rows = (await db.prepare(`SELECT id, json_extract(fields, '$._key') AS k, json_extract(fields, '$._of') AS o, (SELECT count(*) FROM json_each(fields, '$._parts')) AS n, ${COMPLETE} AS done FROM extractions WHERE org_id = ? AND kind = 'document' AND json_extract(fields, '$._key') IN (${want.map(() => "?").join(",")}) ORDER BY created_at DESC, rowid DESC`).bind(orgId, ...want).all()).results || [];
  const runsOf = new Map();
  for (const r of rows) { if (!runsOf.has(r.k)) runsOf.set(r.k, []); runsOf.get(r.k).push(r); }
  for (const key of want) {
    const rec = ((profile && profile._sources) || {})[key];
    const runs = runsOf.get(key) || [];
    const latest = runs[0] || null, latestDone = runs.find((x) => x.done) || null;
    const base = latest ? { run: latest.id, of: latest.o || 1, read: latest.n } : {};
    if (rec && rec.decision === "matched") { out[key] = { state: "needs_review", ...base }; continue; }   // R-D6, Phase C
    if (rec && rec.decision !== "same") { out[key] = { state: rec.decision, ...base }; continue; }
    if (!runs.length) { out[key] = { state: "not_read" }; continue; }
    if (!latestDone) { out[key] = { state: "incomplete", ...base }; continue; }
    const b = { run: latestDone.id, of: latestDone.o || 1, read: latestDone.n };
    if (!rec) {
      // Remediation 7 (A6-3): a reading the server found to name another organisation is shown as such; any other
      // undecided reading needs a member's review.
      const lite = await loadRun(db, orgId, latestDone.id, { withFp: true });
      const st = lite ? resolveIdentity(profileIdentity(profile), sourceIdentity(lite.fields)).status : "unresolved";
      out[key] = { state: st === "mismatch" ? "mismatch" : "undecided", ...b }; continue;
    }
    if (rec.run !== latestDone.id) { out[key] = { state: rec.run && rec.anchors && Number.isInteger(rec.rev) ? "undecided" : "needs_reread", ...b }; continue; }
    const run = await loadRun(db, orgId, latestDone.id, { withFp: true });
    const ev = evaluateRun({ env, orgId, key, profile, rec, run, latestId: latestDone.id });
    if (!ev.ok) { out[key] = { state: STATE_OF[ev.why] || "needs_reread", ...b }; continue; }
    // decision: a member's "same" (the only decision that can release a reading since R-D6 and Phase C)
    out[key] = { state: "usable", decision: "same", ...b, ...(ev.conflicted ? { released: ev.released.slice() } : {}), boundaries: ev.boundaries.slice() };
  }
  return out;
}

// PC-02: the state of the organisation's website reading for the page, by the rules the server applies to its use: a
// member's "same" decision bound to the latest reading, made under the current attribution policy, still valid under the
// current identity details. Anything else is not usable, and a missing or other policy version reads as needs_reread.
async function websiteState({ db, orgId, profile, key }) {
  const rec = ((profile && profile._sources) || {})[key];
  const latest = await db.prepare("SELECT id FROM extractions WHERE org_id = ? AND kind = 'web' AND json_extract(fields, '$._key') = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").bind(orgId, key).first();
  if (!latest) return { state: "not_read" };
  const base = { run: latest.id };
  if (!rec) return { state: "undecided", ...base };
  if (rec.decision === "matched") return { state: "needs_review", ...base };   // R-D6, Phase C
  if (rec.decision !== "same") return { state: rec.decision, ...base };
  if (rec.run !== latest.id) return { state: "undecided", ...base };
  const run = await loadRun(db, orgId, latest.id);
  if (!run || run.fields._apv !== APV) return { state: "needs_reread", ...base };
  const d = documentDecision(rec, profile, run);
  if (d.state === "ok") return { state: "usable", decision: "same", ...base };
  return { state: d.state === "stale" ? "identity_review" : d.state === "needs_review" ? "needs_review" : "needs_reread", ...base };
}

// Fingerprints of older readings of a document are no longer needed once a newer reading is decided: only the decided
// reading can be used (A5-4, storage). Removed with one statement; the readings themselves (values, identity, history)
// stay.
export async function dropOldFingerprints(db, orgId, key, keepRun) {
  if (!key || !key.startsWith("doc:") || !keepRun) return;
  await db.prepare("UPDATE extractions SET fields = json_remove(fields, '$._fp') WHERE org_id = ? AND kind = 'document' AND id <> ? AND json_extract(fields, '$._key') = ? AND json_type(fields, '$._fp') IS NOT NULL AND created_at <= (SELECT created_at FROM extractions WHERE id = ? AND org_id = ?)")
    .bind(orgId, keepRun, key, keepRun, orgId).run();
}
