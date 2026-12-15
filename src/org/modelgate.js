// Remediation 12: the model-input gate. The only constructor of organisation content for a model prompt.
//
// Admission classes (architecture Revision 5 section 9; implementation inventory in docs/r12/model-input-inventory.md):
//   G1  profile values whose trust is admitted (member_declared, member_confirmed, registry_verified); with their
//       English copies (textEn) only for admitted fields
//   G2  sentences of a source that a member attested one at a time (sentence_attestations), under the current
//       attribution policy (APV), identity revision, anchors and names; documents and websites alike
//   G3  text a member typed in the request itself (a question, the applicant's facts form, an edited draft)
//   G4  public data (call texts, rules, criteria); not organisation content
//   G5  model output stored by Remediation 12 code with the current GATE_POLICY stamp (gp), made only from G1 to G5
// Excluded (never admitted):
//   X1  legacy_unverified values; X2 values without a trust record; X3 pending claims (extracted, researched or assistant
//       answers that no member confirmed); X4 source text that no member attested; X5 model output without the current
//       gp (made before Remediation 12 or under another policy); X6 project documents (D15 default); X7 translations of
//       fields that are not admitted; X8 cached answers keyed under another policy; X9 values of another organisation.
//
// Every call of src/org/ai.js complete() for an agent in GATED_AGENTS must pass messages built here (sealMessages): the
// call is refused otherwise (gate_bypass), and test/org-r12-modelgate.test.js checks every call site in src/.

import { FIELDS, FIELD, trustOfRecord, ADMITTED } from "../../site/org/schema.js";
import { GATE_POLICY } from "./policy.js";

const GATED = Symbol.for("eligiblecalls.r12.gated");
const SEALED = Symbol.for("eligiblecalls.r12.sealedMessages");

// Agents whose prompts carry organisation content. Source reading (extract, research) is exempt: it reads member-supplied
// source text to produce pending claims, never admitted values. query and text carry no organisation content.
export const GATED_AGENTS = new Set(["assistant", "ideas", "fit", "improve", "evaluate", "proposal", "project", "official", "translate"]);
export const EXEMPT_AGENTS = new Set(["extract", "research", "query", "text"]);

// G1: the admitted values of a profile, as a plain object marked as gated. A stored profile without a record for a field
// never admits it (a record without trust reads legacy_unverified, site/org/schema.js trustOfRecord).
export function gateProfile(profile) {
  const p = profile || {};
  if (p[GATED] === true) return p;
  const meta = p._meta && typeof p._meta === "object" ? p._meta : {};
  const out = {};
  for (const f of FIELDS) {
    const v = p[f.id];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
    if (ADMITTED.has(trustOfRecord(meta[f.id]))) out[f.id] = v;
  }
  if (p.textEn && typeof p.textEn === "object") {
    const te = {};
    for (const [k, v] of Object.entries(p.textEn)) if (out[k] !== undefined && FIELD[k]) te[k] = v;
    if (Object.keys(te).length) out.textEn = te;
  }
  Object.defineProperty(out, GATED, { value: true, enumerable: false });
  Object.defineProperty(out, "_trusted", { value: true, enumerable: false });   // site/org/schema.js trustedProfile reads it
  return out;
}
export const isGated = (x) => !!x && typeof x === "object" && x[GATED] === true;

// G5: a stored model artifact (an idea, a project item, a draft section) is admitted only when it carries the current
// gate policy stamp. Items written by a member (origin "member") are G3 and admitted with their stamp too.
export const artifactAdmitted = (a) => !!a && typeof a === "object" && a.gp === GATE_POLICY;
export const stamp = (a, origin = "generated") => ({ ...a, gp: GATE_POLICY, origin });

// Messages built from gated input: the array is marked so complete() can check that a gated agent's prompt came from
// here. The content itself is not changed.
export function sealMessages(messages) {
  if (!Array.isArray(messages)) throw new Error("messages");
  Object.defineProperty(messages, SEALED, { value: GATE_POLICY, enumerable: false });
  return messages;
}
export const messagesSealed = (m) => Array.isArray(m) && m[SEALED] === GATE_POLICY;

// The check complete() makes before any provider or cache is used.
export function assertGated(agent, messages) {
  if (GATED_AGENTS.has(agent) && !messagesSealed(messages)) {
    const e = new Error("gate_bypass:" + agent);
    e.code = "gate_bypass";
    throw e;
  }
  if (!GATED_AGENTS.has(agent) && !EXEMPT_AGENTS.has(agent)) {
    const e = new Error("gate_unknown_agent:" + agent);
    e.code = "gate_unknown_agent";
    throw e;
  }
}

export { GATE_POLICY };
