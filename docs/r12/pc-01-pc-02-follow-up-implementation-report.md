# Remediation 12: PC-01 and PC-02 follow-up implementation report (11 December 2026)

**Verdict: PC-01 AND PC-02 IMPLEMENTATION COMPLETE - READY FOR INDEPENDENT REVIEW**

The verdict covers the implementation and its local evidence only. PC-01 and PC-02 are not independently closed.
Remediation 12 is not ready for deployment: PC-03, PC-04, PC-05, F-03 to F-10, the D1 lab and D10 remain open. Nothing
here authorises a commit, merge, deployment, D1 operation or migration. The same session implemented and tested the
change; no independent review of it has taken place.

Tree: `/home/claude/work/r12/eligiblecalls` (isolated copy). Evidence: `OUTPUTS/konkursi/r12-pc01-pc02/` (below `EV/`),
every file listed with its sha256 in `EV/evidence-manifest.sha256`. Review package: `EV/review-package/`.

## 1. Executive summary

- **PC-01.** A `_trusted` key in a stored profile row was read as trust by `site/org/schema.js` (`statusOf`, `trustOf`,
  `trustedProfile`). Two changes: a single predicate `markedTrusted` that accepts only the in-memory, non-enumerable
  marker; and `src/org/trust.js` `readProfile` drops a stored key where every stored profile is read. With the key,
  the profile now behaves exactly like the same profile without it: the audit's score comparison gives `insufficient` 51
  in both cases (it was `eligible` 66 with the key).
- **PC-02.** `GET /orgs/:id/sources` reported a reading made under APV 12 as `usable`, and the page showed a website
  decided under APV 12 as "confirmed". `src/org/doctrust.js` now applies the same APV rule as the claims and the
  attestation: a reading with an APV other than the number 13, or without one, is `needs_reread`. The website gets a
  state from the server; the page shows "confirmed" only when that state is `usable`.
- **PC-06.** The Phase C report was corrected in place, with a correction note. The audit report is unchanged.
- **Tests.** New node suite `test/org-r12-pc01-pc02.test.js` (12 cases, 21 test executions); new browser suite
  `test/e2e/trust_sources_r12.py` (20 steps). Pipeline 47 of 47 commands exit 0 (973 passed, 0 failed, 0 skipped);
  `npm test` exit 0; browser 15 of 15 suites, 295 steps, 0 failures.
- **Mutation.** Six new mutants (four PC-01, two PC-02) killed behaviourally by the new suite, with `T-INV-03`
  excluded; no older suite kills any of them. Five browser mutants, including the page change that restores the stale
  "confirmed" display, killed by the browser suite. Phase C results unchanged.
- **Phase C protections.** The four Phase C exploit scenarios and the audit's scenarios A to H give the same results as
  in the Phase C audit, except the two outcomes this change targets (section 10).

## 2. Baseline and integrity checks

Taken before any change (`EV/baseline/`):

| Check | Result |
|---|---|
| HEAD, branch, stashes | `357bc8c94656f022c358fe145b54e5f3c18399e6`, detached, 0 stashes (`state.txt`) |
| Working tree status | 103 lines (`status.txt`) |
| Implementation file hashes | 1927 files, identical to the Phase C end record `r12-phase-c/integrity-end/impl-hashes-end.txt` (`diff-vs-phase-c-end.txt` empty) |
| Phase C patch | sha256 `625e4bce…` (`artifacts.sha256`) |
| Phase C evidence manifest | sha256 `d01fc149…`; `sha256sum -c` passes for every entry |
| Phase C report (as delivered) | sha256 `20159b82…`; copy kept in `baseline/phase-c-report-original/` |
| Phase C audit report | sha256 `8fcb0111…` |
| Original repository `/home/claude/ec` | ORIGINAL REPOSITORY UNCHANGED (`baseline/original/`) |
| Phase C tree for the patches | `baseline/phase-c-tree.tar.gz` (tree without `.git` and `node_modules`) |

