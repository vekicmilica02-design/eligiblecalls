// Remediation 12 conversion layer for the R5 to R11 suites (test/org-trust, org-confirmation, org-p1, org-blocking,
// org-n1r1, org-remediation5 to 10). Those suites drove the removed routes: the automatic fill (POST .../apply, and a
// "same" decision that applied values at once), "Use anyway" (take), and the R11 sentence confirmation (_mc). Their
// security intent is that a value or sentence of a source that is not established as the organisation's never enters
// the profile and never reaches a model. Remediation 12 keeps every rule they exercise (identity matching, subject
// evidence, part release, own / unclear / other sentence records, field seals) and puts a member action in front of
// each value and each sentence. This layer expresses each old action through the Remediation 12 routes, never around
// them:
//   apply(org, run)            what the automatic fill would now do for a member who confirms, one claim at a time,
//                              every claim with subject evidence (tier E) of a reading the member decided "same";
//                              tier C claims are listed as ownership_unclear (the old "Use anyway" list), rejected
//                              claims as other_organisation / conflicting_part; nothing is confirmed without a member
//                              decision bound to the reading (R-D6: an automatic match is not a member decision)
//   apply(org, run, {take})    the member confirms the named tier C claims too (the old "Use anyway")
//   decide(org, run, "same")   the member's decision (POST .../identity), then apply (the old route applied at once)
//   attestAll(org, passages)   the member attests, one request per sentence, every sentence of the passages (the old
//                              assistant read released own sentences without a member action); what the server
//                              refuses stays unattested, so "reaches the model" means "attestable and attested"
//   legacyFill(org, values)    a version written by the removed automatic fill (a legacy value without trust), for
//                              fixtures that need an older automatic-fill value
// Every confirmation and attestation goes through the API with the member's cookie and the page version header; the
// identity result is computed with the server's own functions (src/org/identity.js) on the stored reading. Local SQLite
// is not D1.
import { resolveIdentity, profileIdentity, sourceIdentity, sourceKey } from "../../src/org/identity.js";
import { runContext, claimOf, memberDecision, runKeyOf, latestReading } from "../../src/org/memberactions.js";
import { readProfile } from "../../src/org/trust.js";
import { contextFrom } from "../../site/org/schema.js";
import { sentencePieces } from "../../src/org/subject.js";
import { passageWords } from "../../src/org/fingerprint.js";
import { readFileSync } from "node:fs";

const TAX = JSON.parse(readFileSync(new URL("../../site/data/taxonomy.json", import.meta.url), "utf8"));
const WHY = { other_organisation: "other_organisation", competing_organisation: "other_organisation", held_part: "conflicting_part", malformed: "invalid",
  quote_not_found: "quote_not_located", seal: "ownership_unclear", names_changed: "ownership_unclear" };

