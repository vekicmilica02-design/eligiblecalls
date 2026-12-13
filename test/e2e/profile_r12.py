# Remediation 12 browser test of the profile page: no "Confirm all"; a legacy value is read-only with Confirm (one value,
# POST /profile/legacy-confirm) and Replace (an empty input saved as the member's own); a save sends only the changed
# fields (no _meta, no trust); every request names the page version. Not part of npm test (needs Chrome):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_r12.py [http://localhost:8799] [output folder]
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
PROFILE = {"name": "TEST R12 Profile Org (fictional)", "orgType": "ngo", "country": "RS", "city": "Novi Sad", "description": "Synthetic organisation.",
  "mission": "Legacy mission text.", "employees": 4,
  "_meta": {"name": MD, "orgType": MD, "country": MD, "city": MD, "description": MD, "mission": {"source": "document", "verified": True}, "employees": {"source": "web", "verified": False}}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    reqs = []; pg.on("request", lambda r: reqs.append({"url": r.url, "m": r.method, "h": r.headers.get("x-ec-client"), "body": r.post_data}) if "/api/orgs/" in r.url else None)
    link = post("/api/auth/request", {"email": "r12-profile@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": PROFILE["name"]})["j"]["id"]
    post("/__seed-profile", {"orgId": oid, "profile": PROFILE})
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(1200)
    step("no Confirm all control", pg.locator("#stConfirmAll").count() == 0)
    step("legacy values have Confirm and Replace, one each", pg.locator('[data-lconfirm="mission"]').count() == 1 and pg.locator('[data-lreplace="employees"]').count() == 1)
    step("a legacy value is read-only", pg.locator("#f_mission").is_disabled() and pg.locator("#f_employees").is_disabled())
    step("an admitted value is editable", not pg.locator("#f_city").is_disabled())
    pg.click('[data-lconfirm="mission"]'); pg.wait_for_timeout(1500)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("Confirm makes that one value member_declared", prof["_meta"]["mission"].get("trust") == "member_declared" and prof["_meta"]["employees"].get("trust") is None, prof["_meta"])
    pg.wait_for_selector("#oiProfile", timeout=10000); pg.wait_for_timeout(800)
    pg.click('[data-lreplace="employees"]'); pg.wait_for_timeout(300)
    step("Replace opens an empty input", not pg.locator("#f_employees").is_disabled() and pg.locator("#f_employees").input_value() == "")
    pg.fill("#f_employees", "9"); pg.fill("#f_city", "Niš")
    reqs.clear()
    pg.click('#oiProfile [type="submit"]'); pg.wait_for_timeout(2000)
    puts = [r for r in reqs if r["m"] == "PUT"]
    body = json.loads(puts[0]["body"]) if puts else {}
    step("the save sends only the changed fields, the replace list, no records", set(body.get("profile", {}).keys()) == {"employees", "city"} and body.get("replace") == ["employees"] and "_meta" not in json.dumps(body), body)
    step("every organisation request names the page version", all(r["h"] == "r12-1" for r in reqs), [r for r in reqs if r["h"] != "r12-1"][:2])
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("replaced and changed values are member_declared", prof.get("employees") == 9 and prof["_meta"]["employees"].get("trust") == "member_declared" and prof["_meta"]["city"].get("trust") == "member_declared", prof["_meta"])
    pg.screenshot(path=f"{OUT}/r12-profile.png", full_page=False)
    step("no page errors", not errors, errors[:3])
    b.close()
json.dump(log, open(f"{OUT}/profile_r12.json", "w"), indent=1)
sys.exit(0 if all(x["ok"] for x in log) else 1)
