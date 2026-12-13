# Browser test of the legacy list rule and stale official checks (not part of npm test):
#   ADMIN_EMAILS=legacy-tester@example.org node test/e2e/server.mjs 8799 &
#   then   python3 test/e2e/profile_legacy.py [http://localhost:8799] [output folder]
# A profile version is stored as the earlier production code wrote it (test route /__seed-profile on the local server):
# two lists with the earlier form's record {source: manual, verified: true}, a list with a November review record, manual
# values on other fields and a website value. An official check is stored without the trust-policy marker.
# Remediation 12 conversion (comprehensive closure, 9 December 2026). The R11 journey and what replaced each part:
#   - before the operator's status migration every value without a trust record is unverified and has its own Confirm
#     and Replace (F-11, fail closed); the note explains the earlier-form lists (kept);
#   - the operator runs the status migration (POST /api/admin/r12-migrate, runbook R4): manual values of the member's own
#     saves become member_declared; the two earlier-form lists stay legacy (the legacy list rule, which the migration
#     dropped until this phase: src/org/migrate.js earlierFormList) and keep their badge; the November review list and the
#     website value stay legacy with their own badges (stricter than R11, which trusted the review list);
#   - the stale official check is marked and does not count (kept);
#   - "Confirm all" with its review list is removed (no bulk confirmation): the member confirms one legacy value per
#     action (POST /profile/legacy-confirm); the other list keeps its badge; a reload keeps the result (replaced);
#   - Serbian, 390 px and English at 390 px (kept, without the removed review list).
# The original suite is kept as evidence in the closure output folder (baseline/e2e-original/profile_legacy.py).
# Needs Playwright and Chrome. Local server with a scripted model; synthetic organisation.
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
CID = "CREA-MEDIA-2027-INNOVBUSMOD"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:400]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
STAMP = {"source": "manual", "verified": True, "at": "2026-11-15T09:12:00.000Z"}
REVIEW = {"source": "document", "verified": True, "at": "2026-11-14T18:30:00.000Z"}
PROFILE = {"name": "TEST Legacy Org (fictional)", "orgType": "ngo", "country": "RS", "city": "Novi Sad",
  "activityAreas": ["education", "culture"], "targetGroups": ["youth"], "partnerCountries": ["HR"],
  "description": "Synthetic organisation for the legacy list test.", "employees": 4,
  "_meta": {"orgType": STAMP, "country": STAMP, "city": STAMP, "activityAreas": STAMP, "targetGroups": STAMP, "partnerCountries": REVIEW, "description": STAMP,
            "employees": {"source": "web", "sourceName": "primer.example.rs", "sourceUrl": "https://primer.example.rs/", "evidence": "4 zaposlena", "confidence": "high", "verified": False, "at": "2026-11-15T09:00:00.000Z"}}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "legacy-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": PROFILE["name"]})["j"]["id"]
    elig = json.loads(urllib.request.urlopen(f"{BASE}/org/elig/{CID}.json").read())
    quote = next(x.strip() + "." for x in elig["text"].split(".") if 40 < len(x.strip()) < 280)
    check = {"callId": CID, "title": "Call document", "url": "https://example.org/doc",
             "result": {"summary": "Seeded check made before the trust policy.", "lang": "en",
                        "conditions": [{"condition": "Applicant type", "quote": quote, "appliesTo": "applicant", "result": "fail", "field": "orgType", "reason": "Seeded failing result."}]}}
    seeded = post("/__seed-profile", {"orgId": oid, "profile": PROFILE, "check": check})
    v0 = api("GET", f"/orgs/{oid}")["j"]
    step("seeded legacy version is the current profile", v0["version"] == seeded["version"] and v0["profile"]["_meta"]["activityAreas"] == STAMP)
    def profile_page(lang="en", page=None):
        page = page or pg
        page.goto(f"{BASE}/?lang={lang}#org/{oid}/profile"); page.reload(); page.wait_for_selector("#oiProfile", timeout=20000); page.wait_for_timeout(1500)
    lconf = lambda page=None: (page or pg).evaluate("() => [...document.querySelectorAll('[data-lconfirm]')].map((x) => x.dataset.lconfirm).sort()")

    # 1. Before the status migration: nothing without a trust record is trusted; every value has Confirm and Replace;
    # the earlier-form lists carry their badge and the note explains them.
    profile_page()
    legacy_badges = pg.locator("#oiProfile .prov.unver", has_text="saved by an earlier version of the profile form").count()
    step("before the migration: every seeded value has its own Confirm; the two earlier-form lists carry their badge",
         lconf() == sorted(["name", "orgType", "country", "city", "description", "activityAreas", "targetGroups", "employees", "partnerCountries"]) and legacy_badges == 2, [lconf(), legacy_badges])
    note = pg.locator("#stNote").inner_text()
    step("the note explains the earlier form, that the lists are not used, and that nothing was removed",
         "earlier version of the profile form" in note and "not used for matching or eligibility" in note and "Nothing has been removed" in note and "Confirm all" not in note, note[:400])
    step("no Confirm all control", pg.locator("#stConfirmAll").count() == 0)
    pg.screenshot(path=f"{OUT}/1-legacy-en.png", full_page=False)
    step("no horizontal overflow at 1280 px", pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))

    # 2. The operator's status migration (runbook R4): the member's manual values are the member's; the lists stay legacy.
    r = api("POST", "/admin/r12-migrate", {"dryRun": True, "limit": 10})
    step("dry run reports and writes nothing", r["status"] == 200 and r["j"].get("dryRun") is True and api("GET", f"/orgs/{oid}")["j"]["version"] == v0["version"], json.dumps(r["j"])[:300])
    r = api("POST", "/admin/r12-migrate", {"dryRun": False, "limit": 10})
    meta = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"]
    tr = {k: (meta[k].get("trust"), (meta[k].get("legacy") or {}).get("class")) for k in ["city", "description", "activityAreas", "targetGroups", "partnerCountries", "employees"]}
    step("migration: manual values member_declared; earlier-form lists legacy (earlier_form_list); review list and website value legacy",
         r["status"] == 200 and tr["city"][0] == "member_declared" and tr["description"][0] == "member_declared" and tr["activityAreas"] == ("legacy_unverified", "earlier_form_list")
         and tr["targetGroups"] == ("legacy_unverified", "earlier_form_list") and tr["partnerCountries"][0] == "legacy_unverified" and tr["employees"][0] == "legacy_unverified", tr)
    profile_page()
    step("after the migration: Confirm only on the four legacy values; the earlier-form lists keep their badge",
         lconf() == sorted(["activityAreas", "targetGroups", "employees", "partnerCountries"]) and pg.locator("#oiProfile .prov.unver", has_text="saved by an earlier version of the profile form").count() == 2, lconf())
    step("the website value keeps its own badge", "from website: primer.example.rs" in pg.locator("#oiProfile").inner_text())
    step("a legacy value is read-only; a member value is editable", pg.locator("#f_employees").is_disabled() and not pg.locator("#f_city").is_disabled() and not pg.locator("#f_description").is_disabled())

    # 3. The stale official check is shown as made under earlier rules and does not count.
    pg.goto(f"{BASE}/?lang=en#org/{oid}/match/{CID}"); pg.wait_for_timeout(3500)
    main = pg.locator("main").inner_text()
    step("call report: the stored check is marked as made before the current rules", "Made before the current rules on which profile values count" in main or "profile has changed since" in main, main[:300])
    step("call report: the stale check is not said to count and its failing result does not count", "These results count in the status above." not in main and "Seeded failing result." in main, "")
    v_after = api("GET", f"/orgs/{oid}/official-checks")["j"]["checks"]
    step("opening the report did not run the check again", len(v_after) == 1 and v_after[0].get("model") == "seeded", [c.get("model") for c in v_after])
    pg.screenshot(path=f"{OUT}/2-stale-check-en.png", full_page=False)

    # 4. One legacy value per action (replaces Confirm all): confirm activityAreas; targetGroups keeps its badge.
    profile_page()
    v1 = api("GET", f"/orgs/{oid}")["j"]["version"]
    pg.click('[data-lconfirm="activityAreas"]'); pg.wait_for_timeout(1800)
    meta = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"]
    step("Confirm on one list: member_declared with the member and the time; the other list keeps its legacy record",
         meta["activityAreas"].get("trust") == "member_declared" and meta["activityAreas"].get("confirmedBy") and meta["targetGroups"].get("trust") == "legacy_unverified" and api("GET", f"/orgs/{oid}")["j"]["version"] == v1 + 1, {k: meta[k].get("trust") for k in ["activityAreas", "targetGroups"]})
    step("the November review list is not changed by it", meta["partnerCountries"].get("trust") == "legacy_unverified")
    profile_page()
    step("after a reload: one earlier-form badge left, three Confirm buttons", pg.locator("#oiProfile .prov.unver", has_text="saved by an earlier version").count() == 1 and len(lconf()) == 3, lconf())
    # the API refuses a confirmation that names an old value hash (the value changed) and a non-legacy field
    r = api("POST", f"/orgs/{oid}/profile/legacy-confirm", {"field": "targetGroups", "valueHash": "0" * 64, "baseVersion": api("GET", f"/orgs/{oid}")["j"]["version"]})
    r2 = api("POST", f"/orgs/{oid}/profile/legacy-confirm", {"field": "city", "valueHash": "0" * 64, "baseVersion": api("GET", f"/orgs/{oid}")["j"]["version"]})
    step("API: a wrong value hash and a non-legacy field are refused", r["status"] == 409 and r["j"].get("error") == "value_changed" and r2["status"] == 409 and r2["j"].get("error") == "not_legacy", [r, r2])

    # 5. Serbian, desktop and 390 px.
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    profile_page("sr")
    sr = pg.locator("#stNote").inner_text()
    step("Serbian: badge and note", pg.locator("#oiProfile .prov.unver", has_text="sačuvala ranija verzija obrasca profila: potvrdite").count() == 1
         and "ranija verzija obrasca profila" in sr and "Ništa nije uklonjeno" in sr, sr[:400])
    pg.screenshot(path=f"{OUT}/4-legacy-sr.png", full_page=False)
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/match/{CID}"); pg.wait_for_timeout(3500)
    step("Serbian: after confirming, the check is stale because the profile changed", "profil se od tada promenio" in pg.locator("main").inner_text() and "Ovi rezultati se računaju u status iznad." not in pg.locator("main").inner_text())
    oid2 = api("POST", "/orgs", {"name": "TEST Legacy Org 2 (fictional)"})["j"]["id"]
    post("/__seed-profile", {"orgId": oid2, "profile": {**PROFILE, "name": "TEST Legacy Org 2 (fictional)"}, "check": check})
    pg.goto(f"{BASE}/?lang=sr#org/{oid2}/match/{CID}"); pg.wait_for_timeout(3500)
    t2 = pg.locator("main").inner_text()
    step("Serbian: a check made before the trust rules is marked so and does not count", "Urađeno pre važećih pravila o tome koje se vrednosti profila računaju" in t2 and "Ovi rezultati se računaju u status iznad." not in t2)
    pg.screenshot(path=f"{OUT}/4b-stale-policy-sr.png", full_page=False)
    m = ctx.new_page(); m.set_viewport_size({"width": 390, "height": 844}); m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(f"{BASE}/?lang=sr#org/{oid2}/match/{CID}"); m.wait_for_timeout(3000)
    step("390 px Serbian: policy-stale message, no horizontal overflow", "Urađeno pre važećih pravila" in m.locator("main").inner_text() and m.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    profile_page("sr", m)
    step("390 px Serbian: badge, note and Confirm buttons visible, no horizontal overflow",
         m.locator("#oiProfile .prov.unver", has_text="sačuvala ranija verzija").count() == 1 and m.locator("[data-lconfirm]").count() == 3 and m.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"),
         m.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]"))
    m.screenshot(path=f"{OUT}/5-mobile-sr.png", full_page=True)
    m.goto(f"{BASE}/?lang=sr#org/{oid}/match/{CID}"); m.wait_for_timeout(3000)
    step("390 px Serbian: stale check message, no horizontal overflow", "profil se od tada promenio" in m.locator("main").inner_text() and m.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    m.screenshot(path=f"{OUT}/6-mobile-stale-sr.png", full_page=False)
    api("PATCH", "/me", {"lang": "en"}); m.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('en'))")
    profile_page("en", m)
    step("390 px English: badge and note, no horizontal overflow", m.locator("#oiProfile .prov.unver", has_text="saved by an earlier version").count() == 1
         and "earlier version of the profile form" in m.locator("#stNote").inner_text() and m.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    m.screenshot(path=f"{OUT}/7-mobile-en.png", full_page=True)
    step("no page errors", not errors, errors[:3])
    json.dump(log, open(f"{OUT}/profile_legacy.json", "w"), indent=1, ensure_ascii=False)
    b.close()
print(f"\n{sum(1 for x in log if x['ok'])} of {len(log)} steps passed")
sys.exit(0 if all(x["ok"] for x in log) else 1)
