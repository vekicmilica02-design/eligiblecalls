# Browser test of the profile save when the profile changed after the form was opened (not part of npm test).
#   EMAIL_LOGIN=1 node test/server.js &        (local server with an in-memory database)
#   python3 test/e2e/profile_conflict.py [http://localhost:8788] [screenshot folder]
# Cases: the same field changed in the form and elsewhere (a conflict box, nothing saved until the member chooses);
# different fields (both kept); a list field in another order is not a change; choosing "my value" and "saved value";
# editing a field again after choosing the saved value; the saved value changing again after the choice; a double click
# on the conflict save button; the version and time shown in the conflict box.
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
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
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
        meta_before = (before["profile"].get("_meta") or {}).get("activityAreas")
        pg.check(f'#oiConflict input[name="cf_description"][value="{pick}"]'); pg.wait_for_timeout(200)
        pg.screenshot(path=f"{OUT}/{name}-box.png", full_page=False)
        pg.click("#oiConflictSave"); pg.wait_for_timeout(2500)
        after = api("GET", f"/orgs/{oid}")["j"]
        res[name] = {"panel_shown": bool(shown), "saved_before_choice": before["version"] != drawn["version"] + 1, "description_after": after["profile"].get("description"),
                     "activityAreas_after": after["profile"].get("activityAreas"), "version_after": after["version"], "message": pg.locator("#oiSaveMsg").inner_text(),
                     "panel_left": pg.locator("#oiConflict").count(), "form_description": pg.locator("#f_description").input_value(),
                     "meta_activityAreas": (after["profile"].get("_meta") or {}).get("activityAreas"), "meta_activityAreas_before": meta_before}
    resolve(a, "mine", "resolve-mine")
    resolve(b2, "theirs", "resolve-theirs")
    puts = []
    pg.on("request", lambda r: puts.append(r.url) if r.method == "PUT" and r.url.endswith("/profile") else None)
    def fresh(name):
        """An organisation whose open form has a conflict box on the description (the form and another member both changed it)."""
        oid = api("POST", "/orgs", {"name": base["name"] + " " + name})["j"]["id"]
        v = api("GET", f"/orgs/{oid}")["j"]["version"]
        api("PUT", f"/orgs/{oid}/profile", {"profile": {**base, "name": base["name"] + " " + name}, "baseVersion": v})
        pg.goto(f"{BASE}/#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(800)
        drawn = api("GET", f"/orgs/{oid}")["j"]
        other = {**drawn["profile"], "description": "Saved meanwhile by another member."}; other.pop("_meta", None)
        api("PUT", f"/orgs/{oid}/profile", {"profile": other, "baseVersion": drawn["version"]})
        pg.fill("#f_description", "Typed in the open form.")
        pg.click("#oiProfile button[type=submit]"); pg.wait_for_timeout(2000)
        return oid, drawn
    def other_save(oid, change):
        cur = api("GET", f"/orgs/{oid}")["j"]; prof = {**cur["profile"], **change}; prof.pop("_meta", None)
        return api("PUT", f"/orgs/{oid}/profile", {"profile": prof, "baseVersion": cur["version"]})["status"]
    # C: the stored list is in another order than the form shows it; saving without an edit writes nothing.
    oid = api("POST", "/orgs", {"name": base["name"] + " reorder"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {**base, "name": base["name"] + " reorder"}, "baseVersion": v})
    pg.goto(f"{BASE}/#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(800)
    dom = pg.evaluate("() => [...document.querySelectorAll('#f_activityAreas input:checked')].map((x) => x.value)")
    other_save(oid, {"activityAreas": list(reversed(dom))})
    pg.goto(f"{BASE}/#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(800)
    before = api("GET", f"/orgs/{oid}")["j"]
    pg.click("#oiProfile button[type=submit]"); pg.wait_for_timeout(2000)
    after = api("GET", f"/orgs/{oid}")["j"]
    res["reorder"] = {"dom_order": dom, "stored_order": before["profile"]["activityAreas"], "version_before": before["version"], "version_after": after["version"],
                      "meta_activityAreas": (after["profile"].get("_meta") or {}).get("activityAreas"), "meta_activityAreas_before": (before["profile"].get("_meta") or {}).get("activityAreas")}
    # D: choose the saved value, the save fails (network), then the member edits that field again: the new edit is saved.
    oid, drawn = fresh("edit-after-theirs")
    pg.check('#oiConflict input[name="cf_description"][value="theirs"]')
    pg.route("**/api/orgs/*/profile", lambda route: route.abort(), times=1)
    pg.click("#oiConflictSave"); pg.wait_for_timeout(1500)
    failed_msg = pg.locator("#oiSaveMsg").inner_text()
    pg.fill("#f_description", "Third edit, after choosing the saved value.")
    pg.click("#oiProfile button[type=submit]"); pg.wait_for_timeout(2500)
    after = api("GET", f"/orgs/{oid}")["j"]
    res["edit-after-theirs"] = {"failed_message": failed_msg, "description_after": after["profile"].get("description"), "version_after": after["version"],
                                "version_drawn": drawn["version"], "panel_left": pg.locator("#oiConflict").count()}
    # E: the member chose "my value", then the saved value changed once more before the save: no silent overwrite.
    oid, drawn = fresh("changed-again")
    pg.check('#oiConflict input[name="cf_description"][value="mine"]')
    other_save(oid, {"description": "Changed again after the member chose."})
    pg.click("#oiConflictSave"); pg.wait_for_timeout(2500)
    mid = api("GET", f"/orgs/{oid}")["j"]
    box = pg.locator("#oiConflict").inner_text() if pg.locator("#oiConflict").count() else ""
    preset = pg.evaluate("() => [...document.querySelectorAll('#oiConflict input[type=radio]:checked')].length")
    if box: pg.check('#oiConflict input[name="cf_description"][value="mine"]'); pg.click("#oiConflictSave"); pg.wait_for_timeout(2500)
    after = api("GET", f"/orgs/{oid}")["j"]
    res["changed-again"] = {"description_mid": mid["profile"].get("description"), "box_shows_newest": "Changed again after the member chose." in box,
                            "radios_preset": preset, "description_after": after["profile"].get("description"), "version_after": after["version"], "version_drawn": drawn["version"]}
    # F: a double click on the conflict save button runs one save.
    oid, drawn = fresh("double-click")
    vbox = api("GET", f"/orgs/{oid}")["j"]
    box = pg.locator("#oiConflict").inner_text()
    when = pg.evaluate("(ms) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms))", vbox["updatedAt"])
    pg.check('#oiConflict input[name="cf_description"][value="mine"]')
    n0 = len(puts)
    pg.evaluate("() => { const b = document.getElementById('oiConflictSave'); b.click(); b.click(); }"); pg.wait_for_timeout(3000)
    after = api("GET", f"/orgs/{oid}")["j"]
    vs = api("GET", f"/orgs/{oid}/versions")["j"]["versions"]
    res["double-click"] = {"version_box": vbox["version"], "box_names_version": f"version {vbox['version']}," in box, "box_names_time": when in box, "time_expected": when,
                           "puts": len(puts) - n0, "version_after": after["version"], "versions": [x["version"] for x in vs],
                           "description_after": after["profile"].get("description"), "message": pg.locator("#oiSaveMsg").inner_text()}
    res["page_errors"] = errors
    json.dump(res, open(f"{OUT}/result.json", "w"), indent=1, ensure_ascii=False); print(json.dumps(res, indent=1, ensure_ascii=False))
    b.close()
A, B, M, T = res["same-field"], res["other-field"], res["resolve-mine"], res["resolve-theirs"]
R, D, G, F = res["reorder"], res["edit-after-theirs"], res["changed-again"], res["double-click"]
checks = [
    ("same field: nothing saved, newer value kept", A["version_after"] == A["version_before"] + 1 and A["description"].startswith("Description saved meanwhile")),
    ("same field: list changed elsewhere kept", sorted(A["activityAreas"]) == ["climate", "education", "environment"]),
    ("same field: conflict box shown", bool(A["conflict_panel"])),
    ("other field: both changes kept", B["city"] == "Subotica" and B["description"].startswith("Description saved meanwhile")),
    ("other field: message names the kept field", "Kept from the newer version" in B["message"]),
    # The server keeps a provenance record for every saved value (src/org/provenance.js): a list the form did not edit
    # keeps the record it had before the form's save.
    ("list in another order is not a change", M["meta_activityAreas"] == M["meta_activityAreas_before"] and T["meta_activityAreas"] == T["meta_activityAreas_before"]),
    ("choose mine: my value saved, other fields kept", M["description_after"] == "My second edit in the form." and "climate" in M["activityAreas_after"] and not M["saved_before_choice"]),
    ("choose saved: saved value kept and shown", T["description_after"] == "Second change saved meanwhile." and T["form_description"] == T["description_after"]),
    ("list stored in another order, saved unedited: no new version, no manual mark", R["stored_order"] != R["dom_order"] and R["version_after"] == R["version_before"] and R["meta_activityAreas"] == R["meta_activityAreas_before"]),
    ("saved value chosen, then the field edited again: the new edit is saved", D["description_after"] == "Third edit, after choosing the saved value." and not D["panel_left"]),
    ("saved value changed again after the choice: nothing overwritten, box shows the newest value", G["description_mid"] == "Changed again after the member chose." and G["box_shows_newest"] and G["radios_preset"] == 0),
    ("after choosing again: my value saved", G["description_after"] == "Typed in the open form."),
    ("conflict box names the version and time of the saved value", F["box_names_version"] and F["box_names_time"]),
    ("double click on the conflict save: one save (409 then 200), one new version", F["puts"] == 2 and F["version_after"] == F["version_box"] + 1 and F["description_after"] == "Typed in the open form."),
    ("no page errors", not res["page_errors"]),
]
for name, ok in checks: print(("ok  " if ok else "FAIL"), name)
sys.exit(0 if all(ok for _, ok in checks) else 1)
