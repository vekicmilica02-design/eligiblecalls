# Project Generator: tests against a local server

Not part of `npm test`. Fictional organisations only. Nothing is deployed and no Cloudflare setting is changed.

## 1. Checks of the test's own logic (no server, no model)

```bash
node test/live/harness.test.mjs
```

What it checks:
- **Numbers:** 150, 15%, 60,000 EUR, 1.5 and 2026, including Serbian 60.000 and 1,5.
- **Wrong labels:** numbers wrongly labelled as the member's or the profile's.
- **Adversarial case:** detection of the EU funding claim in P4.
- **Usage:** usage that could not be read is shown as missing, not as zero.
- **Secrets:** key values are removed from saved text.

## 2. Full run with the scripted model (no provider)

```bash
ADMIN_EMAILS=admin@example.test node test/e2e/server.mjs 8799 &
SERVER=$!
mkdir -p ~/eligiblecalls-test-results && cd ~/eligiblecalls-test-results
node <path to checkout>/test/live/pg-live-test.mjs mock 8799
kill $SERVER
```

The report is headed "SCRIPTED MODEL". Its answers say nothing about model quality.

## 3. Groq only (real provider, no Workers AI, no Cloudflare neurons)

Needs Node 20 or later, git and curl, a checkout of branch `project-generator-workspace`, and a Groq key in your own terminal. No Cloudflare login is needed for this mode: the server has no AI binding.

```bash
cd <path to checkout>
git checkout project-generator-workspace && git pull
export GROQ_API_KEY=...                 # typed in your terminal only; never in chat, GitHub or a file you commit
bash test/live/run-pg-live-test.sh groq
unset GROQ_API_KEY
```

### Results

Written to `~/eligiblecalls-test-results` (change it with `OUT_DIR=...`):

| File | Content |
|---|---|
| `pg-live-results-groq-<time>.json` and `.md` | For every case: its input, the answers given, every generated field with its source label, numbers grouped by source (member, profile, AI proposal, to confirm), label problems, the P4 verdict on the EU funding claim, latency, the model that answered, and the site's usage counters (or "NOT AVAILABLE"). |
| `pg-live-server-errors-groq.txt` | Provider failures from the server log. |

Send back these three files. The full server log is kept in the same folder with key values removed. Read it before sharing it.

### What the script does and undoes

1. Refuses to start if the checkout already has `wrangler.toml` or `.dev.vars`.
2. Copies `.git/info/exclude` and restores it byte for byte at the end.
3. Writes a temporary `wrangler.toml`:
   - the D1 database id is fake (`00000000-0000-0000-0000-00000000test`);
   - in mode `groq` there is no `[ai]` binding.
4. Writes a temporary `.dev.vars` with mode 600, holding the key and the local settings.
5. Starts `wrangler pages dev` on 127.0.0.1 in its own process group, with a local database in a new temporary folder.
6. Stops the whole process group at the end, also on Ctrl-C or an error.
7. Deletes:
   - `wrangler.toml` and `.dev.vars`;
   - `.wrangler/`, if the run created it;
   - the local database, unless `KEEP_STATE=1`.

### Groq use

Estimated per run:
- 8 developments and 6 idea requests;
- about 60,000 to 100,000 tokens, within Groq's free daily allowance (200,000 per model).

A separate free Groq key keeps the test away from the live site's allowance.

The site counts only answers it received. Requests a provider refused (for example 401 or 429) are not in the usage counters; they are listed in `pg-live-server-errors-groq.txt`.

## 4. Workers AI modes

`workers-ai` and `both` use the Cloudflare account's daily free neurons, shared with the live site. They run only with `CONFIRM_WORKERS_AI=1` and need `npx wrangler login`. Do not run them before the owner decides to.
