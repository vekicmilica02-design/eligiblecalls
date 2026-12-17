# Eligible Calls

A public search site for open European funding calls from several official sources, with eligibility per country and a project-match assistant. Runs on free tiers: GitHub Actions fetches the data, Cloudflare Pages serves the site, and a Cloudflare Pages Function answers assistant questions with Workers AI (Groq as a fallback).

## How it works

```
every 2 hours                     GitHub Actions (your repository)
                                  ingest/fetch.py   EU Funding & Tenders Portal search API + topic details
                                  ingest/fetch_extra.py   other sources (see Sources), call pages checked
                                                    (calls open for submission, plus calls announced as forthcoming)
                                  ingest/build.py   eligibility, deadlines (17:00 Brussels), change log
                                  commits site/data/*.json if anything changed
                                          |
                                          v  (each data commit triggers a Cloudflare Pages build)
visitor ── eligiblecalls.pages.dev ──> Cloudflare Pages
                                  site/index.html + site/data/*.json   static, no request limit
                                  /api/chat   Pages Function: picks matching calls from site/data/index.json,
                                              asks Workers AI (or Groq), streams the answer back
                                  /api/health  is the assistant available today?
                                  D1 database  daily usage counters only (no messages, no IPs)
```

- The browser does search, filters, eligibility and countdowns itself. Calls close at 17:00 Brussels time on their deadline date, even if the page stays open.
- An open page checks for a new import every 15 minutes and loads it without a reload.
- The assistant never sees the whole catalogue. The function ranks the open calls against the question (and the attached document), drops calls the applicant's country is not eligible for, and sends the 8 best matches with their deadlines, funding and eligibility to the model. The model is told to recommend only those calls.

## Sources

