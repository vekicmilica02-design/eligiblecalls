# Remediation 12 Phase C: implementation report (11 December 2026)

**Verdict: PHASE C IMPLEMENTATION COMPLETE - READY FOR INDEPENDENT REVIEW**

This verdict means only that the implementation and its local evidence are ready for another independent review. F-01
and F-02 are not independently closed. Nothing here authorises merge, deployment, D1 operations or a production
migration. The same session implemented and tested the change.

Tree: `/home/claude/work/r12/eligiblecalls`. Evidence: `OUTPUTS/konkursi/r12-phase-c/` (below `EV/`), every file listed
with its sha256 in `EV/evidence-manifest.sha256`. Design: `docs/r12/phase-c-design.md`. The patch and the manifest are
not at the paths the Phase C review brief named (`docs/r12/phase-c.patch` and `evidence-manifest.sha256`): they are
`EV/integrity-end/phase-c.patch` and `EV/evidence-manifest.sha256` (corrected 11 December 2026, PC-06; see the correction
note at the end).

## 1. Baseline state

| Item | Value | Evidence |
|---|---|---|
| HEAD, branch | `357bc8c94656f022c358fe145b54e5f3c18399e6`, detached; 0 stashes; 100 status lines | `EV/baseline/state.txt`, `status.txt` |
| Reviewed implementation | 1924 file hashes identical to the auditor's `after-impl-hashes.txt` | `EV/baseline/diff-vs-audited.txt` (empty) |
| Implementation report | sha256 `480991285bc2…`, as written to the Project | `EV/baseline/reports.sha256` |
| Audit report | sha256 `3b5a81993197…`, as written to the Project | same |
| Original repository | 1885 files, 2441 common git files, 8 worktree git files identical to the start snapshot | `EV/baseline/original/` |
| Audit reproduction before the change | All four scenarios of `adv-attribution.mjs` reproduce (legacy legal name and legacy `matched`: claim pending, tier E, attested, `member_confirmed`, in `gateProfile`) | `EV/logs/c0-adv-attribution-repro.log` |

## 2. F-01 root cause

Attribution reads two inputs: the organisation's names and its anchors. `src/org/extract.js` `ownIdentity` built the names
as `[...profileIdentity(p).names, p.legalName, p.name]`, adding the raw legal name and name whatever their trust record;
`src/org/doctrust.js` `namesDigest` hashed the same list, so the seals (`onm`) and attestations (`nm`) agreed with the
widened names. `src/org/identity.js` `profileIdentity` also added the identity block of every source decision counted by
`decisionCounts`: a member's `same` and a server-made `matched` with title or label evidence. Records without `rev` or
`anchors` skipped the revision check. Decision D6 (`matched` is no decision) was applied in `memberDecision` only.

## 3. F-02 root cause

The same `profileIdentity` loop: a `same` decision on one document added that document's legal name to the names (and
its number, seat and country where empty) for every later reading. A second widening path in the same class (RC4,
A10-6): `src/org/subject.js` `sourceAnchors` added the number and seat of the identity block of the source being read
to the anchors, so a sentence carrying another organisation's number or seat was no contradiction.

## 4. Design decisions

| Decision | Choice | Reason |
|---|---|---|
| Identity basis | One predicate, `identityAdmitted(p, k)`: a stored record with an admitted trust (`trustOfRecord` in `ADMITTED`), or gate output (symbol), or in-memory member input (non-enumerable `_trusted`) | One rule for names, anchors, the digest and the identity revision; a `_trusted` key in parsed JSON is not trust |
| Names | Admitted `legalName` and `name` only (`ownNamesOf`) | Audit F-01; review A1 |
| Source decisions | Add nothing to names or anchors; `same` admits its own reading only | Audit F-02; plan phase C invariant |
| `matched` | Never a decision in any helper | D6 |
| `sourceAnchors` | Removed | RC4, A10-6; the model's identity block never becomes an anchor |
| No admitted name | No own sentence: claims rejected `no_admitted_name`, nothing attestable; no fallback to the source's own subject | Fail closed; the fallback used a model-reported name as the organisation's |
| Aliases | Not introduced | Brief section 6: not supported safely without a new field and its own records |
| Invalidation | APV 12 to 13; `member_confirmed` needs `apv >= 13` | Section 13 |
| Schema | No change, no migration | All invalidation is read-time |

