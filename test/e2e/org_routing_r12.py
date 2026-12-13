# r12-security-suite
# Remediation 12 browser test of PCFA-10 (findings AUD09-N01, N02, N03 and N11 of the independent PCFA-09 audit, 13 December
# 2026): an answer that arrives after the member opened another organisation must not change the organisation on screen,
# move the page, or send anything for the other organisation. Run by tools/browser-security.mjs (npm run test:browser).
# Held answers: the request reaches the server at once (route.fetch) and its answer is handed to the page only on release.
#   RT-DEC    a member's source decision on D's profile, answered after the member opened B's profile (N01)
#   RT-IDDEC  an identity decision on D's Documents page, answered after the member opened B's profile (N01)
#   RT-WEB    "Read and check" of A's website, answered after the member opened B's profile (N03)
#   RT-WEBDOC a website reading started on A's Documents page, answered after the member opened B's profile (N01)
#   RT-DOCB   the same reading answered after the member opened B's Documents page (N01)
#   RT-ALL    "Fill all" started on A, the member opens B while the first answer is pending (N02)
#   RT-APPLY  "Add to profile" for an answer of A while B is open (N11)
#   RT-SECT-* a section's own request (Settings members, Documents readings) answered after the member opened B (FA-01)
#   RT-STATE  A's Documents list answered after the member opened B's Documents page: B's list stays B's (RA-01)
#   RT-SAVE   a profile save on A answered after the member opened B (FA-03)
#   RT-APPLYW 'Add to profile' on A whose reload answers after the member opened B, before the write (FA-03)
#   RT-PART   approving a held part of A's document, answered after the member opened B's Documents page (FA-03)
#   RT-NAV    A's organisation request answered after the member already opened B (router)
#   UX-STALE  PCF-06: a reading made before the current checks says it offers nothing to confirm
# Each step records its scenario; an exception inside a scenario is recorded as a crash, never as a pass. Scripted model,
# local SQLite, synthetic data.
import json, sys, time, traceback, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
RESULT = {"suite": "org_routing_r12", "complete": False, "crash": None, "crashes": [], "steps": []}
def save(): json.dump(RESULT, open(f"{OUT}/org_routing_r12.json", "w"), indent=1, ensure_ascii=False)
def step(name, ok, detail=""):
    RESULT["steps"].append({"step": name, "ok": bool(ok), "detail": str(detail)[:700]}); save(); print(("ok  " if ok else "FAIL"), name, str(detail)[:300]); sys.stdout.flush()
class scenario:
    def __init__(self, sid): self.sid = sid
    def __enter__(self): return self
    def __exit__(self, et, ev, tb):
        if et is None: return False
        RESULT["crashes"].append({"scenario": self.sid, "error": "".join(traceback.format_exception(et, ev, tb))[-1500:]})
        print("CRASH", self.sid, str(ev)[:200]); sys.stdout.flush()
        try: CLEAN[0]()
        except Exception: pass
        return True   # the next scenario runs; the runner reports the crash
CLEAN = []
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
def get(path): return json.loads(urllib.request.urlopen(BASE + path).read())
q = lambda v, e: {"value": v, "evidence": e}
SENT = "Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
TXT = {"D": f"Godišnji izveštaj Udruženja Zeleni Most za 2023\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. {SENT}\n\nUdruženje vodi program Bela Livada u Kraljevu i okolnim selima.",
       "A": f"Godišnji izveštaj Udruženja Zeleni Most za 2025\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. {SENT}\n\nUdruženje vodi program Plava Reka u Kraljevu i okolnim selima.",
       "B": f"Godišnji izveštaj Udruženja Zeleni Most za 2024\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. {SENT}\n\nUdruženje vodi program Zelena Šuma u Kraljevu i okolnim selima."}
