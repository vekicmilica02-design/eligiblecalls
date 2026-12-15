# Remediation 12: changed test expectations and unconverted suites

Every change to an existing test is listed here with its reason. No existing test was deleted or skipped. The 11 suites in section 3 still run in `npm test` and still fail, so `npm test` and CI fail (fail-closed) until they are converted.

## 1. Mechanical changes (behaviour under test unchanged)

| File | Change | Reason |
|---|---|---|
| 15 suites calling the API | The test request helper sends `x-ec-client: CLIENT_VERSION` | IA-09: the API refuses trust-changing writes from an older page. The tests emulate the current page |
| `erasmus-real-model.test.js`; `org-api.test.js` (9 calls) | Direct `complete()` calls name `agent: "text"` | The gate refuses calls without a known agent (`gate_unknown_agent`). These tests check provider order and fallback, not the agent |
| `erasmus-real-model.test.js`; `org-api.test.js`; `projects.test.js`; `project-fixes.test.js` | Idea and draft fixtures inserted directly carry `gp: GATE_POLICY` | They stand for artifacts made by current code. Artifacts without the stamp are refused as model input (X5, D4) |

## 2. Changed expectations (behaviour deliberately changed)

| File and test | Before | After | Rule |
|---|---|---|---|
| `org-rules.test.js` "profile cleaning…" | A record `{verified: true}` without status reads `user_confirmed` | It reads `unverified` | Trust model: a record without `trust` is `legacy_unverified` (fail-closed). The migration classifies stored records |
| `org-rules.test.js` (rule fixture) | Records `{source: manual, status: user_confirmed}` | The same records with `trust: "member_declared"` | Same |
| `org-api.test.js` "two profile saves at the same moment…" | The losing save's 409 had no `version` | The 409 names the current version (2). The test still proves both saves passed the version check (`readers === 2`) | IA-14: the outcome is read back by token, and the refusal reports the version found |
| `org-api.test.js` "automatic fill…" | The decision applied values; "take" and "keep" via `/apply` | `/apply` returns 410. The decision writes no value. Each value is a claim: the year is confirmed on its own (`member_confirmed`); the name needs `replace`; viewers get 403 | R-01, A-05: no automatic or bulk application |
| `org-api.test.js` "profile assistant…" | Sources used after a "same" decision; the website fetched live; an answer saved through PUT with an `assistant` record | Only attested sentences are sent (409 `no_attested_sentences` before attestation). The website needs a reading. The answer is one pending claim. A PUT cannot mark a value as the assistant's: the record is the member's (`member_declared`) | G2, A-04, R-07 |
| `projects.test.js` "edit, confirm, answer…" | `confirm: ["partners:1"]` made an assumption the member's | `confirm` returns 410 `confirm_removed`. The assumption stays `src: "confirm"` until edited | A-05 |

## 3. Suites not yet converted (failing in `npm test`)

These suites test the R5 to R11 attribution and identity rules through the removed automatic fill (`/apply`, "Use anyway") and the R11 sentence list (`_mc`). Their first request to a removed route now returns 410, and each file stops at its first failure. The rules they protect still exist and are used by Remediation 12:
- subject evidence, part release and identity matching;
- own, unclear and other sentence records;
- field seals.

Converting them means rewriting each case's assertions from "applied / not applied" to the claim state (pending, rejected, stale, decision required) and from `_mc` to sentence attestation.

| Suite | Cases | Passing before the first removed route |
|---|---|---|
| `org-trust.test.js` | 29 | 10 |
| `org-confirmation.test.js` | 9 | 0 |
| `org-p1.test.js` | 17 | 1 (the next asserts the R10 legacy-list status rule, replaced by `trust`) |
| `org-blocking.test.js` | 14 | 0 |
| `org-n1r1.test.js` | 15 | 3 |
| `org-remediation5.test.js` | 16 | 1 |
| `org-remediation6.test.js` | 16 | 2 |
| `org-remediation7.test.js` | 11 | 0 |
| `org-remediation8.test.js` | 22 | 4 (after one fixture update: its trusted identity records now carry `trust`) |
| `org-remediation9.test.js` | 30 | 0 |
| `org-remediation10.test.js` | 19 | 0 |

