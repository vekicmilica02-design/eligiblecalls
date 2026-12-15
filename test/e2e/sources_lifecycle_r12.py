# r12-security-suite
# Remediation 12 browser test of PCFA-09 (findings AUD-PCFA-01 to AUD-PCFA-08 of the independent PCFA-07/08 audit, 12 December
# 2026). Run by tools/browser-security.mjs (npm run test:browser), which keeps Chrome on localhost; by hand:
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/_isolated.py test/e2e/sources_lifecycle_r12.py http://localhost:8799 <out>
# Held answers: a GET /sources request is answered by the server at once (route.fetch) and handed to the page only on release,
# so the order of answers is chosen by the test.
#   LC-A..F  request lifecycle of the sources list: "Check again" race, several redraws of the same card answered in reverse
#            order, organisation switch, return to the earlier organisation, a failed newer check, retry
#   CH-1..6  every assistant request (the site chat, window.ECOrg.profileAssist.ask, and the profile card) checks the
#            sources with the server for itself: no draw needed, no other organisation's text, no stale or unchecked text,
#            no answer of one organisation shown for another; current sources still work
#   SEL      source selection kept per organisation, both directions
#   WR       an unrecognised or stale website state offers "Read and check", which reads the website again on the server
#   MF       failed, empty and malformed answers: what the page shows, which action it offers, what it sends
# Each step records its scenario id. An exception inside a scenario is recorded as a crash (never as a pass or as a failed
# assertion); the result file says whether the suite ran to its end. It is written after every step, so a run stopped at the
# runner's time limit still reports the steps it recorded. Scripted model, local SQLite, synthetic data.
import json, sys, time, traceback, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
RESULT = {"suite": "sources_lifecycle_r12", "complete": False, "crash": None, "crashes": [], "steps": []}
def save(): json.dump(RESULT, open(f"{OUT}/sources_lifecycle_r12.json", "w"), indent=1, ensure_ascii=False)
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
TXT = {"A": f"Godišnji izveštaj Udruženja Zeleni Most za 2025\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. {SENT}\n\nUdruženje vodi program Plava Reka u Kraljevu i okolnim selima.",
       "B": f"Godišnji izveštaj Udruženja Zeleni Most za 2024\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. {SENT}\n\nUdruženje vodi program Zelena Šuma u Kraljevu i okolnim selima."}
