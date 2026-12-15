# Remediation 12 Phase C: identity anchors (design)

Date: 11 December 2026. Scope: independent audit findings F-01 (HIGH) and F-02 (MEDIUM); Revision 5 plan phase C
(`implementation-and-test-plan-rev5.md` lines 153 to 166); architecture review RC4, A1, T2, T7.

## 1. Baseline (C0)

| Item | Value |
|---|---|
| Tree | `/home/claude/work/r12/eligiblecalls`, detached HEAD `357bc8c`, 100 status lines |
| Reviewed state | 1924 file hashes identical to the auditor's `after-impl-hashes.txt` (`OUTPUTS/konkursi/r12-phase-c/baseline/diff-vs-audited.txt` empty) |
| Reports | Implementation report sha256 `480991285bc2…`; audit report sha256 `3b5a81993197…` |
| Original repository | `original-check.sh`: 1885 files, 2441 common git files, 8 worktree git files identical |
| Audit reproduction | `adv-attribution.mjs` on a copy: all four scenarios reproduce (`logs/c0-adv-attribution-repro.log`) |

## 2. Root cause

Attribution decides which sentences of a source are the organisation's own. It reads two inputs: the organisation's
names and its anchors (registration numbers, seat and city words). Both were built from more than admitted values:

| Path | Code (before) | Widening |
|---|---|---|
| F-01a | `extract.js` `ownIdentity`: `[...profileIdentity(p).names, p.legalName, p.name]` | Raw legal name and name, whatever their trust record |
| F-01a | `doctrust.js` `namesDigest`: the same list | Digest of the widened list (`onm` seals, `nm` attestations) |
| F-01b | `identity.js` `profileIdentity`: `_sources` loop with `decisionCounts` (`same`, or `matched` with title or label evidence) | Every counted decision's identity block: legal name to names, and number, seat, country where empty. Records without `rev` or `anchors` skip the revision check |
| F-02 | same loop, `same` decisions | A member's decision on one document adds that document's legal name for all later documents |
| RC4, A10-6 | `subject.js` `sourceAnchors`, called at `extract.js` 472, 670, 677 | The model's identity block of the source being read adds its own number and seat to the anchors |
| RC4 | `extract.js` `attributionNames`: source subjects when the profile has no names | The source's own subject becomes the organisation's name |
| D6 | `identity.js` `documentDecision`, `doctrust.js` `evaluateRun`, `documentEvidence`, `documentStates`; page `stOf`, `identityHTML` | A stored `matched` decision with title or label evidence is treated as a decision |
| Fail-open read | `identity.js` `trusted()` uses `statusOf`, which returns trusted for any object with `_trusted === true`; a stored JSON key `_trusted` is enumerable and survives `readProfile` and profile edits | A malformed stored profile could make every identity value trusted |

## 3. Consumers (impact map)

| Function | Consumers | After Phase C |
|---|---|---|
| `profileIdentity` (identity.js) | `ownIdentity`, `namesDigest`, `attributionAnchors`, `resolveIdentity` callers (`competingOf`, `documentStates`, `partStates`, `decisionState`, api identity summary), `namesOrganisation`, assistant `identityLine` | Admitted values only; no `_sources` |
| `anchorsOf`, `nextIdentityRev`, `anchorCanon` | decisions (`rev`, `anchors`), confirmations, attestations, version builder | Same admitted predicate as `profileIdentity` |
| `ownIdentity` (extract.js) | document read (attribution, `verifyIdentity` `ours`, seals `onm`, boundary records), website read | Names and anchors from `profileIdentity` only |
| `namesDigest` (doctrust.js) | `runContext.nm` (seal check), attestation binding, `attestedTags`, `memberConfirmedTags` | Digest of the same admitted names |
| `attributionNames` | document read, boundary records, website read and `_pages` | Admitted names only; no fallback |
| `sourceAnchors` | document read, website read | Removed |
| `decisionCounts`, `autoEvidenced` | `profileIdentity`, `documentDecision` | Removed; `matched` is never a decision |

## 4. Invariant and derivation rules

Invariant: the names and anchors used to attribute content come only from admitted organisation values. No untrusted
identity value, historical automatic decision, source decision or model identity block widens them.

1. `admitted(p, k)`: a field counts when its stored record has an admitted trust (`site/org/schema.js` `trustOfRecord`, `ADMITTED`), or when the object is a gate output (`gateProfile` symbol, which JSON cannot create). The `_trusted` key is not read.
2. Names: admitted `legalName` and admitted `name`. Strong names: admitted `legalName`.
3. Anchors: admitted `registrationNumber`, `registeredOffice`, `city`, `country`.
4. `profileIdentity`, `anchorCanon` (and so `anchorsOf`, `identityRev`), `ownIdentity`, `namesDigest`, `attributionAnchors` and `namesOrganisation` use rule 1 through one function.
5. A profile with no admitted name attributes nothing as own: no claim of a reading is confirmable and no sentence is attestable (reason `no_admitted_name`).
6. Aliases: not supported. A second name counts only as the admitted `name` field (typed or confirmed, one record).