MARK = {"A": "Plava Reka", "B": "Zelena Šuma", "D": "Bela Livada"}
IDA = {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
       "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
SITE = "https://zelenimost-routing.example.org"
SITE_HTML = "<html><head><title>Udruženje Zeleni Most</title></head><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija.</p><p>Udruženje Zeleni Most ima 25 volontera i vodi radionice u školama.</p></body></html>"
EN = {"failed": "status not checked here: a question checks it again before using it", "unknown": "status not recognised: read it again to use it", "read": "Read and check", "retry": "Check again"}
SR = {"failed": "stanje ovde nije provereno: pitanje ga ponovo proverava pre upotrebe", "unknown": "stanje nije prepoznato: pročitajte ga ponovo da bi se koristilo", "read": "Pročitaj i proveri", "retry": "Proveri ponovo"}
CONFIRMED = ("confirmed as yours", "confirmed by a member", "potvrdio da je vaše", "potvrđeno")

try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    pg.set_default_timeout(8000)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "org-routing-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) }; }""", [m, path, body])
    def server_state(o):
        ks = REC["keys"].get(o["id"]) or ["web:" + urllib.parse.urlparse(SITE).hostname]
        r = pg.context.request.get(BASE + f"/api/orgs/{o['id']}/sources?keys=" + urllib.parse.quote(",".join(ks)), headers={"x-requested-with": "eligiblecalls", "x-ec-client": "r12-1"})
        return {k.split(":")[0]: (v or {}).get("state") for k, v in (r.json().get("states") or {}).items()}

    # ---- every GET /sources and every POST /assistant passes one handler: held answers, scripted failures, recording
    REC = {"sources": [], "assistant": [], "keys": {}}
    HOLD = {"next": 0, "held": []}     # hold the next N GET /sources answers
    MODE = {"fn": None}                # a function(route) answering GET /sources instead of the server
    def on_sources(route):
        r = route.request
        if r.method != "GET": return route.continue_()
        oid = r.url.split("/orgs/")[1].split("/")[0]; REC["sources"].append({"org": oid, "at": time.time()})
        ks = urllib.parse.unquote(r.url.split("keys=")[1]).split(",")
        if any(k.startswith("web:") for k in ks): REC["keys"][oid] = ks
        if HOLD["next"] > 0:
            HOLD["next"] -= 1; resp = route.fetch()
            HOLD["held"].append({"route": route, "status": resp.status, "body": resp.text(), "org": oid}); return
        if MODE["fn"]: return MODE["fn"](route)
        return route.continue_()
    pg.route(lambda u: "/sources?" in u, on_sources)
    AHOLD = {"on": False, "held": None}
    def on_assistant(route):
        body = json.loads(route.request.post_data or "{}")
        oid = route.request.url.split("/orgs/")[1].split("/")[0]
        texts = [x.get("text", "") for x in body.get("passages") or []]
        rec = {"org": oid, "passages": len(texts), "marks": sorted({k for k, m in MARK.items() if any(m in t for t in texts)}), "useWebsite": body.get("useWebsite")}
        REC["assistant"].append(rec)
        if AHOLD["on"]:
            resp = route.fetch(); AHOLD["held"] = {"route": route, "status": resp.status, "body": resp.text()}; return
        return route.continue_()
    pg.route(lambda u: u.endswith("/assistant"), on_assistant)
    def release(i=0):
        # nothing held (the page never asked): nothing to hand over; the steps that follow judge what the page shows
        if len(HOLD["held"]) <= (i if i >= 0 else -i - 1): pg.wait_for_timeout(300); return {}
        h = HOLD["held"].pop(i); h["route"].fulfill(status=h["status"], content_type="application/json", body=h["body"]); pg.wait_for_timeout(1800)
        return {k.split(":")[0]: (v or {}).get("state") for k, v in (json.loads(h["body"]).get("states") or {}).items()}
    def click(sel, ms=8000):
        # a control the page does not offer is a failed step of the scenario, not a crash: returns False, clicks nothing
        loc = pg.locator(sel); t = time.time()
        while loc.count() == 0 and time.time() - t < ms / 1000: pg.wait_for_timeout(200)
        if loc.count() == 0: return False
        loc.first.click(); return True
    def wait_held(n, ms=15000):
        t = time.time()
        while time.time() - t < ms / 1000:
            if len(HOLD["held"]) >= n: return True
            pg.wait_for_timeout(100)
        return False
    def cleanup():
        while HOLD["held"]:
            h = HOLD["held"].pop()
            try: h["route"].fulfill(status=h["status"], content_type="application/json", body=h["body"])
            except Exception: pass
        HOLD["next"] = 0; MODE["fn"] = None
        if AHOLD["held"]:
            try: AHOLD["held"]["route"].fulfill(status=AHOLD["held"]["status"], content_type="application/json", body=AHOLD["held"]["body"])
            except Exception: pass
        AHOLD["on"] = False; AHOLD["held"] = None
        try: setlang("en")
        except Exception: pass
    CLEAN.append(cleanup)
    fail500 = lambda route: route.fulfill(status=500, content_type="application/json", body='{"error":"internal"}')

    pg.route("**/api/orgs/*/extract", lambda route: (post("/__script", {"answers": [{"identity": IDA, "fields": {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}}, "missing": []}]}), route.continue_()))
    def make_org(k, decide_web=True):
        oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
        v = api("GET", f"/orgs/{oid}")["j"]["version"]
        api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo", "website": SITE}, "baseVersion": v})
        fn = f"{OUT}/izvestaj-{k.lower()}.txt"; open(fn, "w", encoding="utf-8").write(TXT[k])
        pg.goto(f"{BASE}/#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
        pg.set_input_files("#oiFile", fn); pg.wait_for_selector('[data-iddec="same"]', timeout=90000); pg.wait_for_timeout(600)
        pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
        run = [x["id"] for x in api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"] if x["sourceName"] == f"izvestaj-{k.lower()}.txt"][0]
        post("/__site", {"url": SITE + "/", "html": SITE_HTML})
        post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
        wrun = api("POST", f"/orgs/{oid}/research", {"url": SITE})["j"]["id"]
        d = api("POST", f"/orgs/{oid}/sources", {"kind": "web", "url": SITE, "decision": "same", "run": wrun}) if decide_web else {"status": 200}
        att = api("POST", f"/orgs/{oid}/extractions/{run}/sentences/attest", {"part": 1, "text": SENT})
        return {"k": k, "id": oid, "run": run, "wrun": wrun, "decided": d["status"], "attested": att["status"]}
    def apv(o, v): post("/__run-apv", {"run": o["run"], "apv": v}); post("/__run-apv", {"run": o["wrun"], "apv": v})
    def setlang(lang): api("PATCH", "/me", {"lang": lang}); pg.evaluate(f"() => localStorage.setItem('konkursi.lang', JSON.stringify('{lang}'))")
    def wait_draw():
        try: pg.wait_for_selector("#asSrc label.as-doc", timeout=20000); pg.wait_for_timeout(1300); return True
        except Exception: return False
    NAV = {"n": 0}
    def fresh(o, page="profile"):
        NAV["n"] += 1; pg.goto(f"{BASE}/?n={NAV['n']}#org/{o['id']}/{page}")
        if page == "profile": wait_draw()
        else: pg.wait_for_timeout(1800)
    def go(o, page="profile"):
        pg.evaluate(f"() => {{ location.hash = '#org/{o['id']}/{page}'; }}")
        if page == "profile": wait_draw()
        else: pg.wait_for_timeout(1500)
    def look():
        rows = pg.locator("#asSrc label.as-doc")
        doc_rows = [r for r in [rows.nth(i) for i in range(rows.count())] if "izvestaj" in r.inner_text()]
        if not doc_rows: return {"drawn": False, "doc": None, "docs": [], "choose": 0, "web": None, "web_state": None, "confirmed": [], "note": None, "retry": 0, "webread": 0, "read": 0, "ok_style": 0}
        st = doc_rows[0].locator(".as-src-st").first
        web = pg.locator("#asSrc #asWeb").locator("xpath=..").locator(".as-src-st")
        box = pg.locator("#asSrc").inner_text(); note = pg.locator("#asSrc [data-ascheckfail]")
        return {"drawn": True, "doc": st.get_attribute("data-asstate") if st.count() else None, "doc_label": st.inner_text() if st.count() else "",
                "docs": [r.inner_text().split(" (")[0].strip() for r in doc_rows], "choose": pg.locator("#asSrc [data-assent]").count(),
                "read": doc_rows[0].locator("[data-asread]").count(),
                "web": web.get_attribute("data-asweb") if web.count() else None, "web_state": web.get_attribute("data-asstate") if web.count() else None,
                "web_label": web.inner_text() if web.count() else "", "webread": pg.locator("#asSrc [data-aswebread]").count(),
                "ok_style": pg.locator("#asSrc .prov.ok, #asSrc .prov.auto").count(), "confirmed": [c for c in CONFIRMED if c in box],
                "note": note.inner_text() if note.count() else None, "retry": pg.locator("#asSrc [data-asretry]").count()}
    def usable(v): return v.get("doc") == "usable" and v.get("choose") == 1 and v.get("web") == "ok"
    def stale(v): return v.get("doc") == "needs_reread" and v.get("choose") == 0 and v.get("web") == "stale" and not v.get("confirmed")
    def unchecked(v): return v.get("doc") == "check_failed" and v.get("choose") == 0 and v.get("web_state") == "check_failed" and not v.get("confirmed") and v.get("retry") == 1
    def chat(question="What does the organisation do?"):
        # the site chat's path (site/app.js askProfile -> window.ECOrg.profileAssist.ask); returns the page's outcome
        n0, s0 = len(REC["assistant"]), len(REC["sources"]); seen0 = len(get("/__seen"))
        res = pg.evaluate("""async (qq) => { const pa = window.ECOrg && window.ECOrg.profileAssist; if (!pa || !pa.available()) return { error: 'not available' };
            try { const a = await pa.ask({ question: qq }); return { ok: true, id: a.id, status: a.status || null }; } catch (e) { return { error: e.message || String(e) }; } }""", question)
        pg.wait_for_timeout(600)
        return {"result": res, "requests": REC["assistant"][n0:], "checks": len(REC["sources"]) - s0, "model_calls": len(get("/__seen")) - seen0}
    def card_ask():
        n0 = len(REC["assistant"])
        pg.fill("#asQ", "What does the organisation do?"); pg.locator("#asAskForm [type=submit]").click()
        t = time.time()
        while len(REC["assistant"]) == n0 and time.time() - t < 15: pg.wait_for_timeout(200)
        pg.wait_for_timeout(1200)
        return REC["assistant"][n0:]

    # one held request at a time for any URL test (POST decisions, readings, organisation loads)
    PH = {"pred": None, "held": None, "count": 0}
    def on_any(route):
        if PH["pred"] and PH["held"] is None and PH["pred"](route.request):
            PH["count"] += 1; resp = route.fetch(); PH["held"] = {"route": route, "status": resp.status, "body": resp.body(), "headers": resp.headers, "url": route.request.url}; return
        return route.fallback()
    pg.route("**/api/**", on_any)
    def hold(pred): PH["pred"] = pred; PH["held"] = None; PH["count"] = 0
    def wait_ph(ms=20000):
        t = time.time()
        while PH["held"] is None and time.time() - t < ms / 1000: pg.wait_for_timeout(100)
        return PH["held"] is not None
    def release_ph():
        h = PH["held"]; PH["pred"] = None
        if not h: pg.wait_for_timeout(300); return None
        PH["held"] = None
        h["route"].fulfill(status=h["status"], headers=h["headers"], body=h["body"]); pg.wait_for_timeout(2500)
        return h["status"]
    WR = {"list": []}
    def on_write(route):
        r = route.request
        if r.method in ("POST", "PUT", "DELETE", "PATCH") and ("/profile" in r.url or "/claims" in r.url): WR["list"].append({"m": r.method, "url": r.url.split("/api")[1]})
        return route.fallback()
    pg.route(lambda u: "/profile" in u or "/claims" in u, on_write)
    CLEAN.append(lambda: (PH["held"] and PH["held"]["route"].fulfill(status=PH["held"]["status"], headers=PH["held"]["headers"], body=PH["held"]["body"]), PH.update({"pred": None, "held": None})))
    def where():
        return pg.evaluate("""() => ({ hash: location.hash, org: (window.ECOrg && window.ECOrg.profileAssist && window.ECOrg.profileAssist.available() || {}).orgId || null,
            h1: (document.querySelector('h1') || {}).innerText || '' })""")
    def card_docs(): return [d.split("\n")[0].strip() for d in look().get("docs", [])]
    def mine(o): return f"izvestaj-{o['k'].lower()}.txt"

    # ---------------------------------------------------------------- setup
    A = make_org("A"); B = make_org("B"); D = make_org("D", decide_web=False)
    step("SETUP: organisations A and B (website decided) and D (website read, not decided), each with its own decided, attested document",
         all(x["decided"] == 200 and x["attested"] == 200 for x in (A, B, D)) and len({A["run"], B["run"], D["run"]}) == 3, [A, B, D])
    setlang("en"); apv(A, 13); apv(B, 13); apv(D, 13)
    fresh(B); w = where(); step("SETUP control: B's profile shows B's document and the chat is offered for B", card_docs() == [mine(B)] and w["org"] == B["id"], {"docs": card_docs(), "where": w})

    def after_switch(sid, origin):
        # after the late answer: B stays the organisation on screen, its card lists only B's document, the chat asks B with B's text
        w = where(); docs = card_docs(); c = chat(); r = (c["requests"] or [{}])[-1]
        step(f"{sid}: after the late answer for {origin}, the address and the organisation on screen stay B",
             w["hash"].startswith(f"#org/{B['id']}/profile") and w["org"] == B["id"], w)
        step(f"{sid}: B's sources card lists only B's document", docs == [mine(B)], docs)
        step(f"{sid}: a chat question on B's page goes to B with B's text only", r.get("org") == B["id"] and r.get("marks") == ["B"], c)

    # ---------------------------------------------------------------- RT-DEC (N01)
    with scenario("RT-DEC"):
        fresh(D)
        hold(lambda r: r.method == "POST" and r.url.endswith(f"/orgs/{D['id']}/sources"))
        clicked = click('#asSrc [data-assrc="different"]'); held = wait_ph()
        step("RT-DEC: D's website decision ('not ours') is sent and its answer held", clicked and held, {"clicked": clicked, "held": held})
        go(B); st = release_ph()
        step("RT-DEC: the held decision answer is delivered after the member opened B (the server saved it: 200)", st == 200, st)
        after_switch("RT-DEC", "D's source decision")
        web = server_state(D).get("web")
        step("RT-DEC: the decision is saved for D on the server (website marked not D's own: 'different')", web == "different", web)
        cleanup()

    # ---------------------------------------------------------------- RT-IDDEC (N01, Documents page)
    with scenario("RT-IDDEC"):
        fn = f"{OUT}/izvestaj-d2.txt"; open(fn, "w", encoding="utf-8").write(TXT["D"].replace("2023", "2022"))
        fresh(D, "documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000)
        pg.set_input_files("#oiFile", fn); appeared = True
        try: pg.wait_for_selector('[data-iddec="same"]', timeout=90000)
        except Exception: appeared = False
        hold(lambda r: r.method == "POST" and "/identity" in r.url and f"/orgs/{D['id']}/" in r.url)
        clicked = click('[data-iddec="same"]'); held = wait_ph()
        step("RT-IDDEC: an identity decision on D's Documents page is sent and its answer held", appeared and clicked and held, {"appeared": appeared, "clicked": clicked, "held": held})
        go(B); st = release_ph()
        step("RT-IDDEC: the held identity answer is delivered after the member opened B (200)", st == 200, st)
        after_switch("RT-IDDEC", "D's identity decision")
        cleanup()

    # ---------------------------------------------------------------- RT-WEB (N03)
    with scenario("RT-WEB"):
        post("/__run-apv", {"run": A["wrun"], "apv": 12}); post("/__site", {"url": SITE + "/", "html": SITE_HTML})
        post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
        fresh(A)
        hold(lambda r: r.method == "POST" and r.url.endswith(f"/orgs/{A['id']}/research"))
        clicked = click("#asSrc [data-aswebread]"); held = wait_ph()
        step("RT-WEB: 'Read and check' of A's website is sent and its answer held", clicked and held, {"clicked": clicked, "held": held})
        go(B); st = release_ph()
        step("RT-WEB: the held reading answer is delivered after the member opened B (200)", st == 200, st)
        after_switch("RT-WEB", "A's website reading")
        post("/__run-apv", {"run": A["wrun"], "apv": 13}); cleanup()

    # ---------------------------------------------------------------- RT-WEBDOC (N01, Documents page website reading)
    with scenario("RT-WEBDOC"):
        post("/__site", {"url": SITE + "/", "html": SITE_HTML})
        post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
        fresh(A, "documents"); ok_form = pg.locator("#oiUrl").count() == 1
        if ok_form: pg.fill("#oiUrl", SITE)
        hold(lambda r: r.method == "POST" and r.url.endswith(f"/orgs/{A['id']}/research"))
        if ok_form: pg.locator("#oiWeb [type=submit]").click()
        held = wait_ph()
        step("RT-WEBDOC: a website reading from A's Documents page is sent and its answer held", ok_form and held, {"form": ok_form, "held": held})
        go(B); st = release_ph()
        step("RT-WEBDOC: the held reading answer is delivered after the member opened B (200)", st == 200, st)
        after_switch("RT-WEBDOC", "A's website reading on the Documents page")
        cleanup()

    # ---------------------------------------------------------------- RT-DOCB (N01, Documents page to Documents page)
    # The same late reading as RT-WEBDOC, but the member has opened B's Documents page, where a late answer of A could
    # draw A's reading into B's panel (the final release's browser mutant BM-F10-DOCS survived RT-WEBDOC).
    with scenario("RT-DOCB"):
        post("/__site", {"url": SITE + "/", "html": SITE_HTML})
        post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
        fresh(A, "documents"); ok_form = pg.locator("#oiUrl").count() == 1
        if ok_form: pg.fill("#oiUrl", SITE)
        hold(lambda r: r.method == "POST" and r.url.endswith(f"/orgs/{A['id']}/research"))
        if ok_form: pg.locator("#oiWeb [type=submit]").click()
        held = wait_ph()
        step("RT-DOCB: a website reading from A's Documents page is sent and its answer held", ok_form and held, {"form": ok_form, "held": held})
        go(B, "documents")
        snap = "() => ({hash: location.hash, review: (document.getElementById('oiReview') || {}).innerHTML || '', opens: [...document.querySelectorAll('[data-open]')].map((b) => b.dataset.open)})"
        before = pg.evaluate(snap); st = release_ph(); pg.wait_for_timeout(2500); after = pg.evaluate(snap)
        a_runs = [x["id"] for x in (api("GET", f"/orgs/{A['id']}/extractions")["j"] or {}).get("extractions", [])]
        b_runs = [x["id"] for x in (api("GET", f"/orgs/{B['id']}/extractions")["j"] or {}).get("extractions", [])]
        new_a = [x for x in a_runs if x not in b_runs]
        step("RT-DOCB: the held reading answer is delivered after the member opened B's Documents page (200)", st == 200, st)
        step("RT-DOCB: B's Documents page is unchanged by A's late answer: same address, same reading panel, same list, no reading of A",
             after["hash"].startswith(f"#org/{B['id']}/documents") and after == before and not any(x in after["review"] or x in after["opens"] for x in new_a),
             {"before": {**before, "review": before["review"][:200]}, "after": {**after, "review": after["review"][:200]}, "new_a": new_a})
        cleanup()

    # ---------------------------------------------------------------- RT-ALL (N02)
    with scenario("RT-ALL"):
        fresh(A); has_all = pg.locator("#asAll").count() == 1
        n0 = len(REC["assistant"]); AHOLD["on"] = True
        if has_all: pg.locator("#asAll").click()
        t = time.time()
        while AHOLD["held"] is None and time.time() - t < 20: pg.wait_for_timeout(100)
        held = AHOLD["held"] is not None
        step("RT-ALL: 'Fill all' on A sends its first question to A and that answer is held", has_all and held and REC["assistant"][n0:n0 + 1] and REC["assistant"][n0]["org"] == A["id"], {"has_all": has_all, "held": held, "first": REC["assistant"][n0:n0 + 1]})
        go(B); AHOLD["on"] = False
        if AHOLD["held"]:
            h = AHOLD["held"]; AHOLD["held"] = None; h["route"].fulfill(status=h["status"], content_type="application/json", body=h["body"])
        pg.wait_for_timeout(20000)
        later = REC["assistant"][n0 + 1:]
        step("RT-ALL: after the member opened B, the run sends no question at all (none to B, none more to A)", held and not later, later)
        step("RT-ALL: the address and the organisation on screen stay B", where()["org"] == B["id"] and where()["hash"].startswith(f"#org/{B['id']}"), where())
        cleanup()

    # ---------------------------------------------------------------- RT-APPLY (N11)
    with scenario("RT-APPLY"):
        fresh(A)
        post("/__script", {"answers": ["ENOUGH: yes\nANSWER: The association runs workshops on river protection in schools and employs eight people who prepare the workshops together with teachers and pupils during the school year. The workshops take place in Kraljevo and the surrounding villages, and the people of the association plan them with the schools every autumn and spring.\nQUOTES:\n- Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama\nGAPS: none"]})
        res = pg.evaluate("""async () => { try { const a = await window.ECOrg.profileAssist.ask({ field: 'mission' }); return { id: a.id }; } catch (e) { return { error: e.message }; } }""")
        go(B); w0 = len(WR["list"])
        out = pg.evaluate("""async (id) => { try { const r = await window.ECOrg.profileAssist.apply(id); return { ok: r }; } catch (e) { return { error: e.message }; } }""", res.get("id"))
        step("RT-APPLY: A's answer exists (asked on A's page)", bool(res.get("id")), res)
        step("RT-APPLY: applying A's answer while B is open is refused with org_changed (no TypeError) and writes nothing", out.get("error") == "org_changed" and len(WR["list"]) == w0, {"out": out, "writes": WR["list"][w0:]})
        cleanup()

    # ---------------------------------------------------------------- RT-SECT (FA-01, router: a section's own request)
    # A section of A (Settings: its member list; Documents: its readings) answers after the member opened B. The section is
    # not drawn under B's address, and nothing on B's page acts for A or with A's data (final release independent audit FA-01).
    for sec, path in (("settings", "/members"), ("documents", "/extractions")):
        with scenario(f"RT-SECT-{sec}"):
            fresh(B)
            hold(lambda r, path=path: r.method == "GET" and r.url.split("?")[0].endswith(f"/orgs/{A['id']}{path}"))
            pg.evaluate(f"() => {{ location.hash = '#org/{A['id']}/{sec}'; }}"); held = wait_ph()
            step(f"RT-SECT-{sec}: A's {sec} page request is held", held, held)
            go(B); st = release_ph(); pg.wait_for_timeout(2500)
            w = where(); stray = pg.evaluate("() => ({ role: document.querySelectorAll('[data-role]').length, leave: !!document.getElementById('oiLeave'), docsForm: !!document.getElementById('oiWeb'), review: !!document.getElementById('oiReview') })")
            step(f"RT-SECT-{sec}: after A's late {sec} answer the address and the organisation on screen stay B, and A's {sec} page is not drawn",
                 st == 200 and w["hash"].startswith(f"#org/{B['id']}/profile") and w["org"] == B["id"] and not any(stray.values()), {"status": st, "where": w, "stray": stray})
            step(f"RT-SECT-{sec}: B's sources card lists only B's document", card_docs() == [mine(B)], card_docs())
            cleanup()

    # ---------------------------------------------------------------- RT-STATE (re-audit RA-01: a late section keeps no state)
    with scenario("RT-STATE"):
        fresh(B, "documents")
        hold(lambda r: r.method == "GET" and r.url.split("?")[0].endswith(f"/orgs/{A['id']}/extractions"))
        pg.evaluate(f"() => {{ location.hash = '#org/{A['id']}/documents'; }}"); held = wait_ph()
        step("RT-STATE: A's Documents request is held", held, held)
        go(B, "documents"); e0 = len(errors); st = release_ph(); pg.wait_for_timeout(2500)
        opened = click("[data-open]"); pg.wait_for_timeout(1500)
        review = pg.evaluate("() => (document.getElementById('oiReview') || {}).innerText || ''")
        step("RT-STATE: after A's late Documents answer, opening a reading on B's Documents page shows it (the page's list is B's) and raises no error",
             st == 200 and opened and review.strip() != "" and len(errors) == e0, {"status": st, "opened": opened, "review": review[:120], "errors": errors[e0:]})
        cleanup()

    # ---------------------------------------------------------------- RT-SAVE (FA-03: profile save answered after a switch)
    with scenario("RT-SAVE"):
        fresh(A)
        MARK_SAVE = "Misija ALFA-OZNAKA-ROUTING za proveru čuvanja profila posle promene organizacije."
        ok_field = pg.locator('#oiProfile [data-f="mission"] textarea').count() > 0
        if ok_field: pg.locator('#oiProfile [data-f="mission"] textarea').first.fill(MARK_SAVE)
        hold(lambda r: r.method == "PUT" and r.url.endswith(f"/orgs/{A['id']}/profile"))
        saved_click = click("#oiProfile button[type=submit]") if ok_field else False
        held = wait_ph()
        step("RT-SAVE: a profile save on A is sent and its answer held", ok_field and saved_click and held, {"field": ok_field, "click": saved_click, "held": held})
        go(B); st = release_ph(); pg.wait_for_timeout(2500)
        w = where(); body = pg.evaluate("() => document.body.innerText")
        step("RT-SAVE: after A's late save answer B stays on screen and B's page shows nothing of A's saved text",
             st == 200 and w["hash"].startswith(f"#org/{B['id']}/profile") and w["org"] == B["id"] and "ALFA-OZNAKA" not in body, {"status": st, "where": w})
        cleanup()

    # ---------------------------------------------------------------- RT-APPLYW (FA-03: asApply's own check before the write)
    with scenario("RT-APPLYW"):
        fresh(A)
        post("/__script", {"answers": ["ENOUGH: yes\nANSWER: The association runs workshops on river protection in schools and employs eight people who prepare the workshops together with teachers and pupils during the school year, mostly in Kraljevo and nearby towns.\nQUOTES:\n- Udruženje Zeleni Most ima 8 zaposlenih i vodi radionice u školama.\nGAPS: none"]})
        res = pg.evaluate("""async () => { try { const a = await window.ECOrg.profileAssist.ask({ field: 'mission' }); return { id: a.id }; } catch (e) { return { error: e.message }; } }""")
        hold(lambda r: r.method == "GET" and r.url.split("?")[0].endswith(f"/orgs/{A['id']}"))
        pg.evaluate("""(id) => { window.__apw = null; window.ECOrg.profileAssist.apply(id).then((r) => (window.__apw = { ok: true }), (e) => (window.__apw = { error: e.message })); }""", res.get("id"))
        held = wait_ph()
        step("RT-APPLYW: 'Add to profile' for A's answer on A's page loads A again and that answer is held", bool(res.get("id")) and held, {"res": res, "held": held})
        go(B); w0 = len(WR["list"]); st = release_ph(); pg.wait_for_timeout(2000)
        out = pg.evaluate("() => window.__apw")
        step("RT-APPLYW: the member opened B before the write: nothing is written (org_changed), for A or for B",
             (out or {}).get("error") == "org_changed" and len(WR["list"]) == w0, {"out": out, "writes": WR["list"][w0:], "status": st})
        cleanup()

    # ---------------------------------------------------------------- RT-PART (FA-03: approving a held part, answered after a switch)
    # The three-part document of profile_parts.py: part 1 is A's own, parts 2 and 3 are held after "It is our organisation".
    with scenario("RT-PART"):
        H1 = "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
        H2 = "Udruženje Zeleni Most, matični broj 28999999, sedište Čačak. Udruženje Zeleni Most ima 77 volontera koji vode akcije sadnje drveća."
        H3 = "Plavi Talas, matični broj 28999999, organizuje letnji kamp za 120 dece svake godine na obali Zapadne Morave."
        def section(head, filler, n=16000):
            paras = [head]; i = 1
            while sum(len(x) + 2 for x in paras) < n: paras.append(filler.format(i)); i += 1
            return "\n\n".join(paras)
        DOCP = "\n\n".join([section(H1, "Radionica broj {} u Kraljevu okupila je učenike osnovne škole i nastavnike biologije oko čišćenja obale Ibra."),
                             section(H2, "Volonterska akcija broj {} u Čačku obuhvatila je sadnju drveća u parku i uređenje dečjeg igrališta."),
                             section(H3, "Smena kampa broj {} na Zapadnoj Moravi trajala je sedam dana uz sportske i kreativne radionice za decu.")])
        fnp = f"{OUT}/izvestaj-delovi.txt"; open(fnp, "w", encoding="utf-8").write(DOCP)
        def part_answer(text):
            if "matični broj 28123456" in text:
                return {"identity": IDA, "fields": {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}}, "missing": []}
            if "sedište Čačak" in text:
                return {"identity": {"registrationNumber": q("Matični broj 28999999", "matični broj 28999999"), "registeredOffice": q("Čačak", "sedište Čačak")},
                        "fields": {"volunteers": {"value": 77, "evidence": "Udruženje Zeleni Most ima 77 volontera", "confidence": "high"}}, "missing": []}
            return {"identity": {"registrationNumber": q("28999999", "matični broj 28999999")}, "fields": {}, "missing": []}
        def on_extract(route):
            body = json.loads(route.request.post_data or "{}")
            post("/__script", {"answers": [part_answer(body.get("text", ""))]})
            route.fallback()
        post("/__script", {"reset": True})   # answers left queued by RT-ALL (its loop stops early) would answer this reading
        pg.route("**/api/orgs/*/extract", on_extract)
        fresh(A, "documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000)
        pg.set_input_files("#oiFile", fnp); ready = True
        try:
            pg.wait_for_selector('.idn-box [data-iddec="same"], [data-iddec="same"]', timeout=90000); pg.wait_for_timeout(800)
            pg.locator('[data-iddec="same"]').first.click(); pg.wait_for_selector("[data-approve-part]", timeout=30000); pg.wait_for_timeout(800)
        except Exception as e: ready = False; PARTDIAG = {"error": str(e)[:200], "page": pg.evaluate("() => (document.getElementById('app') || document.body).innerText.slice(0, 700)")}
        pg.unroute("**/api/orgs/*/extract", on_extract)
        hold(lambda r: r.method == "POST" and f"/orgs/{A['id']}/extractions/" in r.url and r.url.endswith("/parts"))
        clicked = ready and click("[data-approve-part]"); held = wait_ph()
        step("RT-PART: approving a held part of A's document is sent and its answer held", ready and clicked and held, {"ready": ready, "clicked": clicked, "held": held, "diag": None if ready else PARTDIAG})
        go(B, "documents")
        snapp = "() => ({hash: location.hash, review: (document.getElementById('oiReview') || {}).innerHTML || '', opens: [...document.querySelectorAll('[data-open]')].map((b) => b.dataset.open)})"
        before = pg.evaluate(snapp); st = release_ph(); pg.wait_for_timeout(2500); after = pg.evaluate(snapp)
        step("RT-PART: B's Documents page is unchanged by A's late approval: same address, same reading panel, same list",
             st == 200 and after["hash"].startswith(f"#org/{B['id']}/documents") and after == before,
             {"status": st, "before": {**before, "review": before["review"][:200]}, "after": {**after, "review": after["review"][:200]}})
        cleanup()

    # ---------------------------------------------------------------- RT-NAV (router)
    with scenario("RT-NAV"):
        fresh(B)
        hold(lambda r: r.method == "GET" and r.url.rstrip("/").endswith(f"/api/orgs/{A['id']}"))
        pg.evaluate(f"() => {{ location.hash = '#org/{A['id']}/profile'; }}"); held = wait_ph()
        go(B); st = release_ph(); pg.wait_for_timeout(1500)
        w = where(); docs = card_docs()
        step("RT-NAV: A's organisation request is held while the member opens B again", held, held)
        step("RT-NAV: after A's late answer the address, the organisation on screen and the sources card stay B", st == 200 and w["hash"].startswith(f"#org/{B['id']}") and w["org"] == B["id"] and docs == [mine(B)], {"status": st, "where": w, "docs": docs})
        cleanup()

    # ---------------------------------------------------------------- UX-STALE (PCF-06)
    with scenario("UX-STALE"):
        apv(D, 12); fresh(D, "documents")
        opened = click(f'[data-open="{D["run"]}"]'); pg.wait_for_timeout(2500)
        note = pg.locator(f'#fill-{D["run"]} [data-stalereading]')
        txt = note.inner_text() if note.count() else ""
        step("UX-STALE: a document reading made before the current checks says its values cannot be confirmed and to read the source again (EN)",
             opened and note.count() == 1 and "cannot be confirmed" in txt and "Read the source again" in txt and pg.locator(f'#fill-{D["run"]} [data-cconfirm]').count() == 0, {"opened": opened, "note": txt})
        apv(D, 13); fresh(D, "documents"); click(f'[data-open="{D["run"]}"]'); pg.wait_for_timeout(2500)
        step("UX-STALE control: the same reading under the current checks shows no such note", pg.locator(f'#fill-{D["run"]} [data-stalereading]').count() == 0)
        cleanup()

    step("no page errors", not errors, errors[:3])
    b.close()
  RESULT["complete"] = True
except Exception:
    RESULT["crash"] = traceback.format_exc()[-2000:]; print("CRASH", RESULT["crash"][-400:])
finally:
    save()
sys.exit(0 if RESULT["complete"] and not RESULT["crashes"] and all(x["ok"] for x in RESULT["steps"]) else 1)
