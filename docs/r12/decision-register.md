# Remediation 12: owner decision register

Date: 8 December 2026.

No decision below was approved by the owner in this implementation. Each row records:
- the technical default the code implements;
- why that default is the safest reversible choice;
- how to change it.

"Owner approval" means approval given in writing at the time of the step. It is never inferred from this document.

| Id | Topic | Implemented default | Why safest and reversible | How to change | Owner approval |
|---|---|---|---|---|---|
| D1 | Translation of legacy text | Only admitted (G1) fields are sent to the translation model (`src/org/translate.js`, `gateProfile`). Legacy text is shown as written. | No unconfirmed text reaches a model. Translations already stored are kept. | Translate legacy text for display only, without model reuse. | Required |
| D2 | Withdrawing a claim confirmation | Not offered. A confirmed value is changed through a normal profile save (`member_declared`) or cleared. `claim_confirmations` rows are kept. | Keeps the evidence record. Withdrawal can be added later without a data change. | Add a withdrawal route that writes a new version and marks the row. | Required |
| D3 | Legacy fields in the form | Read-only, with Confirm (one value) and Replace (empty input saved as `member_declared`). The server refuses a change without `replace` (409 `legacy_field_locked`). | A legacy value never becomes trusted without an action on that value. | Allow editing in place. The `replace` list still decides trust. | Required |
| D4 | Stale derived artifacts | Ideas, drafts and generated projects without the current `gp` are shown but refused as model input (409 `stale_artifact`). The member regenerates or starts a new draft. | No pre-R12 model output, which may hold unconfirmed values, re-enters a prompt. Stored artifacts are untouched. | Offer "adopt as my text" (G3) per artifact. | Required |
| D5 | Editing assistant answers | An answer kept as written is confirmed as one claim (`member_confirmed`). An edited answer is saved as the member's own text (`member_declared`). | Each path has one meaning. Nothing is confirmed in bulk. | Reject edited answers, or confirm with the edit recorded. | Required |
| D6 | Source decision for claims | R-D6 implemented: only a current member `same` decision bound to the reading counts. `matched` counts as no decision. | Stricter of the two options. | Allow `matched` (less safe). Not recommended. | Required for the `matched` question |
| D7 | Quota counting | One `quota_requests` row per generation request, committed in the batch that stores the result. A cached development result also counts. Free runs = `users.idea_runs` + reserved rows. | Atomic. One record decides. The old counter stays valid for display. | Exclude cached results (release on cache hit). | Required |
| D8 | Membership recheck | The quota commit statement requires current membership. Generation routes check the role at the request. | Requirement R-D8 (acknowledgement only). | Not applicable. | Acknowledgement |
| D9 | Retention | Organisation deletion deletes every Remediation 12 row. Run deletion deletes its sentence attestations. Account deletion anonymises `by_user` in confirmation and attestation records, deletes pending assistant answers and quota rows, and anonymises other assistant answers. | Personal data is removed. Organisation evidence stays with the organisation. | Delete instead of anonymising. | Required |
| D10 | Rollback policy | No rollback is automated. The optional write-guard trigger (`migrations-optional/0011_r12_write_guard.sql`) is not applied. The migration route rolls forward versions written by older code. | Rollback after the migration re-exposes legacy values to models under older code. It must be the owner's decision at the time. | Apply 0011 to block older code from writing (prevents rollback writes). | **Required before the production migration and deployment** |
| D11 | Timing constants | `QUOTA_STALE_MS` = 15 minutes. Version read-back: 3 attempts, 250 ms apart. | Conservative. Constants only. | Edit the constants. | Required |
| D12 | Attestation wording | Statement versions `s1` (sentence and source). Page text: "Let the assistant use this sentence". | Versioned, so a wording change is recorded per row. | Change the text and bump the statement version. | Required |
| D13 | Attestable sentences | A sentence is attestable when it is in the own (`o`) or unclear (`q`) record of a released part and in no part's other-verdict (`x`) record. Websites use the server's per-page list built by the same rule. | Stricter than the design text: an own sentence that also stands elsewhere with another verdict is not attestable. | Relax to `o ∪ q` without the `x` exclusion. | Required |
| D14 | Process approvals | Nothing committed, pushed, merged, deployed or run on production. | Required by the brief. | Not applicable. | Required per step |
| D15 | Project documents | Excluded from model input and from member text (`PROJECT_DOCS_TO_MODEL = false`). | No unattested source text reaches a model. Documents stay stored and shown. | Set the flag, and add an attestation path for project documents first. | Required |
| D16 | Implementation baseline | B12 = R11 applied to the 6 December restored tree (commit `357bc8c` plus worktree). | The audited baseline. | Rebase on newer `main` after review. | Required |