At the end (`EV/integrity-end/`):

| Check | Result |
|---|---|
| Original repository | 1885 file hashes, 2441 common git directory hashes, 8 worktree git directory hashes identical; ORIGINAL REPOSITORY UNCHANGED (`original-check.txt`) |
| Isolated HEAD, branch, stashes, commits | unchanged (`isolated-state.txt`) |
| Isolated `.git` | no file newer than the baseline record (`git-unchanged.txt`) |
| Working tree status | 105 lines: the baseline's 103 plus the two new test files (`status-diff-vs-baseline.txt`); no migration file changed |
| Phase C patch and manifest | patch sha256 unchanged; manifest check exit 0 (`phase-c-manifest-check.txt`) |
| Audit report | sha256 unchanged (`8fcb0111…`) |

Git was used only with `GIT_OPTIONAL_LOCKS=0` and read-only commands. No commit, push, merge, migration or deployment.
No production or preview database, Cloudflare or remote API was accessed.

## 3. PC-01 root cause

`site/org/schema.js` had a second trust shortcut beside the `_meta` records: `statusOf` returned `user_confirmed` and
`trustOf` `member_declared` for every filled field when `p._trusted === true`, and `trustedProfile` returned the whole
object when `p._trusted` was truthy. The shortcut was meant for in-memory objects marked by `memberInput`,
`trustedProfile`, `projectMatchInput` and `gateProfile`, which define the key as non-enumerable. The check did not
distinguish that marker from an enumerable key that `JSON.parse` creates from a stored row.

The page receives the stored profile from the API and calls these functions, so a stored key reached `trustedFieldIds`,
`untrustedFields`, `legacyReviewFields`, `checkState`, `projectMatchInput`, `rules.js` `assess`, `templates.js`
`suggestFacts`, the identity box, the legacy form locks and the warnings, and `src/org/official.js` (metadata). The
server's `readProfile` passed the key through, so the API sent it to the page and every write (`writeVersion`, the only
writer) stored it again. The identity basis (`identityAdmitted`) and `gateProfile` were not affected. No code writes the
key; a row written outside the application could carry it (audit section 8.3).

## 4. PC-01 implementation details

Two layers, both central:

1. **One predicate, client and server.** `markedTrusted(p)` in `site/org/schema.js` is true only for an own,
   non-enumerable `_trusted` property whose value is `true`. `statusOf`, `trustOf` and `trustedProfile` use it in place
   of their own checks; `memberInput` uses it too. `src/org/identity.js` `markedInput` already applied the same rule and
   is unchanged (Phase C code).
2. **Normalisation where profiles are read.** `src/org/trust.js` `readProfile` deletes an own `_trusted` key after
   parsing. Every stored profile is read through it: the API's current profile and stored versions, profile saves,
   claim and legacy confirmations, attribution (`extract.js`) and the status migration (`migrate.js`). The key is
   therefore never sent to the page and the next write stores the profile without it.

No profile value is deleted: only the `_trusted` key, which is not a profile field. Legitimate trust is unchanged:
records in `_meta` and the in-memory markers work as before. No page code was changed for PC-01; the page calls the
fixed predicate.

## 5. PC-01 regression and mutation results

`test/org-r12-pc01-pc02.test.js`, cases PC01-01 to PC01-09 (brief letters in each title):

