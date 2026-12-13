-- D1 schema. New databases: run this file. Existing databases: apply migrations/ in order
-- (npx wrangler d1 migrations apply calldar --remote), or paste the new migration into the D1 console.

-- Assistant usage counters (the tables that existed before Organization Intelligence).
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL, provider TEXT NOT NULL, neurons REAL NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, requests INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider)
);
CREATE TABLE IF NOT EXISTS visitor_usage (
  day TEXT NOT NULL, vhash TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, vhash)
);

-- Organization Intelligence: accounts, organisations, profiles, extraction results, AI usage.
-- Only additions; existing tables are untouched. Times are Unix milliseconds (UTC).
-- Uploaded documents are not stored: only the fields a user approved, with the file name as source.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,               -- lower case
  google_sub TEXT UNIQUE,                   -- Google account id ("sub"), set at Google sign-in
  created_at INTEGER NOT NULL,
  last_login_at INTEGER,
  lang TEXT NOT NULL DEFAULT 'en',
  terms_version TEXT NOT NULL,              -- privacy notice version accepted at sign-up
  terms_at INTEGER NOT NULL,
  news_opt_in INTEGER NOT NULL DEFAULT 0,   -- separate consent for news e-mails
  news_opt_in_at INTEGER,
  name TEXT,                                -- display name from the Google account (migration 0004)
  idea_runs INTEGER NOT NULL DEFAULT 0      -- project idea generations started by this user (migration 0004)
);

CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY,              -- SHA-256 of the token in the e-mailed link; the token itself is not stored
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  lang TEXT NOT NULL DEFAULT 'en',
  news_opt_in INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS login_tokens_email ON login_tokens (email, created_at);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,                 -- SHA-256 of the cookie value
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  day TEXT NOT NULL, key TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key)
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  profile_version INTEGER NOT NULL DEFAULT 0,
  identity_rev INTEGER NOT NULL DEFAULT 0,  -- identity revision high-water mark (migration 0009)
  r12_migrated_at INTEGER,                  -- status migration of Remediation 12 (migration 0009)
  r12_batch TEXT
);

CREATE TABLE IF NOT EXISTS org_members (
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  added_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX IF NOT EXISTS org_members_user ON org_members (user_id);

CREATE TABLE IF NOT EXISTS org_invites (
  org_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  invited_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, email)
);
CREATE INDEX IF NOT EXISTS org_invites_email ON org_invites (email);

CREATE TABLE IF NOT EXISTS profile_versions (
  org_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  profile TEXT NOT NULL,                    -- JSON, site/org/schema.js
  changed TEXT NOT NULL,                    -- JSON list of changed field ids
  changed_by TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  write_token TEXT,                         -- per-write token, read back to decide the outcome (migration 0009)
  PRIMARY KEY (org_id, version)
);
CREATE INDEX IF NOT EXISTS profile_versions_token ON profile_versions (org_id, write_token);

CREATE TABLE IF NOT EXISTS extractions (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('document', 'web')),
  source_name TEXT NOT NULL,                -- file name or page title
  source_url TEXT,
  fields TEXT NOT NULL,                     -- JSON: {field: {value, evidence, confidence, found}}
  status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'applied', 'discarded')),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  result TEXT                               -- JSON: what the automatic fill did (filled, conflicts, not applied) (migration 0004)
);
CREATE INDEX IF NOT EXISTS extractions_org ON extractions (org_id, created_at);

CREATE TABLE IF NOT EXISTS ai_usage (
  day TEXT NOT NULL, user_id TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id)
);
-- Organization Intelligence, phase 4: project ideas. Only additions; existing tables are untouched.
-- An idea belongs to one organisation and names one call (call_id = the call's id in site/data/calls.json).
-- Suggested ideas are replaced by the next generation; saved ideas stay until a member deletes them.

CREATE TABLE IF NOT EXISTS project_ideas (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,                   -- one generation run
  call_id TEXT NOT NULL,
  rank INTEGER NOT NULL,                    -- position in its generation run
  status TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'saved')),
  idea TEXT NOT NULL,                       -- JSON: title, concept, problem, solution, objectives, target groups, activities, results, partners, why it fits, fit ratings
  match TEXT,                               -- JSON: rule-based score and status at generation, concept fit, rank score
  notes TEXT,                               -- members' notes
  lang TEXT NOT NULL DEFAULT 'en',
  profile_version INTEGER NOT NULL,         -- profile version the idea was generated from
  call_title TEXT,
  call_deadline TEXT,
  model TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  proposal TEXT,                            -- JSON: detailed proposal for the PDF (migration 0004)
  evaluations TEXT                          -- JSON: Erasmus+ indicative evaluations by action (migration 0004)
);
CREATE INDEX IF NOT EXISTS project_ideas_org ON project_ideas (org_id, status, created_at);