## Documented deviations from Revision 5

- **No records parser and no IR tier.** Claims are tiered only from the stored attribution and its seal:
  - E: own sentence;
  - C: unclear;
  - N-hard: rejected;
  - S: stale.

  No claim is applied automatically, so the IR ordering hint has no security effect. This deviation is on the safe side.
- **No `mac` column on `claim_confirmations`, `sentence_attestations` or `source_attestations`.** The database is trusted. The rows are written only by server code after authenticated member actions.
- **No live website fetching by the assistant.** Website text comes from a stored reading (`researchUrl`, `_pages`) and attested sentences only.
- **The profile save accepts a missing `baseVersion`.** It then applies to the current version, and only the named fields change. A given `baseVersion` is checked.

## Implementation closure changes (8 December 2026)

The rows above are unchanged. The closure changed these implemented defaults. Each is still awaiting the owner's approval.

| Id | Changed default | Where |
|---|---|---|
| D4, D5 (review F-08) | A project item or an assistant answer edited by one character, spacing, punctuation, case, word order, a partial deletion or a mix of these keeps its generated origin. A rewrite becomes the member's own. A rewrite means Jaccard similarity on words below 0.5 and containment below 0.8. A profile save whose text derives from a stored assistant answer of the same field is refused with 409 `assistant_text`; this includes answers already confirmed. | `src/org/derived.js`, `src/org/projects.js` `editOf`, `src/org/api.js` PUT profile |
| D5 (review F-15) | Only an answer whose support check passed is confirmable. An unsupported answer is refused with 409 `unsupported_answer`. It is not offered as a `member_declared` value: the member types their own text. | `src/org/assistant.js`, `src/org/memberactions.js` |
| D8 (review F-14) | Every write of a model result carries the role check in its own statement. After the write, a member who lost the role gets 403 `role_changed`. | `src/org/roleguard.js` and its callers |
| D13 (review F-07) | Unclear sentences are not attestable on any source. For documents this follows from the x record. For websites, only each page's own sentences (`o`) are attestable; on a reading without `o`, only sentences that name the organisation. On a source that states another organisation's identity, tier C claims are rejected (`competing_organisation`), and only sentences naming the organisation are attestable. | `src/org/memberactions.js` `competingOf`, `claimOf`, `attestable`; `src/org/extract.js` `_pages[].o` |
| D10 (review F-12) | A migration pass reports `done` only when the pass reached the end and the reconciliation count finds none left. An organisation already on R12 is marked without a new version. An unreadable current version is skipped and counted as remaining. | `src/org/migrate.js` |
| D11 (review F-13) | The idempotency key is per user and operation: organisation, target (`-` for idea generation) and page key. A reused key with another request body is refused with 409 `idempotency_key_reused`. | `src/org/quota.js`, migration 0010 `request_hash` |
| Timing test | `org-rules` "under 250 ms" now asserts on the fastest of five warm runs and reports the first cold run without asserting on it. The 250 ms bound is unchanged. Whether a cold-run bound is also wanted is an owner question. | `test/org-rules.test.js` |

