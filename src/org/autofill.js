// Automatic profile fill from an extraction run (document or web pages), after the source's identity is settled
// (src/org/api.js apply: identity.js match, or a member's "same organisation" decision). Every value written here is
// "unverified": it is shown in the profile with its quote, and matching and eligibility ignore it until a member
// confirms it (site/org/schema.js trustedProfile).
// A value goes into the profile without a click when its quote was found in the source and the model's
// confidence is high or medium, and the field is empty (lists: new items are added). A value that differs
// from what the profile already has is not written: it is listed as a conflict for the user to decide.
// Values whose quote was not found, or with low confidence, are listed as "not applied" with their quote.
// Every written value keeps its source (file name or page), the quote and the confidence in profile._meta.

import { FIELD, metaStatus } from "../../site/org/schema.js";
import { toLatin } from "../../site/org/templates.js";

const isList = (k) => ["multi", "countries"].includes(FIELD[k] && FIELD[k].kind);
const empty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// The same text in Cyrillic and in Latin script, or with other quotation marks, is the same value.
const norm = (v) => (typeof v === "string" ? toLatin(v).trim().toLowerCase().replace(/[„“”"'’‘«»]/g, "").replace(/\s+/g, " ") : v);

export const reliable = (e) => !!e && e.found === true && !e.note && (e.confidence === "high" || e.confidence === "medium");

function metaFor(run, e, at) {
  return {
    source: run.kind === "web" ? "web" : "document", sourceName: run.sourceName,
    ...(e.sourceUrl || run.sourceUrl ? { sourceUrl: e.sourceUrl || run.sourceUrl } : {}),
    ...(run.sourceKey ? { sourceKey: run.sourceKey } : {}),
    evidence: e.evidence, confidence: e.confidence, status: "unverified", at,
  };
}

// A value the member explicitly chose (a conflict or a doubtful value taken with "Use found value") is accepted by them.
const confirmedBy = (m, userId, at) => ({ ...m, status: "user_confirmed", confirmedAt: at, ...(userId ? { confirmedBy: userId } : {}) });

// profile: current profile; run: {kind, sourceName, sourceUrl, fields}; take: field ids the user chose to apply
// over a conflict or a doubtful value. Returns {profile, filled, conflicts, notApplied}.
export function planFill(profile, run, { take = [], at = new Date().toISOString(), userId = null } = {}) {
  const next = JSON.parse(JSON.stringify(profile || {}));
  next._meta = { ...(next._meta || {}) };
  const filled = [], conflicts = [], notApplied = [];
  for (const [k, e] of Object.entries(run.fields || {})) {
    if (!FIELD[k] || !e || empty(e.value)) continue;
    const cur = next[k], forced = take.includes(k);
    if (isList(k)) {
      const add = e.value.filter((x) => !(cur || []).includes(x));
      if (!add.length) continue;
      if (!reliable(e) && !forced) { notApplied.push({ id: k, value: add, evidence: e.evidence, confidence: e.confidence, why: e.found ? (e.note || "low_confidence") : "quote_not_found" }); continue; }
      // A list a member typed or accepted keeps its status: unverified items are not mixed into it (that would either
      // make them trusted or take trust away from the accepted items). They wait for the member, who can add them.
      if (!empty(cur) && !forced && metaStatus((next._meta || {})[k]) !== "unverified") { notApplied.push({ id: k, value: add, evidence: e.evidence, confidence: e.confidence, why: "adds_to_confirmed_list" }); continue; }
      const curUnverified = !empty(cur) && metaStatus((next._meta || {})[k]) === "unverified";
      next[k] = [...(cur || []), ...add];
      // Accepted only when every item of the resulting list is accepted: items from earlier unverified fills keep the list unverified.
      next._meta[k] = forced && !curUnverified ? confirmedBy(metaFor(run, e, at), userId, at) : metaFor(run, e, at);
      filled.push({ id: k, value: add, added: !empty(cur) });
      continue;
    }
    if (!empty(cur) && (same(cur, e.value) || norm(cur) === norm(e.value))) continue;    // already there
    if (!reliable(e) && !forced) { notApplied.push({ id: k, value: e.value, evidence: e.evidence, confidence: e.confidence, why: e.found ? (e.note || "low_confidence") : "quote_not_found" }); continue; }
    if (!empty(cur) && !forced) { conflicts.push({ id: k, current: cur, proposed: e.value, evidence: e.evidence, confidence: e.confidence, currentSource: (next._meta[k] || {}).source || "manual" }); continue; }
    next[k] = e.value;
    next._meta[k] = forced ? confirmedBy(metaFor(run, e, at), userId, at) : metaFor(run, e, at);
    filled.push({ id: k, value: e.value, replaced: !empty(cur) ? cur : undefined });
  }
  if (!Object.keys(next._meta).length) delete next._meta;
  return { profile: next, filled, conflicts, notApplied };
}