Until these suites are converted, Remediation 12 cannot show that every earlier attribution finding still holds on the claim path. The R12 suites cover:
- one other-organisation case (T-CL-07, T-CL-01);
- a held seal (T-CL-10);
- one unclear sentence (T-AS-02).

They do not cover the full R5 to R11 corpus.

## 4. Browser suites (`test/e2e`, not in `npm test`)

Added:
- `proposal_facts_r12.py` (IA-01, with a recorded negative control);
- `profile_r12.py` (D3, IA-09);
- `documents_r12.py` (a reading and a decision write nothing; one value per Confirm).

Not updated: `profile_legacy.py`, `profile_trust6.py`, `profile_trust7.py`, `profile_parts.py`, `profile_sources.py`, `profile_identity.py` and `profile_conflict.py`. They assert:
- "Confirm all";
- the old fill panel;
- the old sentence confirmation.

## 5. Implementation closure (8 December 2026)

Section 3 is superseded by this section. Full per-test detail: `OUTPUTS/konkursi/remediation-12-implementation-closure/legacy-test-conversion-report.md`.

### 5.1 Conversion layer

`test/r12/legacy-compat.mjs` expresses each removed action through Remediation 12 routes, never around them:

| Removed action | Expressed as |
|---|---|
| `POST .../apply` | The member confirms, one claim per request, every tier E claim of a reading the member decided "same". Tier C claims are listed `ownership_unclear`; rejected claims `other_organisation` / `conflicting_part`. |
| `apply {take}` ("Use anyway") | The member confirms the named tier C claims one at a time. |
| Automatic "matched" decision | Option `decideOnMatch`: on a matching reading without a decision, the member's own "same" decision. A non-matching reading is never decided by the layer. |
| "same" decision that applied values | `POST .../identity`, then apply. |
| Assistant reading released sentences | The member attests each sentence of the passage (and of the site) one request at a time; refused sentences stay out. |
| `POST .../profile/confirm` (bulk) | `POST .../profile/legacy-confirm`, one field per request. |
| Part approval that applied the part | `POST .../parts` (unchanged route), then apply. |
| Automatic-fill fixture values | `legacyFill`: a version written as the removed fill wrote it. |

The identity result of the removed route is computed with the server's own functions on the stored reading.

### 5.2 Status per suite

| Suite | Passing / cases |
|---|---|
| `org-trust` | 29 / 29 |
| `org-confirmation` | 9 / 9 |
| `org-p1` | 17 / 17 |
| `org-blocking` | 14 / 14 |
| `org-n1r1` | 15 / 15 |
| `org-remediation5` | 16 / 16 |
| `org-remediation6` | 12 / 16 |
| `org-remediation7` | 11 / 11 |
| `org-remediation8` | 20 / 22 |
| `org-remediation9` | 20 / 30 |
| `org-remediation10` | 11 / 19 |

The remaining cases still fail in `npm test`, which therefore fails. Fifteen of them exercise the R11 sentence confirmation of an unclear sentence (`_mc`):
- the route returns 410 `use_attest`;
- D13 makes an unclear sentence unattestable.

The other cases are listed with their reasons in the conversion report.

### 5.3 Changed expectations, common to several suites

- A record without a trust key reads as unverified (A-01, review F-11). Hand-built profiles are wrapped in `memberInput()`. Fixture records that stand for a member's value carry `trust`.
- An identity match records no decision (R-D6). Where a test relied on the automatic match, the member decides "same", and the decision is recorded as "same", not "matched".
- A value the member confirms is `member_confirmed` (before: written `unverified` by the fill).
- Assistant reasons. A passage the server refuses at attestation is excluded as `not_attested` / `no_attested_sentences`. The earlier reasons were `not_in_released_part`, `other_organisation`, `passage_too_short` and `no_own_sentences`. An unread document is `not_read`. A decision that no longer applies is `not_confirmed` in the assistant; the sources route still names it `identity_review`.
- A "same" decision records the document's legal name among the organisation's names. Claims read before the decision are then `names_changed`, and the conversion reads the document again where the test continues.