| Brief | Case | Checks |
|---|---|---|
| A | PC01-01 | profile without the key: only the admitted name and country trusted; no staff figure pre-filled; not eligible |
| B to D, plus 1 and an array | PC01-02 (5 variants) | parsed profile with the key set to `true`, `"true"`, an object, `1`, `[true]`: `statusOf`, `trustOf`, `trustedProfile`, `untrustedFields`, `trustedFieldIds`, `legacyReviewFields`, `projectMatchInput`, `assess`, `suggestFacts`, identity, names digest, anchors and `gateProfile` equal the profile without it |
| E, F | PC01-02, PC01-03 | legacy values and APV 12 values from another organisation's statute stay `unverified` / `legacy_unverified`; score comparison: 51 `insufficient` with and without the key (the earlier rule is kept in the test as the reference) |
| G | PC01-04, PC01-05 | a stored row with each key variant: GET sends no key; a save stores no key, removes no value, keeps trust; a legacy value stays locked (`legacy_field_locked`); a legacy confirmation stores no key and admits only the confirmed value |
| H | PC01-06 | current profile, stored version endpoint and save response carry no key |
| I | PC01-07 | facts pre-fill with each key variant: no staff figure, no partner or website text |
| J | PC01-08 | admitted values (`member_declared`) still trusted, pre-filled ("120") and counted for matching; `memberInput`, `trustedProfile`, `projectMatchInput` and `gateProfile` markers work; the marker is not serialised |
| request paths | PC01-09 | create, save with the key inside and outside the profile, forged `_meta`: no key stored or returned |

Score comparison with the audit's profile and call (`EV/tools/score-compare.mjs`, `EV/logs/score-compare.log`):

| Tree | Without the key | With a stored `_trusted: true` |
|---|---|---|
| Final tree with M-PC01-01 applied (the Phase C rules) | `insufficient` 51 | `eligible` 66 |
| Final tree | `insufficient` 51 | `insufficient` 51 |

The auditor's own control test (`pc-trusted.mjs`) on a copy of the final tree: every pure-function outcome with the key
equals the outcome without it; the API does not send the key; it is not kept after a save or a legacy confirmation
(`EV/logs/exploits/pc-trusted.log`, `pc-trusted-summary.txt`).

Mutants (section 13): M-PC01-01 restores the vulnerable interpretation in all four places (`statusOf`, `trustOf`,
`trustedProfile`, `readProfile`) and is killed by PC01-02; M-PC01-02 to M-PC01-04 restore one place each and are killed.
Under M-PC01-01 the browser suite shows the audit's facts pre-fill ("Staff: 120", "Volunteers: 40", the legacy
expertise text) and a different profile page.

## 6. PC-02 root cause

Phase C added the APV rule to the claims, the attestation and the assistant, but not to the state list the page reads.
`documentStates` (`src/org/doctrust.js`) evaluated a document reading through `evaluateRun`, which checked the decision,
the run, the latest reading and the identity, but not `_apv`; `RUN_LITE` did not even load `_apv`. A reading made under
APV 12 therefore returned `usable`, decision `same`. For the website the page did not ask the server at all: `stHTML`
derived "confirmed" from the stored `_sources` decision (`stOf`). Display only: every use was refused by the server.

## 7. PC-02 implementation details

- `RUN_LITE` loads `_apv`.
- `evaluateRun` returns `needs_reread` when `run.fields._apv !== APV` (13). A missing value, a string, `null`, another
  number or an object all fail closed. `evaluateRun` serves both `documentStates` and `documentEvidence`; the claims and
  the attestation keep their own reason codes (`stale_reading`), asserted in PC02-02.
- `documentStates` answers one `web:` key (host pattern `^web:[a-z0-9.-]{1,190}$`; other keys are ignored) through the
  new `websiteState`: `not_read` without a reading; `undecided` without a decision or when the decision is bound to an
  older reading; `needs_review` for a stored `matched` decision; `needs_reread` for a reading under another APV or none;
  otherwise the `documentDecision` result (`usable`, `identity_review`, `needs_review`, `needs_reread`).
- Page (`site/org/app.js`): the sources request asks for the website key as well; `stHTML` shows "confirmed" only when
  the server state is `usable`. Otherwise it shows the server's state with the existing texts (`docMsg`; "read before the
  current checks: read it again to use it" for `needs_reread`) and no "It is ours" buttons. Documents already used the
  server states: `needs_reread` shows "Read and check" and no "Choose sentences". No new strings, no layout change.

The server's stale-version rejection is unchanged.

## 8. PC-02 regression results