## 5. Files changed

Relative to the baseline hashes: 20 modified, 3 added (including this report), 0 removed (`EV/integrity-end/phase-c-files.txt`; patch
`EV/integrity-end/phase-c.patch`, built against the auditor's copy of the reviewed tree, whose hashes match the baseline
for every changed file). Neither the patch nor the manifest is in `docs/r12/`.

| File | Lines (+/-) | Role |
|---|---|---|
| `src/org/identity.js` | +37 / -34 | Identity basis, `profileIdentity`, `ownNamesOf`, anchors, `documentDecision` |
| `src/org/extract.js` | +24 / -27 | Attribution names and anchors of document and website readings |
| `src/org/doctrust.js` | +15 / -11 | Names digest; `matched` in evaluation and page states |
| `src/org/subject.js` | +5 / -13 | `sourceAnchors` removed |
| `src/org/memberactions.js` | +10 / -6 | Admitted names in `runContext`; `no_admitted_name`; legacy class `earlier_attribution` |
| `site/org/schema.js` | +11 / -3 | `MIN_CLAIM_APV`, `trustOfRecord`, `trustOf`, `TRUST_POLICY` |
| `src/org/policy.js` | +4 / -1 | APV 13 |
| `site/org/version.js` | +1 / -1 | Page copy of the gate policy |
| `site/org/app.js` | +14 / -8 | Reason texts; badge for earlier confirmations; `matched` shown as needing review; identity box shows admitted values |
| `src/org/api.js` | +1 / -1 | Removed import of `autoEvidenced` |
| `test/org-r12-phase-c.test.js` | +485 (new) | 25 cases, C-PC-A1 to C-PC-J1 |
| `test/org-remediation5.test.js`, `test/org-remediation6.test.js`, `test/org-remediation9.test.js`, `test/org-r12-closure.test.js`, `test/e2e/profile_parts.py` | see `docs/r12/test-changes.md` section 7 | Fixtures and one step adapted to Phase C |
| `test/r12/mutants.json` | +105 / -8 | M-TR-21, M-PC-01 to 07; M-R12-04, 08, 46 updated |
| `package.json` | +1 / -1 | The new suite in the `test` script |
| `docs/r12/*` | design, decision register, test changes, inventory, this report | |

## 6. Functions changed

| Function | Change |
|---|---|
| `identity.js` `identityAdmitted` (new) | The Phase C predicate |
| `identity.js` `profileIdentity` | Admitted values only; no `_sources` loop |
| `identity.js` `ownNamesOf` (new) | The attribution names |
| `identity.js` `anchorCanon`, `anchorCanonOf` (so `anchorsOf`, `nextIdentityRev`) | Use `identityAdmitted` |
| `identity.js` `documentDecision` | `matched` returns `needs_review`; `autoEvidenced`, `decisionCounts` removed |
| `extract.js` `ownIdentity`, `ownNames`, `attributionNames` | Admitted names; parsed through `readProfile`; no fallback |
| `extract.js` document reading, website reading | No `sourceAnchors`, no subject fallback, no `prior` names |
| `doctrust.js` `namesDigest` | `namesDigestOf(ownNamesOf(profile))` |
| `doctrust.js` `evaluateRun`, `documentEvidence`, `documentStates` | `matched` refused (`needs_review`) |
| `subject.js` `sourceAnchors` | Removed |
| `memberactions.js` `runContext`, `claimOf`, `attestable`, `namesOrganisation`, `confirmLegacy` | Admitted names; `no_admitted_name`; legacy class |
| `schema.js` `trustOfRecord`, `trustOf` | APV rule; `trustOf` uses `trustOfRecord` |
| `app.js` `provBadge`, `stOf`, `identityHTML` | Display only |

## 7. Identity derivation before and after

