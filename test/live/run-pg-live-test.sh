#!/usr/bin/env bash
# Project Generator test with a real AI provider on a local `wrangler pages dev` server (PR #50). Nothing is deployed
# and no Cloudflare setting is changed: the server listens on 127.0.0.1 and uses a LOCAL D1 database whose id is fake.
#
#   test/live/run-pg-live-test.sh <mode>          (run from anywhere inside the eligiblecalls checkout)
#
# mode:
#   groq        Groq only. No Workers AI binding, so no Cloudflare neurons are used. Needs GROQ_API_KEY.
#   workers-ai  Workers AI only. Uses the Cloudflare account's daily free neurons (shared with the live site).
#   both        Workers AI first, then Groq (the live site's order). Uses neurons too.
#   The last two run only with CONFIRM_WORKERS_AI=1.
#
# Read from the shell environment, never printed or written to the results:
#   GROQ_API_KEY            modes groq and both
#   CLOUDFLARE_ACCOUNT_ID   optional, only if the wrangler login has several accounts (an id, not a secret)
# Optional: PORT (default 8788), OUT_DIR (default ~/eligiblecalls-test-results), KEEP_STATE=1 keeps the local database,
#           PG_CALLS_A / PG_CALLS_B (comma-separated call ids for Generate Ideas).
set -euo pipefail
set +x
set -m   # background jobs get their own process group, so the server and its children can be stopped together

MODE="${1:?mode: groq | workers-ai | both}"
PORT="${PORT:-8788}"
case "$MODE" in groq) ;; workers-ai|both) [ "${CONFIRM_WORKERS_AI:-}" = "1" ] || { echo "Mode $MODE uses Workers AI neurons. Set CONFIRM_WORKERS_AI=1 to run it."; exit 2; } ;; *) echo "mode must be groq, workers-ai or both"; exit 2;; esac
if [ "$MODE" != "workers-ai" ] && [ -z "${GROQ_API_KEY:-}" ]; then echo "GROQ_API_KEY is not set in this shell."; exit 1; fi

# Git Bash / MSYS on Windows: signals do not reach the Windows node.exe that wrangler starts, so a server survived a
# finished run on 30 Nov 2026 and answered the next run on the same port. There the whole Windows process tree is
# stopped with taskkill.
IS_WINDOWS=0; case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) IS_WINDOWS=1 ;; esac
# Any HTTP answer counts, not only a healthy one.
port_answers() { curl -sS -o /dev/null -m 3 "http://127.0.0.1:${PORT}/api/health" 2>/dev/null; }
stale_server_help() {
  echo "Stop it first, then run the test again:"
  if [ "$IS_WINDOWS" = 1 ]; then
    echo "  netstat -ano | findstr :${PORT}        (the last column is the process id)"
    echo "  taskkill /PID <process id> /T /F"
  else
    echo "  lsof -i :${PORT}   (or: ss -ltnp | grep :${PORT})   then: kill <process id>"
  fi
  echo "That server may hold a provider key in memory from an earlier run."
}
if port_answers; then echo "Something already answers on 127.0.0.1:${PORT} (probably a server left from an earlier run). Refusing: the test would talk to it, not to this checkout."; stale_server_help; exit 1; fi

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
OUT_DIR="${OUT_DIR:-$HOME/eligiblecalls-test-results}"
STATE="$(mktemp -d "${TMPDIR:-/tmp}/eligiblecalls-local-db.XXXXXX")"
WRANGLER="${WRANGLER:-npx --yes wrangler@4}"
cd "$REPO"
echo "Harness and app commit: $(git rev-parse HEAD)$( [ -n "$(git status --porcelain --untracked-files=no)" ] && echo " (with local changes)")"
[ -e wrangler.toml ] && { echo "A wrangler.toml exists in the checkout. Refusing: it could point at the production database."; exit 1; }
[ -e .dev.vars ] && { echo "A .dev.vars exists in the checkout. Move it away first so this test cannot use other settings."; exit 1; }

