# Remediation 12 runbooks

Every step below that touches Cloudflare, production D1 or deployment needs the owner's explicit approval at the time (D14). Nothing in this package has been run against Cloudflare.

## R1. Pre-release checks (local)

1. Run `npm test`. All 50 commands must pass (the number of commands in the `test` script; T-INV-05 checks this line).
2. Run `npm run test:mutants` (the implementation's mutants) and `npm run test:mutants:independent` (the reviewer's 22, verbatim). Every mutant must be killed with attribution, except RV-19, retired as equivalent (`test/r12/retired-mutants.json`); its replacements are `test/r12/independent-replacements.json`. For a run that executes every suite for every mutant, add `--all-suites --baseline` (every suite must pass on the unmutated copy first).
3. Run the browser tests: start `ORG_AI_PER_USER=200 ADMIN_EMAILS=legacy-tester@example.org node test/e2e/server.mjs 8799` (restart it before each suite: a suite that stops early can leave scripted answers queued), then each of `documents_r12.py`, `profile_r12.py`, `proposal_facts_r12.py`, `profile_identity.py`, `profile_legacy.py`, `profile_trust6.py`, `profile_trust7.py`, `profile_parts.py`, `profile_sources.py`, `trust_sources_r12.py`, `sources_error_r12.py` and `sources_integrity_r12.py`. `profile_conflict.py` runs against `EMAIL_LOGIN=1 node test/server.js` on port 8788.
   The browser security suites (`test/e2e/security-suites.json`: `trust_sources_r12`, `sources_error_r12`, `sources_integrity_r12`, `sources_lifecycle_r12`) also run with `npm run test:browser` (`tools/browser-security.mjs`), which CI runs in the job `browser-security`. It needs Python 3 with `pip install -r test/e2e/requirements.txt` and Google Chrome at `/usr/bin/google-chrome`; it exits 2 when either is missing. Each suite gets a fresh local test server, and Chrome and Playwright's own request client go through a local proxy that refuses every host except localhost, while external URLs given to Playwright and non-loopback sockets of the suite's Python process are refused (`test/e2e/_isolated.py`); a probe checks each of these, including that `accounts.google.com` is refused, before any suite runs. The run fails when a listed suite is missing, empty, crashes, does not run to its end, fails a step or leaves out a required scenario. Results: `browser-security-result/summary.json` (`--out` to change). `npm run validate` runs `npm test`, the browser security suites and the implementation's mutants in that order.
4. Run the D1 lab (`docs/r12/d1-lab/README.md`) on a lab database. **Owner approval required.**

## R2. Schema migration (production D1)

**Owner approval required.**

1. Take a D1 Time Travel bookmark and record it.
2. Establish what the database already has (the deployment history of 0009 and 0010 is not recorded anywhere this package can read; the D1 console does not record pasted SQL in `d1_migrations`):
   - `SELECT name FROM sqlite_master WHERE name IN ('claim_confirmations','assistant_claims','sentence_attestations','source_attestations','quota_requests')`;
   - `SELECT name FROM pragma_table_info('organizations') WHERE name IN ('identity_rev','r12_migrated_at','r12_batch')`;
   - `SELECT name FROM pragma_table_info('profile_versions') WHERE name = 'write_token'`;
   - `SELECT name FROM pragma_table_info('assistant_claims') WHERE name IN ('supported','support')`;
   - `SELECT name FROM pragma_table_info('quota_requests') WHERE name = 'request_hash'`.
3. Apply only what is missing, in this order:
   - `migrations/0009_r12_trust.sql` when none of its tables and columns exist. Its `ALTER TABLE ... ADD COLUMN` statements fail on a second run ("duplicate column"); if some of them exist, stop and ask (a partial run).
   - `migrations/0010_r12_quota.sql` when `quota_requests` does not exist (it uses `IF NOT EXISTS` and is safe to repeat).
   - `migrations/0012_r12_closure_columns.sql`: each of its three statements only when its column is missing (step 2).
   - All three are additive: new tables, new columns with defaults, new indexes. Code that predates them ignores them.
   - 0009 and 0010 are the text delivered on 8 December 2026 (sha256 `7a5bcfd0c55e8341…` and `f55816d1cfee52b7…`). The F-13 and F-15 columns that were written into them in place later are in 0012 (comprehensive closure, 9 December 2026).
