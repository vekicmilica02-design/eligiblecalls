-- Remediation 12: one authoritative record per generation request (Revision 4 section 7, Revision 5 section 12).
-- Additive only. The old counter users.idea_runs stays and is read as the count of free runs used before this table.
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
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((status = 'committed') = (commit_token IS NOT NULL)),
  CHECK ((op = 'project') = (target_id IS NOT NULL)),
  UNIQUE (user_id, op, idem_key));
CREATE INDEX IF NOT EXISTS quota_requests_org ON quota_requests (org_id, op, org_day, status);
CREATE INDEX IF NOT EXISTS quota_requests_user ON quota_requests (user_id, uses_idea_run, status);
