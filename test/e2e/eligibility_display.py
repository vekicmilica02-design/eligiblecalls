# Eligibility display in a browser: dashboard "Highly compatible (70%+)", the 70%+ filter, match cards, the report
# and the applicant-type reason, on synthetic calls (the call list and the official-check file are replaced in the
# browser, so the result does not depend on the live data).
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/eligibility_display.py [output folder]
# Needs Python Playwright and Chrome (/usr/bin/google-chrome).
import copy, datetime, json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8799"; OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/e2e"; log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": detail}); print(("ok  " if ok else "FAIL"), name, detail)
def get(path): return json.loads(urllib.request.urlopen(BASE + path).read())
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls", "origin": BASE}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())

SME_TEXT = "Applications must be submitted by individual enterprises qualifying as micro, small or medium-sized enterprises under Commission Recommendation 2003/361/EC."
IND_TEXT = "The applicant must apply only as a natural person and not as a legal entity."
THEME = dict(title="Digital skills and youth participation in local communities",
             description="Projects that build digital skills, media literacy and civic participation of young people with fewer opportunities through non-formal education and youth work.",
             keywords=["digital skills", "youth work", "non-formal education", "media literacy"], sectors=["digital", "youth", "education", "social-inclusion"])
SYN = {
  "SYN-ELIG": dict(THEME, cc="Y"),
  "SYN-POT": dict(THEME, cc="C"),
  "SYN-COUNTRY-N": dict(THEME, cc="N"),
  "SYN-SMEONLY": dict(THEME, cc="Y", applicants=["sme", "startup"], applicantNote="Derived from keywords in the call text.", conditions=SME_TEXT),
  "SYN-INDIV": dict(THEME, cc="Y", applicants=["individual"], applicantNote="Prize: see rules of contest.", conditions="Other eligibility conditions: be a woman; apply as a natural person. " + IND_TEXT),
  "SYN-LOW": dict(title="Shipbuilding hull coatings", description="Marine engineering research on anti-fouling hull coatings for cargo ships.",
                  keywords=["shipbuilding", "hull coatings"], sectors=["transport"], cc="Y"),
}
def build_list():
    data = get("/data/list.json")
    tpl = next(c for c in data["calls"] if c.get("status") == "open" and c.get("nextDeadline") and c.get("kind") == "1")
    calls = []
    for cid, s in SYN.items():
        c = copy.deepcopy(tpl)
        # Remediation 12 (closure 2026-12-09): the template's deadline comes from the stored call data and passes with time
        # (DIGITAL-JU-CHIPS-2026-SG-JAPAN closed on 2026-12-08), after which the page hides every synthetic call. The synthetic
        # calls get a deadline 60 days ahead, so the suite does not depend on the date it runs.
        ahead = (datetime.date.today() + datetime.timedelta(days=60)).isoformat()
        c.update(nextDeadline=ahead, deadlines=[ahead])
        c.update(id=cid, callId=cid, title=s["title"], callTitle="", programme="TEST", programmeName="Test programme", description=s["description"],
                 descriptionTruncated=False, conditions=s.get("conditions", "General conditions apply."), conditionsTruncated=False,
                 keywords=s["keywords"], sectors=s["sectors"], applicants=s.get("applicants", ["organisation"]),
                 applicantNote=s.get("applicantNote", "Any eligible legal entity, unless the call conditions say otherwise."),
                 partnership="unspecified", partnershipNote="", typesOfAction=[], tags=[], url="https://example.org/" + cid,
                 eligibility={"RS": [s["cc"], 1 if s["cc"] != "Y" else 0]}, reasons=["", "Synthetic reason: country rule for this test."], funding={"maxPerGrant": 60000})
        calls.append(c)
    data["calls"] = calls
    return data

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    LIST = build_list()
    ctx.route("**/data/list.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LIST)))
    ctx.route("**/data/calls.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LIST)))
    def elig(route):
        e = json.loads(route.fetch().text())
        e["calls"] = {"SYN-ELIG": {"kind": "doc", "status": "verified", "title": "Synthetic call document", "docUrl": "https://example.org/doc", "verified": "2026-12-01", "conditions": [], "hasText": True}}
        route.fulfill(status=200, content_type="application/json", body=json.dumps(e))
    ctx.route("**/org/eligibility.json*", elig)
    link = post("/api/auth/request", {"email": "elig-display@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Mladi Digital (test)"})["j"]["id"]
    prof = {"name": "Udruženje Mladi Digital (test)", "orgType": "ngo", "country": "RS", "city": "Novi Sad", "yearEstablished": 2014,
            "description": "Fictional youth association: digital skills, media literacy and civic participation of young people with fewer opportunities through non-formal education and youth work.",
            "objectives": "Digital skills, youth participation, media literacy.", "activityAreas": ["digital", "youth", "education", "social-inclusion"],
            "targetGroups": ["youth", "fewer-opportunities", "youth-workers"], "employees": 6, "volunteers": 30, "euFunding": "partner", "erasmus": "partner", "partnerCountries": ["HR", "SI"]}
    step("profile saved", api("PUT", f"/orgs/{oid}/profile", {"profile": prof, "baseVersion": 1})["status"] == 200)

    # results as the page computes them
    pg.goto(f"{BASE}/#org/{oid}/matching/all"); pg.wait_for_selector("article.match-card", timeout=30000); pg.wait_for_timeout(800)
    cards = pg.evaluate("""() => [...document.querySelectorAll('article.match-card')].map((a) => ({ id: (a.querySelector('h3 a').getAttribute('href') || '').split('/').pop(),
        status: (a.querySelector('.mc-meta .st') || {}).className || '', scn: a.querySelector('.scn').className, meter: a.querySelector('.meter').className,
        off: a.querySelector('.sc').classList.contains('sc-off'), score: parseInt(a.querySelector('.scn').textContent, 10), band: a.querySelector('.sc .fine').textContent, text: a.innerText }))""")
    by = {c["id"]: c for c in cards}
    step("six synthetic calls listed", sorted(by) == sorted(SYN), str(sorted(by)))
    st = lambda k: by[k]["status"].replace("st ", "")
    step("statuses: eligible, potential, ineligible (country), to verify (SME only, NGO profile), ineligible (natural persons only)",
         (st("SYN-ELIG"), st("SYN-POT"), st("SYN-COUNTRY-N"), st("SYN-SMEONLY"), st("SYN-INDIV")) == ("eligible", "potential", "ineligible", "potential", "ineligible"),
         str({k: st(k) for k in by}))
    step("high thematic score on the five themed calls", all(by[k]["score"] >= 70 for k in ["SYN-ELIG", "SYN-POT", "SYN-COUNTRY-N", "SYN-SMEONLY", "SYN-INDIV"]), str({k: by[k]["score"] for k in by}))
    for k in ["SYN-COUNTRY-N", "SYN-INDIV"]:
        c = by[k]
        step(f"{k}: neutral grey score and meter, no compatibility colour", "t-off" in c["scn"] and "t-off" in c["meter"] and c["off"] and "t-high" not in c["scn"], c["scn"] + " | " + c["meter"])
        step(f"{k}: card says Not eligible", c["band"] == "Not eligible: thematic similarity only" and "Ineligible" in c["text"], c["band"])
    step("eligible and potential cards keep the green tier", "t-high" in by["SYN-ELIG"]["scn"] and "t-high" in by["SYN-POT"]["scn"], by["SYN-ELIG"]["scn"] + " | " + by["SYN-POT"]["scn"])
    step("SME-only card: to verify against the SME definition (an NGO can be an SME)", "limited to SME" in by["SYN-SMEONLY"]["text"] and "2003/361/EC" in by["SYN-SMEONLY"]["text"] and "t-high" in by["SYN-SMEONLY"]["scn"], by["SYN-SMEONLY"]["text"][-300:].replace("\n", " "))
    pg.screenshot(path=f"{OUT}/elig-01-matching-all.png", full_page=True)

    # 70%+ filter
    pg.goto(f"{BASE}/#org/{oid}/matching/high"); pg.wait_for_timeout(1500)
    ids = pg.evaluate("() => [...document.querySelectorAll('article.match-card h3 a')].map((a) => a.getAttribute('href').split('/').pop())")
    step("70%+ filter lists only eligible and potential calls", sorted(ids) == ["SYN-ELIG", "SYN-POT", "SYN-SMEONLY"], str(ids))
    pg.screenshot(path=f"{OUT}/elig-02-matching-high.png", full_page=True)

    # dashboard tile
    pg.goto(f"{BASE}/#org/{oid}"); pg.wait_for_selector(".oi-grid", timeout=20000); pg.wait_for_timeout(800)
    tile = pg.evaluate("""() => { const a = [...document.querySelectorAll('.oi-grid a.stat')].find((x) => x.getAttribute('href').endsWith('/matching/high')); return a ? a.querySelector('.v').textContent : null; }""")
    step("dashboard Highly compatible (70%+) = 3", tile == "3", str(tile))
    pg.screenshot(path=f"{OUT}/elig-03-dashboard.png")

    # report of the individuals-only call: reason with the quoted sentence and the note under the score
    pg.goto(f"{BASE}/#org/{oid}/match/SYN-INDIV"); pg.wait_for_timeout(2000)
    body = pg.locator("main").inner_text() if pg.locator("main").count() else pg.inner_text("body")
    step("report: applicant reason quotes the call text", "This call is for individuals" in body and IND_TEXT[:50] in body, "")
    step("report: thematic similarity does not change eligibility", "does not change eligibility" in body, "")
    step("report: score shown in neutral grey", pg.locator(".rep-dim .scn.t-off").count() == 1, "")
    pg.screenshot(path=f"{OUT}/elig-04-report-individuals-only.png", full_page=True)

    # Serbian
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/matching/all"); pg.wait_for_selector("article.match-card", timeout=30000); pg.wait_for_timeout(800)
    sr = pg.evaluate("() => [...document.querySelectorAll('article.match-card .sc-off .fine')].map((x) => x.textContent)")
    step("Serbian: ineligible cards say Nije podobna", len(sr) == 2 and all(x == "Nije podobna: samo tematska sličnost" for x in sr), str(sr))
    step("Serbian: SME-only and individuals-only reasons", "Poziv je ograničen na" in pg.inner_text("body") and "Poziv je namenjen pojedincima" in pg.inner_text("body"), "")
    pg.screenshot(path=f"{OUT}/elig-05-matching-sr.png", full_page=True)

    step("no page errors", not errors, "; ".join(errors)[:300])
    json.dump(log, open(f"{OUT}/elig-log.json", "w"), indent=1)
    b.close()
fails = [x for x in log if not x["ok"]]
print(f"\n{len(log) - len(fails)} of {len(log)} steps passed")
sys.exit(1 if fails else 0)