# State to restore on exit: .git/info/exclude byte for byte, and whether .wrangler/ existed.
EXCL="$(git rev-parse --git-path info/exclude)"
EXCL_SAVED="$(mktemp)"; EXCL_EXISTED=0
if [ -e "$EXCL" ]; then cp -p "$EXCL" "$EXCL_SAVED"; EXCL_EXISTED=1; fi
WRANGLER_DIR_EXISTED=0; [ -e .wrangler ] && WRANGLER_DIR_EXISTED=1
SERVER_PID=""; LOG=""
stop_server() {
  [ -n "$SERVER_PID" ] || return 0
  if [ "$IS_WINDOWS" = 1 ] && [ -r "/proc/$SERVER_PID/winpid" ]; then
    taskkill //F //T //PID "$(cat "/proc/$SERVER_PID/winpid")" >/dev/null 2>&1
  fi
  kill -TERM -- "-$SERVER_PID" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 -- "-$SERVER_PID" 2>/dev/null || break; sleep 1; done
  kill -KILL -- "-$SERVER_PID" 2>/dev/null
}
cleanup() {
  set +e
  stop_server
  # After the server stopped, and also when the test failed: key values are removed from the server log, provider
  # failures are listed in their own file and counted at the end of the newest report of this mode.
  if [ -n "${LOG:-}" ] && [ -f "$LOG" ]; then
    node -e '
const fs = require("fs"); const [log, out, md] = process.argv.slice(1);
const keys = ["GROQ_API_KEY", "CEREBRAS_API_KEY", "CLOUDFLARE_API_TOKEN"].map((k) => process.env[k]).filter((v) => v && v.length > 8);
const clean = (s) => { for (const v of keys) s = s.split(v).join("[removed]"); return s.replace(/\bgsk_[A-Za-z0-9]{8,}/g, "gsk_[removed]").replace(/(Bearer\s+)[A-Za-z0-9._-]{8,}/g, "$1[removed]"); };
const text = clean(fs.readFileSync(log, "utf8")).replace(/\x1b\[[0-9;]*m/g, "");
fs.writeFileSync(log, text);
const lines = text.split("\n").filter((l) => /provider failed|ProviderError|bad_answer|ai_resting|ai_busy|timeout|exceeded| 429 | 5\d\d /.test(l));
fs.writeFileSync(out, lines.join("\n") + "\n");
// A log without request lines belongs to a server that answered nothing: the requests went to another process, and
// this log says nothing about them.
const requests = text.split("\n").filter((l) => /\b(GET|POST|PATCH|PUT|DELETE) \/\S* \d{3}\b/.test(l)).length;
if (!requests) {
  const w = "WARNING: the server log has no request lines. The requests of this run were answered by another process, so this log and the provider failures below do not describe them.";
  console.error(w);
  if (md && fs.existsSync(md)) fs.appendFileSync(md, "\n" + w + "\n");
}
if (md && fs.existsSync(md)) {
  const fails = lines.filter((l) => /provider failed/.test(l));
  const by = {}; for (const l of fails) { const m = l.match(/provider failed\s+(\S+)\s+(\S*)\s+(\S*)\s+(\S*)/); const k = m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(" ") : "other"; by[k] = (by[k] || 0) + 1; }
  fs.appendFileSync(md, clean("\n## Provider failures in the server log\n\n" + (fails.length
    ? "A failure followed by an answer from the next model in the chain is fallback, not a failed request. Counts by provider, model, code and status:\n\n" + Object.entries(by).map(([k, n]) => "- " + k + ": " + n).join("\n") + "\n"
    : "None.\n")));
}
' "$LOG" "$OUT_DIR/pg-live-server-errors-${MODE}.txt" "$(ls -t "$OUT_DIR"/pg-live-results-"${MODE}"-*.md 2>/dev/null | head -1)" || echo "WARNING: the server log could not be cleaned; read $LOG before sharing it."
  fi
  rm -f "$REPO/wrangler.toml" "$REPO/.dev.vars"
  if [ "$EXCL_EXISTED" = 1 ]; then cp -p "$EXCL_SAVED" "$EXCL"; else rm -f "$EXCL"; fi
  rm -f "$EXCL_SAVED"
  [ "$WRANGLER_DIR_EXISTED" = 0 ] && rm -rf "$REPO/.wrangler"
  [ "${KEEP_STATE:-}" = "1" ] || rm -rf "$STATE"
  if [ -n "$SERVER_PID" ] && kill -0 -- "-$SERVER_PID" 2>/dev/null; then echo "WARNING: server processes still running (process group $SERVER_PID)."; fi
  if [ -n "$SERVER_PID" ] && port_answers; then echo "WARNING: a server still answers on 127.0.0.1:${PORT} after the test."; stale_server_help; fi
}
trap cleanup EXIT INT TERM

# Temporary configuration, kept out of git while it exists. The database id is fake: even a mistaken --remote could
# not reach the production database.
mkdir -p "$(dirname "$EXCL")"
grep -qx "wrangler.toml" "$EXCL" 2>/dev/null || echo "wrangler.toml" >> "$EXCL"
{
  echo 'name = "eligiblecalls-local-test"'
  echo 'pages_build_output_dir = "site"'
  echo 'compatibility_date = "2026-09-01"'
  if [ "$MODE" != "groq" ]; then printf '\n[ai]\nbinding = "AI"\n'; fi
  printf '\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "eligiblecalls-local-test"\ndatabase_id = "00000000-0000-0000-0000-00000000test"\n'
} > wrangler.toml
# Settings for this server only (.dev.vars is in .gitignore). The key goes into this file, not onto a command line.
( umask 077
  { echo "DEV_LOGIN_LINKS=1"; echo "EMAIL_LOGIN=1"; echo "ADMIN_EMAILS=admin@example.test"; echo "SITE_URL=http://127.0.0.1:${PORT}"
    echo "AI_MODEL=@cf/meta/llama-4-scout-17b-16e-instruct"; echo "DAILY_NEURON_BUDGET=9000"
    if [ "$MODE" != "workers-ai" ]; then printf 'GROQ_API_KEY=%s\n' "$GROQ_API_KEY"; fi
  } > .dev.vars )

$WRANGLER d1 execute eligiblecalls-local-test --local --persist-to "$STATE" --file=schema.sql >/dev/null
echo "Local database ready (fake id, files under $STATE)."
mkdir -p "$OUT_DIR"
LOG="$OUT_DIR/pg-live-server-${MODE}.log"; : > "$LOG"
$WRANGLER pages dev site --ip 127.0.0.1 --port "$PORT" --persist-to "$STATE" --show-interactive-dev-session=false > "$LOG" 2>&1 &
SERVER_PID=$!
echo "Server starting on 127.0.0.1:${PORT} (process group $SERVER_PID) ..."
for _ in $(seq 1 60); do curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1 && break; sleep 2; done
curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null || { echo "Server did not start; see $LOG"; exit 1; }
# The health checks above must be in this server's log; otherwise another process took the port after the check.
sleep 1
grep -q "GET /api/health" "$LOG" || { echo "The server answering on 127.0.0.1:${PORT} is not the one this run started (its log has no request lines)."; stale_server_help; exit 1; }

TEST_STATUS=0
( cd "$OUT_DIR" && node "$HERE/pg-live-test.mjs" "$MODE" "$PORT" ) || TEST_STATUS=$?
echo "Done (test exit $TEST_STATUS). Results in $OUT_DIR: pg-live-results-${MODE}-*.json and .md, pg-live-server-errors-${MODE}.txt."
exit "$TEST_STATUS"