## Comprehensive closure changes (9 December 2026)

The rows above are unchanged. These defaults were added or changed while closing the legacy cases and browser journeys. Each awaits the owner's approval.

| Id | Changed default | Where |
|---|---|---|
| D13 | An own sentence that runs across the boundary of two released parts is attestable under the part it starts in (legacy A5-12; R11 released such sentences). | `src/org/memberactions.js` `attestable` (ob record) |
| D13 | A first-person sentence on a later website page is not the organisation's own unless the reading validated its speaker (A10-9: one attribution, at reading time). Recall loss accepted by default. | unchanged code; legacy A8-2 rewritten |
| D13 | An amount such as "500.000" next to another organisation's name counts as a registration-like number (`src/org/subject.js` `competingClaims`), which makes the document competing under F-07 and its mixed claims not confirmable. Not changed (fail closed); listed for the owner and the audit. | legacy A8-3 rewritten |
| D10 | Migrations 0009 and 0010 are the delivered text again; the F-13 and F-15 columns are in the forward migration 0012, applied after a column precheck (runbook R2). | `migrations/` |
| R4 rule | The status migration keeps the legacy list rule: an earlier-form list stamp on `activityAreas`, `targetGroups` or `partnerCountries` stays `legacy_unverified` (class `earlier_form_list`). | `src/org/migrate.js` |
| UI | The assistant card lets the member allow sentences one at a time ("Choose the sentences the assistant may use"); the Documents card lists held-back parts with one approval each and offers the decision again when it no longer applies; the identity box shows the source's stated identity and the reasons. | `site/org/app.js`, `src/org/api.js` GET `/extractions` |

## Phase C changes (11 December 2026)

Independent audit findings F-01 and F-02; Revision 5 plan phase C. Design: `docs/r12/phase-c-design.md`. Report: `docs/r12/phase-c-implementation-report.md`. Each default awaits the owner's approval.

| Decision | Default set in this phase | Where |
|---|---|---|
| RC4, F-01 | Attribution names, the names digest and the identity anchors come from admitted values only (`identityAdmitted`): a record with an admitted trust, gate output, or in-memory member input. A legacy, unrecorded or unknown-trust value never counts. A `_trusted` key stored in a profile row is not read. | `src/org/identity.js` |
| F-02 | A source decision adds no name and no anchor; its identity block stays on the record for display. A `same` decision admits its own reading only. | `src/org/identity.js` `profileIdentity` |
| D6 | A stored `matched` decision, with or without title or label evidence, is never a decision anywhere (`documentDecision`, `evaluateRun`, `documentEvidence`, page states). | `src/org/identity.js`, `src/org/doctrust.js`, `site/org/app.js` |
| RC4, A10-6 | `sourceAnchors` is removed: the source's identity block never widens the anchors. Recall loss accepted: a sentence whose context carries another number or seat than the admitted values is not own. | `src/org/subject.js`, `src/org/extract.js` |
| RC4 | A profile without an admitted name has no own sentences: claims are rejected (`no_admitted_name`) and nothing is attestable until a member declares or confirms a name. The source's own subject is no fallback name. | `src/org/extract.js` `attributionNames`, `src/org/memberactions.js` |
| Aliases | Not supported. A second name counts only as the admitted `name` field. | none |
| Invalidation | APV 13. Every reading, seal, attestation, assistant claim and model artifact made under APV 12 is stale (GATE_POLICY and TRUST_POLICY follow). A `member_confirmed` record with `apv` below 13 reads as `legacy_unverified` (`trustOfRecord`, `MIN_CLAIM_APV`): kept, not rebound, not admitted; a member confirms it again (legacy class `earlier_attribution`). | `src/org/policy.js`, `site/org/schema.js` |

## Final release decisions (13 December 2026)

Findings from the earlier audits that are closed by a decision rather than a code change, and the reason for each. Each awaits the owner's approval with the release.

