#!/usr/bin/env bash
# Remediation 12 D1 lab, run by the owner (13 December 2026). Needs: this repository checked out at the release branch,
# Node 22, and `npx wrangler login` done for the Cloudflare account. Touches only databases this script creates, named
# eligiblecalls-r12-lab-<time>-a and -b. It never names or opens the production database (calldar).
#   bash docs/r12/d1-lab/run-lab.sh            run the lab, keep the two lab databases (delete commands are printed)
#   bash docs/r12/d1-lab/run-lab.sh --cleanup  also delete the two lab databases at the end
# Writes everything to d1-lab-results/<lab name>/ ; send that folder (or results.txt) back.
#
# Lab A: schema.sql, then the lab worker (docs/r12/d1-lab/worker.mjs) under `wrangler dev --remote`, which runs on
#        Cloudflare against lab A: L1, L2, L4 to L7, L11, A1 atomicity, C1 concurrency, R1 retry, F1 failure handling.
#        Called five times. Then the optional write guard 0011 is applied to lab A only and checked (L8, for D10).
# Lab B: the migration chain on an empty database: 0001 to 0010, rows added, then 0012 (L9, L10), 0012 a second time
#        (expected to fail with "duplicate column", F-08), and the resulting schema next to lab A's.
set -euo pipefail
cd "$(dirname "$0")/../../.."
LAB="eligiblecalls-r12-lab-$(date -u +%Y%m%d%H%M)"
case "$LAB" in eligiblecalls-r12-lab-*) ;; *) echo "refusing: unexpected lab name"; exit 1 ;; esac
OUT="d1-lab-results/$LAB"; mkdir -p "$OUT"; R="$OUT/results.txt"
W="npx --yes wrangler@4"
say() { echo "== $*" | tee -a "$R"; }
dbid() { $W d1 list --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const x=JSON.parse(s).find(d=>d.name===process.argv[1]);process.stdout.write(x?(x.uuid||x.database_id||''):'')})" "$1"; }
exe() { local db="$1"; shift; case "$db" in "$LAB"-a|"$LAB"-b) ;; *) echo "refusing: $db is not a lab database"; exit 1 ;; esac; $W d1 execute "$db" --remote -y "$@"; }

say "lab $LAB  started $(date -u +%FT%TZ)  wrangler $($W --version 2>/dev/null | tail -1)  git $(git rev-parse --short HEAD 2>/dev/null || echo '?')"

# ---- lab A
say "create lab A"; $W d1 create "$LAB-a" >> "$OUT/create.log" 2>&1
IDA=$(dbid "$LAB-a"); [ -n "$IDA" ] || { echo "no id for $LAB-a"; exit 1; }
say "lab A id $IDA; apply schema.sql"
exe "$LAB-a" --file schema.sql >> "$OUT/schema-a.log" 2>&1 && echo "schema.sql applied" | tee -a "$R"
cat > "$OUT/wrangler.lab.toml" <<TOML
name = "eligiblecalls-r12-lab"
main = "../../docs/r12/d1-lab/worker.mjs"
compatibility_date = "2026-09-01"
[[d1_databases]]
binding = "DB"
database_name = "$LAB-a"
database_id = "$IDA"
TOML
say "lab worker (wrangler dev --remote, lab A only)"
$W dev -c "$OUT/wrangler.lab.toml" --remote --port 8791 > "$OUT/dev.log" 2>&1 & DEV=$!
trap 'kill $DEV 2>/dev/null || true' EXIT
for i in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:8791/" && break; sleep 2; done
for i in 1 2 3 4 5; do
  curl -s "http://127.0.0.1:8791/run" > "$OUT/run-$i.json" || true
  node -e "const j=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));console.log('run '+process.argv[2]+': '+Object.entries(j).filter(([k])=>!k.endsWith('_seed')).map(([k,v])=>k+'='+(v.ok?'ok':'FAIL')).join(' '))" "$OUT/run-$i.json" "$i" 2>&1 | tee -a "$R"
done
say "L8 (lab A only): optional write guard 0011, then a version without _schema 12"
exe "$LAB-a" --file migrations-optional/0011_r12_write_guard.sql >> "$OUT/l8.log" 2>&1 && echo "0011 applied to lab A" | tee -a "$R"
curl -s "http://127.0.0.1:8791/l8" > "$OUT/l8.json" || true; cat "$OUT/l8.json" | tee -a "$R"; echo | tee -a "$R"
kill $DEV 2>/dev/null || true; trap - EXIT