### 5.4 Defects the conversion found and the closure fixed

- Website attestation ignored a reading that states another organisation's identity: an imprint's register entry was attestable. Fixed in `src/org/memberactions.js` `attestable`; test C-F07-06; mutant M-R12-57.
- On the organisation's own website, an unclear line naming another organisation's fact was attestable ("U Caritasu radi 77 volontera"). Fixed as follows:
  - `src/org/extract.js` stores each page's own sentences (`o`);
  - `attestable` accepts only those;
  - a reading without `o` accepts only sentences that name the organisation;
  - test C-F07-07; mutant M-R12-58.

## 6. Comprehensive closure (9 December 2026)

Full per-case detail: `OUTPUTS/konkursi/remediation-12-comprehensive-closure/legacy-traceability-matrix.md` (198 rows).

### 6.1 Conversion layer fixes

- `attestAll` attested in the newest reading of a document, also when it was incomplete; it now uses the server's latest complete reading (`src/org/memberactions.js` `latestReading`).
- `attestAll` lower-cased the document hash, so a document whose hash has capital letters was never attested; it now uses the server's `sourceKey`.

Both fixes made some negative cases non-vacuous; no passing case changed its result.

### 6.2 The 24 cases rewritten

| Suite | Cases | Change |
|---|---|---|
| `org-remediation6` | A5-3, A5-4, A5-7, A5-12 | A5-3 checks the anchors on the attestation of an own sentence (the R11 confirmation of an unclear one is removed); A5-4 decides the newer reading explicitly; A5-7 the assistant's reason is `not_confirmed`; A5-12 crossing sentences now attestable (code fix), the partner's sentence is refused at attestation. |
| `org-remediation8` | A7-4 website, Stale decisions and anchors | Reasons moved to the attestation step; tampered tag strings are caught by the digest check (code fix). |
| `org-remediation9` | D22, D23, E25 to E32 | Each R11 sentence confirmation case is expressed through claim confirmation and sentence attestation (see the file's header comment). |
| `org-remediation10` | A8-2, A8-3, A8-6 (four), A8-9 (two) | A8-2 and A8-3 follow the A10-9 and F-07 rules (twin added for A8-3); A8-6 and A8-9 use attestation and withdrawal. |

### 6.3 Expectation restored

- `org-p1` "mixed provenance": the 8 December conversion expected the two earlier-form lists to become `member_declared` through the migration. That dropped the legacy list rule. The expectation is restored to the R11 intent (`legacy:earlier_form_list`) and the migration is fixed.

### 6.4 Browser suites

The seven pre-R12 suites are converted in place (header comment in each; originals kept in the closure output folder): `profile_identity.py`, `profile_legacy.py`, `profile_trust6.py`, `profile_trust7.py`, `profile_parts.py`, `profile_sources.py`, `profile_conflict.py` (page version header only). `test/e2e/server.mjs` accepts `ORG_AI_PER_USER` for the longer journeys.

The four other pre-R12 browser suites were converted in the same phase:

| Suite | R11 expectation | Remediation 12 rule | Change |
|---|---|---|---|
| `project_generator.py` | "This is correct" turns an assumption into the member's statement | A-05: confirming an assumption is removed (410 `confirm_removed`); F-08: a small edit keeps the generated origin | The step checks that no confirm control is shown, that the API refuses the request and changes nothing, that a small edit keeps the assumption marked, and that a rewrite becomes the member's statement. |
| `project_generator.py` | The attached document's text reaches the model | A-06, D15: project documents are not model input | The step checks that the document is kept on the project and absent from the model request. |
| `erasmus_evaluation.py` | A seeded application draft without the gate stamp is evaluated | X5, D4: a draft made before Remediation 12 is refused (409 `stale_artifact`) | The suite first checks the refusal on the page (no model request), then evaluates a draft seeded with the current stamp (`/__seed-cbhe` `stamp: true`, test server only). |
| `eligibility_display.py`, `horizon_country.py` | Synthetic calls inherit the deadline of a stored call | Not a Remediation 12 rule: the stored call closed on 2026-12-08, after which the page hid every synthetic call | The synthetic calls get a deadline 60 days after the run date. |

All four suites also send the page version header (`x-ec-client`). `project_generator.py` exited 0 when a step failed without an exception; it now exits 1 when any step fails, like the other suites. The originals are kept in the closure output folder (`baseline/e2e-original/`).

## 7. Phase C (11 December 2026)

New suite `test/org-r12-phase-c.test.js` (cases C-PC-A1 to C-PC-J1, registered in `docs/r12/test-inventory.json` and in the `test` script). Changes to existing tests:

| File | Case | Earlier expectation | Phase C rule | Change |
|---|---|---|---|---|
| `test/org-remediation5.test.js`, `test/org-remediation6.test.js` | F7, A5-7, A5-11 API and the other users of the part-2 fixture `P2O`/`P2T` | "udruženje ima 31 volontera", in a paragraph after a sentence with another registration number (28555555), is own once the part is approved | RC4, A10-6: the identity block no longer widens the anchors, so that sentence is not own (asserted in C-PC-J1) | The fixture's fact sentence names the organisation ("Udruženje Zeleni Most ima 31 volontera"), so the approved part still holds an own sentence; every release, revision and approval assertion is unchanged |
| `test/org-remediation9.test.js` | E26 | A member's `same` on another document adds that document's legal name to the names; the attestation becomes void (`names_changed`) | F-02: decisions add no names | Six assertions after the decision were replaced by four. Removed: the decided document's name is one of the names; the attestation is void (`live` false); the claim is `stale` with reason `names_changed`; a claim confirmation answers `stale_claim`; the member attests again (200); the sentence is live again. Added: the decided document's name is not one of the names; the names are the admitted names only; the attestation still counts (`live` true); the claim is `pending`. C-PC-G1 asserts the `names_changed` state and that the old attestation counts for nothing (assistant 409 `no_attested_sentences`), for an admitted name added while the decision holds. No test replaces the removed `stale_claim` confirmation step after a names change or the positive re-attestation steps (Phase C independent audit, section 11.4). The anchor and revision steps of E26 are unchanged. Row corrected on 11 December 2026 (PCF-05) |
| `test/org-r12-closure.test.js` | C-RV14-01 | A synthetic `runContext` object without `names` | `runContext` returns the admitted names; `claimOf` rejects an empty list (`no_admitted_name`) | The synthetic object carries one name, as `runContext` does; the `held_part` assertions are unchanged |
| `test/r12/mutants.json` | M-R12-04, M-R12-46 | `find` text of the former `trustOfRecord` and `trustOf` | Both functions rewritten (APV rule; `trustOf` calls `trustOfRecord`) | Same mutation on the rewritten line; killers unchanged |
| `test/r12/mutants.json` | M-R12-08 | Killer T-CL-13 (state `decision_required`) | `documentDecision` refuses `matched` too: under this mutant claims and attestations are still refused, only the reason code differs | C-PC-B2 added as killer (asserts the reason `matched_not_member`); the mutant is security-equivalent after Phase C |
| `test/r12/mutants.json` | M-TR-21, M-PC-01 to M-PC-07 | none | Phase C | Added (section D of the Phase C report) |
| `test/e2e/profile_parts.py` (browser) | part 2 approved: its own value is a pending claim | "Udruženje ima 77 volontera", right after the sentence with another number and seat, is own | RC4, A10-6 (as for `P2O` above) | The fact sentence names the organisation; every step is unchanged |
| `site/org/version.js` | T-MG-13 | `GATE_POLICY_PAGE` `g12-12-2026-12-08-r12` | GATE_POLICY follows APV 13 and the new TRUST_POLICY | `g12-13-2026-12-11-r12c` |

## 8. PC-01 and PC-02 follow-up (11 December 2026)

New node suite `test/org-r12-pc01-pc02.test.js` (cases PC01-01 to PC01-09 and PC02-01 to PC02-03, registered in
`docs/r12/test-inventory.json` and in the `test` script after `org-r12-phase-c.test.js`). New browser suite
`test/e2e/trust_sources_r12.py`. No existing test, assertion or killer list was changed.

| File | Change |
|---|---|
| `test/e2e/server.mjs` | Two test-only routes: `POST /__site` registers a website the server reads instead of the network (other addresses still go to the network); `POST /__run-apv` sets or removes the APV a stored reading carries |
| `test/r12/mutants.json` | Added M-PC01-01 (the Phase C `_trusted` rules, four edits), M-PC01-02 to M-PC01-04 (single edits), M-PC02-01 (document reading APV check removed), M-PC02-02 (website reading APV check removed) |
| `docs/r12/runbooks.md` | `trust_sources_r12.py` added to the list of browser suites |

## 9. PCF-02 and PCF-03 follow-up (11 December 2026)

New node suite `test/org-r12-pcf.test.js` (cases PCF02-01 to PCF02-04, registered in `docs/r12/test-inventory.json` and
in the `test` script after `org-r12-pc01-pc02.test.js`). New browser suite `test/e2e/sources_error_r12.py`. No existing
test, assertion or killer list was changed; no implementation file was changed.

| File | Change |
|---|---|
| `test/r12/mutants.json` | Added M-PCF-01 (loose website APV comparison), M-PCF-02 (decided website without a reading shown as usable), M-PCF-03 (website decision applied to a newer reading), M-PCF-04 (only older website APV values refused) |
| `docs/r12/runbooks.md` | `sources_error_r12.py` added to the list of browser suites |
| `docs/r12/test-changes.md` | Section 7, row E26: the removed and added assertions listed (PCF-05) |

## 10. PCFA-07 and PCFA-08 follow-up (12 December 2026)

New browser suite `test/e2e/sources_integrity_r12.py`. No existing test, assertion or killer list was changed.

| File | Change |
|---|---|
| `site/org/app.js` | The assistant's sources list: a key the server did not answer shows "status not checked" with a notice and "Check again"; a state that is not an object with a known state shows "status not recognised" with "Read and check"; source states and documents are kept for one organisation; an answer for a page drawn again meanwhile is not kept; the assistant request uses only the current organisation's documents and states |
| `docs/r12/runbooks.md` | `sources_integrity_r12.py` added to the list of browser suites |

## 11. PCFA-09 follow-up (12 December 2026)

New browser suite `test/e2e/sources_lifecycle_r12.py`, new node test file `test/browser-runner.test.js` (BR-01 to BR-13, BR-INV-01 to BR-INV-04), eleven new mutants M-BR-01 to M-BR-11 in `test/r12/mutants.json`. No existing test case, killer list or Phase C, PC-01, PC-02 or PCF assertion was removed or weakened.

| File | Change |
|---|---|
| `site/org/app.js` | The sources list keeps an answer only for the latest draw (a generation number per draw, checked before and after the sources request) while its organisation is on screen. Every assistant request (profile card and site chat) loads the current organisation's own documents and selection and asks the server for their state for that request; a failed, unreadable or unrecognised answer sends no document text; an organisation change before sending stops the request (`org_changed`), and after the answer keeps it for its own organisation only. The ticked sources are kept per organisation. A website whose reading predates the current checks, or whose state is not recognised or not read, offers "Read and check" (`POST /research`, then the Documents page) to a member who may edit; a failed reading shows the error and enables the action again |
| `test/e2e/server.mjs` | `E2E_REQUEST_LOG`: when set, each request's status, method and path is appended to that file (used by the browser runner to count localhost requests by status) |
| `test/e2e/_isolated.py` | New. Runs a suite unchanged with three layers: the browser and Playwright's own request client (`route.fetch`, `page.request`) through the runner's local refusing proxy (launch option `proxy`, localhost bypassed); external URLs and base URLs given to Playwright refused in Python; the Python process limited to loopback sockets and local names. Refuses persistent contexts and remote browsers. `--probe` checks every layer: localhost loads, `accounts.google.com` is refused, the client's requests reach the proxy (403), checked calls and non-local sockets are refused |
| `tools/browser-security.mjs` | New. Runs the suites listed in `test/e2e/security-suites.json` through `_isolated.py`, each with a fresh server; classifies each as PASS, FAIL, INCOMPLETE, CRASH, MISSING, EMPTY or INVENTORY; reports localhost requests by status class and the refused external hosts; exits 0 only when the probe and every suite pass |
| `test/e2e/security-suites.json` | New. The four security suites and, for each, every required step name (taken from the passing runs of 12 December 2026) |
| `test/e2e/requirements.txt` | New. `playwright==1.63.0` |
| `test/e2e/sources_integrity_r12.py` | Writes `{suite, complete, crash, crashes, steps}`; a missing sources request is a failed step, not a `KeyError`; each M case also checks that the question sends no document text; two more answers (empty body, unexpected shape); marker line `# r12-security-suite` |
| `test/e2e/trust_sources_r12.py`, `test/e2e/sources_error_r12.py` | Marker line `# r12-security-suite`; the result is `{suite, complete, crash, crashes, steps}` and an exception keeps the steps recorded so far (reported as a crash). No step or assertion changed |
| `.gitignore` | `browser-security-result/` (the runner's default output folder) |
| `package.json` | `test` also runs `test/browser-runner.test.js`; new scripts `test:browser` and `validate` |
| `.github/workflows/test.yml` | New job `browser-security`: Node 22, Python 3.12, `pip install -r test/e2e/requirements.txt`, `npm run test:browser` |
| `docs/r12/test-inventory.json` | BR-01 to BR-13, BR-INV-01 to BR-INV-04 added |
| `docs/r12/runbooks.md` | R1: command count, and the browser security runner |


## 12. Final release (13 December 2026)

New node test file `test/org-r12-final.test.js` (FIN-F03-01 to FIN-F03-03, FIN-F05-01, FIN-PCF01-01, FIN-PCF01-02, FIN-PC05-01, FIN-F09-01, FIN-PC03-01, FIN-PC03-02), new browser suite `test/e2e/org_routing_r12.py` (36 steps), new cases BR-14, BR-15, BR-INV-05, T-INV-04 and T-INV-05. Two existing test cases changed; each change is listed with its reason. No killer list was shortened and no assertion was removed.

| File | Change |
|---|---|
| `src/org/subject.js`, `src/org/identity.js` | F-03: a registration number is a plain run of 8 or 9 digits, or 3 to 6 digits after a court code, and is not joined to letters by `-` or `/` (`regNum`). An amount, a date, a phone number or a reference such as `KP-12345678` is no longer a competing number |
| `src/org/api.js` | F-05: `POST /members` refuses to change the last owner's role (409 `last_owner`), checked before the write and again in the write's `WHERE` clause. PCF-01: the website path reads APV with `apvOf` |
| `src/org/doctrust.js`, `src/org/memberactions.js` | PCF-01: a stored reading with more than one `_apv` key reads as APV unknown (`needs_reread`), whichever value comes last. F-09: a website page is used only with a valid page seal. PC-03: confirming a legacy claim rechecks its quote; a quote that names another organisation and not this one is refused (409 `not_confirmable`, `evidence_other_organisation`) |
| `src/org/fingerprint.js`, `src/org/extract.js`, `src/org/assistant.js` | F-09: each website page carries a seal (`pageSeal`) over its number, address, sentence list and own-sentence list, keyed by the run's HMAC (the address was added after the final independent audit, FA-05); the assistant and attestation skip a page without a valid seal |
| `site/org/app.js` | PCFA-10 (AUD09-N01, N02, N03, N10, N11): the late answers of the source decision, identity decision, parts approval, website reading, Fill all, Add to profile, organisation load and profile save check that its organisation is still the one on screen and in the address before it changes the page or sends anything. N09: the "not checked" texts say that a question checks the state again. PC-03: a legacy claim shows its quote, and the refusal for another organisation's quote has its own text. PCF-06: a reading whose claims are all stale for its age says so above the list |
| `test/e2e/org_routing_r12.py` | New. Scenarios RT-DEC, RT-IDDEC, RT-WEB, RT-WEBDOC, RT-DOCB, RT-ALL, RT-APPLY, RT-NAV and UX-STALE. RT-DOCB was added after the browser mutant BM-F10-DOCS (the Documents page guard removed) survived the other scenarios |
| `test/e2e/sources_integrity_r12.py`, `test/e2e/sources_lifecycle_r12.py` | The expected "not checked" texts follow N09. No other change |
| `test/e2e/server.mjs` | Outbound `fetch` from the test server is refused for every host except localhost and logged to `E2E_OUTBOUND_LOG`; route `/__outbound-probe` |
| `test/e2e/_isolated.py` | AUD09-N04: Chrome arguments are an allow-list; proxy and default-argument overrides are refused; redirects are not followed by Playwright's request client; Python sockets, DNS and child processes are limited at the C-level socket class and at `subprocess`/`os`; the probe covers each of these |
| `tools/browser-security.mjs`, `tools/netns-lo.py` | AUD09-N04, N05, N07: suites run in a network namespace with loopback only (`E2E_NETNS=required` in CI); a probe runs before each suite; each suite has a fresh folder and a result older than its start is not read; a step not in the inventory makes the suite INVENTORY; a suite with no localhost request fails |
| `.github/workflows/test.yml` | AUD09-N12: the browser job runs with `E2E_NETNS: required` and uploads its result folder (pinned `actions/upload-artifact`) |
| `test/browser-runner.test.js` | BR-10 changed: its passing case no longer adds a step outside the inventory, because such a step now fails the suite (BR-14). BR-INV-03 and BR-INV-04 check the new workflow and isolation lines. New BR-14, BR-15, BR-INV-05 (inventory digest and required counts pinned) |
| `test/org-r12-inventory.test.js` | T-INV-04: every test file of the inventory is run by `npm test`. T-INV-05: runbook R1 names the number of commands of the `test` script |
| `test/org-remediation10.test.js` A8-3 | Changed. The competing document relied on `500.000` being read as a registration number, which F-03 removes. The document now states the other organisation's registration number in its own sentence (S0), so the case still tests a competing organisation's text; the twin T1 is unchanged |
| `test/org-r12-closure.test.js` C-F07-06 | Changed. The case widens a stored page's own-sentence list on purpose; since F-09 the page also needs a valid seal, so the widened page is sealed again with the run's key. Without the reseal the page is skipped for the seal, not for the offsets the case tests |
| `test/r12/mutants.json` | M-BR-09 to M-BR-11 redefined, M-BR-12 to M-BR-25 new; M-PC04, M-FIN-*; M-PCF-03 description corrected (PCFA-05) |
| `docs/r12/test-inventory.json` | New cases added; PCF02-02 title completed (PCFA-04) |
| `docs/r12/runbooks.md` | R1: 50 commands (PCFA-06), checked by T-INV-05 |

## 13. After the final independent audit (13 December 2026)

The final independent audit (`OUTPUTS/konkursi/r12-final-release/independent-audit/final-independent-audit.md`, verdict C) found FA-01 (MEDIUM) and FA-02 to FA-10 (LOW and INFO). Changes made for them; no existing assertion was removed or weakened. Section 12 was corrected in three places that the audit found inaccurate (FA-09): the seal does not cover "offsets" (`o` is the own-sentence list), and not every late answer was checked before FA-01.

| File | Change |
|---|---|
| `site/org/app.js` | FA-01: the router draws a section, and binds its handlers to `ST.org`, only while its organisation and section are still the open ones (`render`, after the section's own requests). A first version compared the whole address and stopped the Matching page with a preset (`matching/all`), which drops its argument from the address while it loads; `eligibility_display` and `horizon_country` failed on it (`OUTPUTS/konkursi/r12-final-release/logs/browser-other-integration3/`) and the check now compares organisation and section. FA-06: deleting a report goes back to the list only while that report is still open |
| `src/org/subject.js` | FA-02: `regNum` also counts a number right after a registry or tax label (MB, PIB, OIB, JIB, EMBS, KRS, KBO, SIREN, SIRET, KvK, IVA, VAT, "matični broj", "registration number", ...), 4 to 14 digits, separators allowed (narrowed in section 14). Without a label the rule is unchanged |
| `src/org/doctrust.js`, `src/org/memberactions.js`, `src/org/api.js` | FA-04: every reader of a stored reading counts `_apv` keys as SQLite's `json_each` reads them (`apvn`), so an escaped second key is a repeated key everywhere |
| `src/org/fingerprint.js` | FA-05: the page seal also covers the page address `u` |
| `test/org-r12-final.test.js` | New FIN-PCF01-03, FIN-F09-02, FIN-F09-03, FIN-PC03-03; FIN-F03-01 to 03 hold more cases (labelled identifiers of other countries, two OIB fields, 7 and 10 plain digits, numbers joined to codes) |
| `test/e2e/org_routing_r12.py` | New scenarios RT-SECT-settings, RT-SECT-documents (FA-01), RT-SAVE, RT-APPLYW, RT-PART (FA-03); 48 steps |
| `test/e2e/server.mjs` | `POST /__script {"reset": true}` empties the queue of scripted answers (RT-PART starts without answers left by RT-ALL) |
| `test/browser-runner.test.js` | FA-07: BR-INV-03 also requires `pull_request` without a filter and exactly the seven expected steps of the browser job; the inventory pin follows the new required list |
| `test/r12/mutants.json` | New M-FIN-PCF01c, M-FIN-F09d, M-FIN-F09e, M-FIN-F03e to g, M-FIN-PC03c, M-BR-26, M-BR-27; M-FIN-PCF01b find text follows the changed line |
| `docs/r12/test-inventory.json` | New cases registered |

## 14. After the independent re-audit (13 December 2026)

The re-audit (`OUTPUTS/konkursi/r12-final-release/independent-reaudit/final-independent-reaudit.md`, verdict B) found RA-01 and RA-02 (LOW) and RA-03 to RA-07 (INFO). Changes made; no existing assertion was removed or weakened.

| File | Change |
|---|---|
| `site/org/app.js` | RA-01: the Documents, Reports and Ideas sections store their lists in `ST` (`runs`, `reportList`, `ideas`, `ideaPick`) only while their organisation is still open (`stillOpen`) |
| `src/org/subject.js` | RA-02: a labelled identifier needs 7 to 14 digits (not a year or a small amount); a label of five letters or fewer counts only with two or more capitals ("MB", "VAT", "KvK"; not the first name "Iva"). FA-02 residual: labels TVA, NIF, BTW, CVR, "OIB broj", "PIB broj", "Company No." added |
| `test/org-r12-final.test.js` | FIN-F03-01 and 02 hold the re-audit's cases (MB 2024, VAT 100.000, "Iva 064 123 456"; KvK, "matični broj:", "registration number", TVA, "OIB broj") |
| `test/e2e/org_routing_r12.py` | New scenario RT-STATE (RA-01); 50 steps |
| `test/browser-runner.test.js` | RA-05: BR-INV-03 also refuses `env`, `defaults`, `container` and `services` on the browser job, workflow-level `env` and `defaults`, and a `with:` on the checkout step |
| `test/r12/mutants.json` | New M-FIN-F03h, M-FIN-F03i, M-FIN-F03j, M-BR-28, M-BR-29; M-FIN-F03e follows the changed line |
