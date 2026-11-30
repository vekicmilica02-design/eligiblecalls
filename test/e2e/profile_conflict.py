# Browser test of the profile save when the profile changed after the form was opened (not part of npm test).
#   EMAIL_LOGIN=1 node test/server.js &        (local server with an in-memory database)
#   python3 test/e2e/profile_conflict.py [http://localhost:8788] [screenshot folder]
# Cases: the same field changed in the form and elsewhere (a conflict box, nothing saved until the member chooses);
# different fields (both kept); a list field in another order is not a change; choosing "my value" and "saved value".
# Needs Playwright and Chrome. Fictional organisations on the local server only.
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8788"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
res = {}
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls", "origin": BASE}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "conflict-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    base = {"name": "TEST Conflict Org (fictional)", "orgType": "ngo", "country": "RS", "city": "Novi Sad",
            "description": "Original description written first.", "activityAreas": ["environment", "education"], "targetGroups": ["youth"]}
    def case(name, form_edits, other_change):
        oid = api("POST", "/orgs", {"name": base["name"] + " " + name})["j"]["id"]
        v = api("GET", f"/orgs/{oid}")["j"]["version"]
        api("PUT", f"/orgs/{oid}/profile", {"profile": {**base, "name": base["name"] + " " + name}, "baseVersion": v})
        pg.goto(f"{BASE}/#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(800)
        drawn = api("GET", f"/orgs/{oid}")["j"]
        # Someone else (another member, a document read) saves version v+1 while this form is open.
        other = {**drawn["profile"], **other_change}; other.pop("_meta", None)
        r = api("PUT", f"/orgs/{oid}/profile", {"profile": other, "baseVersion": drawn["version"]})
        for sel, val in form_edits: pg.fill(sel, val)
        pg.click("#oiProfile button[type=submit]"); pg.wait_for_timeout(2500)
        after = api("GET", f"/orgs/{oid}")["j"]
        out = {"other_save": r["status"], "version_before": drawn["version"], "version_after": after["version"],
               "description": after["profile"].get("description"), "activityAreas": after["profile"].get("activityAreas"),
               "city": after["profile"].get("city"), "message": pg.locator("#oiSaveMsg").inner_text(),
               "conflict_panel": pg.locator("#oiConflict").count() and pg.locator("#oiConflict").inner_text()[:400]}
        pg.screenshot(path=f"{OUT}/{name}.png", full_page=False)
        res[name] = {"org": oid, **out}
        return oid
    # A: both changed the description: the form must not silently replace the newer value.
    a = case("same-field", [("#f_description", "Description typed in the open form.")],
             {"description": "Description saved meanwhile by another member.", "activityAreas": ["environment", "education", "climate"]})
    # B: different fields: both changes are kept.
    b2 = case("other-field", [("#f_city", "Subotica")], {"description": "Description saved meanwhile by another member."})
    def resolve(oid, pick, name):
        pg.goto(f"{BASE}/#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(800)
        drawn = api("GET", f"/orgs/{oid}")["j"]
        other = {**drawn["profile"], "description": "Second change saved meanwhile."}; other.pop("_meta", None)
        api("PUT", f"/orgs/{oid}/profile", {"profile": other, "baseVersion": drawn["version"]})
        pg.fill("#f_description", "My second edit in the form.")
        pg.click("#oiProfile button[type=submit]"); pg.wait_for_timeout(2000)
        shown = pg.locator("#oiConflict").count()
        before = api("GET", f"/orgs/{oid}")["j"]
        pg.check(f'#oiConflict input[name="cf_description"][value="{pick}"]'); pg.wait_for_timeout(200)
        pg.screenshot(path=f"{OUT}/{name}-box.png", full_page=False)
        pg.click("#oiConflictSave"); pg.wait_for_timeout(2500)
        after = api("GET", f"/orgs/{oid}")["j"]
        res[name] = {"panel_shown": bool(shown), "saved_before_choice": before["version"] != drawn["version"] + 1, "description_after": after["profile"].get("description"),
                     "activityAreas_after": after["profile"].get("activityAreas"), "version_after": after["version"], "message": pg.locator("#oiSaveMsg").inner_text(),
                     "panel_left": pg.locator("#oiConflict").count(), "form_description": pg.locator("#f_description").input_value(),
                     "meta_activityAreas": (after["profile"].get("_meta") or {}).get("activityAreas")}
    resolve(a, "mine", "resolve-mine")
    resolve(b2, "theirs", "resolve-theirs")
    res["page_errors"] = errors
    json.dump(res, open(f"{OUT}/result.json", "w"), indent=1, ensure_ascii=False); print(json.dumps(res, indent=1, ensure_ascii=False))
    b.close()
A, B, M, T = res["same-field"], res["other-field"], res["resolve-mine"], res["resolve-theirs"]
checks = [
    ("same field: nothing saved, newer value kept", A["version_after"] == A["version_before"] + 1 and A["description"].startswith("Description saved meanwhile")),
    ("same field: list changed elsewhere kept", sorted(A["activityAreas"]) == ["climate", "education", "environment"]),
    ("same field: conflict box shown", bool(A["conflict_panel"])),
    ("other field: both changes kept", B["city"] == "Subotica" and B["description"].startswith("Description saved meanwhile")),
    ("other field: message names the kept field", "Kept from the newer version" in B["message"]),
    ("list in another order is not a change", M["meta_activityAreas"] is None and T["meta_activityAreas"] is None),
    ("choose mine: my value saved, other fields kept", M["description_after"] == "My second edit in the form." and "climate" in M["activityAreas_after"] and not M["saved_before_choice"]),
    ("choose saved: saved value kept and shown", T["description_after"] == "Second change saved meanwhile." and T["form_description"] == T["description_after"]),
    ("no page errors", not res["page_errors"]),
]
for name, ok in checks: print(("ok  " if ok else "FAIL"), name)
sys.exit(0 if all(ok for _, ok in checks) else 1)