| Input | Before | After |
|---|---|---|
| Admitted legal name, name | Names | Names |
| Legal name or name without an admitted record | Names (`ownIdentity`, `namesDigest`) | Nothing |
| `same` decision's identity block | Names; number, seat, country where empty | Nothing |
| `matched` decision with title or label evidence | Same as `same`; counted in `documentDecision` and `evaluateRun` | Nothing; `needs_review` |
| Identity block of the source being read | Number and seat added to the anchors (`sourceAnchors`) | Nothing |
| Source's own subject, when the profile has no name | Names (fallback) | Nothing; `no_admitted_name` |
| Stored `_trusted` key | Trusted (`statusOf`) | Not read for identity |
| `member_confirmed` record under APV 12 | Admitted | Read as `legacy_unverified` |

## 8. Legacy legal names

A legacy, unrecorded, unknown-trust or R11-record legal name stays in the profile and on the page (shown as unverified
with Confirm and Replace). It is not an attribution name, not in the digest, not an anchor and not admitted. The member
confirms it as one legacy value or replaces it. Tests C-PC-A1 (four record variants), C-PC-A2 (display name), C-PC-A3
(website), C-PC-I3 (no admitted name at all: confirm the name, then read again).

## 9. Legacy `matched` decisions

Never a decision: `documentDecision` returns `needs_review`; `evaluateRun` and `documentEvidence` refuse it;
`documentStates` reports `needs_review`; `memberDecision` reports `matched_not_member`; the page shows it as needing a
member's review. The record stays in `_sources` (the status migration keeps decisions as they are). Tests C-PC-B1 (no
revision; label evidence), C-PC-B2 (bound to the current reading, revision and anchors).

## 10. `same` source decisions

Stored as before, with the identity block for display, bound to run, revision and anchors. It releases its own reading
and adds no name or anchor. A later document of the same organisation stays third party. Tests C-PC-C1, C-PC-C2.

## 11. `sourceAnchors`

Removed (`subject.js`) with its three call sites (`extract.js` document reading, website facts, website page
sentences). Anchors are `attributionAnchors(profile)`: admitted number, seat and city. Test C-PC-J1 (the export is gone;
the R8 part-2 wording is no longer own; a sentence naming the organisation in the same document is).

## 12. Names digest

`namesDigest(profile) = namesDigestOf(ownNamesOf(profile))`, the same function the reading uses for its seals
(`extract.js` `sealOwnership(..., namesDigestOf(own.names))` with `own.names = ownNamesOf(p)`). A legacy name, a decision
or a `matched` record leaves the digest unchanged; an admitted name change changes it (C-PC-G2). An admitted name added
while the revision stays: claims `stale` (`names_changed`), the old attestation counts for nothing (C-PC-G1).

## 13. Seal invalidation and revalidation

| Stored record | Under the old basis | After Phase C | Test |
|---|---|---|---|
| Reading (`_apv` 12), field seals | Usable | `stale_reading`: no claim, attestation or confirmation | C-PC-F1 |
| Sealed sentence records `o`, `q`, `x`, `ob` | Usable | Their reading is stale | C-PC-F1 |
| Seal made with widened names (`onm`) | Matched the widened digest | `names_changed` | C-PC-G1 |
| Sentence attestation (`apv` 12, old `nm`) | Counted | Ignored, kept, never rebound | C-PC-F2, C-PC-G1 |
| Assistant claim (`apv` 12, old `gp`) | Confirmable | `stale_claim` | C-PC-F3 |
| Confirmed value (`member_confirmed`, `apv` 12) | Admitted | `legacy_unverified`: not admitted, not in prompts, kept; one legacy confirmation makes it `member_declared` (class `earlier_attribution`) | C-PC-F4, C-PC-F5 |
| Model artifacts (`gp` g12-12) | Admitted | Not admitted (X5) | C-PC-F5 |
| Official checks (`TRUST_POLICY` 2026-12-08-r12) | Current | `policy` | `checkState` |
| Source decisions | Bound to an APV 12 reading | That reading is stale; a new reading is decided again | C-PC-C2, C-PC-F1 |
| Document state shown to the page (`GET /orgs/:id/sources`, `documentStates`) | `usable` | Still `usable`: Phase C did not add the APV check here. The page offered sentence choice for an APV 12 reading; each attestation answered 409 `stale_reading` and the assistant refused it (PC-02, display only) | none in Phase C |
| Website state shown to the page | `stOf` on `_sources`: `same` shows "confirmed" | Unchanged: a website decided under APV 12 still showed "confirmed" while the assistant refused it (PC-02) | none in Phase C |

