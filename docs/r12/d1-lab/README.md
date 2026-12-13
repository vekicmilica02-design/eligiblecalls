# Remediation 12 D1 lab

Status: **written, not run.** This environment has no Cloudflare access. Local SQLite results (`node:sqlite`, `test/mocks.js`) are not D1 verification.

## What it checks

| Check | Question for real D1 |
|---|---|
| L1 | Do numbered parameters used twice in one statement bind the same value? (E11) |
| L2 | Does `writeVersion` give one version, and refuse a stale base with `version_conflict`? |
| L3 | Is the claim row written only at the base version, and the version row only with it? |
| L4 | Do two concurrent reservations of the last free run give exactly one winner? Does a commit by a removed member fail? |
| L5 | Does `json_extract(profile, '$._schema') IS NOT 12` select only unmigrated versions? (N-02) |
| L6 | Do the CHECK constraints of migrations 0009 and 0010 hold on D1? |
| L7 | Does one migration invocation stay under 50 queries? |
| L8 | Does the optional trigger 0011 refuse non-R12 writes? Run only if the owner decides to apply it (D10). |

L3 and L8 need seeded rows. The worker contains the seeds for L1, L2 and L4 to L7.

## Procedure (owner approval required)

1. Create a lab D1 database. Never use the production database.
2. Bind it to a lab Worker built from `worker.mjs`.
3. Apply `schema.sql`.
4. Call `GET /run` five times.
5. Record each answer in `results/`.

## Added by the comprehensive closure (9 December 2026): written, not run

| Check | Question for real D1 or Workers |
|---|---|
| L9 | Applied to an empty lab database in order (0001 to 0010, then 0012), do the migrations give the Remediation 12 tables exactly as `schema.sql` does? Does a second run of 0012 fail with "duplicate column", as in `node:sqlite` (`test/org-r12-closure-units.test.js` C-CC-06)? |
| L10 | Does `ALTER TABLE ... ADD COLUMN ... NOT NULL DEFAULT ... CHECK (...)` (0012) succeed on a table that already has rows, and does the CHECK hold for new rows? |
| L11 | Does the attestation's record read (`src/org/doctrust.js` `verifiedTags`: several `json_extract(fields, ?)` columns in one statement, positional parameters) return the stored tag strings, so that the digest check passes for untouched records and fails for altered ones? |
| L12 | Workers CPU: does `GET /api/orgs/:id/extractions` stay within the CPU limit with 50 readings, now that it compares each reading's identity with the profile (`src/org/api.js` `identityOf`)? |