Node, `test/org-r12-pc01-pc02.test.js`:

| Brief | Case | Checks |
|---|---|---|
| A, F | PC02-01 | a reading under APV 13 decided by the member: `usable`, `same` |
| B | PC02-02 (APV 12) | `needs_reread`, no decision; claim `stale`; attestation 409 `stale_reading`; assistant 409 with no model request; another current reading of the same organisation stays `usable` |
| C | PC02-02 (missing) | same |
| D | PC02-02 (`"13"`, `null`, 14, an object) | same |
| E | every PC02-02 variant | the state the API returns agrees with the backend's refusal |
| website | PC02-03 | `not_read`, `undecided`, `usable` after the member's decision, `needs_reread` for APV 12 and for none, `needs_review` for a stored `matched`; malformed keys ignored, one website key answered |

Browser, `test/e2e/trust_sources_r12.py` (status and actions on the real page, English, Serbian, 390 px):

| Step | Result |
|---|---|
| Current reading | "read and confirmed as yours by a member", "Choose the sentences…" present, "Read and check" absent |
| Website decided under APV 13 | "confirmed as yours by a member" |
| Reading at APV 12, none, `"13"`, 14 | "read before the current checks: read it again to use it", "Read and check" present, no sentence choice |
| Same reading back at APV 13 | usable again |
| Website at APV 12, none | not confirmed, `needs_reread` text, no "It is ours" buttons |
| Backend for the reading shown as stale | attestation 409 `stale_reading` |
| Serbian | "pročitano pre sadašnjih provera…", "Pročitaj i proveri", no sentence choice |
| 390 px | no horizontal overflow |

## 9. PC-06 documentation corrections

`docs/r12/phase-c-implementation-report.md` was corrected in place; a "Correction note (PC-06)" at its end lists the
original statement, the corrected statement and the independent evidence for each item. The audit report was not
modified. No test result was changed.

| Phase C report section | Correction |
|---|---|
| Header, 5 | the patch and manifest are under `OUTPUTS/konkursi/r12-phase-c/`, not at the brief's paths (`docs/r12/phase-c.patch`, `evidence-manifest.sha256`) |
| 13, 15 | `GET /sources` still reported APV 12 readings as `usable` and websites decided under APV 12 as "confirmed" (PC-02) |
| 16 | no protection assertion removed or weakened; E26's positive steps (`stale_claim`, re-attestation after a names change) were removed and not replaced |
| 17 | the author's M-TR-21 `namesDigest` expression is not literally the pre-Phase-C expression; the audit found it equivalent for the test |
| 20 | reviewer's runner as delivered: 5 of 22 RV mutants (RV-07, 13, 16, 20, 21); the earlier 7 included ISO-06 and ISO-15. The repository runner's 21 of 22 is separate; 11 of those 21 come only from closure suites written after the review. RV-19 equivalent. `T-INV-03` excluded. The reviewer's runner does not run the closure or Phase C suites |
| 21, risk 4 | the key is read by `statusOf`, `trustOf` and `trustedProfile`; the API sent it to the page; it drove the identity box, facts pre-fill, warnings and form locks; every write kept it |

Original report: `EV/baseline/phase-c-report-original/phase-c-implementation-report.md` (sha256 `20159b82…`).
Corrected: sha256 in `EV/integrity-end/changed-files.sha256`. Patch: `EV/patches/pc06-documentation.patch`.

## 10. Phase C regression verification