| Finding | Decision | Reason and evidence |
|---|---|---|
| F-04 (LOW) | Accepted, documented limit | The derived-text check on `PUT /profile` compares a typed value with the 20 newest stored assistant claims of that field only; an answer to the member's own question is not stored as a claim and is not compared. The saved value is `member_declared`: the member types and saves it, which is the trust decision the design gives to members. Closing it fully would mean storing every answer shown, a new table and its retention rules. |
| F-06 (INFORMATIONAL) | Accepted, documented limit | `sealMessages` marks a call site; it does not inspect content. Every gated call site was traced by the 9 December audit (section I) and builds organisation content from `gateProfile`, stamped artifacts or member input; T-MG-11 fails when a new model call site is not in the inventory. A typed prompt builder would be an architectural rewrite outside this release. |
| F-07 (INFORMATIONAL) | Accepted, documented limit | The assistant forwards the sentence text from the member's request after matching it to an attested sentence on folded words, so punctuation, symbols, case and diacritics can differ from the source. Attestation records store tags, not text; sending the server's own text would need a schema change. The member can send the same text as a question, so no privilege is gained. |
| F-08 (INFORMATIONAL) | Handled by the release procedure | 0012 is not idempotent and applies partly when some of its columns exist. Runbook R2 makes its prechecks mandatory and applies each column only when the precheck shows it missing; the D1 lab (`docs/r12/d1-lab/run-lab.sh`) runs 0012 twice on a lab database to record D1's behaviour. |
| PCF-04 (INFORMATIONAL) | Resolved for this release by the page version check | A page loaded before this release (production `main`) sends no `x-ec-client` header. Every write it makes under `/api/orgs` is refused with 409 `client_outdated` (`src/org/api.js` `requireClient`), so it cannot write a whole profile or use an earlier trust display. That page does not reload by itself: it shows the request as failed until the member reloads, which loads the new page. Pages of this release reload on `client_outdated`. The display lag inside one release (an open page keeps its texts until it is drawn again) is accepted; the server decides every use. |
| D10 | Open, owner's decision | No automatic rollback. The optional write guard (migration 0011) is not applied without the owner's D10 decision; runbook R5. |

## Final independent audit residuals (13 December 2026)

Findings of the final independent audit that stay open after the changes of `docs/r12/test-changes.md` section 13, with the reason. Each awaits the owner's approval with the release.

