# Remediation 12 browser test (IA-01): the real page's pre-fill of the applicant's facts form uses admitted profile values
# only. Not part of npm test (needs Chrome and the local server):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/proposal_facts_r12.py [http://localhost:8799] [output folder]
# A profile version is stored as earlier code wrote it (test route /__seed-profile): expertise and previous projects
# without a trust record (legacy, X1), employees with a member_declared record (G1). The facts form opened on the
# Project Generator page must carry the admitted value and neither legacy value; the facts the page then submits must
# not contain them either (the request the page sends is captured). Synthetic data only.
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:400]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
MD = {"trust": "member_declared", "status": "user_confirmed", "verified": True, "source": "manual"}
PROFILE = {"name": "TEST Facts Org (fictional)", "orgType": "university", "country": "RS", "city": "Novi Sad", "description": "Synthetic university for the facts test.",
  "employees": 7, "expertise": "CANARY-LEGACY-EXPERTISE water engineering", "previousProjects": "CANARY-LEGACY-TRACK three projects",
  "_meta": {"name": MD, "orgType": MD, "country": MD, "city": MD, "description": MD, "employees": MD,
            "expertise": {"source": "web", "verified": True}, "previousProjects": {"source": "document", "status": "user_confirmed"}}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    sent = []; pg.on("request", lambda r: sent.append(r.post_data or "") if "/proposal" in r.url and r.method == "POST" else None)
    link = post("/api/auth/request", {"email": "facts-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": PROFILE["name"]})["j"]["id"]
    seeded = post("/__seed-profile", {"orgId": oid, "profile": PROFILE})
    idea = post("/__seed-idea", {"email": "facts-tester@example.org", "orgId": oid, "profileVersion": seeded["version"]})["id"]
    # premium access is needed for proposals; the facts form itself is drawn without it
    pg.goto(f"{BASE}/?lang=en#org/{oid}/ideas"); pg.wait_for_selector(f'article.idea[data-idea="{idea}"]', timeout=25000); pg.wait_for_timeout(800)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    card = pg.locator(f'article.idea[data-idea="{idea}"]')
    start = card.locator('[data-act="appstart"]')
    step("the idea offers the application form", start.count() == 1, start.count())
    if start.count():
        # The button is disabled without premium access; the test enables it to open the real form (the pre-fill code is
        # the page's own; the proposal request itself is then refused by the server for lack of access).
        start.evaluate("(b) => { b.disabled = false; }")
        start.click(); pg.wait_for_selector("[data-appform]", timeout=10000); pg.wait_for_timeout(400)
        team = card.locator('[data-appform] textarea[name="team"]').input_value()
        track = card.locator('[data-appform] textarea[name="track"]').input_value()
        extra = card.locator('[data-appform] textarea[name="extra"]').input_value()
        step("the admitted value is pre-filled (employees, member_declared)", "Staff: 7" in team, team)
        step("no legacy value is pre-filled (expertise, previous projects)", "CANARY-LEGACY" not in team + track + extra, json.dumps([team, track, extra]))
        pg.screenshot(path=f"{OUT}/ia01-facts-form.png", full_page=False)
        card.locator('[data-appform] [type="submit"]').click(); pg.wait_for_timeout(2500)
        step("the facts the page sends carry no legacy value", sent and all("CANARY-LEGACY" not in s for s in sent), sent[:1])
    step("no page errors", not errors, errors[:3])
    b.close()
json.dump(log, open(f"{OUT}/proposal_facts_r12.json", "w"), indent=1)
sys.exit(0 if all(x["ok"] for x in log) else 1)
