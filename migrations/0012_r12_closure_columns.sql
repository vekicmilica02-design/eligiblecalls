-- Remediation 12 implementation closure: the columns added for review findings F-15 and F-13 after 0009 and 0010 were
-- delivered (8 December 2026, 10:03). They were first written into 0009 and 0010 in place; the comprehensive closure
-- (9 December 2026) restored 0009 and 0010 to the delivered text and moves the columns here, so that a database that
-- already ran the delivered 0009 and 0010 receives them, and one that ran neither runs 0009, 0010, then this file.
-- Additive only. Requires 0009 (assistant_claims) and 0010 (quota_requests).
--
-- Before applying, check that the columns are not there yet (a database that ran the in-place versions of 0009 and 0010
-- written between 8 December 20:37 and 9 December 2026 has them, and SQLite has no ADD COLUMN IF NOT EXISTS):
--   SELECT name FROM pragma_table_info('assistant_claims') WHERE name IN ('supported', 'support');
--   SELECT name FROM pragma_table_info('quota_requests') WHERE name = 'request_hash';
-- Apply only the statements whose column is missing. D1 behaviour of ADD COLUMN with CHECK is a lab item (docs/r12/d1-lab).

-- review F-15: whether an assistant answer's quotes, sentences and numbers were found in the attested sentences.
ALTER TABLE assistant_claims ADD COLUMN supported INTEGER NOT NULL DEFAULT 0 CHECK (supported IN (0, 1));
ALTER TABLE assistant_claims ADD COLUMN support TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(support));

-- review F-13: a reused idempotency key must name the same request.
ALTER TABLE quota_requests ADD COLUMN request_hash TEXT NOT NULL DEFAULT '';