MARK = {"A": "Plava Reka", "B": "Zelena Šuma"}
IDA = {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
       "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
SITE = "https://zelenimost-lifecycle.example.org"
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
    link = post("/api/auth/request", {"email": "sources-lifecycle-tester@example.org", "accept": True})["devLink"]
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
    def make_org(k):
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
        d = api("POST", f"/orgs/{oid}/sources", {"kind": "web", "url": SITE, "decision": "same", "run": wrun})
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

    # ---------------------------------------------------------------- setup
    A = make_org("A"); B = make_org("B")
    step("SETUP: organisations A and B, each with its own document (same identity, different text), the same website, both decided 'same', one sentence attested",
         all(x["decided"] == 200 and x["attested"] == 200 for x in (A, B)) and A["run"] != B["run"], [A, B])
    setlang("en"); apv(A, 13); apv(B, 13)
    fresh(A); v = look()
    step("SETUP control: A current: document usable with sentence choice, website confirmed", usable(v), v)

    # ---------------------------------------------------------------- LC: request lifecycle of the sources list
    with scenario("LC-A"):
        for direction, first, then in (("usable then stale", 13, 12), ("stale then usable", 12, 13)):
            apv(A, 13); MODE["fn"] = fail500; fresh(A); MODE["fn"] = None
            v0 = look()
            apv(A, first); HOLD["next"] = 1; click("#asSrc [data-asretry]"); h1 = wait_held(1)
            apv(A, then); click("#asSrc [data-asretry]"); pg.wait_for_timeout(1800); v_new = look()
            rel = release(); v = look()
            want = usable if then == 13 else stale
            step(f"LC-A ({direction}): 'Check again' twice; the first answer ({'usable' if first == 13 else 'needs_reread'}) released after the second ({'usable' if then == 13 else 'needs_reread'}) does not replace it",
                 unchecked(v0) and h1 and rel.get("doc") == ("usable" if first == 13 else "needs_reread") and want(v_new) and want(v), {"before": v0, "newer": v_new, "released": rel, "after": v})
        cleanup()
    with scenario("LC-B"):
        apv(A, 13); MODE["fn"] = fail500; fresh(A); MODE["fn"] = None
        HOLD["next"] = 2; click("#asSrc [data-asretry]"); wait_held(1)
        apv(A, 12)
        extra = f"{OUT}/dodatak-lc.txt"; open(extra, "w", encoding="utf-8").write("Dodatni dokument za proveru redosleda odgovora u testu. Ovaj tekst nema podataka o organizaciji i služi samo za proveru liste izvora u pregledaču.")
        # the card's file field: missing, the draws it starts do not happen and the steps below fail (no crash)
        ok2 = False
        if pg.locator("#asFile").count(): pg.set_input_files("#asFile", extra); ok2 = wait_held(2); pg.wait_for_timeout(600)
        pg.evaluate("() => { const b = document.querySelector('#asSrc [data-asretry]'); if (b) b.click(); }")
        pg.wait_for_timeout(1500)
        # the newest draw (not held) answered; now the two held answers are released, newest first, then the oldest
        n_after_newest = look()
        rel2 = release(len(HOLD["held"]) - 1); v_mid = look(); rel1 = release(0); v = look()
        step("LC-B: three draws of the same card (Check again, a document added, Check again); the two older answers released in reverse order do not replace the newest (stale)",
             ok2 and v.get("doc") == "needs_reread" and v.get("choose") == 0 and v_mid.get("doc") == "needs_reread" and "dodatak-lc.txt" in " ".join(v.get("docs", [])) + pg.locator("#asSrc").inner_text(),
             {"newest": n_after_newest, "released2": rel2, "mid": v_mid, "released1": rel1, "after": v})
        # a document removed while an older answer (listing it) is held: the removed document does not come back
        MODE["fn"] = fail500; pg.locator("#asSrc [data-asretry]").count() or None
        go(B); go(A); MODE["fn"] = None   # a failed check: the notice offers "Check again"; the added document is listed
        HOLD["next"] = 1; click("#asSrc [data-asretry]"); h = wait_held(1)
        delb = pg.locator("#asSrc label.as-doc", has_text="dodatak-lc.txt").locator("[data-asdocdel]")
        had = delb.count()
        if had: delb.first.click(); pg.wait_for_timeout(1800)
        v_new = look(); rel = release(0) if HOLD["held"] else {}; v = look(); txt = pg.locator("#asSrc").inner_text()
        step("LC-B: a document removed from this browser while an older answer listing it is held stays removed after that answer arrives",
             h and had == 1 and "dodatak-lc.txt" not in pg.locator("#asSrc").inner_text() and "dodatak-lc.txt" not in " ".join(v_new.get("docs", [])) and v.get("doc") == "needs_reread", {"newer": v_new, "released": rel, "after": v})
        cleanup()
    with scenario("LC-C"):
        for first, second, label in ((A, B, "A to B"), (B, A, "B to A")):
            apv(first, 13); apv(second, 12)
            HOLD["next"] = 1; fresh(first, "documents"); pg.evaluate(f"() => {{ location.hash = '#org/{first['id']}/profile'; }}"); h = wait_held(1)
            go(second); v_mid = look()
            rel = release(); v = look()
            step(f"LC-C ({label}): {first['k']}'s held answer (usable) arrives after switching to {second['k']}: {second['k']}'s card is unchanged (its own stale state, its own document only)",
                 h and rel.get("doc") == "usable" and stale(v_mid) and stale(v) and v.get("docs") == v_mid.get("docs") and f"izvestaj-{first['k'].lower()}.txt" not in " ".join(v.get("docs", [])), {"mid": v_mid, "released": rel, "after": v})
        cleanup()
    with scenario("LC-D"):
        for o, other, label in ((A, B, "A"), (B, A, "B")):
            apv(o, 13); apv(other, 13)
            HOLD["next"] = 1; fresh(o, "documents"); pg.evaluate(f"() => {{ location.hash = '#org/{o['id']}/profile'; }}"); h = wait_held(1)
            go(other); apv(o, 12); go(o); v_new = look()
            rel = release(); v = look()
            step(f"LC-D ({label}): {label}'s first answer (usable) arrives after leaving and coming back with a new check (stale): the new state stays",
                 h and rel.get("doc") == "usable" and stale(v_new) and stale(v), {"newer": v_new, "released": rel, "after": v})
        cleanup()
    with scenario("LC-E"):
        apv(A, 13); fresh(A, "documents")
        HOLD["next"] = 1; pg.evaluate(f"() => {{ location.hash = '#org/{A['id']}/profile'; }}"); h = wait_held(1)
        MODE["fn"] = fail500; go(A, "documents"); go(A); v_new = look(); MODE["fn"] = None
        rel = release(); v = look()
        step("LC-E (new card): an older successful answer (usable) arriving after a newer failed check does not restore the usable state",
             h and unchecked(v_new) and unchecked(v), {"newer": v_new, "released": rel, "after": v})
        HOLD["next"] = 1; click("#asSrc [data-asretry]"); h = wait_held(1)
        MODE["fn"] = fail500; click("#asSrc [data-asretry]"); pg.wait_for_timeout(1800); v_new = look(); MODE["fn"] = None
        rel = release(); v = look()
        step("LC-E (same card): 'Check again' answered usable but held, a second 'Check again' fails: the held usable answer does not replace the failure",
             h and unchecked(v_new) and unchecked(v), {"newer": v_new, "released": rel, "after": v})
        cleanup()
    with scenario("LC-F"):
        apv(A, 13); MODE["fn"] = fail500; fresh(A); v0 = look()
        click("#asSrc [data-asretry]"); pg.wait_for_timeout(1800); v1 = look()
        MODE["fn"] = None; HOLD["next"] = 1; click("#asSrc [data-asretry]"); h = wait_held(1); v_pending = look()
        rel = release(); v = look()
        step("LC-F: a failed check, a retry that fails again, then a retry that succeeds: only the successful answer becomes current, and only once it arrives",
             unchecked(v0) and unchecked(v1) and h and unchecked(v_pending) and usable(v), {"failed": v0, "failed_again": v1, "pending": v_pending, "after": v})
        cleanup()

    # ---------------------------------------------------------------- CH: assistant requests
    with scenario("CH-1"):
        for st_apv, label in ((13, "current"), (12, "stale")):
            apv(A, st_apv); fresh(A, "documents")
            c = chat(); r = c["requests"][-1] if c["requests"] else {}
            ok = c["checks"] >= 1 and (r.get("passages", 0) > 0 and r.get("marks") == ["A"] if st_apv == 13 else r.get("passages") == 0)
            step(f"CH-1 ({label} readings): a chat question on A's Documents page with no sources drawn first checks the sources with the server and sends {'only A' if st_apv == 13 else 'no'} document text",
                 ok and r.get("org") == A["id"], c)
        cleanup()
    with scenario("CH-2"):
        for first, second in ((A, B), (B, A)):
            apv(first, 13); apv(second, 13); fresh(first); v = look()
            go(second, "documents"); c = chat(); r = c["requests"][-1] if c["requests"] else {}
            step(f"CH-2 ({first['k']} drawn, chat on {second['k']}'s Documents page): the request goes to {second['k']} and carries only {second['k']}'s document text",
                 usable(v) and r.get("org") == second["id"] and r.get("marks") == [second["k"]], {"drawn": v.get("doc"), "chat": c})
            apv(second, 12); c2 = chat(); r2 = c2["requests"][-1] if c2["requests"] else {}
            step(f"CH-2 ({second['k']} stale): no document text at all, in particular none of {first['k']}'s", r2.get("org") == second["id"] and r2.get("passages") == 0, c2)
        cleanup()
    with scenario("CH-3"):
        apv(A, 13); fresh(A); v = look()
        apv(A, 12); go(A, "documents"); c = chat(); r = c["requests"][-1] if c["requests"] else {}
        step("CH-3: A drawn usable, its readings then made stale, chat without a new draw: the stale text is not sent; the server refuses the request (409)",
             usable(v) and r.get("passages") == 0 and c["checks"] >= 1 and c["model_calls"] == 0, c)
        apv(A, 13); fresh(A); apv(A, 12); r = (card_ask() or [{}])[-1]
        step("CH-3 (profile card): the same through the card's own question form", r.get("passages") == 0, r)
        cleanup()
    with scenario("CH-4"):
        apv(A, 13); fresh(A); v = look()
        MODE["fn"] = fail500; c = chat(); MODE["fn"] = None; r = c["requests"][-1] if c["requests"] else {}
        step("CH-4: A drawn usable, the check made for the question fails: no document text is sent", usable(v) and r.get("passages") == 0 and c["checks"] >= 1, c)
        MODE["fn"] = lambda route: route.abort("connectionreset"); c = chat(); MODE["fn"] = None; r = c["requests"][-1] if c["requests"] else {}
        step("CH-4: the same with a dropped connection", r.get("passages") == 0, c)
        cleanup()
    with scenario("CH-5"):
        apv(A, 13); apv(B, 13); fresh(A, "documents")
        HOLD["next"] = 1; n0 = len(REC["assistant"])
        pg.evaluate("() => { window.__chat5 = window.ECOrg.profileAssist.ask({ question: 'What does the organisation do?' }).then((a) => ({ ok: true, id: a.id }), (e) => ({ error: e.message })); }")
        h = wait_held(1); go(B, "documents"); rel = release(); pg.wait_for_timeout(1500)
        res = pg.evaluate("() => window.__chat5")
        sent = REC["assistant"][n0:]
        step("CH-5: a question for A whose source check is still pending when the member switches to B: nothing is sent (org_changed), no A text in any request",
             h and res.get("error") == "org_changed" and not sent, {"result": res, "sent": sent})
        # the assistant's answer held instead: the answer is kept for A and not shown on B's page
        post("/__script", {"answers": ["ENOUGH: no\nANSWER: The sources do not say which projects the organisation runs.\nQUOTES:\nGAPS: projects"]})
        go(A, "documents"); AHOLD["on"] = True; n0 = len(REC["assistant"])
        pg.evaluate("() => { window.__chat5b = window.ECOrg.profileAssist.ask({ question: 'Which projects does the organisation run?' }).then((a) => ({ ok: true, id: a.id }), (e) => ({ error: e.message })); }")
        t = time.time()
        while AHOLD["held"] is None and time.time() - t < 15: pg.wait_for_timeout(100)
        go(B); h2 = AHOLD["held"]; AHOLD["on"] = False
        h2["route"].fulfill(status=h2["status"], content_type="application/json", body=h2["body"]); AHOLD["held"] = None; pg.wait_for_timeout(1500)
        res2 = pg.evaluate("() => window.__chat5b"); sent = REC["assistant"][n0:]
        b_items = pg.locator("#oiAssist .as-item").count(); txt = pg.locator("#oiAssist").inner_text() if pg.locator("#oiAssist").count() else ""
        step("CH-5: the answer for A arriving while B is on screen is not shown on B's page (org_changed) and the request carried only A's text",
             res2.get("error") == "org_changed" and sent and sent[0]["org"] == A["id"] and sent[0]["marks"] in ([], ["A"]) and b_items == 0, {"result": res2, "sent": sent, "b_items": b_items})
        go(A); a_items = pg.locator("#oiAssist .as-item").count()
        step("CH-5: the answer is kept for A (shown on A's page, not on B's)", b_items == 0 and a_items >= 1, {"b_items": b_items, "a_items": a_items})
        cleanup()
    with scenario("CH-6"):
        apv(A, 13); fresh(A); c = chat(); r = c["requests"][-1] if c["requests"] else {}
        step("CH-6: current, checked sources of A still work: A's document text is sent and the request reaches the (scripted) model",
             r.get("org") == A["id"] and r.get("passages", 0) > 0 and r.get("marks") == ["A"] and c["model_calls"] >= 1, c)
        cleanup()

    # ---------------------------------------------------------------- SEL: selection per organisation
    with scenario("SEL"):
        for first, second, label in ((A, B, "A to B to A"), (B, A, "B to A to B")):
            apv(A, 13); apv(B, 13); fresh(first)
            # a missing checkbox reads as None, so the step fails instead of the scenario crashing
            checked = lambda: pg.locator("#asSrc #asWeb").is_checked() if pg.locator("#asSrc #asWeb").count() else None
            if checked(): pg.locator("#asSrc #asWeb").uncheck()
            go(second); w2 = checked(); r_second = (card_ask() or [{}])[-1]
            go(first); w1 = checked(); r_first = (card_ask() or [{}])[-1]
            step(f"SEL ({label}): the website unticked in {first['k']} stays ticked in {second['k']} and unticked in {first['k']}; each request follows its own organisation's selection",
                 w2 is True and w1 is False and r_second.get("useWebsite") is True and r_second.get("org") == second["id"] and r_first.get("useWebsite") is False and r_first.get("org") == first["id"],
                 {"second_checked": w2, "first_checked": w1, "second_req": r_second, "first_req": r_first})
            if checked() is False: pg.locator("#asSrc #asWeb").check()
        cleanup()

    def answer(status, ctype, body):
        return lambda route: route.fulfill(status=status, content_type=ctype, body=body)
    def per_key(fn):
        def h(route):
            ks = urllib.parse.unquote(route.request.url.split("keys=")[1]).split(",")
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"states": fn(ks)}))
        return h
    # ---------------------------------------------------------------- WR: website recovery action
    with scenario("WR"):
        for lang, words in (("en", EN), ("sr", SR)):
            setlang(lang); apv(A, 13); post("/__run-apv", {"run": A["wrun"], "apv": 12}); fresh(A); v = look()
            btn = pg.locator("#asSrc [data-aswebread]")
            step(f"WR ({lang}): a website reading made before the current checks shows '{words['read']}' on its row; not confirmed",
                 v.get("web_state") == "needs_reread" and v.get("web") == "stale" and btn.count() == 1 and btn.inner_text() == words["read"], v)
        setlang("en")
        MODE["fn"] = lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"states": {k: ("usable" if k.startswith("web:") else {"state": "usable"}) for k in urllib.parse.unquote(route.request.url.split("keys=")[1]).split(",")}}))
        fresh(A); v = look(); MODE["fn"] = None
        step("WR: an unrecognised website state ('usable' as a string) says 'status not recognised' and offers 'Read and check'; not confirmed",
             v.get("web_state") == "unknown" and v.get("web_label") == EN["unknown"] and v.get("webread") == 1 and v.get("web") == "stale", v)
        # the action reads the website on the server
        post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
        fresh(A)
        offered = pg.locator("#asSrc [data-aswebread]").count() > 0
        if offered:
            with pg.expect_response(lambda r: r.url.endswith("/research") and r.request.method == "POST", timeout=60000) as ri:
                click("#asSrc [data-aswebread]")
            pg.wait_for_timeout(2500); body = json.loads(ri.value.request.post_data or "{}"); status = ri.value.status
        else: body, status = {}, None
        st = server_state(A)
        step("WR: 'Read and check' sends POST /research for the profile's website; the server reads it (200) and the new reading waits for the member's decision (not usable); the Documents page opens",
             offered and status == 200 and str(body.get("url", "")).rstrip("/") == SITE and st.get("web") not in ("usable", None) and "/documents" in pg.url, {"offered": offered, "status": status, "body": body, "server": st, "url": pg.url})
        go(A); v = look()
        step("WR: back on the profile, the website is not shown as confirmed (its new reading waits for a decision)", offered and v.get("web") == "stale" and v.get("web_state") == "undecided" and "confirmed" not in v.get("web_label", ""), {"offered": offered, **v})
        # a failed reading stays fail-closed: the button comes back and nothing is confirmed (the website state is answered as
        # "needs_reread" here, since the new reading above now waits for a decision)
        MODE["fn"] = per_key(lambda ks: {k: ({"state": "needs_reread", "run": "x"} if k.startswith("web:") else {"state": "usable", "decision": "same"}) for k in ks}); fresh(A); MODE["fn"] = None
        RM = "**/api/orgs/*/research"; RH = lambda route: route.fulfill(status=500, content_type="application/json", body='{"error":"server_error"}')
        pg.route(RM, RH)
        offered = click("#asSrc [data-aswebread]"); pg.wait_for_timeout(1500); v = look()
        pg.unroute(RM, RH)
        msg = pg.locator("#asFileMsg").inner_text() if pg.locator("#asFileMsg").count() else ""
        again = pg.locator("#asSrc [data-aswebread]")
        step("WR: a failed reading (HTTP 500) leaves the website not confirmed, shows the error and enables the action again",
             offered and v.get("web") == "stale" and "confirmed" not in v.get("web_label", "") and again.count() == 1 and again.is_enabled() and msg.strip() != "", {"offered": offered, "after": v, "msg": msg})
        pg.set_viewport_size({"width": 390, "height": 844}); MODE["fn"] = per_key(lambda ks: {k: ({"state": "needs_reread", "run": "x"} if k.startswith("web:") else {"state": "usable", "decision": "same"}) for k in ks}); fresh(A); MODE["fn"] = None
        b2 = pg.locator("#asSrc [data-aswebread]")
        step("WR (390 px): the action is visible and the page has no horizontal overflow", b2.count() == 1 and b2.is_visible() and pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
        pg.screenshot(path=f"{OUT}/lifecycle-wr-390.png", full_page=False)
        pg.set_viewport_size({"width": 1280, "height": 900})
        cleanup()

    # ---------------------------------------------------------------- MF: failed, empty and malformed answers (page and request)
    RESP = {
        "empty response": answer(200, "application/json", ""),
        "empty JSON object": answer(200, "application/json", "{}"),
        "missing states": answer(200, "application/json", '{"result":{"ok":true}}'),
        "states null": answer(200, "application/json", '{"states":null}'),
        "top-level array": answer(200, "application/json", '[{"state":"usable"}]'),
        "plain-text response": answer(200, "text/plain", "usable"),
        "malformed JSON": answer(200, "application/json", '{"states": {"doc:'),
        "truncated JSON": answer(200, "application/json", '{"states": {}'),
        "HTTP 500": answer(500, "application/json", '{"error":"internal"}'),
        "HTTP 503 HTML": answer(503, "text/html", "<html>unavailable</html>"),
        "dropped connection": lambda route: route.abort("connectionreset"),
        "missing document state": per_key(lambda ks: {k: {"state": "usable", "decision": "same"} for k in ks if k.startswith("web:")}),
    }
    VALS = {"nested object": {"state": {"state": "usable"}}, "unexpected string": "confirmed", "string usable": "usable", "wrong casing": {"state": "Usable"},
            "whitespace": {"state": " usable"}, "trailing whitespace": {"state": "usable "}, "number": 7, "state a number": {"state": 1}, "null value": None}
    with scenario("MF"):
        apv(A, 13)
        for name, fn in RESP.items():
            MODE["fn"] = fn; fresh(A); v = look(); r = (card_ask() or [{}])[-1]; MODE["fn"] = None
            if name == "missing document state":   # the website's own (valid) answer is used; the document is not checked
                ok_view = v.get("doc") == "check_failed" and v.get("choose") == 0 and v.get("retry") == 1 and v.get("web") == "ok" and "confirmed" not in v.get("doc_label", "")
            else:
                ok_view = v.get("drawn") and v.get("doc") == "check_failed" and v.get("choose") == 0 and v.get("retry") == 1 and not v.get("confirmed") and v.get("ok_style") == 0
            step(f"MF ({name}): document 'status not checked' with 'Check again', nothing confirmed by this answer; the question sends no document text",
                 ok_view and r.get("passages") == 0, {"view": v, "request": r})
        for name, val in VALS.items():
            MODE["fn"] = per_key(lambda ks, val=val: {k: val for k in ks}); fresh(A); v = look(); r = (card_ask() or [{}])[-1]; MODE["fn"] = None
            step(f"MF ({name}): document and website 'status not recognised', document offers 'Read and check', website offers 'Read and check', nothing confirmed; no document text sent",
                 v.get("doc") == "unknown" and v.get("read") == 1 and v.get("web_state") == "unknown" and v.get("webread") == 1 and v.get("choose") == 0 and not v.get("confirmed") and r.get("passages") == 0,
                 {"view": v, "request": r})
        MODE["fn"] = per_key(lambda ks: {k: ({"state": "usable", "decision": "same"} if k.startswith("doc:") else "usable") for k in ks}); fresh(A); v = look(); MODE["fn"] = None
        step("MF (mixed valid and invalid): a valid document state is used; the invalid website state is 'not recognised' with its action", v.get("doc") == "usable" and v.get("web_state") == "unknown" and v.get("webread") == 1, v)
        MODE["fn"] = per_key(lambda ks: {k: {"state": "usable", "decision": "same"} for k in ks if k.startswith("doc:")}); fresh(A); v = look(); MODE["fn"] = None
        step("MF (missing website state): the website is 'status not checked', not confirmed", v.get("web_state") == "check_failed" and v.get("web") == "stale" and v.get("retry") == 1, v)
        apv(A, 12)
        att = api("POST", f"/orgs/{A['id']}/extractions/{A['run']}/sentences/attest", {"part": 1, "text": SENT})
        step("MF backend: an attestation of a stale reading is refused (409 stale_reading)", att["status"] == 409 and (att["j"] or {}).get("error") == "stale_reading", att)
        apv(A, 13)
        cleanup()

    step("no page errors", not errors, errors[:3])
    b.close()
  RESULT["complete"] = True
except Exception:
    RESULT["crash"] = traceback.format_exc()[-2000:]; print("CRASH", RESULT["crash"][-400:])
finally:
    save()
sys.exit(0 if RESULT["complete"] and not RESULT["crashes"] and all(x["ok"] for x in RESULT["steps"]) else 1)