Revalidation is a fresh reading, a member decision and one confirmation per claim, or, for a stored value, one legacy
confirmation by the member. No record is rebound or re-confirmed automatically. A per-record re-evaluation of old
confirmations is not possible: the source text is not stored, so an old reading's attribution cannot be recomputed, and
the effect of `sourceAnchors` cannot be reconstructed from stored records.

## 14. Attestation and claim confirmation

Unchanged rules (one claim per request, one sentence per attestation, bindings to APV, revision, anchors and names),
now fed with admitted names. Additional: a profile without an admitted name rejects every claim (`no_admitted_name`)
and attests nothing. The audit's exploit (claim pending, attestation 200, confirmation 200, value admitted) is closed in
all four scenarios (`EV/logs/c4-adv-attribution-final.log`: every claim `other_organisation`, attestation and
confirmation 409, nothing in the gate).

## 15. Model-input gate

`gateProfile` admits by `trustOfRecord`, so a pre-Phase-C confirmation is not admitted (C-PC-F4: `gateProfile` excludes it
and the official AI check prompt does not contain it). The assistant sends attested sentences only; an attestation under
APV 12 or under other names sends nothing (C-PC-F2, C-PC-G1: 409 `no_attested_sentences`, no model request). The third
party value of the audit scenarios never reaches `gateProfile` (C-PC-A1, C-PC-C1, C-PC-I2). The model call inventory is
unchanged (T-MG-11 passes); the gate policy follows APV and TRUST_POLICY (`g12-13-2026-12-11-r12c`, T-MG-13).
The model input was refused for an APV 12 reading, but the sources list the page shows (`GET /orgs/:id/sources`) still
reported that reading as `usable`, and a website decided under APV 12 as "confirmed" (PC-02). The page and the server
disagreed on these states; the server refused the input.

## 16. Regression tests

`test/org-r12-phase-c.test.js`, 25 passing cases (`EV/logs/pipeline-final/30.log`):

| Brief | Cases |
|---|---|
| A legacy legal name | C-PC-A1 (4 variants), C-PC-A2, C-PC-A3 (website) |
| B legacy `matched` | C-PC-B1 (2 variants), C-PC-B2 |
| C `same` on a partner's statute | C-PC-C1, C-PC-C2 |
| D control | C-PC-D1, and every A case compares its outcome with it |
| E declared name (no aliases) | C-PC-E1 |
| F stale seals and attestations | C-PC-F1 to C-PC-F5 |
| G digest integrity | C-PC-G1, C-PC-G2 |
| H cross-organisation isolation | C-PC-H1 |
| I missing and malformed metadata | C-PC-I1 (10 variants, partial records, non-string values, controls), C-PC-I2, C-PC-I3 |
| J identity block anchors | C-PC-J1 |

Existing tests changed: `docs/r12/test-changes.md` section 7 (five fixtures or steps; each change names the Phase C rule
and where the earlier wording is now asserted as a negative case). No protection assertion was removed or weakened. One
positive path lost coverage: in E26 (`test/org-remediation9.test.js`) the steps "the claim is `stale_claim`" and "the
member attests again and the sentence is live" were removed with the `names_changed` expectation they followed, and no
test replaces them; C-PC-G1 asserts the `names_changed` state and the void attestation, not a re-attestation after a
names change.

## 17. M-TR-21

M-TR-21 adds the raw legal name and name back in both places: in `ownIdentity` (`extract.js`) and in `namesDigest`
(`doctrust.js`). The `namesDigest` half is not literally the expression before Phase C: the mutant digests
`[...ownNamesOf(profile), legalName, name]`, the code before Phase C digested `[...profileIdentity(p).names, legalName,
name]` (whose names still included decision names). The audit found the two equivalent for the test; its independent
version with the pre-Phase-C expression (AM-01) is also killed by C-PC-A1. Killed by C-PC-A1 (`EV/logs/mutation-c3/OWN-final.log`). The kill is behavioural: with the two unit
assertions of C-PC-A1 skipped in a scratch copy, the end-to-end assertion fails with the audit's exact outcome
(`own: subject`, claim pending, attestation 200, confirmation 200, `gateProfile` 40:
`EV/logs/c3-m-tr-21-behavioural-probe.log`). On a copy with M-TR-21 applied, `npm test` exits 1 (FC-PC-3).

