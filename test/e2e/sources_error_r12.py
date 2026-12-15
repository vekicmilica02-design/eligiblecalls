# r12-security-suite
# Remediation 12 browser test of PCF-03 (follow-up of the independent PC-01/PC-02 audit, 11 December 2026).
# Not part of npm test (needs Chrome and the local server):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/sources_error_r12.py [http://localhost:8799] [output folder]
# The page asks the server for the state of each source (GET /api/orgs/:id/sources?keys=...). When that request fails, the
# page has no server state. This suite makes the request fail in the browser (HTTP 500, HTTP 503 with a non-JSON body, a
# network failure) and also answers it with an incomplete and a malformed body. In every case: no document and no website
# is shown as confirmed, no sentence choice and no "It is ours" action is offered, and nothing is styled as confirmed.
# Cases run with readings under the current APV (the server would show them as usable) and under APV 12 (the server
# refuses them), in English and in Serbian. Controls without the failure show the server's states. The audit's mutant
# PCF-BM1 (a missing server state treated as usable) passed every step of trust_sources_r12.py.
# Scripted model on the local server only. Synthetic data only.
import json, sys, traceback, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:400]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
q = lambda v, e: {"value": v, "evidence": e}
H = "Godišnji izveštaj Udruženja Zeleni Most za 2025\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
open(f"{OUT}/izvestaj-pcf03.txt", "w", encoding="utf-8").write(H + "\n\nUdruženje je u 2025. godini organizovalo dvanaest akcija čišćenja obala reka u Kraljevu.")
IDA = {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
       "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
SITE = "https://zelenimost-pcf03.example.org"
SITE_HTML = "<html><head><title>Udruženje Zeleni Most</title></head><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija.</p><p>Udruženje Zeleni Most ima 25 volontera i vodi radionice u školama.</p></body></html>"
# the texts that mean "confirmed" on the page (as.srcUsable, as.srcUsableAuto, as.srcConfirmed and the Serbian texts)
CONFIRMED = ("confirmed as yours", "confirmed by a member", "potvrdio da je vaše", "potvrđeno")

# How the sources request fails or comes back without the states
FAILURES = {
    "HTTP 500": lambda route: route.fulfill(status=500, content_type="application/json", body=json.dumps({"error": "internal"})),
    "HTTP 503, not JSON": lambda route: route.fulfill(status=503, content_type="text/html", body="<html>Service unavailable</html>"),
    "network failure": lambda route: route.abort("failed"),
    "200 without the states": lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"states": {}})),
    "200 malformed body": lambda route: route.fulfill(status=200, content_type="application/json", body="{\"states\": "),
}

