#!/usr/bin/env bash
# Remediation 12 D1 lab, run by the owner. Needs: this repository at the release branch, Node 22, and
# `npx wrangler login` done for the Cloudflare account. Creates and uses only two databases named
# eligiblecalls-r12-lab-<time>-a and -b; every create, execute and delete checks the name first and refuses anything
# else, the production database calldar included.
#   bash docs/r12/d1-lab/run-lab.sh              run the lab; delete both lab databases at the end (also when interrupted)
#   bash docs/r12/d1-lab/run-lab.sh --keep       keep the lab databases (delete commands are printed)
#   bash docs/r12/d1-lab/run-lab.sh --with-0011  also apply the optional write guard 0011 to lab A and check it (L8, D10)
# Results: d1-lab-results/<lab name>/results.txt; every check is PASS, FAIL, SKIPPED or NOT RUN. The exit status is
# non-zero when a required check fails or cannot be read.
#
# Lab A: schema.sql, then the lab worker (docs/r12/d1-lab/worker.mjs) under `wrangler dev --remote`, which runs on
#        Cloudflare against lab A: L1, L2, L4 to L7, L11, A1 atomicity, C1 concurrency, R1 retry, F1 failure handling.
#        Called five times. L8 only with --with-0011.
# Lab B: the migration chain on an empty database: 0001 to 0010, rows added, then 0012 (L9, L10), 0012 a second time
#        (expected to fail with "duplicate column", F-08), and the resulting schema next to lab A's.
# Not in this script: L3 (claim row only at the base version; needs seeded rows) and L12 (Workers CPU benchmark).
set -euo pipefail
cd "$(dirname "$0")/../../.."
LAB="eligiblecalls-r12-lab-$(date -u +%Y%m%d%H%M)"
case "$LAB" in eligiblecalls-r12-lab-*) ;; *) echo "refusing: unexpected lab name"; exit 1 ;; esac
OUT="d1-lab-results/$LAB"; mkdir -p "$OUT"; R="$OUT/results.txt"
W="npx --yes wrangler@4"
KEEP=0; WITH0011=0
for a in "$@"; do case "$a" in --keep) KEEP=1 ;; --with-0011) WITH0011=1 ;; --cleanup) ;; *) echo "unknown option $a"; exit 2 ;; esac; done
FAILS=0; CREATED=(); DEV=""
say() { echo "== $*" | tee -a "$R"; }
res() { echo "$1 $2${3:+: $3}" | tee -a "$R"; [ "$1" = "FAIL" ] && FAILS=$((FAILS + 1)); return 0; }
islab() { case "$1" in "$LAB"-a|"$LAB"-b) [ "$1" != "calldar" ] ;; *) return 1 ;; esac; }
guard() { islab "$1" || { echo "refusing: $1 is not a lab database of this run"; exit 1; }; }
dbid() { $W d1 list --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const x=JSON.parse(s).find(d=>d.name===process.argv[1]);process.stdout.write(x?(x.uuid||x.database_id||''):'')})" "$1"; }
exe() { local db="$1"; shift; guard "$db"; $W d1 execute "$db" --remote -y "$@"; }
mk() { guard "$1"; $W d1 create "$1" >> "$OUT/create.log" 2>&1; CREATED+=("$1"); }
finish() {
  local code=$?
  [ -n "$DEV" ] && kill "$DEV" 2>/dev/null || true
  if [ "$KEEP" = 1 ]; then
    [ ${#CREATED[@]} -gt 0 ] && { say "lab databases kept; to delete them:"; for d in "${CREATED[@]}"; do echo "  npx wrangler d1 delete $d -y" | tee -a "$R"; done; }
  else
    for d in "${CREATED[@]}"; do guard "$d"; $W d1 delete "$d" -y >> "$OUT/cleanup.log" 2>&1 && echo "deleted $d" | tee -a "$R" || echo "NOT deleted $d (delete it by hand: npx wrangler d1 delete $d -y)" | tee -a "$R"; done
  fi
  if [ "$code" != 0 ]; then echo "RESULT: INCOMPLETE (stopped with status $code)" | tee -a "$R"; exit "$code"; fi
  if [ "$FAILS" -gt 0 ]; then echo "RESULT: FAIL ($FAILS required checks failed)" | tee -a "$R"; exit 1; fi
  echo "RESULT: PASS (required checks; L3 and L12 NOT RUN$( [ "$WITH0011" = 1 ] || echo ', L8 SKIPPED'))" | tee -a "$R"
}
trap finish EXIT
trap 'exit 130' INT TERM

say "lab $LAB  started $(date -u +%FT%TZ)  wrangler $($W --version 2>/dev/null | tail -1)  git $(git rev-parse --short HEAD 2>/dev/null || echo '?')"

# ---- lab A
say "create lab A"; mk "$LAB-a"
IDA=$(dbid "$LAB-a"); [ -n "$IDA" ] || { echo "no id for $LAB-a"; exit 1; }
say "lab A id $IDA; apply schema.sql"
exe "$LAB-a" --file schema.sql >> "$OUT/schema-a.log" 2>&1 || { res FAIL "schema.sql on lab A" "see schema-a.log"; exit 1; }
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
for i in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:8791/" && break; sleep 2; done
for i in 1 2 3 4 5; do
  curl -s "http://127.0.0.1:8791/run" > "$OUT/run-$i.json" || true
  out=$(node -e "
    let j; try { j = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')); } catch { console.log('FAIL run' + process.argv[2] + ': no readable result'); process.exit(0); }
    for (const [k, v] of Object.entries(j)) if (!k.endsWith('_seed')) console.log((v && v.ok === true ? 'PASS' : 'FAIL') + ' run' + process.argv[2] + ' ' + k);
  " "$OUT/run-$i.json" "$i")
  [ -n "$out" ] || out="FAIL run$i: empty result"
  while read -r st rest; do res "$st" "$rest"; done <<< "$out"
done
if [ "$WITH0011" = 1 ]; then
  say "L8 (lab A only, --with-0011): optional write guard 0011, then a version without _schema 12"
  exe "$LAB-a" --file migrations-optional/0011_r12_write_guard.sql >> "$OUT/l8.log" 2>&1 || res FAIL "L8 apply 0011" "see l8.log"
  curl -s "http://127.0.0.1:8791/l8" > "$OUT/l8.json" || true
  node -e "try { const j = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')); process.exit(j && j.ok === true ? 0 : 1); } catch { process.exit(1); }" "$OUT/l8.json" && res PASS L8 || res FAIL L8 "$(head -c 300 "$OUT/l8.json")"
else
  res SKIPPED L8 "optional 0011 not applied (run with --with-0011)"
fi
kill "$DEV" 2>/dev/null || true; DEV=""

# ---- lab B
say "create lab B (migration chain)"; mk "$LAB-b"
for f in migrations/0001_usage.sql migrations/0002_org.sql migrations/0003_ideas.sql migrations/0004_access.sql migrations/0005_reports.sql \
         migrations/0006_official_checks.sql migrations/0007_profile_translations.sql migrations/0008_ai_cache.sql migrations/0009_r12_trust.sql migrations/0010_r12_quota.sql; do
  if exe "$LAB-b" --file "$f" >> "$OUT/chain.log" 2>&1; then res PASS "L9 $f"; else res FAIL "L9 $f" "see chain.log"; fi
done
say "L10 rows before 0012"
exe "$LAB-b" --command "INSERT INTO organizations (id, name, created_by, created_at, updated_at, profile_version) VALUES ('lab-o', 'Lab', 'u', 0, 0, 0); INSERT INTO assistant_claims (id, org_id, user_id, field, value, value_hash, sources, quotes, basis, profile_version, apv, gp, status, created_at, updated_at) VALUES ('lab-c', 'lab-o', 'u', 'mission', 'x', 'h', '[]', '[]', '[{\"k\":\"doc\"}]', 0, 13, 'g', 'pending', 0, 0); INSERT INTO quota_requests (id, idem_key, op, user_id, org_id, uses_idea_run, org_day, status, commit_token, created_at, updated_at) VALUES ('lab-q', 'k', 'ideas', 'u', 'lab-o', 0, 'd', 'reserved', NULL, 0, 0);" >> "$OUT/l10.log" 2>&1 \
  && res PASS "L10 rows added" || res FAIL "L10 rows" "see l10.log"
if exe "$LAB-b" --file migrations/0012_r12_closure_columns.sql >> "$OUT/l10.log" 2>&1; then res PASS "L10 0012 on tables with rows"; else res FAIL "L10 0012" "see l10.log"; fi
exe "$LAB-b" --json --command "SELECT name, (SELECT group_concat(name) FROM pragma_table_info('assistant_claims') WHERE name IN ('supported','support')) AS ac, (SELECT group_concat(name) FROM pragma_table_info('quota_requests') WHERE name = 'request_hash') AS qr, (SELECT supported FROM assistant_claims WHERE id = 'lab-c') AS sup, (SELECT request_hash FROM quota_requests WHERE id = 'lab-q') AS rh FROM sqlite_master WHERE name = 'assistant_claims'" > "$OUT/l10-columns.json" 2>&1 || true
cat "$OUT/l10-columns.json" >> "$R"
grep -q '"ac": *"supported,support"\|"ac": *"support,supported"' "$OUT/l10-columns.json" && grep -q '"qr": *"request_hash"' "$OUT/l10-columns.json" && res PASS "L10 columns present" || res FAIL "L10 columns" "see l10-columns.json"
if exe "$LAB-b" --file migrations/0012_r12_closure_columns.sql >> "$OUT/l9-second.log" 2>&1; then res FAIL "L9 0012 second run" "applied, expected duplicate column"; elif grep -qi "duplicate column" "$OUT/l9-second.log"; then res PASS "L9 0012 second run refused (duplicate column, F-08)"; else res FAIL "L9 0012 second run" "failed for another reason, see l9-second.log"; fi
say "schemas (lab A from schema.sql, lab B from the chain)"
exe "$LAB-a" --json --command "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name" > "$OUT/schema-a.json" 2>&1 || true
exe "$LAB-b" --json --command "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name" > "$OUT/schema-b.json" 2>&1 || true
echo "schema-a.json and schema-b.json written" | tee -a "$R"

res "NOT RUN" L3 "claim row only at the base version (needs seeded rows; A1 covers batch atomicity)"
res "NOT RUN" L12 "Workers CPU benchmark (separate, docs/r12/d1-lab/README.md)"
say "finished $(date -u +%FT%TZ). Send the folder $OUT (or $R and the run-*.json files)."
