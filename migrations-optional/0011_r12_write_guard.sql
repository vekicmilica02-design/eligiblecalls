-- Remediation 12, optional and owner-controlled (decision D10; finding IA-05). NOT applied by default.
-- Apply only after the status migration has completed for every organisation. From then on a profile version can be
-- written only by code that builds Remediation 12 versions (profile._schema = 12). Code from before Remediation 12
-- (for example an emergency rollback to main) can still read every profile, but its profile saves fail instead of
-- silently deleting _sources, _identityRev, legalName, registeredOffice and the trust records.
-- To lift the guard (owner decision): DROP TRIGGER profile_versions_r12_only;
-- D1 support for triggers is REQUIRES REMOTE D1 VALIDATION (lab experiment E-M4).
CREATE TRIGGER IF NOT EXISTS profile_versions_r12_only
BEFORE INSERT ON profile_versions
WHEN json_valid(NEW.profile) = 0 OR json_extract(NEW.profile, '$._schema') IS NOT 12
BEGIN
  SELECT RAISE(ABORT, 'r12_write_guard: profile version without _schema 12');
END;