-- Saved reports: snapshots of one call's eligibility assessment, kept per organisation (migration 0005).
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  call_key TEXT NOT NULL,
  call_title TEXT NOT NULL,
  programme TEXT,
  deadline TEXT,                            -- next deadline when saved (YYYY-MM-DD)
  score INTEGER NOT NULL,                   -- compatibility score 0-100 when saved
  status TEXT NOT NULL,                     -- eligible | potential | insufficient | ineligible
  profile_version INTEGER,                  -- profile version the assessment used
  data_generated TEXT,                      -- date of the call data
  data TEXT NOT NULL,                       -- JSON snapshot: call, assessment (checks, strengths, gaps, missing, next steps)
  note TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_org ON reports (org_id, created_at);

-- AI checks of a profile against a call's official eligibility text (migration 0006).
CREATE TABLE IF NOT EXISTS official_checks (
  org_id TEXT NOT NULL,
  call_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,         -- profile version the check was made with
  source_url TEXT,                          -- official document or page the text comes from
  source_title TEXT,
  source_verified TEXT,                     -- date the text was last read from the official source
  result TEXT NOT NULL,                     -- JSON: conditions (quote, result, field, reason), summary, language
  model TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, call_id)
);

-- Premium access: one row per request; the newest row of a user decides the user's access.
CREATE TABLE IF NOT EXISTS access_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  org_id TEXT,                              -- organisation the user was working in when asking
  service TEXT NOT NULL,                    -- what was asked for, e.g. 'project_ideas'
  plan TEXT,                                -- plan id from the subscription settings
  status TEXT NOT NULL CHECK (status IN ('pending_payment', 'payment_submitted', 'active', 'rejected', 'revoked', 'expired')),
  payment_ref TEXT,                         -- reference the user gave for the payment
  admin_note TEXT,
  requested_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at INTEGER,                          -- when the user reported the payment
  granted_at INTEGER,
  expires_at INTEGER,                       -- NULL = no end date
  decided_by TEXT,                          -- admin user id
  notified INTEGER NOT NULL DEFAULT 0,      -- admin e-mail sent
  notify_error TEXT
);
CREATE INDEX IF NOT EXISTS access_requests_user ON access_requests (user_id, requested_at);
CREATE INDEX IF NOT EXISTS access_requests_status ON access_requests (status, updated_at);

-- Settings the administrator edits in the admin dashboard (JSON values), e.g. 'subscription'.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);

-- English copy of profile free text for matching (migration 0007).
CREATE TABLE IF NOT EXISTS profile_translations (
  org_id TEXT NOT NULL,
  field TEXT NOT NULL,                      -- description | mission | objectives | expertise
  text_en TEXT NOT NULL,                    -- the English copy
  source_hash TEXT NOT NULL,                -- fingerprint of the original text the copy was made from or edited against
  source_lang TEXT,                         -- language of the original (sr, other), detected without a model
  from_version INTEGER NOT NULL,            -- profile version the copy was made from
  edited INTEGER NOT NULL DEFAULT 0,        -- 1 = written or changed by a user; never replaced automatically
  model TEXT,                               -- model that made an automatic copy
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, field)
);

-- Stored AI answers for document and web-page extraction (migration 0008), so the same text read again uses no AI action
-- (src/org/ai.js). One row per organisation and prompt fingerprint; rows older than AI_CACHE_DAYS (default 30) are
-- not used and are removed over time. The answer can quote the organisation's documents, so rows are deleted with
-- the organisation.

CREATE TABLE IF NOT EXISTS ai_cache (
  org_id TEXT NOT NULL,
  key TEXT NOT NULL,                        -- SHA-256 of the agent, output limit and the full prompt
  agent TEXT NOT NULL,                      -- extract | research
  text TEXT NOT NULL,                       -- the model's answer
  model TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, key)
);
CREATE INDEX IF NOT EXISTS ai_cache_created ON ai_cache (created_at);

-- Remediation 12 (migrations 0009 and 0010)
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
  supported INTEGER NOT NULL DEFAULT 0 CHECK (supported IN (0, 1)),   -- review F-15: quotes, sentences and numbers checked
  support TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(support)),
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

CREATE TABLE IF NOT EXISTS quota_requests (
  id TEXT PRIMARY KEY,
  idem_key TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('ideas', 'project')),
  user_id TEXT NOT NULL,
  org_id TEXT NOT NULL,
  target_id TEXT,
  uses_idea_run INTEGER NOT NULL CHECK (uses_idea_run IN (0, 1)),
  org_day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'committed', 'released')),
  commit_token TEXT,
  request_hash TEXT NOT NULL DEFAULT '',   -- review F-13: a reused key must name the same request
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((status = 'committed') = (commit_token IS NOT NULL)),
  CHECK ((op = 'project') = (target_id IS NOT NULL)),
  UNIQUE (user_id, op, idem_key));
CREATE INDEX IF NOT EXISTS quota_requests_org ON quota_requests (org_id, op, org_day, status);
CREATE INDEX IF NOT EXISTS quota_requests_user ON quota_requests (user_id, uses_idea_run, status);