| Check | Result | Evidence |
|---|---|---|
| Phase C suite `org-r12-phase-c.test.js` (25 cases) | pass | `EV/logs/pipeline-final/30.log` |
| Auditor's `adv-attribution.mjs` (the four Phase C exploit scenarios) on a copy of the final tree | output identical to the audit's Phase C run after normalising ids and hashes | `EV/logs/exploits/adv-attribution.log`, `adv-attribution.diff-vs-audit.txt` (0 lines) |
| Auditor's `pc-adv.mjs` (scenarios A to H) | identical except scenario H (stored `_trusted`): the API no longer sends the key; `statusOf`, `trustOf`, `trustedProfile`, `trustedFieldIds`, `untrusted` now equal the profile without it. Identity, anchors and every claim, attestation and gate outcome unchanged | `pc-adv.log`, `field-differences-vs-audit.txt` |
| Auditor's `pc-upgrade.mjs` (APV 12 records served by the Phase C code) | identical except `sourceState`: `needs_reread` (audit: `usable`, `same`) | `pc-upgrade.log`, `field-differences-vs-audit.txt` |
| Phase C mutants M-TR-21, M-PC-01 to M-PC-07 | killed (part of OWN, 79 of 79) | `EV/logs/mutation/OWN.*` |

F-01 and F-02 remain closed in every scenario run; version 12 invalidation remains effective (claims, attestation,
confirmation, assistant, gate, and now the sources list). No bypass was reproduced.

## 11. Full test pipeline results

| Run | Command | Result | Evidence |
|---|---|---|---|
| Each command of the `test` script on its own | `remediation-12-comprehensive-closure/tools/pipeline.sh EV/logs/pipeline-final` | 47 of 47 exit 0; 973 passed, 0 failed, 0 skipped (Phase C: 46 commands, 952) | `summary.tsv`, `counts.txt`, `exit.txt` |
| Fail-fast chain | `npm test` | exit 0 | `npm-test.log`, `npm-test-exit.txt` |
| New suite | `node test/org-r12-pc01-pc02.test.js` | 21 passed (command 31) | `31.log` |
| First run after the code change, before the new suite | `pipeline.sh` | 46 of 46 exit 0 (no existing test covered the changed behaviour) | `EV/logs/pipeline-first/` |
| Fail-closed (copies under `/tmp`) | `EV/tools/fail-closed-pc.sh` | new suite missing: `npm test` 1, `pipeline.sh` 1; emptied: the file alone exits 0, `npm test` 1 and `pipeline.sh` 1 (`T-INV-01`); M-PC01-01 applied: `npm test` 1 (PC01-02); M-PC02-01 applied: `npm test` 1 (PC02-02) | `EV/logs/fail-closed/results.tsv` |

The word "skipped" appears in two test titles (`C-F12-04`, a Groq chain test); no test was skipped. No existing test
was removed, skipped or weakened: no existing test file, assertion or killer list was edited
(`EV/patches/pc01-pc02-implementation.patch` touches only the new suites, the test server's new routes, the inventory,
the `test` script and `mutants.json` additions).

## 12. Browser results

`EV/tools/browser.sh EV/logs/browser-final` (the closure runner with `trust_sources_r12` added): 15 of 15 suites exit 0,
295 steps, 0 failures (Phase C: 14 suites, 275 steps). Chrome via Playwright against the local test server, scripted
model, synthetic data. Screenshots of the new suite: `EV/logs/browser-final/trust_sources_r12/`.

## 13. Mutation results

Every mutant ran on a disposable copy (`tools/r12-mutants.mjs` copies the tree to `/tmp`; the browser mutants use
`/tmp/pcf-bm-*`). `T-INV-03` is excluded from every kill count. Result sets are reported separately.