CRASH = None
try:
 with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "sources-error-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) }; }""", [m, path, body])

    # A document and the website, both read and decided "same" by the member under the current APV
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo", "website": SITE}, "baseVersion": v})
    pg.route("**/api/orgs/*/extract", lambda route: (post("/__script", {"answers": [{"identity": IDA, "fields": {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}}, "missing": []}]}), route.continue_()))
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/izvestaj-pcf03.txt"); pg.wait_for_selector('[data-iddec="same"]', timeout=90000); pg.wait_for_timeout(600)
    pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
    run = [x["id"] for x in api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"] if x["sourceName"] == "izvestaj-pcf03.txt"][0]
    post("/__site", {"url": SITE + "/", "html": SITE_HTML})
    post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
    rr = api("POST", f"/orgs/{oid}/research", {"url": SITE})
    wrun = (rr["j"] or {}).get("id")
    dec = api("POST", f"/orgs/{oid}/sources", {"kind": "web", "url": SITE, "decision": "same", "run": wrun})
    step("setup: the document and the website were read and decided 'same' by the member", bool(run) and rr["status"] == 200 and dec["status"] == 200, [rr["status"], dec["status"]])

    seen = {"get": 0}
    def view():
        pg.goto(f"{BASE}/#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(900)
        row = pg.locator("#asSrc label.as-doc", has_text="izvestaj-pcf03.txt")
        web = pg.locator("#asSrc [data-asweb]")
        box = pg.locator("#asSrc").inner_text()
        return {"doc": row.locator("[data-asstate]").get_attribute("data-asstate"), "doctext": row.inner_text(),
                "choose": pg.locator("#asSrc [data-assent]").count(), "decision_attr": pg.locator("#asSrc [data-asdecision]").count(),
                "web": web.get_attribute("data-asweb") if web.count() else None, "webstate": web.get_attribute("data-asstate") if web.count() else None,
                "webtext": web.inner_text() if web.count() else "", "ours": pg.locator("#asSrc [data-assrc]").count(),
                "okstyle": pg.locator("#asSrc .prov.ok, #asSrc .prov.auto").count(),
                "confirmed": [c for c in CONFIRMED if c in box]}
    def failing(name, fn):
        def handler(route):
            if route.request.method == "GET":
                seen["get"] += 1; return fn(route)
            return route.continue_()
        return handler
    def no_trust(v):
        return v["doc"] != "usable" and v["choose"] == 0 and v["decision_attr"] == 0 and v["web"] == "stale" and v["ours"] == 0 and v["okstyle"] == 0 and not v["confirmed"]

    def control(label, doc_state, web_ok):
        v = view()
        ok = v["doc"] == doc_state and ((v["web"] == "ok" and v["choose"] == 1) if web_ok else (v["web"] == "stale" and v["choose"] == 0))
        step(f"control ({label}): without a failure the page shows the server's states", ok, v)
    for lang in ("en", "sr"):
        api("PATCH", "/me", {"lang": lang}); pg.evaluate(f"() => localStorage.setItem('konkursi.lang', JSON.stringify('{lang}'))")
        for apv in (13, 12):
            post("/__run-apv", {"run": run, "apv": apv}); post("/__run-apv", {"run": wrun, "apv": apv})
            control(f"{lang}, APV {apv}", "usable" if apv == 13 else "needs_reread", apv == 13)
            for name, fn in FAILURES.items():
                if lang == "sr" and name not in ("HTTP 500", "network failure"): continue
                seen["get"] = 0
                matcher = lambda url: "/sources?" in url
                h = failing(name, fn); pg.route(matcher, h)
                v = view()
                pg.unroute(matcher, h)
                step(f"PCF-03 ({lang}, readings under APV {apv}, sources request: {name}): no source shown or styled as confirmed, no sentence choice, no 'It is ours'",
                     seen["get"] >= 1 and no_trust(v), {**v, "requests": seen["get"]})
                if lang == "en" and apv == 13 and name == "HTTP 500": pg.screenshot(path=f"{OUT}/pcf03-1-http500-en.png", full_page=False)
                if lang == "sr" and apv == 13 and name == "network failure": pg.screenshot(path=f"{OUT}/pcf03-2-network-sr.png", full_page=False)
            # the server does not accept what the page could not show: with readings under APV 12 the attestation is refused
            if apv == 12:
                att = api("POST", f"/orgs/{oid}/extractions/{run}/sentences/attest", {"part": 1, "text": "Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."})
                step(f"PCF-03 ({lang}) the server refuses the APV 12 reading whatever the page showed (attestation 409 stale_reading)", att["status"] == 409 and (att["j"] or {}).get("error") == "stale_reading", att)
    post("/__run-apv", {"run": run, "apv": 13}); post("/__run-apv", {"run": wrun, "apv": 13})
    api("PATCH", "/me", {"lang": "en"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('en'))")
    control("en, back at APV 13 after the failures", "usable", True)
    step("no page errors", not errors, errors[:3])
    b.close()
except Exception:
    # PCFA-09 (AUD-PCFA-08): an exception keeps the steps recorded so far and is reported as a crash, never as a pass
    CRASH = traceback.format_exc()[-2000:]; print("CRASH", CRASH[-400:])
json.dump({"suite": "sources_error_r12", "complete": CRASH is None, "crash": CRASH, "crashes": [], "steps": log}, open(f"{OUT}/sources_error_r12.json", "w"), indent=1)
sys.exit(0 if CRASH is None and all(x["ok"] for x in log) else 1)
