# r12-security-suite
# Remediation 12 browser test of PCFA-07 and PCFA-08 (follow-up of the PCF-02/PCF-03 audit and its investigation,
# 12 December 2026). Not part of npm test (needs Chrome and the local server):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/sources_integrity_r12.py [http://localhost:8799] [output folder]
# The assistant's sources list asks the server for the state of each source (GET /api/orgs/:id/sources?keys=...).
#   S   same page: a successful check, the readings then made stale on the server, and the next check in the same page
#       (in-app navigation, no reload) fails (HTTP 500, HTTP 503 with HTML, dropped connection, malformed JSON). Nothing
#       of the earlier check is shown: the sources show "status not checked", a notice says that the check failed and
#       offers "Check again"; no sentence choice; the assistant request carries no document text; the server refuses.
#       "Check again" shows the server's state. (Catches the audit's mutant AUD-BM4.)
#   O   two organisations with the same document and the same website, one with current readings and one with stale
#       ones, in both directions: the states of one are never shown or sent for the other, also when the check fails.
#   M   malformed state values in a 200 answer: none shows as confirmed or usable; a document offers "Read and check",
#       which reads it again through the server. (Catches AUD-BM5.)
#   W   English and Serbian wording of a failed check and of an unrecognised state.
# Scripted model on the local server only. Synthetic data only.
import json, sys, traceback, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:600]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:400]); sys.stdout.flush()
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
q = lambda v, e: {"value": v, "evidence": e}
TXT = "Godišnji izveštaj Udruženja Zeleni Most za 2025\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.\n\nUdruženje je u 2025. godini organizovalo dvanaest akcija čišćenja obala reka u Kraljevu."
open(f"{OUT}/izvestaj-integrity.txt", "w", encoding="utf-8").write(TXT)
IDA = {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
       "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
SITE = "https://zelenimost-integrity.example.org"
SITE_HTML = "<html><head><title>Udruženje Zeleni Most</title></head><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija.</p><p>Udruženje Zeleni Most ima 25 volontera i vodi radionice u školama.</p></body></html>"
CONFIRMED = ("confirmed as yours", "confirmed by a member", "potvrdio da je vaše", "potvrđeno")
TXT_EN = {"failed": "status not checked here: a question checks it again before using it", "note": "The status of these sources could not be checked here. Earlier results are not shown and nothing is confirmed. A question checks its sources again and uses only those the server confirms.",
          "unknown": "status not recognised: read it again to use it", "retry": "Check again", "read": "Read and check"}
TXT_SR = {"failed": "stanje ovde nije provereno: pitanje ga ponovo proverava pre upotrebe", "note": "Stanje ovih izvora ovde nije moguće proveriti. Ranije provere se ne prikazuju i ništa se ne potvrđuje. Pitanje ponovo proverava svoje izvore i koristi samo one koje server potvrdi.",
          "unknown": "stanje nije prepoznato: pročitajte ga ponovo da bi se koristilo", "retry": "Proveri ponovo", "read": "Pročitaj i proveri"}
FAILURES = {
    "HTTP 500": lambda route: route.fulfill(status=500, content_type="application/json", body='{"error":"internal"}'),
    "HTTP 503 with HTML": lambda route: route.fulfill(status=503, content_type="text/html", body="<html>Service unavailable</html>"),
    "dropped connection": lambda route: route.abort("connectionreset"),
    "malformed JSON": lambda route: route.fulfill(status=200, content_type="application/json", body='{"states": '),
    # PCFA-09 (AUD-PCFA-08): an empty answer and an answer of another shape
    "empty body": lambda route: route.fulfill(status=200, content_type="application/json", body=""),
    "unexpected shape": lambda route: route.fulfill(status=200, content_type="application/json", body='{"result":{"ok":true}}'),
}
SENT = "Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."

CRASH = {"error": None}
try:
 with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    pg.set_default_timeout(8000)   # a missing element is recorded as a failed step, not waited for
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "sources-integrity-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) }; }""", [m, path, body])
    # the server's own state, read outside the page (page.route does not intercept the context's request client)
    def server(oid, keys):
        r = pg.context.request.get(BASE + f"/api/orgs/{oid}/sources?keys=" + urllib.parse.quote(",".join(keys)), headers={"x-requested-with": "eligiblecalls", "x-ec-client": "r12-1"})
        return {k: (v or {}).get("state") for k, v in (r.json().get("states") or {}).items()}
    pg.route("**/api/orgs/*/extract", lambda route: (post("/__script", {"answers": [{"identity": IDA, "fields": {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}}, "missing": []}]}), route.continue_()))
    def make_org():
        oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
        v = api("GET", f"/orgs/{oid}")["j"]["version"]
        api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo", "website": SITE}, "baseVersion": v})
        pg.goto(f"{BASE}/#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
        pg.set_input_files("#oiFile", f"{OUT}/izvestaj-integrity.txt"); pg.wait_for_selector('[data-iddec="same"]', timeout=90000); pg.wait_for_timeout(600)
        pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
        run = [x["id"] for x in api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"] if x["sourceName"] == "izvestaj-integrity.txt"][0]
        post("/__site", {"url": SITE + "/", "html": SITE_HTML})
        post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
        wrun = api("POST", f"/orgs/{oid}/research", {"url": SITE})["j"]["id"]
        d = api("POST", f"/orgs/{oid}/sources", {"kind": "web", "url": SITE, "decision": "same", "run": wrun})
        return {"id": oid, "run": run, "wrun": wrun, "decided": d["status"]}
    A = make_org(); B = make_org()
    step("setup: organisations A and B each read the same document and the same website and decided both 'same'", A["decided"] == 200 and B["decided"] == 200 and A["run"] != B["run"], [A, B])
    keys = {}
    pg.on("request", lambda r: keys.__setitem__("url", r.url) if "/sources?" in r.url and r.method == "GET" else None)
    def apv(o, v): post("/__run-apv", {"run": o["run"], "apv": v}); post("/__run-apv", {"run": o["wrun"], "apv": v})
    def setlang(lang): api("PATCH", "/me", {"lang": lang}); pg.evaluate(f"() => localStorage.setItem('konkursi.lang', JSON.stringify('{lang}'))")
    def wait_draw():
        try: pg.wait_for_selector("#asSrc label.as-doc", timeout=20000); pg.wait_for_timeout(1300); return True
        except Exception: return False
    def fresh(o): pg.goto(f"{BASE}/#org/{o['id']}/profile"); pg.reload(); wait_draw()
    def go(o): pg.evaluate(f"() => {{ location.hash = '#org/{o['id']}/profile'; }}"); wait_draw()
    def away_and_back(o): pg.evaluate(f"() => {{ location.hash = '#org/{o['id']}/documents'; }}"); pg.wait_for_timeout(1500); go(o)
    def look():
        if not pg.locator("#asSrc label.as-doc", has_text="izvestaj-integrity.txt").count() or not pg.locator("#asSrc label.as-doc", has_text="izvestaj-integrity.txt").first.locator(".as-src-st").count():
            return {"doc": None, "doc_label": "", "read": 0, "choose": 0, "decision_attr": 0, "web": None, "web_state": None, "web_label": "", "ours": 0, "ok_style": 0, "confirmed": [], "note": None, "retry": 0, "drawn": False}
        row = pg.locator("#asSrc label.as-doc", has_text="izvestaj-integrity.txt").first
        st = row.locator(".as-src-st").first
        web = pg.locator("#asSrc #asWeb").locator("xpath=..").locator(".as-src-st")
        box = pg.locator("#asSrc").inner_text()
        note = pg.locator("#asSrc [data-ascheckfail]")
        return {"doc": st.get_attribute("data-asstate"), "doc_label": st.inner_text(), "read": row.locator("[data-asread]").count(),
                "choose": pg.locator("#asSrc [data-assent]").count(), "decision_attr": pg.locator("#asSrc [data-asdecision]").count(),
                "web": web.get_attribute("data-asweb") if web.count() else None, "web_state": web.get_attribute("data-asstate") if web.count() else None,
                "web_label": web.inner_text() if web.count() else "", "ours": pg.locator("#asSrc [data-assrc]").count(),
                "ok_style": pg.locator("#asSrc .prov.ok, #asSrc .prov.auto").count(), "confirmed": [c for c in CONFIRMED if c in box],
                "note": note.inner_text() if note.count() else None, "retry": pg.locator("#asSrc [data-asretry]").count()}
    def ask():
        # the member asks a question: what the page sends (its internal state) and what the server answers
        try: return ask_()
        except Exception as e: return {"passages": None, "status": None, "error": "page: " + str(e)[:80], "excluded": []}
    def ask_():
        pg.fill("#asQ", "What does the organisation do?")
        with pg.expect_request(lambda r: r.url.endswith("/assistant") and r.method == "POST", timeout=15000) as qi:
            with pg.expect_response(lambda r: r.url.endswith("/assistant"), timeout=20000) as ri:
                pg.locator("#asAskForm [type=submit]").click()
        body = json.loads(qi.value.post_data or "{}"); r = ri.value
        try: j = r.json()
        except Exception: j = {}
        return {"passages": len(body.get("passages") or []), "hashes": sorted({x.get("hash") for x in body.get("passages") or []}), "status": r.status, "error": (j or {}).get("error"),
                "excluded": sorted(f"{x.get('kind')}:{x.get('why')}" for x in (j or {}).get("excluded") or [])}
    M = lambda url: "/sources?" in url
    def per_key(fn):
        # answers every key the page asked for (from the request itself) with fn(keys)
        def h(route):
            ks = urllib.parse.unquote(route.request.url.split("keys=")[1]).split(",") if "keys=" in route.request.url else []
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"states": fn(ks)}))
        return h
    def failing(fn):
        seen = {"n": 0}
        def h(route):
            if route.request.method == "GET": seen["n"] += 1; return fn(route)
            return route.continue_()
        return h, seen
    def unchecked(v, words):
        return (v["doc"] == "check_failed" and v["doc_label"] == words["failed"] and v["read"] == 0 and v["choose"] == 0 and v["decision_attr"] == 0
                and v["web"] == "stale" and v["web_state"] == "check_failed" and v["web_label"] == words["failed"] and v["ours"] == 0 and v["ok_style"] == 0
                and not v["confirmed"] and v["note"] is not None and words["note"] in v["note"] and words["retry"] in v["note"] and v["retry"] == 1)
    def usable(v):
        return v["doc"] == "usable" and v["choose"] == 1 and v["web"] == "ok" and v["note"] is None and v["retry"] == 0

    # ---- control
    setlang("en"); apv(A, 13); apv(B, 13)
    fresh(A); v = look(); a = ask()
    step("control (EN, A, current readings): usable document with sentence choice, website confirmed, no failure notice; the assistant request carries document text", usable(v) and a["passages"] > 0, [v, a])
    att = api("POST", f"/orgs/{A['id']}/extractions/{A['run']}/sentences/attest", {"part": 1, "text": SENT})
    step("control: the server accepts an attestation of A's current reading", att["status"] == 200, att)

    # ---- S: same page, a successful check, then a failed one
    for lang in ("en", "sr"):
        setlang(lang); words = TXT_EN if lang == "en" else TXT_SR
        for name, fn in FAILURES.items():
            if lang == "sr" and name not in ("HTTP 500", "dropped connection"): continue
            apv(A, 13); fresh(A); first = look()
            ok_first = usable(first)
            apv(A, 12)
            h, seen = failing(fn); pg.route(M, h); away_and_back(A); v = look(); a = ask()
            pg.unroute(M, h)
            step(f"S ({lang}, {name}): after a successful check, the failed check in the same page shows nothing of the earlier one (status not checked, notice, Check again; no sentence choice, nothing confirmed)",
                 ok_first and seen["n"] >= 1 and unchecked(v, words), {"first": first, "after": v, "requests": seen["n"]})
            step(f"S ({lang}, {name}): the assistant request carries no document text and the server refuses the stale sources",
                 a["passages"] == 0 and a["status"] == 409 and "web:needs_reread" in a["excluded"], a)
            if lang == "en" and name == "HTTP 500":
                att = api("POST", f"/orgs/{A['id']}/extractions/{A['run']}/sentences/attest", {"part": 1, "text": SENT})
                step("S: an attestation of the reading the page showed before the failure is refused by the server (409 stale_reading)", att["status"] == 409 and (att["j"] or {}).get("error") == "stale_reading", att)
                pg.screenshot(path=f"{OUT}/integrity-1-failed-check-en.png", full_page=False)
                # recovery: Check again with the server answering shows the server's current state
                v2 = look()
                if v2["retry"]: pg.locator("#asSrc [data-asretry]").click(); wait_draw(); v2 = look()
                step("S: 'Check again' shows the server's current state (read again; no failure notice)", v2["doc"] == "needs_reread" and v2["read"] == 1 and v2["web_state"] == "needs_reread" and v2["note"] is None and v2["choose"] == 0, v2)
            if lang == "sr" and name == "HTTP 500": pg.screenshot(path=f"{OUT}/integrity-2-failed-check-sr.png", full_page=False)
    setlang("en")
    # S with readings still current: the failure is not shown as "not read" either, and the retry restores usable
    apv(A, 13); fresh(A); h, seen = failing(FAILURES["HTTP 500"]); pg.route(M, h); away_and_back(A); v = look(); pg.unroute(M, h)
    step("S (current readings, HTTP 500): status not checked, not 'not read'; no 'Read and check' is offered for a failed check", unchecked(v, TXT_EN) and "not read" not in v["doc_label"], v)
    v2 = look()
    if v2["retry"]: pg.locator("#asSrc [data-asretry]").click(); wait_draw(); v2 = look()
    step("S (current readings): 'Check again' shows the document usable and the website confirmed again", usable(v2), v2)

    # ---- O: two organisations, same document and website, one current and one stale, both directions
    for first_o, second_o, label in ((A, B, "A to B and back to A"), (B, A, "B to A and back to B")):
        apv(first_o, 12); apv(second_o, 13)
        fresh(first_o); v0 = look()
        go(second_o); v1 = look()
        step(f"O ({label}): each organisation shows its own server state (stale, then usable)", v0["doc"] == "needs_reread" and v0["choose"] == 0 and usable(v1), {"first": v0, "second": v1})
        h, seen = failing(FAILURES["HTTP 500"]); pg.route(M, h); go(first_o); v2 = look(); a = ask(); pg.unroute(M, h)
        step(f"O ({label}): back to the stale organisation with a failed check: the other organisation's usable state is not shown, nothing confirmed, no sentence choice",
             seen["n"] >= 1 and unchecked(v2, TXT_EN), v2)
        step(f"O ({label}): the assistant request for the stale organisation carries no document text; the server refuses",
             a["passages"] == 0 and a["status"] == 409, a)
        away_and_back(first_o); v3 = look()
        step(f"O ({label}): with the server answering, the stale organisation shows its own stale state, not the other's", v3["doc"] == "needs_reread" and v3["choose"] == 0 and v3["web_state"] == "needs_reread", v3)
        att = api("POST", f"/orgs/{first_o['id']}/extractions/{second_o['run']}/sentences/attest", {"part": 1, "text": SENT})
        step(f"O ({label}): an attestation of the other organisation's reading under this organisation is refused (404)", att["status"] == 404, att)
    apv(A, 13); apv(B, 13)

    # ---- M: malformed state values in a 200 answer (both readings stale on the server, then current)
    VALUES = {"string usable": "usable", "string confirmed": "confirmed", "string USABLE": "USABLE", "string ' usable'": " usable", "string 'usable '": "usable ",
              "number": 1, "true": True, "false": False, "null": None, "array": ["usable"], "empty object": {}, "object without state": {"decision": "same", "run": "x"},
              "state USABLE": {"state": "USABLE"}, "state 'usable '": {"state": "usable "}, "unknown state": {"state": "bogus"}, "state a number": {"state": 1},
              "nested state": {"state": {"state": "usable"}}, "state check_failed": {"state": "check_failed"}, "state unknown": {"state": "unknown"}}
    for server_apv in (12, 13):
        apv(A, server_apv)
        for name, val in VALUES.items():
            if server_apv == 13 and name not in ("string usable", "null", "unknown state", "array"): continue
            h, seen = failing(per_key(lambda ks, val=val: {k: val for k in ks})); pg.route(M, h); fresh(A); v = look(); a = ask(); pg.unroute(M, h)
            step(f"M (readings APV {server_apv}, every state = {name}): the question sends no document text", a["passages"] == 0, a)
            step(f"M (readings APV {server_apv}, every state = {name}): not usable or confirmed; the document says 'status not recognised' and offers 'Read and check'; the website is not confirmed",
                 seen["n"] >= 1 and v["doc"] == "unknown" and v["doc_label"] == TXT_EN["unknown"] and v["read"] == 1 and v["choose"] == 0 and v["decision_attr"] == 0
                 and v["web"] == "stale" and v["web_state"] == "unknown" and v["ours"] == 0 and v["ok_style"] == 0 and not v["confirmed"] and v["note"] is None, v)
    # recovery from an unrecognised state: "Read and check" reads the document again through the server
    apv(A, 12)
    h, seen = failing(per_key(lambda ks: {k: "usable" for k in ks})); pg.route(M, h); fresh(A); pg.unroute(M, h)
    ks = urllib.parse.unquote(keys["url"].split("keys=")[1]).split(",") if "url" in keys else []
    step("M recovery: the sources were asked for (the keys of this page are known)", bool(ks), keys.get("url"))
    pg.screenshot(path=f"{OUT}/integrity-3-unknown-en.png", full_page=False)
    readbtn = pg.locator("#asSrc label.as-doc", has_text="izvestaj-integrity.txt").locator("[data-asread]")
    if readbtn.count():
        with pg.expect_response(lambda r: "/extract" in r.url and r.request.method == "POST", timeout=60000) as ri:
            readbtn.first.click()
        pg.wait_for_timeout(2500); wait_draw(); v = look(); st = server(A["id"], [k for k in ks]); xs = ri.value.status
    else:
        v = look(); st = {}; xs = None
    step("M recovery: 'Read and check' on an unrecognised state sends the document to the server (POST /extract 200) and the list then shows the server's state for the new reading (a member's decision, not usable)",
         xs == 200 and bool(ks) and v["doc"] == st.get(([k for k in ks if k.startswith("doc:")] or ["?"])[0]) and v["doc"] != "usable" and v["choose"] == 0, {"extract": xs, "page": v, "server": st})
    # Serbian wording of an unrecognised state
    setlang("sr"); h, seen = failing(per_key(lambda ks: {k: "usable" for k in ks})); pg.route(M, h); fresh(A); v = look(); pg.unroute(M, h)
    step("W (SR): an unrecognised state reads 'stanje nije prepoznato' with 'Pročitaj i proveri'; the website is not confirmed",
         v["doc"] == "unknown" and v["doc_label"] == TXT_SR["unknown"] and v["read"] == 1 and TXT_SR["read"] in pg.locator("#asSrc").inner_text() and v["web_label"] == TXT_SR["unknown"] and not v["confirmed"], v)
    pg.set_viewport_size({"width": 390, "height": 844}); h, seen = failing(FAILURES["HTTP 500"]); pg.route(M, h); fresh(A); pg.unroute(M, h); pg.wait_for_timeout(400)
    step("W (SR, 390 px): the failure notice fits without horizontal overflow", pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1") and look()["note"] is not None)
    pg.screenshot(path=f"{OUT}/integrity-4-failed-check-sr-390.png", full_page=False)
    setlang("en"); apv(A, 13)
    step("no page errors", not errors, errors[:3])
    b.close()
except Exception:
    CRASH["error"] = traceback.format_exc()[-2000:]; print("CRASH", CRASH["error"][-400:])
# PCFA-09: the result says whether the suite ran to its end; a crash is reported as a crash by tools/browser-security.mjs
json.dump({"suite": "sources_integrity_r12", "complete": CRASH["error"] is None, "crash": CRASH["error"], "crashes": [], "steps": log},
          open(f"{OUT}/sources_integrity_r12.json", "w"), indent=1, ensure_ascii=False)
sys.exit(0 if CRASH["error"] is None and all(x["ok"] for x in log) else 1)
