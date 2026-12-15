#!/usr/bin/env bash
# Remediation 12: read-only inventory of the production database and the Pages project (13 December 2026), run by the
# owner with `npx wrangler login` done. Every SQL statement here is a SELECT; the script refuses any other. It writes
# nothing to any database and changes no setting.
#   bash docs/r12/prod-inventory.sh [database name, default calldar] [Pages project, default eligiblecalls]
# Writes prod-inventory-<time>/ ; send that folder back. It holds counts and schema names only, no member data.
set -euo pipefail
DB="${1:-calldar}"; PROJECT="${2:-eligiblecalls}"
OUT="prod-inventory-$(date -u +%Y%m%d%H%M)"; mkdir -p "$OUT"; R="$OUT/inventory.txt"
W="npx --yes wrangler@4"
q() {   # q <name> <SELECT ...>: one read-only statement, JSON output
  local name="$1" sql="$2"
  case "$(echo "$sql" | tr -s ' ' | sed 's/^ *//' | cut -c1-6 | tr a-z A-Z)" in SELECT) ;; *) echo "refusing a statement that is not a SELECT: $name"; exit 1 ;; esac
  case "$sql" in *";"*) echo "refusing more than one statement: $name"; exit 1 ;; esac
  echo "== $name" >> "$R"
  if $W d1 execute "$DB" --remote --json --command "$sql" > "$OUT/$name.json" 2> "$OUT/$name.err"; then
    node -e "const j=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const r=(Array.isArray(j)?j:[j]).flatMap(x=>x.results||[]);console.log(JSON.stringify(r))" "$OUT/$name.json" >> "$R"
  else echo "error: $(tail -2 "$OUT/$name.err" | tr '\n' ' ')" >> "$R"; fi
}
echo "inventory of $DB and Pages project $PROJECT, $(date -u +%FT%TZ), wrangler $($W --version 2>/dev/null | tail -1)" > "$R"
echo "== d1 list" >> "$R"; $W d1 list --json > "$OUT/d1-list.json" 2>&1 || true
node -e "const j=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));for(const d of j)console.log(d.name, d.uuid||d.database_id||'', d.created_at||'')" "$OUT/d1-list.json" >> "$R" 2>&1 || cat "$OUT/d1-list.json" >> "$R"
echo "== d1 info" >> "$R"; $W d1 info "$DB" --json >> "$R" 2>&1 || true
echo "== time travel (current bookmark; read-only)" >> "$R"; $W d1 time-travel info "$DB" --json >> "$R" 2>&1 || true
echo "== Pages deployments (latest)" >> "$R"; $W pages deployment list --project-name "$PROJECT" > "$OUT/pages-deployments.txt" 2>&1 || true; head -20 "$OUT/pages-deployments.txt" >> "$R"

q objects "SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name"
q r12_tables "SELECT name FROM sqlite_master WHERE name IN ('claim_confirmations','assistant_claims','sentence_attestations','source_attestations','quota_requests')"
q r12_org_columns "SELECT name FROM pragma_table_info('organizations') WHERE name IN ('identity_rev','r12_migrated_at','r12_batch')"
q r12_version_columns "SELECT name FROM pragma_table_info('profile_versions') WHERE name = 'write_token'"
q r12_claim_columns "SELECT name FROM pragma_table_info('assistant_claims') WHERE name IN ('supported','support')"
q r12_quota_columns "SELECT name FROM pragma_table_info('quota_requests') WHERE name = 'request_hash'"
q write_guard_trigger "SELECT name FROM sqlite_master WHERE type = 'trigger'"
q d1_migrations_table "SELECT name FROM sqlite_master WHERE name = 'd1_migrations'"
q counts "SELECT (SELECT count(*) FROM organizations) AS organizations, (SELECT count(*) FROM profile_versions) AS profile_versions, (SELECT count(*) FROM org_members) AS members, (SELECT count(*) FROM extractions) AS extractions, (SELECT count(*) FROM users) AS users"
q current_schema "SELECT json_extract(v.profile, '\$._schema') AS schema, count(*) AS n FROM organizations o JOIN profile_versions v ON v.org_id = o.id AND v.version = o.profile_version GROUP BY 1"
q current_markers "SELECT count(*) AS current_profiles, sum(v.profile LIKE '%\"_trusted\"%') AS with_trusted_key, sum(v.profile LIKE '%\"matched\"%') AS with_matched, sum(v.profile LIKE '%member_confirmed%') AS with_member_confirmed, sum(v.profile LIKE '%\"_meta\"%') AS with_meta FROM organizations o JOIN profile_versions v ON v.org_id = o.id AND v.version = o.profile_version"
q organisations_without_version "SELECT count(*) AS n FROM organizations WHERE profile_version = 0 OR profile_version IS NULL"
if grep -q '"d1_migrations"' "$OUT/d1_migrations_table.json" 2>/dev/null; then q d1_migrations "SELECT * FROM d1_migrations ORDER BY id"; fi
echo "finished $(date -u +%FT%TZ). Also note from the dashboard: Pages project $PROJECT, Settings, Bindings: which D1 database the Preview environment uses." >> "$R"
echo "written: $OUT (send it back)"