| Finding | Decision | Reason and evidence |
|---|---|---|
| FA-03, browser mutant FBM-04 (`loadOfficial`'s route check removed) | Accepted, documented limit | No browser step fails without the check. Without it, a late answer could leave another organisation's official checks in `ST.off`; `currentChecks` would show one only when its stored profile version number and trusted field ids equal the open organisation's (it does not compare the organisation; corrected after the re-audit, RA-07). Display only; nothing is written. A step would need a stored official check, which the routing suite cannot create without a scripted official-check flow. The check stays in the code. |
| FA-03, browser mutant FBM-02 (route check after the profile save removed) | Accepted, equivalent in effect | Without the check, A's late save answer redraws the translation box and reloads the account for the open page; both read `ST.org`, the organisation that is open (B), so B's page shows only B's data and nothing is written (RT-SAVE passes under the mutant). A step that counted the requests after the answer was tried and removed: the unmutated page sends some of the same requests (`logs/browser-mutants-final5/`). The check stays in the code. |
| FA-05, auditor mutant FM-02 (page number not sealed) | Accepted, equivalent in effect | A changed page number no longer matches the attested tags of that page (`src.tags.get(pg.n)`), so the page gives nothing either way; the seal still covers the number. |
| FA-08 (PATCH and DELETE members and leave check, then write) | Accepted, pre-existing | Two owners who demote or remove each other at the same moment can leave an organisation without an owner. Present before Remediation 12; needs two owners acting concurrently; no data of another organisation is reached. The POST path has the SQL guard (F-05). |
| FA-10, auditor mutant FM-08 (APV count removed from the `POST /sources` decision path) | Accepted, equivalent | The decision path does not read `_apv` (`saveSourceDecision` stores the decision bound to the run); the count is kept there for consistency. |
| BM-F10-RENDER (render's route check after the organisation load removed) | Accepted, equivalent | `loadOrg` installs only the organisation in the address, and the route check after the section's own requests (FA-01) also stops the draw. |

## Re-audit residuals (13 December 2026)

| Finding | Decision | Reason and evidence |
|---|---|---|
| RA-01, Reports and Ideas guards | Fixed, Documents guard tested | The three sections use the same `stillOpen` check; RT-STATE covers Documents (browser mutant BM-RA01-DOCS killed). The Reports twin (BM-RA01-REPORTS) has no step: its effect is the CSV export, which the routing suite does not download. |
| RA-02 residual: a labelled amount of 7 or more digits ("VAT: 1.250.000") after another organisation's name | Accepted | It counts as another identifier, which only restricts (the reading's identity is "unresolved" and the member decides). |
| FA-02 residual: "P.IVA" right after a name, "USt-IdNr." | Accepted | The sentence splitter ends the sentence at "P." and "USt-IdNr." is three tokens; both only lose a restriction for foreign registrations. Name attribution (`other_organisation`) still applies. |
| RA-03 (a late failing section shows the router's error page), RA-04 (during `refresh()` the old page is visible while `ST.org` is the new organisation; the server refuses the mixed requests) | Accepted, INFO | Display only; no write succeeds for the wrong organisation. |
| RA-06: FA-08 SQL guard still untested | Accepted | As FA-08. |

## Delta audit residuals (13 December 2026)

The independent audit of the re-audit follow-up (`OUTPUTS/konkursi/r12-final-release/independent-delta-audit/final-independent-delta-audit.md`, verdict B) found DA-01 and DA-02 (LOW) and DA-03 to DA-06 (INFO). No code was changed after it; these are the owner's decisions to take with the release.

| Finding | Decision | Reason and evidence |
|---|---|---|
| DA-01: the capital rule and the 7-digit minimum (RA-02) drop detections the previous head made ("Siret", "Siren", "Oib:", "Jib", "Kbo", "Embs", "Pib 101-234-567", labelled identifiers of 4 to 6 digits) | Accepted, LOW; follow-up proposed | A lost detection removes a restriction (the own reading can read as an identity "match" instead of "unresolved"). Every value still needs a member's confirmation, and attribution by name (`other_organisation`) still applies. A narrower rule (capitals required only for labels that are also first names) is the proposed follow-up after the release. |
| DA-02: BR-INV-03 reads job keys only before `steps:`; keys after it, quoted keys, and a `run:` line that writes `$GITHUB_ENV` pass | Accepted, LOW, pre-existing | Each such edit is a visible change to `.github/workflows/test.yml` in review. Making `browser-security` a required status check in the repository settings is the stronger control and needs the owner. |
| DA-03: other writes after an `await` without the guard (`ST.compare`, `ST.autoGen`, `ST.genNotOpen` in `secIdeas`; `ST.project` in `projects.js`) | Accepted, INFO | No write or export reaches another organisation's data; the server matches project item ids among the open organisation's own items. |
| DA-04: remaining and new false positives after labels (two own "VAT:", "IVA:", "TVA:" or "BTW:" budget lines of 7 or more digits; dates after "UID", "KRS", "CVR"; "NIF" with a phone number) | Accepted, INFO | Each holds the own document back (identity "unresolved"); none admits a value. |
| DA-05: untested label entries and bounds | Accepted, INFO | Proposed follow-up tests with the DA-01 follow-up. |
| DA-06: documentation | Corrected | `test-changes.md` sections 13 and 14; the patches and `refs.txt` are regenerated for every head; `final-remediation-report.md` is in `OUTPUTS/konkursi/r12-final-release/report/`. |
