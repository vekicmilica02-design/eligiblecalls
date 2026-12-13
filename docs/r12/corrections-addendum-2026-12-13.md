# Remediation 12: corrections to earlier reports (13 December 2026)

This addendum corrects statements in earlier Remediation 12 reports. The earlier reports, logs and manifests are not changed; each correction names the report it applies to, the statement, and the corrected statement with its evidence.

## 1. AUD09-N08: external requests during the PCFA-09 verification

Report: `OUTPUTS/konkursi/r12-pcfa-09-remediation/report/pcfa-09-implementation-report.md`, section 7, item "External contact during verification (disclosure)".

Statement: "Both returned 200 through the workspace's outbound proxy: two plain GET requests".

Correction: the diagnostic script `logs/isolation-diagnostic/rf.py` was run twice (`logs/isolation-diagnostic/README.txt`, runs 1 and 2). Each run made two requests that reached external hosts through the workspace's outbound proxy: `route.fetch()` for `https://fonts.googleapis.com/css2?family=Inter` (status 200) and `page.request.get("https://accounts.google.com/")` (status 200). That is at least four external GET requests, plus any redirect that `page.request.get` followed, which was not recorded. Each run also logged Chrome background connection attempts to `accounts.google.com:443` and `fonts.googleapis.com:443` at the local refusing proxy. No cookies, credentials or application data were sent. The rest of the disclosure stands.

Since PCFA-10 the browser suites run in a network namespace with loopback only; the runner's probe checks this before every suite (`tools/browser-security.mjs`, `test/e2e/_isolated.py --probe`).

## 2. F-10: implementation closure report of 9 December 2026

Report: `docs/r12/remediation12-implementation-closure-final-2026-12-09.md`. Each item was found by the independent audit of 9 December 2026 (finding F-10).

| Statement in the report | Correction |
|---|---|
| The evidence folder is at the path the brief names | The evidence folder is `/home/claude/OUTPUTS/konkursi/remediation-12-comprehensive-closure/`. |
| 17 legacy cases called the R11 sentence route | 18 did. The 18th, `org-remediation5` F3, was converted on 8 December 2026 and now asserts 410 `use_attest` and 409 `not_attestable`. |
| The 17 survivors of the reviewer's runner are exactly the mutants whose only killers are in the two closure files, plus RV-19 | RV-04, RV-05, RV-12 and RV-14 are also killed by legacy suites that the reviewer's runner does not run. |
| 21 of 22 reviewer mutants killed | Correct with every suite run. 12 of the 21 (RV-01, 02, 03, 06, 08, 09, 10, 11, 15, 17, 18, 22) were killed only by `org-r12-closure.test.js`, written by the implementer after the review. The Phase C audit of 11 December 2026 recounts this as 11 closure-only kills, because `C-PC-F3` also kills RV-17. |
| Every REPLACED case names the Remediation 12 rule in a comment | 57 of 58 do. `org-remediation9#28` (E32) has no such comment. |
| The 2100-request differential shows RV-19 equivalent | About 16 of the 2100 requests reach the claim route, all with the current header; the experiment cannot show a difference by construction. RV-19 is equivalent by the code path argument (audit of 9 December, section F.1). |
| "Seven-character amount" in the registration-number note | The rule counted six digits. The rule was replaced in the final release (F-03, `regNum` in `src/org/subject.js`). |
| Attribution and source authority "Held" | Not held at that time (F-01, F-02). Both were closed by Phase C and independently verified on 11 December 2026. |

## 3. PC-06 and PCF-05: Phase C report and follow-up documentation

PC-06 (Phase C report inaccuracies) was corrected by `pc06-documentation.patch` and independently verified (PC-01/PC-02 follow-up audit, section 11). Its residuals were filed as PCF-05:

| Residual | State |
|---|---|
| `docs/r12/test-changes.md` section 7, row E26, did not list the removed positive steps | Corrected in the PCF follow-up and independently verified (PCF follow-up audit, PCF-05 E26 row: CLOSED). |
| The correction note cites the audit by its Project document path; byte equality between the Project document and the local file was not checked | The local file, with its sha256 in the PC-01/PC-02 evidence, is the reference copy. The Project document was read on 13 December 2026 and holds the same report (same sections, findings and verdict); byte equality is still not checked, because the Project copy is not available as a file. |
| The follow-up report records 105 status lines; the tree had 106 | The figure described the tree before the follow-up report was added. Each later report records its own count; the count for the release is in `OUTPUTS/konkursi/r12-final-release/report/final-remediation-report.md`. |

## 4. PCFA-02 to PCFA-06: PCF follow-up documentation and test notes

| Finding | Correction or state |
|---|---|
| PCFA-02: `sources_error_r12.py` does not assert the Serbian text; Serbian runs 2 of 5 error modes | Unchanged in that suite. The Serbian wording of a failed check and of an unrecognised state is asserted in `sources_integrity_r12.py` (scenario W, `TXT_SR`). |
| PCFA-03: the 7 APV 12 failure steps also pass with no failure | Unchanged. These steps check that no trust is shown; the kill power is in the APV 13 steps, which fail under the error-path mutants (BM-PCF-02, BM-PCF-03). |
| PCFA-04: inventory title of PCF02-02 was cut | Corrected in `docs/r12/test-inventory.json`. |
| PCFA-05: M-PCF-03's description said the older decision is applied to the newer reading | Corrected in `test/r12/mutants.json`: with the check removed, the page shows `needs_reread` (identity.js refuses the reading); it fails closed. |
| PCFA-06: runbook R1 stated an old command count | Corrected (50 commands); T-INV-05 now fails when the count and the `test` script differ. |