Further Phase C mutants, all killed by behavioural tests: M-PC-01 (decision identity back in `profileIdentity`), M-PC-02
(`matched` evaluated), M-PC-03 (digest of raw names), M-PC-04 (APV rule removed), M-PC-05 (stored `_trusted` read),
M-PC-06 (`no_admitted_name` removed), M-PC-07 (identity block number back in the anchors).

## 18. Full test pipeline

| Run | Result | Evidence |
|---|---|---|
| `test` script, each command run on its own (`pipeline.sh`) | 46 of 46 exit 0; 952 tests and checks; 0 failed; 0 skipped | `EV/logs/pipeline-final/summary.tsv`, `counts.tsv` |
| `npm test` (fail-fast chain) | exit 0 | `EV/logs/pipeline-final/npm-test.log`, `npm-test-exit.txt` |
| Fail-closed, closure set (FC-1 to FC-6) on the final tree | every runner non-zero | `EV/logs/fail-closed-closure-set/results.tsv` |
| Fail-closed, Phase C (FC-PC-1 missing suite, FC-PC-2 emptied suite, FC-PC-3 M-TR-21 applied) | `npm test` and `pipeline.sh` exit 1 in each case; the emptied file alone exits 0 and T-INV-01 then fails | `EV/logs/fail-closed-phase-c/results.tsv` |

## 19. Browser results

