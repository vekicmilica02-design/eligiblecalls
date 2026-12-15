-- Remediation 12: member actions, claim records, attestations, monotonic identity revision, write tokens.
-- Additive only: no existing column or row changes. Safe to apply before the Remediation 12 code (code that predates
-- it ignores the new tables and columns).

-- A per-write token on each profile version: the outcome of a save is decided by reading the token back (IA-14).
ALTER TABLE profile_versions ADD COLUMN write_token TEXT;
CREATE INDEX IF NOT EXISTS profile_versions_token ON profile_versions (org_id, write_token);

-- Identity revision high-water mark (IA-05): kept outside the profile JSON, so a version written by older code that
-- drops profile._identityRev cannot make the revision start again from zero.
ALTER TABLE organizations ADD COLUMN identity_rev INTEGER NOT NULL DEFAULT 0;
-- Status migration of the organisation (Remediation 12 section 5): when it completed and under which batch.
ALTER TABLE organizations ADD COLUMN r12_migrated_at INTEGER;
ALTER TABLE organizations ADD COLUMN r12_batch TEXT;

-- One row per confirmed claim or confirmed legacy value: immutable evidence that survives run deletion.
CREATE TABLE IF NOT EXISTS claim_confirmations (
  org_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('run', 'assistant', 'legacy')),
  origin_id TEXT NOT NULL,
  field TEXT NOT NULL,
  part INTEGER NOT NULL DEFAULT 0,
  tag TEXT NOT NULL DEFAULT '',
  value_hash TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('document', 'web', 'assistant', 'legacy')),
  source_name TEXT,
  source_key TEXT,
  sa_level TEXT NOT NULL DEFAULT 'SA0' CHECK (sa_level IN ('SA0', 'SA1', 'SA2')),
  base_version INTEGER NOT NULL,
  new_version INTEGER NOT NULL,
  result_trust TEXT NOT NULL CHECK (result_trust IN ('member_confirmed', 'member_declared')),
  apv INTEGER NOT NULL,
  gp TEXT NOT NULL,
  rev INTEGER NOT NULL,
  anchors TEXT NOT NULL,
  by_user TEXT NOT NULL,
  at INTEGER NOT NULL,
  write_token TEXT NOT NULL UNIQUE,
  CHECK ((origin = 'legacy') = (result_trust = 'member_declared')),
  CHECK (new_version = base_version + 1),
  PRIMARY KEY (org_id, origin, origin_id, field));

-- Assistant answers for one field: pending claims, with the full binding of every attested sentence in the model input.
CREATE TABLE IF NOT EXISTS assistant_claims (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  field TEXT NOT NULL,
  value TEXT NOT NULL,
  value_hash TEXT NOT NULL,
  question TEXT,
  sources TEXT NOT NULL,
  quotes TEXT NOT NULL,
  basis TEXT NOT NULL CHECK (json_valid(basis) AND json_type(basis) = 'array' AND json_array_length(basis) > 0),
  profile_version INTEGER NOT NULL,
  apv INTEGER NOT NULL,
  gp TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'dismissed', 'stale')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS assistant_claims_org ON assistant_claims (org_id, status);
CREATE INDEX IF NOT EXISTS assistant_claims_user ON assistant_claims (user_id);

-- One attested sentence: a member states that this one sentence is about the organisation and may be used when the
-- assistant writes text. Bound to the reading, the part, the sentence tag and the identity state it was made under.
CREATE TABLE IF NOT EXISTS sentence_attestations (
  org_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  tag TEXT NOT NULL,
  apv INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  anchors TEXT NOT NULL,
  nm TEXT NOT NULL,
  stmt TEXT NOT NULL,
  by_user TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (org_id, run_id, part, tag));

-- SA1: a member declares that a document (by fingerprint) or a website (by host) is the organisation's own. It confirms
-- nothing and admits nothing; shown as context only.
CREATE TABLE IF NOT EXISTS source_attestations (
  org_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('document', 'web')),
  stmt TEXT NOT NULL,
  apv INTEGER NOT NULL,
  by_user TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (org_id, source_key));