// decideOnMatch: the removed fill recorded an automatic "matched" decision when a reading matched the profile on its own
// evidence; Remediation 12 records no automatic decision (R-D6). With this option, apply() on a matching reading that has
// no decision yet is preceded by the member's own "same" decision (POST .../identity), so suites whose positive cases
// relied on the automatic match keep their intent through a member action. A reading that does not match is never
// decided by this layer.
export function legacyCompat({ env, call, cookie, now = () => Date.now(), decideOnMatch = false }) {
  const db = env.DB._db;
  const current = (org) => readProfile(db.prepare("SELECT v.profile FROM profile_versions v JOIN organizations o ON o.id = v.org_id AND v.version = o.profile_version WHERE o.id = ?").get(org).profile);
  const version = (org) => db.prepare("SELECT profile_version AS v FROM organizations WHERE id = ?").get(org).v;
  const ctxNow = () => contextFrom(TAX, new Date(now()).getUTCFullYear());

  async function identityOf(org, run) {
    const row = db.prepare("SELECT * FROM extractions WHERE id = ? AND org_id = ?").get(run, org);
    if (!row) return null;
    const fields = JSON.parse(row.fields), profile = current(org);
    const sid = sourceIdentity(fields), idr = resolveIdentity(profileIdentity(profile), sid);
    const key = runKeyOf(row, fields), rec = (profile._sources || {})[key];
    const md = memberDecision(profile, key, { id: run, fields });
    const decided = rec && (md.ok || !["same", "matched"].includes(rec.decision)) ? rec : null;
    return { row, fields, key, rec, md, identity: { status: idr.status, reasons: idr.reasons, possibleMatch: idr.possibleMatch, otherEntities: idr.otherEntities,
      source: { legalName: sid.legalName, registrationNumber: sid.registrationNumber, registeredOffice: sid.registeredOffice, country: sid.country },
      decision: decided ? decided.decision : null, key, ...(rec && !decided ? { previous: rec.decision, decisionState: md.state } : {}) } };
  }

  async function apply(org, run, body = {}, who = cookie) {
    const take = new Set(Array.isArray(body.take) ? body.take : []);
    const it = await identityOf(org, run);
    if (!it) return { status: 404, j: { error: "not_found" } };
    const profile = current(org);
    let rc;
    try { rc = await runContext({ db: env.DB, env, orgId: org, profile, runId: run }); } catch (e) { return { status: e.status || 500, j: { error: e.code || String(e) } }; }
    if (!rc.complete) return { status: 409, j: { error: "document_incomplete", parts: it.fields._of || 1, read: Object.keys(it.fields._parts || {}).length } };
    if (!rc.isLatest) return { status: 409, j: { error: "newer_reading", latest: rc.latest } };
    if (!rc.decision.ok && decideOnMatch && !it.rec && it.identity.status === "match") {
      const d = await call("POST", `/api/orgs/${org}/extractions/${run}/identity`, { cookie: who, body: { decision: "same" } });
      if (d.status === 200) {
        const a = await apply(org, run, body, who);
        if (a.j && a.j.result) a.j.result.identity = { ...it.identity, decision: "same" };   // the identity the reading matched on
        return a;
      }
    }
    const v0 = version(org);
    if (!rc.decision.ok) return { status: 200, j: { ok: true, version: v0, result: { blocked: true, identity: it.identity, filled: [], conflicts: [], notApplied: [], at: now(), version: v0 } } };
    const ctx = ctxNow(), filled = [], conflicts = [], notApplied = [], held = [];
    // parts held back by the decision (a document whose parts disagree on identity): their values are listed first, as
    // the removed fill did (conflicting_part), whatever else is true of them
    if (rc.released) {
      const pst = (it.rec && it.rec.conflict && it.rec.conflict.parts) || {};
      for (let n = 1; n <= (it.fields._of || 1); n++) if (!rc.released.has(n)) held.push({ part: n, state: pst[n] || "unstated" });
    }
    for (const [k, e] of Object.entries(it.fields)) {
      if (k.startsWith("_") || !e || typeof e !== "object") continue;
      if (rc.released && e.found !== false && !(Array.isArray(e.parts) && e.parts.length && e.parts.every((n) => rc.released.has(n)))) {
        notApplied.push({ id: k, value: e.value, evidence: e.evidence, confidence: e.confidence, why: "conflicting_part", parts: e.parts || [] });
        continue;
      }
      const c = claimOf(rc, k, ctx);
      if (!c) continue;
      // the profile already holds this value: the old fill wrote nothing for it (planFill); nothing to confirm
      if (c.state === "pending" && profile[k] !== undefined && JSON.stringify(profile[k]) === JSON.stringify(c.value)) continue;
      if (c.state === "pending" && (c.tier === "E" || take.has(k))) {
        const r = await call("POST", `/api/orgs/${org}/claims/confirm`, { cookie: who, body: { origin: "run", originId: run, field: k, valueHash: c.hash, baseVersion: version(org) } });
        if (r.status === 200) filled.push({ id: k, value: c.value });
        else if (r.j && (r.j.error === "replace_required" || r.j.error === "legacy_field_locked" || r.j.error === "conflict")) conflicts.push({ id: k, value: c.value, why: r.j.error });
        else notApplied.push({ id: k, value: e.value, evidence: e.evidence, why: (r.j && r.j.error) || "refused" });
      } else if (c.state === "pending") notApplied.push({ id: k, value: e.value, evidence: e.evidence, confidence: e.confidence, why: "ownership_unclear", own: e.own || "unchecked" });
      else {
        notApplied.push({ id: k, value: e.value, evidence: e.evidence, confidence: e.confidence, why: WHY[c.reason] || c.reason, own: e.own || "unchecked", ...(c.reason === "held_part" ? { parts: e.parts || [] } : {}) });
      }
    }
    const result = { filled, conflicts, notApplied, kept: [], at: now(), version: version(org), identity: it.identity };
    if (rc.released && held.length) result.held = held;
    return { status: 200, j: { ok: true, version: version(org), result } };
  }

  // The member approves held-back parts (POST .../parts, unchanged in Remediation 12); the removed route then applied the
  // approved part's values: here the member confirms its tier E claims (apply)
  async function approveParts(org, run, approve, who = cookie) {
    const r = await call("POST", `/api/orgs/${org}/extractions/${run}/parts`, { cookie: who, body: { approve } });
    if (r.status !== 200) return r;
    const a = await apply(org, run, {}, who);
    return { status: a.status, j: { ...r.j, ...a.j, approved: r.j.approved } };
  }

  async function decide(org, run, decision = "same", who = cookie, extra = {}) {
    const r = await call("POST", `/api/orgs/${org}/extractions/${run}/identity`, { cookie: who, body: { decision, ...extra } });
    if (r.status !== 200 || decision !== "same") return r;
    return apply(org, run, {}, who);
  }

  // The member attests every sentence of the passages, one request per sentence, on the latest reading of each passage's
  // document (every part is tried); returns what was attested.
  async function attestAll(org, passages, who = cookie) {
    const done = [];
    for (const p of passages || []) {
      // the server's own source key (src/org/identity.js sourceKey); closure 2026-12-09: the layer lower-cased the hash,
      // so a document whose hash has capital letters was never attested
      const key = sourceKey("document", p.hash);
      if (!key) continue;
      // the reading the server uses (its latest complete reading, src/org/memberactions.js latestReading); a newer
      // incomplete reading is not the one a member attests in (closure 2026-12-09: the layer took the newest row)
      const id = await latestReading(env.DB, org, "document", key);
      const row = id ? db.prepare("SELECT id, fields FROM extractions WHERE id = ? AND org_id = ?").get(id, org) : null;
      if (!row) continue;
      const of = JSON.parse(row.fields)._of || 1;
      for (const s of sentencePieces(String(p.text || ""))) {
        if (passageWords(s.raw).length < 3) continue;
        for (let part = 1; part <= of; part++) {
          const r = await call("POST", `/api/orgs/${org}/extractions/${row.id}/sentences/attest`, { cookie: who, body: { part, text: s.raw } });
          if (r.status === 200) { done.push({ run: row.id, part, text: s.raw }); break; }
        }
      }
    }
    return done;
  }
  // Every sentence of the latest reading of each website the organisation has read (the assistant's website source)
  async function attestSites(org, who = cookie) {
    const rows = db.prepare("SELECT id, json_extract(fields, '$._key') AS k FROM extractions WHERE org_id = ? AND kind = 'web' ORDER BY created_at DESC, rowid DESC").all(org);
    const seenKeys = new Set(), done = [];
    for (const r of rows) { if (seenKeys.has(r.k)) continue; seenKeys.add(r.k); done.push(...(await attestSite(org, r.id, who))); }
    return done;
  }
  async function attestSite(org, run, who = cookie) {
    const f = JSON.parse(db.prepare("SELECT fields FROM extractions WHERE id = ?").get(run).fields);
    const done = [];
    for (const pg of Array.isArray(f._pages) ? f._pages : []) for (const s of pg.s || []) {
      const r = await call("POST", `/api/orgs/${org}/extractions/${run}/sentences/attest`, { cookie: who, body: { part: pg.n, text: s } });
      if (r.status === 200) done.push({ part: pg.n, text: s });
    }
    return done;
  }

  // A version written by the removed automatic fill: values without trust, records as that code wrote them.
  function legacyFill(org, values, { source = "document", sourceName = "statut.pdf", note = "automatic fill: " + sourceName, extraMeta = {} } = {}) {
    const o = db.prepare("SELECT profile_version FROM organizations WHERE id = ?").get(org);
    const p = JSON.parse(db.prepare("SELECT profile FROM profile_versions WHERE org_id = ? AND version = ?").get(org, o.profile_version).profile);
    const meta = { ...(p._meta || {}) };
    for (const k of Object.keys(values)) meta[k] = { source, verified: false, sourceName, ...(extraMeta[k] || {}) };
    const next = { ...p, ...values, _meta: meta };
    delete next._schema;
    db.prepare("INSERT INTO profile_versions (org_id, version, profile, changed, changed_by, note, created_at) VALUES (?, ?, ?, ?, 'x', ?, ?)").run(org, o.profile_version + 1, JSON.stringify(next), JSON.stringify(Object.keys(values)), note, now());
    db.prepare("UPDATE organizations SET profile_version = ? WHERE id = ?").run(o.profile_version + 1, org);
    return o.profile_version + 1;
  }

  // The removed bulk confirmation (POST .../profile/confirm {fields}) as one legacy confirmation per field
  // (POST .../profile/legacy-confirm {field, valueHash, baseVersion}); confirmed lists what the server confirmed.
  async function confirmLegacy(org, fields, baseVersion, who = cookie, extra = {}) {
    const view = await call("GET", `/api/orgs/${org}/claims`, { cookie });
    const confirmed = [], refused = []; let v = baseVersion, last = null;
    for (const f of fields) {
      const l = ((view.j && view.j.legacy) || []).find((x) => x.field === f);
      last = await call("POST", `/api/orgs/${org}/profile/legacy-confirm`, { cookie: who, ...extra, body: { field: f, valueHash: l ? l.hash : "0".repeat(64), ...(v === undefined ? {} : { baseVersion: v }) } });
      if (last.status === 200) { confirmed.push(f); v = last.j.version; } else refused.push({ field: f, status: last.status, error: last.j && last.j.error });
    }
    return { status: 200, j: { confirmed, refused, version: v }, last };
  }

  return { apply, approveParts, decide, attestAll, attestSite, attestSites, legacyFill, identityOf, current, confirmLegacy };
}
