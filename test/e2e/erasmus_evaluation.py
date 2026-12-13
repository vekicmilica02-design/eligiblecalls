# Erasmus+ evaluation in a browser, against the local test server (scripted model):
#   ADMIN_EMAILS=eval-admin@example.org node test/e2e/server.mjs 8799 &   then   python3 test/e2e/erasmus_evaluation.py [output folder]
# A fictional CBHE application (test/fixtures/cbhe-application-2027.json, Strand 2, Region 2 Neighbourhood East) is
# evaluated against the award criteria of the Erasmus+ Programme Guide 2027: the call is identified, the criteria and
# thresholds come from the guide, every criterion is scored separately, quotes are checked, the result is shown in
# English and Serbian, and a second run reuses the stored scores. The scripted model says nothing about real answers.
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8799"; OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/e2e"; log = []
FX = json.load(open("test/fixtures/cbhe-application-2027.json", encoding="utf-8"))
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": detail}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls", "origin": BASE}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())
seen = lambda: json.loads(urllib.request.urlopen(BASE + "/__seen").read())
closeW = "() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }"
API = """async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }"""

def signed_in(b, email):
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    link = post("/api/auth/request", {"email": email, "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1200); pg.evaluate(closeW)
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    return pg, (lambda m, path, body=None: pg.evaluate(API, [m, path, body]))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg, api = signed_in(b, "eval-tester@example.org")
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    oid = api("POST", "/orgs", {"name": "Test University of Novi Sad (fictional)"})["j"]["id"]
    prof = {"name": "Test University of Novi Sad (fictional)", "orgType": "university", "country": "RS", "city": "Novi Sad", "yearEstablished": 1960,
            "description": "Fictional public university for tests: engineering and agronomy faculties, experience in two earlier Erasmus+ projects.",
            "activityAreas": ["education", "research", "digital"], "targetGroups": ["students"], "employees": 900, "euFunding": "partner"}
    r = api("PUT", f"/orgs/{oid}/profile", {"profile": prof, "baseVersion": 1}); version = r["j"].get("version")
    step("organisation and profile saved", r["status"] == 200, r["j"])
    adm, aapi = signed_in(b, "eval-admin@example.org")
    uid = next(x["id"] for x in aapi("GET", "/admin/access")["j"]["users"] if x["email"] == "eval-tester@example.org")
    step("premium access granted by the administrator", aapi("POST", f"/admin/users/{uid}/access", {"action": "grant"})["j"].get("status") == "active")
    # Remediation 12 (closure 2026-12-09, X5): an application draft made before Remediation 12 (no gate stamp) is not sent to
    # a model again. The R11 suite seeded such a draft and evaluated it; the R12 suite shows the refusal on the page first,
    # then evaluates a draft made by current code (seeded with the gate stamp).
    old = post("/__seed-cbhe", {"email": "eval-tester@example.org", "profileVersion": version})
    pg.goto(f"{BASE}/#org/{oid}/ideas"); pg.wait_for_selector(f'article.idea[data-idea="{old["id"]}"] .ev-box', timeout=20000); pg.wait_for_timeout(600); pg.evaluate(closeW)
    n_old = len(seen()); r_old = api("POST", f"/orgs/{oid}/ideas/{old['id']}/evaluate", {})
    pg.locator(f'article.idea[data-idea="{old["id"]}"] [data-act="evaluate"]').click(); pg.wait_for_timeout(1500)
    old_txt = pg.locator(f'article.idea[data-idea="{old["id"]}"]').inner_text()
    step("a draft made before the trust update is refused and not sent to the model",
         r_old["status"] == 409 and r_old["j"].get("error") == "stale_artifact" and len(seen()) == n_old and "made before the trust update" in old_txt
         and pg.locator(f'article.idea[data-idea="{old["id"]}"] .ev-res').count() == 0, f"{r_old['status']} {r_old['j'].get('error')}")
    seed = post("/__seed-cbhe", {"email": "eval-tester@example.org", "profileVersion": version, "stamp": True})
    iid = seed["id"]; step("CBHE application seeded (form ERASMUS BB and LS Type II, 20 parts)", len(seed["units"]) == 20, seed["units"])
    pg.reload(); pg.wait_for_timeout(800)   # the page already shows the ideas list; reload it so the new idea is listed

    pg.goto(f"{BASE}/#org/{oid}/ideas"); pg.wait_for_selector(f'article.idea[data-idea="{iid}"] .ev-box', timeout=20000); pg.wait_for_timeout(600); pg.evaluate(closeW)
    card = pg.locator(f'article.idea[data-idea="{iid}"]')
    box = card.locator(".ev-box").inner_text()
    step("before evaluating: the criteria come from the Erasmus+ Programme Guide 2027, Region 2",
         "Erasmus+ 2027 · Capacity Building in the field of Higher Education" in box and "Erasmus+ Programme Guide 2027 (Version 1 of 18.11.2026)" in box and "Region 2 (Neighbourhood East)" in box
         and "Relevance of the project (30)" in box and "not in our data" not in box, box[:400])
    n0 = len(seen()); left0 = api("GET", "/me/ai")["j"]["left"]
    card.locator('[data-act="evaluate"]').click()
    pg.wait_for_selector(f'article.idea[data-idea="{iid}"] .ev-res', timeout=30000); pg.wait_for_timeout(800)
    asked = seen()[n0:]
    step("one model request per award criterion (4)", len(asked) == 4, len(asked))
    sys0 = [m[0]["content"] for m in asked]
    step("each request names one criterion of the guide with its maximum and minimum",
         [s.split("CRITERION: ")[1].split(" from ")[0] for s in sys0] == ["Relevance of the project (score 0 to 30, whole numbers; at least 15 needed),", "Quality of the project design and implementation (score 0 to 30, whole numbers; at least 15 needed),",
          "Quality of the partnership and the cooperation arrangements (score 0 to 20, whole numbers; at least 10 needed),", "Sustainability, impact and dissemination of the expected results (score 0 to 20, whole numbers; at least 10 needed),"],
         [s.split("CRITERION: ")[1][:90] for s in sys0])
    step("the evaluator is told the region's priorities and the application's strand (Strand 2)",
         all("REGION: this topic is for Region 2 (Neighbourhood East)" in s and "STRAND: the application states Strand 2" in s for s in sys0), "")
    step("Strand 3 elements are not given for a Strand 2 application",
         not any("(Strand 3 projects only)" in s for s in sys0) and any("(Strand 2 projects only)" in s for s in sys0), "")
    step("the Relevance request reads the Relevance parts only", "[f1_2]" in asked[0][1]["content"] and "[f3_3]" not in asked[0][1]["content"], "")
    step("one AI action for the whole evaluation", api("GET", "/me/ai")["j"]["left"] == left0 - 1, "")
    res = card.locator(".ev-res").inner_text()
    pg.screenshot(path=f"{OUT}/ee-01-evaluation-en.png", full_page=True)
    step("programme, action, region and strand identified on the page",
         "Programme and action identified" in res and "Region 2 (Neighbourhood East)" in res and "Green Deal; Digital transformation" in res and "Strand 2" in res, res[:600])
    step("official documents: the guide's Part B page and the PDF pages 332-335",
         "Erasmus+ Programme Guide 2027 (Version 1 of 18.11.2026), Part B: Capacity Building in the field of Higher Education, award criteria" in res and "PDF of the guide, pages 332, 333, 334, 335" in res, "")
    rows = pg.evaluate(f"""() => [...document.querySelectorAll('article.idea[data-idea="{iid}"] table.ev-t tbody tr')].map((r) => [...r.querySelectorAll('td')].map((td) => td.innerText.replace(/\\s+/g, ' ').trim()))""")
    step("criterion by criterion: scores within the guide's maxima, minimums 15/15/10/10, total against 60",
         [r[1] for r in rows] == ["21 / 30", "21 / 30", "14 / 20", "9 / 20", "65 / 100"] and [r[2] for r in rows] == ["15 ✓", "15 ✓", "10 ✓", "10 ✗", "60 ✓"], rows)
    step("score bars with the minimum marked", card.locator(".ev-bar").count() == 4 and card.locator(".ev-bar b").count() == 4, "")
    step("the criterion without evidence is shown as insufficiently evidenced and is not counted as met", "Insufficiently evidenced" in res, "")
    step("standing: below the official thresholds (Sustainability under its minimum although the total is 65)", "Below the official thresholds: Sustainability, impact and dissemination of the expected results is under its minimum score." in res and "Below a threshold" in res and "funding threshold of 60" not in res, "")
    quotes = pg.evaluate(f"""() => [...document.querySelectorAll('article.idea[data-idea="{iid}"] .ev-evid q')].map((q) => q.textContent)""")
    alltext = " ".join(FX["sections"].values())
    step("every quote shown is a passage of the application", len(quotes) >= 4 and all(q in alltext for q in quotes), quotes[:2])
    step("assumptions and missing information listed", "Assumptions to confirm" in res and "A financing plan for the labs after the project." in res, "")
    step("labelled AI-assisted and indicative", "AI-assisted indicative evaluation" in res and "not an official score" in res, "")
    ev = api("GET", f"/orgs/{oid}/ideas")["j"]["ideas"]; ev = next(x for x in ev if x["id"] == iid)["evaluations"]["EP-CBHE-R2"]
    step("stored with the guide version, region, strand and pages", [ev["guideVersion"], ev["region"]["code"], ev["strand"], ev["criteriaPages"], ev["standing"]] == ["Version 1 of 18.11.2026", "2", "2", [332, 333, 333, 334], "below"],
         [ev.get("guideVersion"), ev.get("strand"), ev.get("criteriaPages"), ev.get("standing")])
    # the same application again: the stored scores are reused, no model request, no AI action
    n1 = len(seen()); left1 = api("GET", "/me/ai")["j"]["left"]
    card.locator('[data-act="evaluate"]').click(); pg.wait_for_timeout(2500)
    step("evaluating the unchanged application again reuses the stored scores (no model request, no AI action)", len(seen()) == n1 and api("GET", "/me/ai")["j"]["left"] == left1, len(seen()) - n1)

    # Serbian page
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/ideas"); pg.wait_for_selector(f'article.idea[data-idea="{iid}"] .ev-res', timeout=20000); pg.wait_for_timeout(800); pg.evaluate(closeW)
    sr = pg.locator(f'article.idea[data-idea="{iid}"] .ev-res').text_content()
    pg.screenshot(path=f"{OUT}/ee-02-evaluation-sr.png", full_page=True)
    step("Serbian: labels, the official criterion name kept next to its Serbian form, standing",
         "Prepoznati program i aktivnost" in sr and "Relevantnost projekta (Relevance of the project)" in sr and "Dokazi u prijavi" in sr and "Ispod zvaničnih pragova: ispod minimuma: Održivost, uticaj i diseminacija očekivanih rezultata" in sr and "Okvirna ocena uz pomoć AI" in sr and "Iz Vodiča kroz program" in sr and "Iz dokumenta poziva" not in sr, sr[:500])
    gl = pg.goto(f"{BASE}/?lang=sr#org/{oid}/evaluation"); pg.wait_for_selector(".etabs", timeout=20000)
    pg.click('[data-etab="erasmus"]'); pg.wait_for_timeout(1200)
    gtext = pg.locator("main").inner_text()
    step("Serbian evaluation guidelines: the Erasmus+ tab lists CBHE from the 2027 guide with its topics",
         "Izgradnja kapaciteta u oblasti visokog obrazovanja" in gtext and "ERASMUS-EDU-2027-CBHE-REGION-2" in gtext and "Vodič kroz program 2027" in gtext, gtext[:300])
    api("PATCH", "/me", {"lang": "en"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('en'))")
    pg.goto(f"{BASE}/?lang=en#org/{oid}/evaluation"); pg.wait_for_selector(".etabs", timeout=20000); pg.click('[data-etab="erasmus"]'); pg.wait_for_timeout(1000)
    pg.screenshot(path=f"{OUT}/ee-03-guidelines-erasmus.png", full_page=False)
    step("no page errors", not errors, errors[:3])
    b.close()
json.dump(log, open(f"{OUT}/ee-log.json", "w"), indent=1)
fails = [x for x in log if not x["ok"]]
print(f"{len(log) - len(fails)}/{len(log)} steps ok"); sys.exit(1 if fails else 0)
