// Policy versions of Remediation 12 (architecture section 11). Each is stamped on what it governs; a stamp that differs
// from the current value makes the stamped item stale.
//   APV          attribution policy: run seals, sentence records, sentence attestations, run-origin confirmations.
//   TRUST_POLICY which statuses are trusted (site/org/schema.js).
//   GATE_POLICY  what the model gate admits (src/org/modelgate.js); stamped as `gp` on every stored model-written item
//                and on every assistant claim. It changes whenever APV or TRUST_POLICY changes.
// CLIENT_VERSION is the version of the page the API expects (IA-09): a write from an older page is refused with 409
// client_outdated, and the page reloads.
import { TRUST_POLICY } from "../../site/org/schema.js";

// 13: Remediation 12 Phase C (audit F-01, F-02): attribution names, the names digest and anchors come from admitted
// values only; source decisions, "matched" decisions and the model's identity block add nothing (src/org/identity.js
// profileIdentity). Every reading, seal, attestation and claim made under 12 is stale.
export const APV = 13;
export { TRUST_POLICY };
export const GATE_POLICY = `g12-${APV}-${TRUST_POLICY}`;
export { CLIENT_VERSION } from "../../site/org/version.js";
export const ATTEST_STATEMENT = "s1";   // version of the sentence-attestation statement shown to the member (D12)
export const SOURCE_STATEMENT = "s1";   // version of the SA1 statement (D12)
