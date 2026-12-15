// Version of the organisation pages and of the API contract they use (Remediation 12, IA-09). The page sends it with
// every write (header x-ec-client); the server refuses writes from another version with 409 client_outdated, and the
// page reloads itself, so a tab opened before a deployment cannot save with an older form.
export const CLIENT_VERSION = "r12-1";
// The gate policy of src/org/policy.js (GATE_POLICY), for the page: a stored draft made under another policy is not used
// to pre-fill a new one. test/org-r12-inventory.test.js checks that the two are equal.
export const GATE_POLICY_PAGE = "g12-13-2026-12-11-r12c";
