# Remediation 12 browser test of the Documents page: reading a document applies nothing; the panel asks for the decision
# bound to this reading, then lists the values as claims, each with its own Confirm button (no "Use anyway", no bulk
# action); confirming one writes that one value as member_confirmed. Not part of npm test (needs Chrome):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/documents_r12.py [http://localhost:8799] [output folder]
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:400]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
STATUTE = ("STATUT UDRUŽENJA ZELENI MOST\n\nNaziv udruženja: Udruženje Zeleni Most.\nSedište udruženja je u gradu Kraljevo.\n"
           "Udruženje Zeleni Most je osnovano 2014. godine.\nCiljevi udruženja: zaštita reka i edukacija mladih.\n"
           "Udruženje ostvaruje ciljeve kroz radionice u školama i akcije čišćenja obala.\n")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    reqs = []; pg.on("request", lambda r: reqs.append(r.method + " " + r.url.split("/api")[-1]) if "/api/orgs/" in r.url else None)
    link = post("/api/auth/request", {"email": "r12-docs@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v0 = api("GET", f"/orgs/{oid}")["j"]["version"]
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(800)
    pg.set_input_files("#oiFile", files=[{"name": "statut.txt", "mimeType": "text/plain", "buffer": STATUTE.encode("utf-8")}])
    pg.wait_for_selector("[data-claims]", timeout=60000); pg.wait_for_timeout(2500)
    step("no request to the removed apply route", not any("/apply" in r for r in reqs), [r for r in reqs if "/apply" in r])
    prof = api("GET", f"/orgs/{oid}")["j"]
    step("reading the document wrote no value", prof["version"] == v0 and prof["profile"].get("yearEstablished") is None, prof["version"])
    step("the panel asks whether the source is the organisation's", pg.locator('[data-iddec="same"]').count() == 1)
    step("no Confirm button before the decision", pg.locator("[data-cconfirm]").count() == 0)
    pg.click('[data-iddec="same"]'); pg.wait_for_timeout(2500)
    n = pg.locator("[data-cconfirm]").count()
    step("after the decision each pending value has its own Confirm button; nothing is pre-selected", n >= 1 and pg.locator("[data-claims] input[type=checkbox]").count() == 0, n)
    prof = api("GET", f"/orgs/{oid}")["j"]
    step("the decision wrote no value", prof["profile"].get("yearEstablished") is None and prof["profile"].get("city") is None)
    yb = pg.locator('[data-cconfirm="yearEstablished"]')
    if yb.count():
        yb.click(); pg.wait_for_timeout(2000)
        prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
        step("one Confirm writes that one value as member_confirmed", prof.get("yearEstablished") == 2014 and prof["_meta"]["yearEstablished"].get("trust") == "member_confirmed" and prof.get("city") is None, {k: prof.get(k) for k in ["yearEstablished", "city"]})
    else:
        step("the year is offered as a pending value", False, pg.locator("[data-claims]").inner_text()[:400])
    pg.screenshot(path=f"{OUT}/r12-documents.png", full_page=True)
    step("no page errors", not errors, errors[:3])
    b.close()
json.dump(log, open(f"{OUT}/documents_r12.json", "w"), indent=1)
sys.exit(0 if all(x["ok"] for x in log) else 1)