# ---- lab B
say "create lab B (migration chain)"; $W d1 create "$LAB-b" >> "$OUT/create.log" 2>&1
for f in migrations/0001_usage.sql migrations/0002_org.sql migrations/0003_ideas.sql migrations/0004_access.sql migrations/0005_reports.sql \
         migrations/0006_official_checks.sql migrations/0007_profile_translations.sql migrations/0008_ai_cache.sql migrations/0009_r12_trust.sql migrations/0010_r12_quota.sql; do
  if exe "$LAB-b" --file "$f" >> "$OUT/chain.log" 2>&1; then echo "L9 $f: applied" | tee -a "$R"; else echo "L9 $f: FAILED (see chain.log)" | tee -a "$R"; fi
done
say "L10 rows before 0012"
exe "$LAB-b" --command "INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-o', 'Lab', 'u', 0, 0, 0); INSERT INTO assistant_claims (id, org_id, user_id, field, value, value_hash, sources, quotes, basis, profile_version, apv, gp, status, created_at, updated_at) VALUES ('lab-c', 'lab-o', 'u', 'mission', 'x', 'h', '[]', '[]', '[{\"k\":\"doc\"}]', 0, 13, 'g', 'pending', 0, 0); INSERT INTO quota_requests (id, idem_key, op, user_id, org_id, uses_idea_run, org_day, status, commit_token, created_at, updated_at) VALUES ('lab-q', 'k', 'ideas', 'u', 'lab-o', 0, 'd', 'reserved', NULL, 0, 0);" >> "$OUT/l10.log" 2>&1 \
  && echo "L10 rows added" | tee -a "$R" || echo "L10 rows: FAILED (see l10.log)" | tee -a "$R"
if exe "$LAB-b" --file migrations/0012_r12_closure_columns.sql >> "$OUT/l10.log" 2>&1; then echo "L10 0012 on tables with rows: applied" | tee -a "$R"; else echo "L10 0012: FAILED (see l10.log)" | tee -a "$R"; fi
exe "$LAB-b" --json --command "SELECT name, (SELECT group_concat(name) FROM pragma_table_info('assistant_claims') WHERE name IN ('supported','support')) AS ac, (SELECT group_concat(name) FROM pragma_table_info('quota_requests') WHERE name = 'request_hash') AS qr, (SELECT supported FROM assistant_claims WHERE id = 'lab-c') AS sup, (SELECT request_hash FROM quota_requests WHERE id = 'lab-q') AS rh FROM sqlite_master WHERE name = 'assistant_claims'" > "$OUT/l10-columns.json" 2>&1 || true
cat "$OUT/l10-columns.json" >> "$R"
if exe "$LAB-b" --file migrations/0012_r12_closure_columns.sql >> "$OUT/l9-second.log" 2>&1; then echo "L9 0012 second run: APPLIED (unexpected)" | tee -a "$R"; else echo "L9 0012 second run: failed as expected: $(grep -io 'duplicate column[^"]*' "$OUT/l9-second.log" | head -1)" | tee -a "$R"; fi
say "schemas (lab A from schema.sql, lab B from the chain)"
exe "$LAB-a" --json --command "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name" > "$OUT/schema-a.json" 2>&1 || true
exe "$LAB-b" --json --command "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name" > "$OUT/schema-b.json" 2>&1 || true
echo "schema-a.json and schema-b.json written" | tee -a "$R"

if [ "${1:-}" = "--cleanup" ]; then
  say "delete the two lab databases"; $W d1 delete "$LAB-a" -y >> "$OUT/cleanup.log" 2>&1 || true; $W d1 delete "$LAB-b" -y >> "$OUT/cleanup.log" 2>&1 || true
else
  say "lab databases kept; to delete them later:"; echo "  npx wrangler d1 delete $LAB-a -y && npx wrangler d1 delete $LAB-b -y" | tee -a "$R"
fi
say "finished $(date -u +%FT%TZ). Send the folder $OUT (or $R and the run-*.json files)."