| Set | Runner | Result | Exit | Evidence |
|---|---|---|---|---|
| New mutants M-PC01-01 to 04, M-PC02-01, 02 | repository runner, killer files, baseline | 6 of 6 killed | 0 | `EV/logs/mutation/NEW.*` |
| Same | repository runner, every node suite, recount without `T-INV-03` | 6 of 6 behavioural kills; each killed only by `org-r12-pc01-pc02.test.js` | 0 | `NEW-A.*`, `behavioural.txt` |
| Implementation-owned (79: M-R12-01 to 66 without 38, M-TR-21, M-PC-01 to 07, the six new) | repository runner, killer files, baseline | 79 of 79 | 0 | `OWN.*` |
| Reviewer mutants RV-01 to RV-22 | repository runner, killer files | 21 killed, RV-19 survived | 1 | `IND-K.*` |
| Same | repository runner, every node suite, recount without `T-INV-03` | 21 of 22; RV-19 survives (equivalent) | 1 | `IND-A.*`, `behavioural.txt` |
| Replacements RV-01-P, RV-19-P, RV-19-V | repository runner, every node suite | 3 of 3 | 0 | `REP.*` |
| Reviewer's runner as delivered (fixed six suites) | `rev-mutants.mjs`, sha256 `bb0a0c33…` | RV 5 of 22 (RV-07, 13, 16, 20, 21), 17 survived; ISO-06 and ISO-15 killed | 0 | `REV.*` |
| Browser mutants (page and server) | `EV/tools/browser-mutants.mjs`, `trust_sources_r12.py` per mutant | 5 of 5 killed | 0 | `EV/logs/browser-mutants/` |

Browser mutants:

| Id | Edit | Failing steps |
|---|---|---|
| BM-PC02-01 | page: website "confirmed" from the stored decision alone (the Phase C display) | website at APV 12 and without APV shown as confirmed |
| BM-PC02-02 | server: M-PC02-01 | document at APV 12, none, `"13"`, 14 shown as confirmed with sentence choice; Serbian |
| BM-PC02-03 | server: M-PC02-02 | website at APV 12 and without APV |
| BM-PC01-01 | M-PC01-01 (the Phase C `_trusted` rules) | API sends the key; profile page differs; facts form "Staff: 120 / Volunteers: 40 / CANARY-LEGACY…"; the page sends them |
| BM-PC01-02 | M-PC01-02 (`readProfile` keeps the key) | API sends the key; the page itself stays correct because `markedTrusted` ignores it |

