// Provenance and trust status of profile values, enforced on the server.
//
// Who may set which status (site/org/schema.js STATUSES):
//   - unverified: the automatic fill from a document or a website (autofill.js) and assistant answers a member adds.
//   - user_confirmed: a value a member types or changes in the form, or a found value a member accepts with
//     "Confirm" (POST /api/orgs/:id/profile/confirm, the only way an unchanged value changes status).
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
//
// A profile save (PUT) never changes the record of an unchanged value. The record a client sends back is ignored
// whatever it says (status, verified, source): a browser can hold an old copy of the profile, and an old page sends
// legacy records such as {source: "manual", verified: true}. Neither may confirm a value or replace a newer record.

import { FIELDS, statusOf, sameValue, cleanMeta } from "../../site/org/schema.js";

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
    const client = cm[k] ? cleanMeta(cm[k], k) : null;
    if (hasValue(before) && sameValue(before, out[k])) {
      // Unchanged value: the stored record stays exactly as stored, and the client's record is not read. A value stored
      // without a record stays without one: in a profile that has records it reads as unverified (origin not recorded),
      // except the organisation name, which set-up saves without a record (site/org/schema.js metaStatus).
      if (pm[k]) meta[k] = pm[k];
      continue;
    }
    // New or changed value: the record is set here from the change itself. The client's record is read only for one
    // thing that can lower trust: an assistant answer a member adds stays unverified with its sources. Anything else a
    // member saves is their own entry, whatever status or source the client sends.
    if (client && client.source === "assistant") {
      const m = { source: "assistant", status: "unverified", at };
      for (const x of ["sourceName", "evidence", "confidence"]) if (client[x]) m[x] = client[x];
      meta[k] = m;
    } else meta[k] = { source: "manual", status: "user_confirmed", at, confirmedAt: at, confirmedBy: userId };
  }
  // Records keep the stored order (new ones follow in schema order), so a save that changes nothing stores the same text
  // and writes no new version.
  const ordered = {};
  for (const k of Object.keys(pm)) if (k in meta) ordered[k] = meta[k];
  for (const k of Object.keys(meta)) if (!(k in ordered)) ordered[k] = meta[k];
  if (Object.keys(ordered).length) out._meta = ordered;
  if (prev && prev._sources) out._sources = prev._sources;
  return out;
}

// Accept found values: the listed fields that are unverified become user_confirmed, value unchanged.
export function confirmFields(profile, ids, { userId, now }) {
  const at = new Date(now).toISOString();
  const out = JSON.parse(JSON.stringify(profile || {}));
  const done = [];
  for (const k of ids) {
    if (statusOf(out, k) !== "unverified") continue;                // empty, or already trusted
    const rec = out._meta && out._meta[k];
    // A value without a record (origin not recorded) becomes the member's own; a legacy list record or a found value
    // keeps its source and quote. Either way the record gets an explicit status, so no legacy rule applies to it again.
    out._meta = out._meta || {};
    out._meta[k] = rec ? { ...cleanMeta(rec, k), status: "user_confirmed", confirmedAt: at, confirmedBy: userId }
      : { source: "manual", status: "user_confirmed", at, confirmedAt: at, confirmedBy: userId };
    done.push(k);
  }
  return { profile: out, confirmed: done };
}