| Source | What | How it is read | Call link | Eligibility |
|---|---|---|---|---|
| EU Funding & Tenders Portal, grant topics | EU programme calls (Horizon Europe, Digital Europe, Creative Europe, CERV, ...) | search API + topic details JSON | Portal topic page | official lists of participating countries + call rules |
| EU Funding & Tenders Portal, calls by EU-funded projects | financial support to third parties (cascade funding) | search API, type 8 | organiser page quoted in the Portal record; published only if it shows the call (title in the page, or most title words in the page and its title/heading; no forms, video meetings, login, events or news pages) | "check the call" |
| interreg.eu (Interact / keep.eu) | Interreg cross-border, transnational and interregional calls | public search index behind interreg.eu/calls-for-projects | programme's own call page | programme-area countries: eligible with a condition (regions); others: not eligible |
| eeagrants.org (Financial Mechanism Office) | EEA and Norway Grants calls | open-calls listing (HTML) | call page on eeagrants.org | beneficiary country: eligible; IS/LI/NO: check (partners); others: not eligible |
| ERA-LEARN | European partnerships' joint transnational calls | call calendar + call pages (HTML) | partnership's call page (or the ERA-LEARN page) | countries with a participating funder: eligible with a condition |
| ukri.org | UKRI funding opportunities | Funding Finder listing (HTML) + "Who can apply" on each page | ukri.org opportunity page | UK: eligible; others: not eligible where the page states UK eligibility |
| eit.europa.eu | EIT and KIC opportunities | opportunities listing (HTML) | opportunity page on eit.europa.eu | "check the call" |
| business.esa.int | ESA Business Applications funding | funding listing + pages (HTML) | funding page | countries listed on the page |
| inovacionifond.rs (Innovation Fund of Serbia) | programme calls (vouchers, grants, academy) | programme pages (HTML): "Javni poziv: Zatvoren / Otvoren do ..." and the deadline sentence | programme page | Serbia: eligible; others: not eligible where the page says applicants are registered in Serbia, otherwise "check the call" |
| mto.gov.rs (Ministry of Tourism and Youth) | calls for youth associations, local governments, tourism | "Konkursi" and "Javni pozivi" of the current and next year; call text from the page or the attached .docx/PDF | call page | as above |
| minljmpdd.gov.rs (Ministry for Human and Minority Rights and Social Dialogue) | calls for civil society organisations | "Konkursi i javni pozivi" (the ministry's "Kalendar konkursa" site disallows robots and is not read) | call page | as above |
| ras.gov.rs (Development Agency of Serbia) | grant programmes for companies (subsidised-loan schemes left out) | "Javni pozivi" | call page | as above |
| fondzanauku.gov.rs (Science Fund of Serbia) | research programme calls | "Pozivi" | call page | as above |

Deadline strings (ingest/deadlines.py, the site and the assistant read the same forms): `2026-11-30` = Portal grant topic, 17:00 Brussels; `2026-11-30T16:00|Europe/London` = time and zone stated by the source; `2026-11-30|~` = only a date is stated (kept open until 23:59 Brussels, labelled "time not stated").

Each source runs on its own. If one fails, its last good records are kept for up to 3 days and the About page and audit say so. Link checks are cached in `ingest/extra_state.json` (24 h for a pass, 6 h for a failure). Calls found in two sources are shown once (Portal first, then EIT, Interreg, EEA, ERA-LEARN, ESA, UKRI, project calls).

Serbian national sources (`ingest/sources/rs_*.py`, scope `rs`): the deadline is read from the call text in Latin or Cyrillic script (`ingest/sources/rs_dates.py`): only a date the text gives for submitting applications counts ("najkasnije do 15.06.2026. godine do 12.00 časova", "zaključno sa 26. novembrom", "od 5. do 20. maja"); a deadline given only as "N days from publication" is not used and the call is skipped. Job vacancies, results, decisions, working-group calls, procurement and loans are left out. Titles are shown in Latin script. Calls carry `scope: "rs"`; the site shows a "Where" filter and a "Serbia (national)" badge once such calls exist. Call pages are read at most once a day.

To add a source: write `ingest/sources/<name>.py` with `KEY`, `NAME` and `run(cache, fp_names)` returning records built with `common.record(...)` (see the existing modules), add the name to `SOURCES` in `ingest/fetch_extra.py`, and if it states eligible countries, map them in `extra_eligibility()` in `build.py`.

Considered and not imported (21 October 2026): COST (robots.txt blocks automated agents; one open call a year), EUREKA/Eurostars (bot challenge), Erasmus+ decentralised actions (no public data; fixed yearly deadlines), Western Balkans Fund (robots.txt disallows all), Council of Europe funds (403 to scripts), EURAXESS funding (blocks scripts; many reposts by a commercial aggregator), On the Move (no reuse terms: ask first), commercial aggregators such as fundsforNGOs (terms and copyright).

## What it costs

$5 a month: the Cloudflare account is on Workers Paid since 17 December 2026. Everything else stays within these free limits (checked 1 October 2026; Pages builds and repository visibility rechecked 29 November 2026; Workers plan 17 December 2026):

| Service | Free limit | Eligible Calls use |
|---|---|---|
| GitHub Actions | free in a public repository (this one is public); 2,000 minutes a month in a private one | 12 to 13 refresh runs a day, 3 to 8 minutes each: about 1,500 to 2,500 minutes a month, so a private repository would run out |
| Cloudflare Pages | 500 builds a month per account (preview builds of branches count too); 20,000 files per site; static requests unlimited | before 29 Nov 2026 about 12 data builds a day plus every development push: about 430 in November. Since then a refresh that changes only timestamps skips the build unless the last build is 6 hours old (`ingest/deploy_needed.py`): about 6 to 7 data builds a day. About 1,700 files |
| Pages Functions (Workers Paid, $5 a month) | 10 million requests a month, 30 million CPU ms a month, up to 30 s CPU per request (default), 10,000 subrequests per request | 2 requests per assistant message; a first organisation reading (website, statute, linked documents) uses tens to hundreds of ms of CPU per request |
| D1 (included in Workers Paid) | 25 billion rows read and 50 million written a month, 5 GB stored, 10 GB per database | a few rows per message |
| Workers AI | 10,000 neurons a day free; on Workers Paid $0.011 per 1,000 neurons above that (refused on the free plan) | about 180 neurons per message; a first organisation reading about 3,000 to 4,000. `DAILY_NEURON_BUDGET` (default 9,000) keeps the site under the free 10,000 |
| Groq (fallback) | limits per model (August 2026): gpt-oss-120b and gpt-oss-20b 200,000 tokens a day, 8,000 a minute (Groq shut down llama-3.3-70b-versatile and llama-3.1-8b-instant for free accounts on 16 August 2026) | 3,500 to 7,000 tokens per message; the two models in turn give about 100 messages a day, a few a minute |

CPU time: the free plan allowed 10 ms of CPU per request and stopped requests that went over it often (error 1102, `exceededCpu`). On 17 December 2026 a full organisation reading on the preview went over it, and for several minutes afterwards ordinary requests (the claims list, 24 ms) were stopped too. The account moved to Workers Paid that day. The code still avoids needless CPU (per-call files, call text kept with the draft), because CPU above 30 million ms a month is billed ($0.02 per million ms) and cold requests stay faster.

So the assistant handles roughly 200 messages a day for free (about 50 on Workers AI, 150 or more on the Groq chain). When all allowances are used, it says it is resting until 00:00 UTC (02:00 Brussels in summer, 01:00 in winter). Search and filters keep working. Each visitor can send 10 messages a day (`DAILY_VISITOR_LIMIT`).

When you outgrow it: on Workers Paid, Workers AI costs $0.011 per 1,000 neurons beyond the free 10,000 a day, about $0.002 per assistant message. 1,000 messages a day would be about $55 a month on top of the $5. Raising `DAILY_NEURON_BUDGET` above 10,000 (production plus preview) is what starts AI billing. Nothing else changes until the site has far more visitors.

Not used, and why: Gemini's free tier may not be used for apps offered to users in the EEA, Switzerland or the UK (Gemini API terms). Supabase free pauses after a week without activity. Netlify's free plan counts credits per deploy and would run out with deploys every 4 hours.

## Setup

You need a free GitHub account and a free Cloudflare account. About 30 minutes.

### 1. GitHub

1. Create a new repository. The live one, vekicmilica02-design/eligiblecalls, is **public**: Actions minutes are free without limit there, while a private repository's 2,000 free minutes a month are fewer than the refresh needs. GitHub stops the schedule of a public repository after 60 days without activity; the data commits keep it active.
2. Upload the contents of this folder to it (GitHub web: "uploading an existing file", or `git push`). Make sure the hidden `.github` folder is included: it holds the schedule. On a Mac, press Cmd+Shift+. in Finder to show hidden folders before dragging.
3. Repository **Settings → Actions → General → Workflow permissions**: choose **Read and write permissions** and save. The workflow needs this to commit new data.
4. **Actions** tab → **Refresh calls** → **Run workflow**. After 2 to 5 minutes it should finish green and commit `Data refresh …`. This first run also confirms that GitHub's servers can reach the EU Portal API. If it fails, open the run log; the error is printed there and GitHub emails you about failed runs.

### 2. Cloudflare Pages

The live project is **eligiblecalls** (eligiblecalls.pages.dev), connected to this repository through the Cloudflare Pages GitHub app. Every commit to `main`, including the data commits of the refresh workflow, starts a Pages build and deploys the site and the assistant (`functions/`).

To set it up again: **Workers & Pages → Create → Pages → Import an existing Git repository**, pick the repository (if it is not listed, add it to the "Cloudflare Workers and Pages" app under GitHub → Settings → Applications → Configure), Framework preset **None**, Build command empty, Build output directory **`site`**.

Refresh timer: GitHub delays or skips scheduled runs under load (in early November 2026 the 2-hour schedule ran only about 3 times a day), so the refresh is started by the Cloudflare Worker **eligiblecalls-refresh** (code in `worker/refresh-timer.js`, cron trigger `17 */2 * * *` UTC). It calls GitHub's workflow-dispatch API with the Worker secret `GITHUB_TOKEN`: a fine-grained token of vekicmilica02-design, repository eligiblecalls only, permission Actions: Read and write. The token in use was made without an expiry date; when you replace it, give it a one-year expiry and put a reminder in your calendar two weeks before. If the token is deleted or the Worker stops, the workflow's daily fallback schedule (04:53 UTC) still refreshes once a day. To replace the token: GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token (resource owner vekicmilica02-design, only the repository eligiblecalls, permission Actions: Read and write, expiry 1 year); then Workers & Pages → eligiblecalls-refresh → Settings → Variables and Secrets → edit `GITHUB_TOKEN` and paste it; then check that the next run at hh:17 (every 2 hours, UTC) shows in GitHub Actions as "Manually run"; only then delete the old token in GitHub. Runs started by the Worker show in GitHub as "Manually run by vekicmilica02-design".

Refresh frequency and builds: the workflow runs every 2 hours and commits only when something changed. Pages builds every commit to `main` unless its message contains `[CF-Pages-Skip]`. The workflow adds that mark when the commit changes nothing under `site/`, or only timestamps there (import time, "checked" dates) while the last build is less than 6 hours old (`ingest/deploy_needed.py`, `MAX_AGE_HOURS`). New, changed and closed calls always build at once. Keep preview builds off (Pages project → Settings → Builds → Branch control: preview branches **None**), because every pushed branch otherwise builds too and counts toward the 500.

Failed builds and runs: GitHub e-mails the account owner about failed workflow runs. For failed Pages builds, add a free notification: Cloudflare dashboard → Notifications → Add → Pages → "Deployment failure" (or "Project updates"), project eligiblecalls, e-mail vekicmilica02@gmail.com.

The workflow also has an optional Wrangler deploy step for a Direct Upload project (one created by dragging files into the dashboard). It is skipped unless the repository variable `CF_PAGES_PROJECT` and the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set. It is not needed with the Git connection above.

The previous project **calldar** (calldar.pages.dev, repository vekicmilica02-design/calldar) is no longer refreshed: its workflow was disabled on 21 October 2026.

### 3. Assistant

1. **D1**: the live project uses the existing database `calldar` (bound as `DB`). For a new one: dashboard → **Storage & Databases → D1 → Create**, open it → **Console**, paste the contents of `schema.sql`, run it.
2. Pages project → **Settings → Bindings** (older dashboards: Settings → Functions):
   - add **D1 database**: variable name `DB`, database `calldar`
   - add **Workers AI**: variable name `AI`
3. Pages project → **Settings → Variables and Secrets**, add:
   - `HASH_SALT`: any long random text, as a **secret** (used to count visitors without storing IPs)
   - optional: `DAILY_VISITOR_LIMIT` (default 10), `DAILY_NEURON_BUDGET` (default 9000), `AI_MODEL` (default `@cf/meta/llama-4-scout-17b-16e-instruct`)
4. **Deployments → … → Retry deployment**. Bindings and variables apply from the next deployment.
5. Open `https://<project>.pages.dev/api/health`. It should show `"chat":true`.

### 4. Groq fallback (optional, recommended)

1. Create a free account at console.groq.com → **API Keys → Create**.
2. Add it to the Pages project as a **secret** named `GROQ_API_KEY`, then redeploy.

Groq's free limits apply per model, so the assistant uses a chain of Groq models after Workers AI: openai/gpt-oss-120b and openai/gpt-oss-20b (`GROQ_FREE` in `src/providers.js`; llama-3.3-70b-versatile and llama-3.1-8b-instant were removed after Groq shut them down for free accounts on 16 August 2026). Token counts are estimated per script (`estTokens` in `site/org/lang.js`): non-ASCII letters such as Cyrillic count about 1.6 times more per character than English. Each model has its own daily counter in D1 (provider `groq:<model>`), stopped at 95% of its daily limit. A model whose per-minute limit is smaller than the request gets the question with 5 or 3 matching calls instead of 8. When Groq answers that a daily limit is reached, that model is marked spent until 00:00 UTC; when it answers that a per-minute limit is reached, the next model is tried, and if all are busy the visitor sees "Too many requests right now". The later models write weaker answers than gpt-oss-120b. Check the limits in the Groq console (Settings → Limits) if Groq changes its plans.

Optional: `GROQ_MODELS` replaces the chain, as `model:tokens_per_day:tokens_per_minute` separated by commas. `GROQ_MODEL` (with `GROQ_DAILY_TOKENS`) uses a single model, as before.

### 5. Your own domain (eligiblecalls.com)

1. Register eligiblecalls.com at any registrar (Cloudflare Registrar sells at cost).
2. Pages project → **Custom domains → Set up a domain**, enter `eligiblecalls.com`, and follow the DNS steps shown. If the domain is registered at Cloudflare, the records are added for you.
3. Add `eligiblecalls.com` to the Turnstile widget's hostnames if you use Turnstile.
4. Change `SITE_URL` (Pages variable) and the address in `site/robots.txt`, the canonical link in `site/index.html` and `SITE_URL` for `ingest/pages.py` (workflow `env`) to the new domain. In `site/_headers`, `Strict-Transport-Security` can then get `includeSubDomains` if every subdomain is HTTPS.

### 6. Bot protection (recommended once you share the link)

1. Cloudflare dashboard → **Turnstile → Add widget**, hostname `<project>.pages.dev` (and your own domain if you add one), mode **Managed**.
2. Put the **site key** in `site/config.js` (`turnstileSiteKey`) and commit.
3. Add the **secret key** to the Pages project as a secret named `TURNSTILE_SECRET`, then redeploy.

Without Turnstile, a script could use up the day's free allowance; the per-visitor limit slows that down but does not stop it.

The same secret protects the two other public AI endpoints, `/api/translate-text` and `/api/query-en` (`src/pass.js`). Stored translations are answered to everyone. A request that needs the model needs a signed-in session or a visitor pass: a cookie for 6 hours (`PASS_HOURS`) that the page gets from `/api/pass` after one invisible Turnstile check. Each pass may make `TEXT_TRANSLATIONS_PER_DAY` (80) and `SEARCH_TRANSLATIONS_PER_DAY` (30) model requests a day, and all anonymous model requests together `ANON_AI_PER_DAY` (400). The pass is signed with `PASS_SECRET` if set, else `HASH_SALT`.

## Keeping the data right

- **New participation restrictions.** When a call's official text limits participation (for example "participation is limited to legal entities established in Member States"), and the call is not yet in `CALL_RULES` in `ingest/build.py` or in `ingest/reviewed.json`, the build sets every non-EU country to "Check the call document" for that call and lists it in `ingest/review.md`. The workflow opens a GitHub issue titled "Calls with an unreviewed participation restriction". Read the call, then either add a rule to `CALL_RULES` (quote the official text) or add the id to `reviewed.json` if the programme list already gives the right answer.
- **New lists of participating countries.** Every Monday the workflow downloads the Commission's lists and compares their version line with the one in `build.py`. A new version opens an issue. Eligibility does not change automatically; update `PROGRAMMES` in `build.py` by hand.
- **Portal changes.** The search API is public but undocumented. If it changes, the workflow fails (GitHub emails you), the site keeps the last good data, and after 12 hours a warning about the data's age appears at the top of the page. The build refuses to publish if fewer than 20 open calls come back.
- **Not published:** EU external action calls (the PROSPECT page needs an EU Login, so the call page cannot be checked), and calls run by EU-funded projects whose organiser page could not be confirmed to show the call. See the About page.

## Files

```
.github/workflows/refresh.yml   schedule: every 2 hours, plus a weekly list check
ingest/fetch.py                 Portal search + topic details; only re-fetches topics whose checksum changed
ingest/fetch_extra.py           runs the other sources; writes ingest/extra.json (records) and ingest/extra_state.json (link-check cache)
ingest/sources/                 one module per source (cascade, interreg, eeagrants, eralearn, ukri, eit, esa) + common.py
ingest/deadlines.py             deadline string forms shared with the site and the assistant
ingest/build.py                 eligibility engine, deadlines, change log, chat index, audit
ingest/watch_lists.py           weekly check of the participating-country lists
ingest/reviewed.json            calls whose restriction text you have reviewed
ingest/state.json               checksums and topic details from the last run (written by the workflow)
site/index.html                 the page (markup, styles, the theme script)
site/app.js                     the page's application code (search, filters, call views, assistant, router)
site/config.js                  public settings (Turnstile site key)
site/_headers                   security and cache headers for Cloudflare Pages. No comment lines (Pages rejects them).
                                The Content-Security-Policy allows no inline scripts except the theme script at the top of
                                site/index.html, by its SHA-256 hash. After editing that script, put its new hash in
                                script-src: `npm test` (test/csp.test.js) fails and prints the hash to use.
                                (HSTS without includeSubDomains: pages.dev already redirects http:// and .dev is HSTS-preloaded;
                                other *.pages.dev sites are not ours. Keep this file free of comment lines.)
site/data/                      calls.json (complete), list.json (the page's first load: calls.json without the conditions texts),
                                conditions.json (loaded on demand), index.json, changes.json, programmes.json, taxonomy.json, audit.md
site/call/<id>/index.html       one static page per open or forthcoming call, for search engines (ingest/pages.py)
site/sitemap.xml, robots.txt, 404.html, static-page.css   search-engine files and the not-found page
ingest/pages.py                 writes site/call/ and site/sitemap.xml after each import
ingest/deploy_needed.py         decides whether a data commit needs a Pages build
.github/dependabot.yml          weekly update pull requests for the Actions (pinned to commit SHAs) and Python packages
functions/api/chat.js, health.js, pass.js  Pages Functions (thin wrappers)
src/                            assistant code: retrieval and prompt (core.js), providers, usage counters
schema.sql                      D1 tables
test/                           API tests, a local preview server, a sample import
```

## Organization Intelligence

Organisation accounts at `#org`: profile, document and website extraction, eligibility matching, Erasmus+ evaluation guidelines. Deployment steps: `DEPLOY-ORG-INTELLIGENCE.md`.

- Front end: `site/org/app.js` (ES module, reads the page's data through `window.EC`), `site/org/org.css`. Shared logic: `site/org/schema.js` (profile fields), `site/org/rules.js` (hard checks and weighted score), `site/org/call_rules.js` (call-specific requirements, each with its official sentence).
- API: `src/org/api.js` behind `functions/api/auth/[[path]].js`, `functions/api/me.js`, `functions/api/orgs/[[path]].js`, `functions/api/admin/[[path]].js`. Roles owner, editor, viewer.
- Sign-in: Google (`/api/auth/google`, OpenID Connect code flow with PKCE, scope `openid email profile`; the name is shown to administrators). Sign-in by one-time e-mail link exists in `src/org/auth.js` but is off until `EMAIL_LOGIN = "1"` and a Resend sending domain (`RESEND_API_KEY`, `EMAIL_FROM`) are set.
- Documents: PDF (text or scanned), JPG, PNG, TIFF, DOCX and TXT are read in the browser; pages without text go through OCR (tesseract.js with Serbian Cyrillic, Serbian Latin and English models, loaded from jsDelivr). `src/org/autofill.js` writes values with a found quote and high or medium confidence into empty fields, with their source in `profile._meta`; values that differ from the profile are listed as conflicts and never overwritten.
- Premium access (`src/org/access.js`): one free idea generation per user (setting), then idea generation, the proposal PDF (`src/org/proposal.js`, drawn in the browser with pdfmake) and the Erasmus+ evaluation (`src/org/evaluate.js`, official KA210/KA220 award criteria) need an access request approved by an administrator at `#org/admin`. Plans, prices and payment instructions are settings in that page. Requests are e-mailed to `ADMIN_NOTIFY_EMAILS` or `ADMIN_EMAILS` through Resend (`RESEND_API_KEY`, `EMAIL_FROM`). The admin page (`#org/admin`) opens with "Setup for paid access": the e-mail settings that are missing (names only), whether payment instructions and prices are filled in, and the requests waiting, with how many of them had no admin e-mail. A request whose admin e-mail failed shows the provider's reason (for example a Resend 403 for an unverified sender) and a "Send the admin e-mail again" button (`POST /api/admin/access/<id>/notify`).
- AI: `src/org/extract.js` (document text and user-named web pages), through the assistant's providers and daily budgets (`src/org/ai.js`). Uploaded files are read in the browser and not stored; every proposed field carries a quote that is checked against the source.
- Erasmus+: `python ingest/erasmus_guide.py` writes `site/org/erasmus-<year>.json` from the Programme Guide (award criteria parsed from the official pages, deadlines and eligibility quoted). `ingest/sources/erasmus_na.py` publishes the national-agency rounds (KA210, KA220) while their deadline is in the future. Run `GUIDE_YEAR=2027 python ingest/erasmus_guide.py` when the 2027 guide is out.
- Eligibility in two parts. Mandatory eligibility (country, organisation type, legal form, consortium and the other conditions of the call) decides the status: one unmet condition makes a call not eligible whatever its score, and a condition that could not be verified stays "to verify". Strategic compatibility (`site/org/rules.js`, weights in `DEFAULT_WEIGHTS`) is a separate percentage: high from 70, medium 50 to 69, low below 50 (`HIGH`, `MEDIUM`, `BANDS`, used by every page).
- Official eligibility documents: `python ingest/eligibility_docs.py` (in the Refresh workflow) reads the "Eligibility" section of each call document, the Horizon Europe topic conditions with General Annex B, and UKRI "Who can apply" pages, respecting robots.txt. It writes `site/org/eligibility.json` (publisher, document, publication and verification dates, conditions with their quoted sentence, or why nothing could be verified) and the section text per call in `site/org/elig/`. Calls from other sources are marked not researched. `src/org/official.js` lets an editor run an AI check of the profile against that text: a condition is kept only when its quote is found in the official text, and a result that does not rest on a filled profile field becomes "to verify". The result is stored in `official_checks` and counts in the status for the profile version it was made with.
- Profiles in Serbian (or another language). Call texts are English, so the thematic match works on a common form of the text (`site/org/rules.js`, `site/org/lang.js`):
  - Normalisation, no AI: Cyrillic is transliterated to Latin, diacritics are folded (č ć to c, š to s, ž to z, đ to dj), lowercase, the existing stems.
  - Glossary, no AI: `site/org/glossary-sr-en.json` adds the English words of Serbian sector and funding terms to a non-English text (profile or call). Words it does not translate count as unmatched at 0.15 of the mean word weight. English text is left as it is.
  - English copy, one AI call per profile version (`src/org/translate.js`, table `profile_translations`): after a save, the description, mission, objectives and expertise that are not English get a machine translation through the provider chain. It counts against the per-user AI limit and the daily budgets. The copy is shown on the profile page, labelled, and can be edited; an edited copy is never replaced automatically. Matching uses the copy where it exists, otherwise the original text with the glossary. If the translation fails, the profile is saved anyway.
  - Language detection is deterministic (`detectLang`): Cyrillic letters, Serbian diacritics, Serbian and English function words.
- Concept fit: each project idea carries an AI explanation (strengths, weaknesses, how to raise the fit). An explanation that does not name the concept's own elements is dropped; `POST /api/orgs/:id/ideas/:idea/fit-explanation` writes a new one.
- Settings on the Pages project: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (secret), `SITE_URL`, `ADMIN_EMAILS` (comma separated; these accounts can download `/api/admin/users.csv` and use `#org/admin`), `RESEND_API_KEY` (secret) and `EMAIL_FROM` for administrator e-mails, optional `ADMIN_NOTIFY_EMAILS`. Optional: `ORG_AI_PER_USER` (default 20 AI actions per user per day), `ORG_BUDGET_SHARE` (default 0.6 of each daily AI budget), `MAX_ORGS_PER_USER` (default 10), `AI_CACHE_DAYS` (default 30), `CEREBRAS_API_KEY` (secret, optional extra provider; see DEPLOY-ORG-INTELLIGENCE.md).
- Local preview: `node test/server.js` signs in through a stand-in for Google's token endpoint (see `test/server.js`); `EMAIL_LOGIN=1 node test/server.js` shows e-mail sign-in links on the page instead of sending them.

## Local development

Python 3.11+ and Node 22+.

```
pip install -r ingest/requirements.txt
python ingest/fetch.py && python ingest/fetch_extra.py && python ingest/build.py   # live data
python ingest/fetch_extra.py ukri interreg              # re-run only some sources
RAW=test/fixtures/raw_2026-09-30.json python ingest/build.py   # sample data, no network

npm test                     # assistant API tests (no network, uses test doubles)
node test/server.js          # preview on http://localhost:8788 with a test model in place of Workers AI
```

The local preview answers with a canned test model so you can check the interface. Real answers need the Cloudflare deployment.