The two required mutants: the vulnerable `_trusted` interpretation (M-PC01-01) and the stale-reading `usable` display
(M-PC02-01 for the state the page shows; BM-PC02-01 for the page's own website rule) are killed by the new tests.
Repository runner sha256 `dad08292…`; `mutants.json` sha256 `19c78985…` (79 entries) (`EV/logs/mutation/runners.txt`).

## 14. Exact changed-file inventory

Relative to the Phase C tree (`EV/baseline/phase-c-tree.tar.gz`), 11 modified and 3 added files, 0 removed
(`EV/inventory.tsv`):

| Scope | File | Status | Lines |
|---|---|---|---|
| PC-01 | `site/org/schema.js` | modified | +13 / -4 |
| PC-01 | `src/org/trust.js` | modified | +4 / -0 |
| PC-02 | `src/org/doctrust.js` | modified | +27 / -1 |
| PC-02 | `site/org/app.js` | modified | +6 / -2 |
| Tests | `test/org-r12-pc01-pc02.test.js` | added | +294 |
| Tests | `test/e2e/trust_sources_r12.py` | added | +144 |
| Tests | `test/e2e/server.mjs` | modified (two test-only routes) | +24 / -1 |
| Tests | `test/r12/mutants.json` | modified (six mutants added) | +80 / -0 |
| Tests | `docs/r12/test-inventory.json` | modified (12 ids added) | +60 / -0 |
| Tests | `package.json` | modified (`test` script) | +1 / -1 |
| Docs (implementation) | `docs/r12/test-changes.md` | modified (section 8 added) | +13 / -0 |
| Docs (implementation) | `docs/r12/runbooks.md` | modified (browser suite list) | +1 / -1 |
| PC-06 | `docs/r12/phase-c-implementation-report.md` | modified | `pc06-documentation.patch` |
| Report | `docs/r12/pc-01-pc-02-follow-up-implementation-report.md` | added (this report, in neither patch) | |

No migration, `src/org/identity.js`, `src/org/modelgate.js`, policy or version file changed. `CLIENT_VERSION`,
`APV`, `TRUST_POLICY` and `GATE_POLICY` are unchanged.

## 15. Separate patch and evidence locations

| Item | Location |
|---|---|
| Original Phase C patch, unchanged | `OUTPUTS/konkursi/r12-phase-c/integrity-end/phase-c.patch` (sha256 `625e4bce…`, verified at the end) |
| PC-01/PC-02 implementation patch | `EV/patches/pc01-pc02-implementation.patch` (12 files; applies to the Phase C tree with `patch -p1`) |
| PC-06 documentation patch | `EV/patches/pc06-documentation.patch` (1 file; applies after the implementation patch) |
| Patch verification | `EV/integrity-end/patch-verification.txt`: Phase C tree + implementation patch = implementation snapshot; + documentation patch = final tree (`diff -r` empty, no `.rej` or `.orig`) |
| Implementation snapshot | `EV/snapshots/impl-end-tree.tar.gz` |
| Evidence manifest | `EV/evidence-manifest.sha256` (every file of `EV/` except itself) |
| Final file hashes | `EV/integrity-end/impl-hashes-end.txt`, `changed-files.sha256` |
| Review package | `EV/review-package/README.md` |

The Phase C evidence folder was not modified (its manifest check passes).

## 16. Remaining open findings

Not addressed and not claimed resolved:

- PC-03 (one legacy confirmation re-admits a value; the evidence quote is not kept).
- PC-04 (removing a suite from the `test` script is not detected).
- PC-05 (AM-07, the redundant `no_admitted_name` guard in `attestable`).
- F-03 to F-10; D1 lab (L1 to L12, the 18 prepared checks, not run); production and preview migration inventory; D10;
  deployment.

Known limitations of this change:

- A website decided before Phase C and read under APV 12 now shows "read before the current checks". The page offers
  no website "read again" control on the assistant's sources list; the website is read again with the existing website
  form (`#oiUrl`, `POST /orgs/:id/research`) and decided again, as before. This change adds no control.
- `CLIENT_VERSION` is unchanged: a page opened before the change keeps the old website display until reloaded; the
  server's refusals apply either way.
- A row that holds `_trusted` keeps the key in the stored version until the next write; it has no effect while stored
  because every read drops it.
- Local SQLite (`node:sqlite`) only; nothing here is D1 evidence. The model is scripted in every test.

## 17. Independent-review instructions

`EV/review-package/README.md` lists the steps; in short:

1. Verify `EV/evidence-manifest.sha256` (`sha256sum -c`) and the Phase C patch hash.
2. Extract `EV/baseline/phase-c-tree.tar.gz` to a scratch folder; apply `pc01-pc02-implementation.patch`, then
   `pc06-documentation.patch` (`patch -p1`); compare with the isolated tree (`diff -r`, excluding `.git`,
   `node_modules` and this report).
3. Read the four code diffs (section 14); check that `markedTrusted` is the only trust shortcut
   (`grep -rn "_trusted" site/org src/org`) and that `readProfile` is the only reader of stored profiles
   (`grep -rn "readProfile\|JSON.parse(.*profile" src/org`).
4. Run `node test/org-r12-pc01-pc02.test.js`, `npm test` and the browser suite on a copy; run the auditor's
   `pc-trusted.mjs`, `pc-adv.mjs`, `pc-upgrade.mjs` and `adv-attribution.mjs` against a copy and compare with the Phase C
   audit logs.
5. Write mutants of your own (for example: accept an enumerable `_trusted: true` in `markedTrusted`; drop `_apv` from
   `RUN_LITE`; compare `_apv` with `==`; ask the server only for documents on the page) and run them with
   `tools/r12-mutants.mjs --all-suites` on copies, excluding `T-INV-03`.
6. Check the PC-06 corrections against the audit report's sections 3.3, 8, 11.4 and 12.

## 18. Final verdict

**PC-01 AND PC-02 IMPLEMENTATION COMPLETE - READY FOR INDEPENDENT REVIEW**

PC-01 and PC-02 are implemented and tested locally; PC-06 is corrected. They are not independently closed. Remediation 12
is not ready for deployment.