14 of 14 suites, 275 steps, 0 failures (`EV/logs/browser-final/summary.tsv`, `result.txt`). The first run after the change
failed one step of `profile_parts` (part 2's fact sentence after another number and seat is no longer own);
the fixture now names the organisation (`docs/r12/test-changes.md` section 7). Run with a scripted model on localhost.

## 20. Independent mutation results

Reported separately; no combined score.

| Set | Runner | Result | Exit | Evidence |
|---|---|---|---|---|
| Reviewer mutants RV-01 to RV-22 (verbatim) | repository runner, killer files, baseline | 21 killed, RV-19 survived | 1 | `EV/logs/mutation-c3/IND-K.*` |
| Same | repository runner, every node suite, baseline | 21 killed, RV-19 unattributed | 1 | `IND-A.*` |
| Same, T-INV-03 excluded | `behavioural.mjs` recount | 21 of 22 behavioural kills; RV-19 survives | 1 | `behavioural.txt` |
| Replacements RV-01-P, RV-19-P, RV-19-V | every node suite, baseline | 3 of 3 (behavioural recount 3 of 3) | 0 | `REP.*` |
| Reviewer's runner as delivered (its fixed six suites) | `rev-mutants.mjs`, sha256 `bb0a0c33…` | RV mutants: 5 of 22 killed (RV-07, RV-13, RV-16, RV-20, RV-21), 17 survived. It also killed the isolation checks ISO-06 and ISO-15, which are not RV mutants (7 kills in total). It does not run the closure or Phase C suites | 0 | `REV.*` |
| Implementation-owned mutants (73: M-R12-01 to 66 without 38, M-TR-21, M-PC-01 to 07) | repository runner, killer files, baseline | 73 of 73 | 0 | `OWN-final.*` |

The three result sets above are separate: the reviewer's runner as delivered (5 of 22 RV), the repository runner with the
killer files (21 of 22) and the repository runner with every node suite (21 of 22). Of the repository runner's 21 kills,
11 come only from `org-r12-closure.test.js` and `org-r12-closure-units.test.js`, suites written by the implementer after
the review (RV-01, 02, 03, 06, 08, 09, 10, 11, 15, 18, 22); 10 are also killed by other suites. `T-INV-03` (the mutant-list
check, which fails for every mutant whose edited line is listed) is excluded from every kill count above.

RV-19 remains equivalent for the reason the audit confirmed (page-version check at `api.js` line 283 runs first). The
first own-mutant run had M-R12-08 surviving: Phase C made `documentDecision` refuse `matched` as well, so the mutant
(D6 guard in `memberDecision` widened) still refuses every claim and attestation and changes only the reason code.
C-PC-B2 asserts that code and was added as its killer; the rerun and the final full run kill it
(`OWN-M-R12-08-rerun.log`, `OWN-final.log`). It is recorded as security-equivalent after Phase C.

## 21. Remaining risks

1. Recall: an organisation whose legal name is not admitted attributes only through its admitted display name; one without any admitted name has no own sentences until a member declares or confirms one.
2. Recall: a sentence whose context carries another number or seat than the admitted values is not own, also in a part the member approved.
3. Every R12 reading, attestation, assistant claim, generated artifact and source confirmation made under APV 12 must be redone. Where Remediation 12 code has not run, nothing changes. No deployment of Remediation 12 is recorded in this project; the production state itself is unknown.
4. `site/org/schema.js` `statusOf`, `trustOf` and `trustedProfile` still read a stored `_trusted` key (PC-01). No writer stores it; a damaged or tampered row could. Where present, the API sends it to the page (current profile and stored versions), and on the page it drives matching and eligibility (`assess`, `projectMatchInput`), the identity box, the proposal facts pre-fill, the warnings about unconfirmed values and the legacy form locks. Every write keeps it (a profile save, a legacy confirmation). The identity basis and `gateProfile` do not read it. Outside Phase C; recommended for the next change.
5. A member who confirms another organisation's legal name claim (one explicit confirmation) makes it an admitted name and so an attribution name. This is the explicit, recorded path the brief allows; the identity box shows the mismatch before the decision.
6. Attribution of a shorter similar name inside a longer one was probed in one direction only (our name inside a longer other name: `other`, C-PC-H1).
7. `CLIENT_VERSION` is unchanged: a page opened before the change shows older texts until reloaded; the server enforces every rule.
8. Not in scope and unchanged: F-03 (number rule), F-04 (derived text), F-05 (last-owner demotion), F-06 to F-10.

## 22. Known limitations

- Local SQLite (`node:sqlite`) only; nothing here is D1 evidence. The D1 lab (L1 to L12, the 18 prepared checks) was not run.
- The model is scripted in every test.
- The same session implemented and tested Phase C; no independent review of this change has taken place.
- Production and preview migration history remains UNKNOWN; D10 is open.

## 23. Migration implications

No schema change, no new migration, migrations 0009 to 0012 untouched. All invalidation is read-time (APV, `gp`,
TRUST_POLICY, `trustOfRecord`). After a deployment, members read their documents and websites again and confirm claims
again; the status migration route is unchanged (it never produces `member_confirmed`, and it keeps source decisions as
they are, which now count for nothing unless a member's `same` is bound to a current reading).

## 24. Integrity verification

| Check | Result | Evidence |
|---|---|---|
| Original repository `/home/claude/ec` | 1885 files, 2441 common git files, 8 worktree git files identical: ORIGINAL REPOSITORY UNCHANGED | `EV/integrity-end/original/` |
| Isolated HEAD, branch | `357bc8c`, detached, unchanged; no file under `.git` changed | `EV/integrity-end/isolated-state.txt`, `git-unchanged.txt` |
| Changed files | Only the files in section 5 | `EV/integrity-end/phase-c-files.txt`, `changed-files.sha256` |
| Git operations | No commit, push, merge, branch change, reset, clean, stash or rebase | same |
| Migrations | None executed; no migration file changed | `phase-c-files.txt` |
| Remote systems | No Cloudflare command, no remote or preview database access, no deployment | session record |

## Security requirements

| Requirement | Implementation | Test | Evidence | Result |
|---|---|---|---|---|
| Untrusted legal name or name is no attribution name | `identity.js` `identityAdmitted`, `ownNamesOf`; `extract.js` `ownIdentity` | C-PC-A1, A2, A3 | `30.log`; M-TR-21 | Met |
| Same rule for extraction, attribution, digest, attestation | `ownNamesOf` in `extract.js`, `doctrust.js`, `memberactions.js` | C-PC-G2, C-PC-A1 digest assertion | M-PC-03 | Met |
| Missing, malformed, stale metadata fails closed | `identityAdmitted`, `trustOfRecord` | C-PC-I1, I2, I3, F5 | M-PC-04, M-PC-05, M-PC-06 | Met |
| `matched` contributes nothing anywhere | `documentDecision`, `evaluateRun`, `documentEvidence`, `documentStates`, page | C-PC-B1, B2 | M-PC-02, M-R12-08 | Met |
| Source decisions add no names or anchors | `profileIdentity` | C-PC-C1, D1, B1 | M-PC-01 | Met |
| Decision scoped to its reading | `documentDecision` (unchanged) | C-PC-C2 | | Met |
| Model identity block never an anchor | `sourceAnchors` removed | C-PC-J1 | M-PC-07 | Met |
| Legacy values kept and correctable | no deletion; legacy confirmation | C-PC-A1, F4, I3 | | Met |
| Old seals, attestations, claims, confirmations not silently kept | APV 13, `MIN_CLAIM_APV` | C-PC-F1 to F5, G1 | | Met |
| Nothing stale reaches `gateProfile` or prompts | `trustOfRecord` in `gateProfile`; attestation bindings | C-PC-F2, F4, G1 | | Met |
| Cross-organisation isolation | unchanged scoping by `org_id` | C-PC-H1 | | Met |
| Aliases only as their own admitted value | no alias feature; `name` field | C-PC-E1 | | Met (not introduced) |

## Correction note (PC-06, 11 December 2026)

The Phase C independent audit (`claude/org-profile-trust-remediation-12-phase-c-independent-audit-2026-12-11.md`, sha256
`8fcb0111…`; finding PC-06 in its section 13) listed inaccuracies in this report. The statements were corrected in place
on 11 December 2026; the audit report itself is unchanged. No test result was changed; every corrected figure is the
audit's.

| Section | Original statement | Corrected statement | Independent evidence |
|---|---|---|---|
| Header, 5 | Patch `EV/integrity-end/phase-c.patch` and manifest `EV/evidence-manifest.sha256`, without noting that the review brief named `docs/r12/phase-c.patch` and `evidence-manifest.sha256` | The patch and manifest are under `OUTPUTS/konkursi/r12-phase-c/`, not at the brief's paths | Audit 3.3 (patch found at `integrity-end/phase-c.patch`, 1883 lines; manifest 732 entries, `sha256sum -c` exit 0) |
| 13, 15 | No mention of the states shown to the page | `GET /orgs/:id/sources` still reported an APV 12 reading as `usable`; a website decided under APV 12 showed "confirmed"; the server refused both | Audit 7 and 10 (`pc-upgrade.log` `sourceState`; no APV check in `doctrust.js`), finding PC-02 |
| 16 | "no assertion removed or weakened" | No protection assertion was removed or weakened; E26's positive steps (`stale_claim`, re-attestation after a names change) were removed and not replaced | Audit 11.4 |
| 17 | "M-TR-21 restores the code before Phase C in both places" | The `namesDigest` half is not literally the pre-Phase-C expression; the audit found it equivalent for the test | Audit 12.4 (AM-01, the pre-Phase-C expression written independently, killed by C-PC-A1) |
| 20 | Reviewer's runner as delivered: "7 killed, 17 survived" | RV mutants 5 of 22 (RV-07, 13, 16, 20, 21); the 7 included the isolation checks ISO-06 and ISO-15. The repository runner's 21 of 22 is a separate result; 11 of those 21 come only from closure suites written after the review. RV-19 equivalent. `T-INV-03` excluded from every count | Audit 12.1, 12.2, 12.3 |
| 21, risk 4 | `statusOf` reads a stored `_trusted` key (matching and eligibility through `trustedProfile`) | Also `trustOf` and `trustedProfile`; the API sends the key to the page; it drives the identity box, facts pre-fill, warnings and form locks; every write keeps it | Audit 8.1 to 8.3 (`pc-trusted.log`: `assess` insufficient 51 against eligible 66; `suggestFacts` "Staff: 120"; `persistence` line) |

PC-01 and PC-02 are addressed by a separate follow-up change
(`docs/r12/pc-01-pc-02-follow-up-implementation-report.md`); this report describes Phase C as it was delivered.