4. Do **not** apply `migrations-optional/0011_r12_write_guard.sql` without decision D10.
5. Verify:
   - the five tables of step 2 exist;
   - `organizations` has `identity_rev`, `r12_migrated_at` and `r12_batch`; `profile_versions` has `write_token`;
   - `assistant_claims` has `supported` and `support`; `quota_requests` has `request_hash`.

## R3. Deployment

**Owner approval required.**

1. Before the deployment, check that the Pages project has the secret `ORG_FINGERPRINT_KEY` (`npx wrangler pages secret list --project-name eligiblecalls`; the list shows names only). If it is missing, the owner generates it on their own computer and sets it (`DEPLOY-ORG-INTELLIGENCE.md`, settings table); its value is never written into a chat, a file in the repository or a log. Without it, document and website readings, attestation and the assistant's sources refuse to work (`fingerprint_unavailable`); nothing is admitted.
2. Deploy the Worker and the Pages site together. The page version (`site/org/version.js`) must equal the server's `CLIENT_VERSION`.
3. Pages already open in browsers receive 409 `client_outdated` on their next write. Pages of this release reload on that answer; a page loaded before this release (no `site/org/version.js`) shows the write as failed and keeps its old texts until the member reloads it. Nothing is written from such a page.
4. Until R4 runs, every stored value reads `legacy_unverified`:
   - matching uses no profile values;
   - model prompts carry no profile values;
   - members see Confirm and Replace on every field.

   Run R4 promptly after deployment.

## R4. Status migration

**Owner approval required for the non-dry runs.**

1. Dry run:
   - `POST /api/admin/r12-migrate {"dryRun": true, "limit": 8}` as a site administrator;
   - repeat with `"after": <next>` until `done` is true;
   - keep the totals per class.

   Expected classes:
   - `member_declared:member_save`;
   - `member_declared:created`;
   - `legacy:<class>`;
   - `R1:<trust>` for records that already carry trust.
2. Owner review of the dry-run totals.
3. Real run: the same calls with `"dryRun": false` and a `"batch"` label.
   - Each call handles at most 8 organisations and stays under 45 queries.
   - A failed organisation stops the call. The next call starts again from it.
4. Verify:
   - `SELECT count(*) FROM organizations WHERE profile_version > 0 AND r12_migrated_at IS NULL` is 0;
   - a sample of organisations shows `_schema: 12` and `trust` on every record.

## R5. Rollback stance (D10)

- **No automatic rollback.** Code from before Remediation 12 (R10, R11 or `main`) reads records by `status` or `verified`.
  - The migration writes R10-compatible keys, so R10 code trusts the same set.
  - Older code sends legacy values to models again, and can apply values without a member action.
  - Rolling back re-opens the findings Remediation 12 closes. It needs the owner's decision at the time.
- **If rolled back:** keep the new tables (older code ignores them). Do not drop columns.
- **Roll-forward:** deploy Remediation 12 again, then run R4.
  - The migration selects organisations whose current version has no `_schema: 12`.
  - Each field then gets either:
    - the record of the latest Remediation 12 version, when the value is equivalent to it (A to B to A);
    - or a classification from its own history.
  - The identity revision continues from `organizations.identity_rev`.
- **Write guard (optional, D10):** `0011_r12_write_guard.sql` refuses profile versions without `_schema: 12`. Applying it makes a code rollback unable to save profiles. That is a decision, not a default.

## R6. Kill switches and reversible defaults

| Switch | Where | Effect |
|---|---|---|
| `PROJECT_DOCS_TO_MODEL` | `src/org/projects.js` | Project documents to the model (D15). Default `false` |
| `QUOTA_STALE_MS` | `src/org/quota.js` | Age at which a reservation without a commit is released (D11) |
| `CLIENT_VERSION` | `site/org/version.js` | Bump with every page change that alters what a write sends |
| `APV`, `GATE_POLICY` | `src/org/policy.js` | A bump makes readings and generated artifacts stale ("read again", regenerate) |

## R7. Incident: a value that should not be trusted

1. Find the record: `_meta[field].trust`, `.claim` and `.confirmedBy`; the `claim_confirmations` row (`origin`, `origin_id`, `by_user`, `at`, `write_token`).
2. The member clears or replaces the value with a profile save. Claim records are never deleted by this; they are the audit trail.
