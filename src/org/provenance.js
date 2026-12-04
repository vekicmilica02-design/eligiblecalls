// Provenance and trust status of profile values, enforced on the server.
//
// Who may set which status (site/org/schema.js STATUSES):
//   - unverified: the automatic fill from a document or a website (autofill.js) and assistant answers a member adds.
//   - user_confirmed: a value a member types or changes in the form, or a found value a member accepts with
//     "Confirm" (POST /api/orgs/:id/profile/confirm, or the same value saved again with status user_confirmed).
//   - independently_verified: only server code that checked the value against an independent source. No request
//     can set it; a request that sends it is treated as if it had not.
//
// Trust policy (what each status is used for):
//   - unverified values are shown in the profile with their source and quote, and are used nowhere else: not in
//     matching scores, not in eligibility checks, not in the official AI check (site/org/schema.js trustedProfile).
//     The Project Generator and the application evaluator receive them marked "unconfirmed" (src/org/ideas.js
//     profileBlock) and must write them as "(to be confirmed)".
//   - user_confirmed values are the organisation's own declaration. They count in matching and eligibility exactly as
//     typed values always have, and reports call them declared by the organisation, not verified.
//   - independently_verified values count the same way and are shown as verified.
//
// A value that changes keeps no earlier status: a materially different value saved by a member is user_confirmed with
// the member as its source, and its earlier quote and source are dropped. A removed value loses its provenance record.

import { FIELDS, STATUSES, metaStatus, sameValue, cleanMeta } from "../../site/org/schema.js";

const hasValue = (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);

// prev: the stored profile; next: the cleaned profile a member saves; returns the profile to store, with _meta set
// field by field from the rules above and _sources taken from the stored profile (a request cannot change decisions).
export function reconcileMeta(prev, next, { userId, now }) {
  const at = new Date(now).toISOString();
  const pm = (prev && prev._meta) || {}, cm = (next && next._meta) || {};
  const out = { ...next };
  delete out._meta; delete out._sources;
  const meta = {};
  for (const f of FIELDS) {
    const k = f.id;
    if (!hasValue(out[k])) continue;                              // removed or empty: no provenance record
    const before = prev && prev[k];
    const client = cm[k] ? cleanMeta(cm[k]) : null;
    if (hasValue(before) && sameValue(before, out[k])) {
      // Unchanged value: its source and quote stay as stored; only the status may move, and only as allowed. A value
      // stored without a record (typed before provenance existed) stays without one: it reads as the member's own.
      if (!pm[k]) continue;
      const was = metaStatus(pm[k]);
      const want = client && STATUSES.includes(client.status) ? client.status : was;
      const m = { ...cleanMeta(pm[k]) };
      if (was === "unverified" && want === "user_confirmed") meta[k] = { ...m, status: "user_confirmed", confirmedAt: at, confirmedBy: userId };
      else if (was === "user_confirmed" && want === "unverified" && m.source !== "manual") { delete m.confirmedAt; delete m.confirmedBy; meta[k] = { ...m, status: "unverified" }; }
      else meta[k] = pm[k];                                        // unchanged record, as stored (independently_verified stays: nobody can grant it here)
      continue;
    }
    // New or changed value. An assistant answer a member adds stays unverified with its sources; anything else a
    // member saves is their own entry.
    if (client && client.source === "assistant") {
      const m = { source: "assistant", status: "unverified", at };
      for (const x of ["sourceName", "evidence", "confidence"]) if (client[x]) m[x] = client[x];
      meta[k] = m;
    } else meta[k] = { source: "manual", status: "user_confirmed", at, confirmedAt: at, confirmedBy: userId };
  }
  if (Object.keys(meta).length) out._meta = meta;
  if (prev && prev._sources) out._sources = prev._sources;
  return out;
}

// Accept found values: the listed fields that are unverified become user_confirmed, value unchanged.
export function confirmFields(profile, ids, { userId, now }) {
  const at = new Date(now).toISOString();
  const out = JSON.parse(JSON.stringify(profile || {}));
  const done = [];
  for (const k of ids) {
    if (!hasValue(out[k]) || !out._meta || !out._meta[k]) continue;
    if (metaStatus(out._meta[k]) !== "unverified") continue;
    out._meta[k] = { ...cleanMeta(out._meta[k]), status: "user_confirmed", confirmedAt: at, confirmedBy: userId };
    done.push(k);
  }
  return { profile: out, confirmed: done };
}