## 5. Source decisions

- A `same` decision admits its own reading only (bound to run, revision and anchors, as before). It adds no name and no anchor. The identity block stays on the decision record for display.
- `matched` is never a decision: `documentDecision` returns `needs_review`; `evaluateRun` refuses it; the page shows it as needing a member's review.
- The identity box's profile column shows admitted values only.

## 6. Invalidation

Stored records that depend on attribution under the old basis, and how each stops counting:

| Record | Binding | Mechanism |
|---|---|---|
| Readings (`extractions`, `_apv`), field seals (`onm`) | APV, names digest | APV 12 to 13: `claimOf` `stale_reading`. A seal made with widened names also fails `names_changed` under the new digest |
| Own, unclear, other and boundary sentence records (`o`, `q`, `x`, `ob`) | Reading | Their reading is stale; attestation refuses a stale reading |
| Sentence attestations | `apv`, `rev`, `anchors`, `nm` | `attestedTags` binds APV 13 and the new digest: old rows count for nothing (kept, never rebound) |
| Assistant claims | `apv`, `gp` | `stale_claim` (policy) |
| Run-origin and assistant confirmations already in a profile (`member_confirmed`, record `apv` 12) | record `apv` | Read as `legacy_unverified` (`trustOfRecord`: `member_confirmed` requires `apv` of at least 13). Not admitted to the gate, matching or identity. The value and record stay; the member confirms again (a new reading, or the legacy confirmation of one value) |
| Stored model artifacts (ideas, projects, drafts, evaluations: `gp`) | `GATE_POLICY` | Derived from APV and TRUST_POLICY: refused as model input (X5) until regenerated |
| Official checks | `TRUST_POLICY` | `checkState` "policy" |
| Source decisions | run | Bound to a stale reading; a new reading is decided again |
| Source attestations (SA1) | none | Context only; they admit nothing (unchanged) |

Why a blanket rule for apv-12 confirmations: the source text is not stored, so the attribution of an old reading cannot
be recomputed; the effect of `sourceAnchors` on a reading cannot be reconstructed from stored records. A per-record
check would rest on data the server does not have. The R11 status migration never produces `member_confirmed`, so these
records exist only where Remediation 12 code has run.

Persistence: no schema change and no migration. All invalidation is read-time.

## 7. Tests and mutants

| Id | Scenario |
|---|---|
| C-PC-A | Admitted legal name A, unrecorded legal name B: B's sentence is not own, not attestable, not confirmable, not in `gateProfile` |
| C-PC-B | Historical `matched` decision with title evidence naming B: no names or anchors; B's sentence not own, not attestable or confirmable; the decision does not count anywhere |
| C-PC-C | `same` on B's statute: B not added; a later B document stays third party; nothing admitted |
| C-PC-D | Control organisation without legacy data or decisions: same secure result |
| C-PC-E | Second name declared by a member (`name` field): it is an attribution name and confirms nothing by itself |
| C-PC-F | Reading, attestation and confirmation under APV 12: stale, ignored, not admitted, not in prompts |
| C-PC-G | Admitted identity change: digest changes; old attestations and seals void; an unchanged document cannot reuse the old decision |
| C-PC-H | Two organisations with similar names: one's decision or legacy name changes nothing for the other |
| C-PC-I | Missing, malformed, partial and `_trusted`-tainted metadata: nothing own, fails closed |
| C-PC-J | `sourceAnchors` removed: the identity block's other number or seat contradicts |

Mutant M-TR-21: put the raw legal name and name back into the attribution names (`ownIdentity`). Killer: C-PC-A.
Further own mutants: decision identity back into `profileIdentity`; `matched` counted again; `sourceAnchors` restored;
the apv rule in `trustOfRecord` removed; the `_trusted` key read again; fallback names restored.

## 8. Risks and open questions

1. Recall: organisations whose legal name is not admitted attribute only through their admitted display name; legacy organisations with no admitted name attribute nothing until a member declares or confirms a name.
2. Recall: a statute whose seat or number differs from the admitted profile values no longer has those sentences as own (the identity block no longer widens anchors).
3. Every reading, attestation, assistant claim, generated artifact and source confirmation made under APV 12 needs to be redone. Where Remediation 12 has not run, nothing changes.
4. The page needs a reason text for confirmations read as legacy and for `no_admitted_name`.
5. The stored `_trusted` key is ignored for identity only; `statusOf` (matching) still reads it. Recorded as a dependency, out of Phase C scope.
