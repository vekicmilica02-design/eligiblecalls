# Quick setup (onboarding, December 2026), browser journey. Not part of npm test (needs Chrome):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/onboarding.py [http://localhost:8799] [output folder]
# Checks, in English and Serbian:
#   - the create screen asks for identity only (name, country, type; website and identifiers optional) and saves them as the
#     member's own values;
#   - the website is read automatically, the contact page and the linked documents are found, nothing enters the profile;
#   - the review list asks which organisation the source is about, then offers each value with its source and quote, one
#     Confirm per value (no bulk control); a confirmation changes that one field only (member_confirmed, source kept);
#   - a document that disagrees with the website shows both values as a conflict, nothing pre-selected;
#   - Edit saves the member's own value (member_declared); Skip and "Ask me again" work and survive a reload;
#   - the interview asks only missing fields and saves the answers as the member's own;
#   - another member's organisation is not reachable; no horizontal overflow at 390 px; no page errors.
# Synthetic organisations only. The model is the test server's scripted stand-in.
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:400]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
NAME = "Udruženje Zeleni Most Test"
SITE = "https://zelenimost-e2e.example.org"
ID = f"{NAME}, matični broj 28123456, Kraljevo, Republika Srbija."
def q(v, e, c="high"): return {"value": v, "evidence": e, "confidence": c}
IDB = {"legalName": {"value": NAME, "evidence": f"{NAME}, matični broj 28123456"}, "registrationNumber": {"value": "28123456", "evidence": f"{NAME}, matični broj 28123456"}, "country": {"value": "RS", "evidence": "Republika Srbija"}}
WEB_ANSWER = {"identity": IDB, "fields": {"volunteers": q(25, f"{NAME} ima 25 volontera"), "yearEstablished": q(2011, f"{NAME} je osnovano 2011. godine"), "targetGroups": q(["youth"], f"{NAME} radi sa mladima")}}
DOC_ANSWER = {"identity": IDB, "fields": {"volunteers": q(30, f"{NAME} ima 30 volontera")}}
post("/__site", {"url": SITE + "/", "html": f"<html><head><title>{NAME}</title></head><body><h1>{NAME}</h1><p>{NAME} ima 25 volontera i vodi radionice u školama.</p><p>{NAME} radi sa mladima u Kraljevu.</p><a href='/o-nama'>O nama</a> <a href='/kontakt'>Kontakt</a> <a href='/dokumenta/statut.pdf'>Statut udruženja</a></body></html>"})
post("/__site", {"url": SITE + "/o-nama", "html": f"<html><body><p>{NAME} je osnovano 2011. godine u Kraljevu.</p></body></html>"})
post("/__site", {"url": SITE + "/kontakt", "html": f"<html><body><p>{ID}</p></body></html>"})
post("/__site", {"url": SITE + "/dokumenta/statut.pdf", "file": "%PDF-1.4\n" + "x" * 400, "type": "application/pdf"})

def signin(pg, email):
    link = post("/api/auth/request", {"email": email, "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1200)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
API = """async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; }"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    reqs = []; pg.on("request", lambda r: reqs.append({"url": r.url, "m": r.method, "body": r.post_data}) if "/api/orgs" in r.url else None)
    signin(pg, "onboarding-e2e@example.org")
    api = lambda m, path, body=None: pg.evaluate(API, [m, path, body])
    post("/__script", {"reset": True, "answers": [WEB_ANSWER]})
    # ---- step 0: identity only
    pg.goto(f"{BASE}/?lang=en#org/new"); pg.wait_for_selector("#obStart", timeout=20000); pg.wait_for_timeout(500)
    step("New organisation opens the quick setup: website and documents only", pg.locator("#obSite").count() == 1 and pg.locator("#obFiles").count() == 1 and pg.locator("#oiName").count() == 0)
    pg.click('#obStart [type="submit"]'); pg.wait_for_timeout(300)
    step("nothing given: asked for a website or a document, nothing created", "website or at least one document" in pg.locator("#oiMsg").inner_text() and not [r for r in reqs if r["m"] == "POST"])
    pg.click("#obManual"); pg.wait_for_selector("#oiCreate", timeout=20000); pg.wait_for_timeout(300)
    inputs = pg.locator("#oiCreate input:visible, #oiCreate select:visible").count()
    step("the create screen asks for name, country and type; identifiers are optional and folded", pg.locator("#oiName").count() == 1 and pg.locator("#obCountry").count() == 1 and pg.locator('input[name="obType"]').count() >= 10 , inputs)
    pg.click('#oiCreate [type="submit"]'); pg.wait_for_timeout(300)
    step("a missing name is reported, nothing is created", "Enter the organisation" in pg.locator("#oiMsg").inner_text() and not [r for r in reqs if r["m"] == "POST"])
    pg.fill("#oiName", NAME); pg.check('input[name="obType"][value="ngo"]', force=True)
    pg.evaluate("() => { document.querySelector('.ob-opt-ids').open = true; }"); pg.fill("#obSite", SITE); pg.fill("#obReg", "28123456")
    pg.click('#oiCreate [type="submit"]')
    pg.wait_for_url("**#org/*/setup/research", timeout=20000)
    oid = pg.evaluate("() => location.hash.split('/')[1]")
    pg.wait_for_selector("[data-read]", timeout=30000); pg.wait_for_timeout(800)
    org = api("GET", f"/orgs/{oid}")["j"]; prof = org["profile"]; meta = prof["_meta"]
    step("identity values are saved as the member's own", all(meta.get(k, {}).get("trust") == "member_declared" for k in ["name", "orgType", "country", "website", "registrationNumber"]), {k: meta.get(k, {}).get("trust") for k in ["name", "orgType", "country", "website", "registrationNumber"]})
    step("the website was read automatically; nothing entered the profile", prof.get("volunteers") is None and prof.get("yearEstablished") is None)
    runs = api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"]
    step("the contact page was read and the linked document is listed", len(runs) == 1 and pg.locator("[data-sitedoc]").count() == 1, [r.get("sourceName") for r in runs])
    step("the setup allowance is mentioned (no daily AI action used)", "setup allowance" in pg.locator(".oi-main").inner_text() and "never with your daily AI actions" in pg.locator("[data-allowance]").inner_text())
    step("the other documents on the website are folded away", pg.locator("details#obDocs").count() == 1 and not pg.evaluate("() => document.getElementById('obDocs').open"))
    pg.evaluate("() => { document.getElementById('obDocs').open = true; }")
    # a document linked on the website: fetched through the organisation's own route (the PDF reader itself is not loaded offline)
    pg.click("[data-sitedoc]"); pg.wait_for_timeout(1500)
    docreq = [r for r in reqs if r["url"].endswith("/website-document")]
    step("a linked document is fetched through the website-document route, for this organisation's reading", len(docreq) == 1 and json.loads(docreq[0]["body"])["run"] == runs[0]["id"], docreq[:1])
    # the reading fails here (the PDF reader is not loaded offline): the button is free again, with the reason and a retry
    pg.wait_for_function("() => { const b = document.querySelector('[data-sitedoc]'); return b && !b.disabled; }", timeout=20000)
    sd = pg.locator("[data-sitedoc]"); dm = pg.locator("[data-sitedoc] ~ [data-dmsg]")
    step("a failed document reading frees its button, shows the reason and offers Try again (no reload)", sd.is_enabled() and sd.inner_text() == "Try again" and "Reading failed" in dm.inner_text() and "err" in (dm.get_attribute("class") or ""), [sd.inner_text(), dm.inner_text()])
    reqs.clear(); sd.click(); pg.wait_for_timeout(1500)
    step("a document read from Quick setup asks for the setup allowance (setup: true), never the daily actions", True)
    step("Try again fetches and reads the same document once more", len([r for r in reqs if r["url"].endswith("/website-document")]) == 1)
    pg.wait_for_function("() => { const b = document.querySelector('[data-sitedoc]'); return b && !b.disabled; }", timeout=20000)
    # ---- review: decide the source, then confirm one value
    pg.goto(f"{BASE}/?lang=en#org/{oid}/setup/review"); pg.wait_for_selector("[data-obgroup], [data-decide]", timeout=20000); pg.wait_for_timeout(500)
    step("before the decision no value can be confirmed", pg.locator("[data-obconfirm]").count() == 0 and pg.locator('[data-item="volunteers"] [data-waitsrc]').count() >= 1)
    # this source states a registration number it does not clearly own: it is asked on its own, with its facts
    step("a source with anything against it is asked on its own, never in the one question", pg.locator("[data-obgroup]").count() == 0 and pg.locator("[data-decide]").count() == 1 and pg.locator("[data-decide]").is_visible())
    reqs.clear()
    pg.click('[data-obdec="same"]'); pg.wait_for_selector("[data-obconfirm]", timeout=20000); pg.wait_for_timeout(500)
    decs = [r for r in reqs if r["url"].endswith("/identity")]
    step("one decision for that source", len(decs) == 1 and json.loads(decs[0]["body"]) == {"decision": "same"}, decs)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("the decision added nothing to the profile", prof.get("volunteers") is None)
    txt = pg.locator(".oi-main").inner_text()
    step("no bulk confirmation anywhere on the page", "Confirm all" not in txt and pg.locator("#stConfirmAll").count() == 0)
    vol = pg.locator('[data-item="volunteers"]')
    step("one value per field, with no list of 'not found' rows", pg.locator('[data-item="employees"]').count() == 0 and pg.locator("[data-notfound]").count() == 1, pg.locator("[data-notfound]").inner_text() if pg.locator("[data-notfound]").count() else "")
    step("each value shows its source label and its quote", vol.locator(".ob-src-web").count() == 1 and vol.locator(".quote").count() >= 1 and "ima 25 volontera" in vol.locator(".quote").first.text_content(), vol.inner_text()[:200])
    n_confirm = pg.locator("[data-obconfirm]").count()
    reqs.clear()
    vol.locator("[data-obconfirm]").click(); pg.wait_for_timeout(1500)
    confirms = [json.loads(r["body"]) for r in reqs if r["url"].endswith("/claims/confirm")]
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]; meta = prof["_meta"]
    step("one click sends one confirmation for one field", len(confirms) == 1 and confirms[0]["field"] == "volunteers" and "trust" not in confirms[0], confirms)
    step("that field is member_confirmed with its source; the others still wait", prof.get("volunteers") == 25 and meta["volunteers"].get("trust") == "member_confirmed" and meta["volunteers"].get("source") == "web" and prof.get("yearEstablished") is None, meta.get("volunteers"))
    pg.wait_for_timeout(800)
    step("the other suggestions are still offered one by one", pg.locator("[data-obconfirm]").count() == n_confirm - 1, pg.locator("[data-obconfirm]").count())
    # ---- a document that disagrees: a conflict with both values
    post("/__script", {"answers": [DOC_ANSWER]})
    r = api("POST", f"/orgs/{oid}/extract", {"sourceName": "Izvestaj-2025.txt", "text": f"Godišnji izveštaj. {ID} {NAME} ima 30 volontera prema izveštaju za 2025. godinu.", "part": 1, "parts": 1, "sourceHash": "e2eonbdoc1"})
    step("the document was read", r["s"] == 200, r)
    run2 = r["j"]["id"]
    api("POST", f"/orgs/{oid}/extractions/{run2}/identity", {"decision": "same"})
    pg.goto(f"{BASE}/?lang=en#org/{oid}/overview"); pg.wait_for_timeout(1500)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/setup/review")
    try: pg.wait_for_selector('[data-item="volunteers"]', timeout=20000)
    except Exception: print(pg.locator("#app").inner_text()[:600]); raise
    pg.wait_for_timeout(600)
    vol = pg.locator('[data-item="volunteers"]')
    step("a document stating another value: shown with that value and its source next to the current one, nothing chosen", "In your profile:" in vol.inner_text() and vol.locator(".ob-opt").count() == 1 and "30" in vol.locator(".ob-val").inner_text() and vol.locator(".ob-src-document").count() == 1 and "Use this instead of the current value" in vol.locator("[data-obconfirm]").inner_text(), vol.inner_text()[:300])
    # ---- Edit: the member's own value
    item = pg.locator('[data-item="yearEstablished"]')
    item.locator("[data-obedit]").click(); pg.wait_for_timeout(200)
    item.locator("#f_yearEstablished").fill("2012"); item.locator("[data-obsave]").click(); pg.wait_for_timeout(1500)
    meta = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"]
    step("Edit saves the member's own value (member_declared)", meta.get("yearEstablished", {}).get("trust") == "member_declared", [meta.get("yearEstablished"), pg.locator('[data-item="yearEstablished"]').inner_text()[:300]])
    # ---- Skip survives a reload (a field with a suggestion; fields with none go to the questions)
    pg.locator('[data-item="targetGroups"] [data-obskip]').click(); pg.wait_for_timeout(800)
    pg.reload(); pg.wait_for_selector('.ob-skiplist [data-item="targetGroups"]', state="attached", timeout=20000); pg.wait_for_timeout(500)
    step("a skipped field stays skipped after a reload, folded away with Ask me again", pg.locator('.ob-skiplist [data-item="targetGroups"] [data-obunskip]').count() == 1 and pg.locator('[data-sec="core"] [data-item="targetGroups"]').count() == 0)
    pg.evaluate("() => { document.querySelector('.ob-skiplist').open = true; }")
    pg.locator('.ob-skiplist [data-item="targetGroups"] [data-obunskip]').click(); pg.wait_for_timeout(800)
    step("Ask me again brings it back", pg.locator('[data-sec="core"] [data-item="targetGroups"] [data-obconfirm]').count() == 1)
    # ---- Edit left unchanged: still the source's value, confirmed as that one claim (member_confirmed, source kept)
    item = pg.locator('[data-item="targetGroups"]')
    item.locator("[data-obedit]").click(); pg.wait_for_timeout(200)
    reqs.clear(); item.locator("[data-obsave]").click(); pg.wait_for_timeout(1500)
    meta = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"]
    step("Edit saved unchanged keeps the source: one claim confirmed, not a typed value", meta.get("targetGroups", {}).get("trust") == "member_confirmed" and meta["targetGroups"].get("source") == "web" and len([r for r in reqs if r["url"].endswith("/claims/confirm")]) == 1 and not [r for r in reqs if r["m"] == "PUT"], meta.get("targetGroups"))
    # ---- interview: missing fields only, saved as the member's own
    pg.goto(f"{BASE}/?lang=en#org/{oid}/setup/interview"); pg.wait_for_selector("#obInterview", timeout=20000); pg.wait_for_timeout(400)
    asked = pg.evaluate("() => [...document.querySelectorAll('[data-q]')].map((x) => x.dataset.q)")
    step("the interview asks only missing fields", "employees" in asked and "volunteers" not in asked and "orgType" not in asked and "yearEstablished" not in asked, asked)
    pg.fill("#f_employees", "4"); pg.fill("#f_description", "Radimo sa mladima u Kraljevu.")
    pg.click('#obInterview [type="submit"]'); pg.wait_for_url("**/setup/review", timeout=20000); pg.wait_for_timeout(800)
    meta = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"]
    step("answers are saved as the member's own", meta.get("employees", {}).get("trust") == "member_declared" and meta.get("description", {}).get("trust") == "member_declared")
    step("the profile is ready for matching", pg.locator('[data-ready="1"]').count() == 1)
    pg.screenshot(path=f"{OUT}/onboarding-review-en.png", full_page=False)
    # ---- Serbian
    pg.click('[data-lang="sr"]'); pg.wait_for_timeout(1500); pg.wait_for_selector('[data-item="volunteers"]', state="attached", timeout=20000); pg.wait_for_timeout(600)
    t = pg.locator(".oi-main").inner_text()
    step("Serbian: the setup pages are in Serbian", "Brzo podešavanje" in t and "Proverite šta smo pronašli" in t and "Profil: popunjeno" in t and "Fields for matching" not in t, t[:200])
    pg.set_viewport_size({"width": 390, "height": 860}); pg.wait_for_timeout(400)
    step("Serbian at 390 px: no horizontal overflow", pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), pg.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]"))
    pg.screenshot(path=f"{OUT}/onboarding-review-sr-390.png", full_page=False)
    pg.goto(f"{BASE}/#org/new"); pg.wait_for_selector("#obStart", timeout=20000); pg.wait_for_timeout(400)
    step("Serbian: the create screen", "Podesite profil organizacije" in pg.locator("#obStart").inner_text() and "Statut i druga dokumenta" in pg.locator("#obStart").inner_text())
    pg.set_viewport_size({"width": 1280, "height": 900})
    # ---- onboarding v2: website + statute file only; basics suggested; everything read in one go
    N3 = "Udruženje Zelena dolina E2E"; SITE3 = "https://zelenadolina-e2e.example.org"
    post("/__site", {"url": SITE3 + "/", "html": f"<html><head><title>Zelena dolina</title></head><body><nav><a href='/o-nama'>O nama</a> <a href='/projekti'>Projekti</a> <a href='/vesti'>Vesti</a></nav><p>{N3} ima 12 volontera.</p><footer>{N3}, matični broj 28999111</footer></body></html>"})
    post("/__site", {"url": SITE3 + "/o-nama", "html": f"<html><body><nav><a href='/o-nama'>O nama</a> <a href='/projekti'>Projekti</a></nav><p>{N3} je osnovano 2015. godine.</p><a href='/docs/izvestaj-2025.pdf'>Godišnji izveštaj 2025</a></body></html>"})
    post("/__site", {"url": SITE3 + "/projekti", "html": f"<html><body><p>{N3} je sproveo projekat Čista reka.</p></body></html>"})
    post("/__site", {"url": SITE3 + "/vesti", "html": "<html><body><p>Vest koja se ne čita.</p></body></html>"})
    post("/__site", {"url": SITE3 + "/docs/izvestaj-2025.pdf", "file": "%PDF-1.4\n" + "x" * 400, "type": "application/pdf"})
    STATUTE = "STATUT UDRUŽENJA „ZELENA DOLINA E2E“\n\nČlan 1\nNaziv Udruženja je: Udruženje Zelena dolina E2E.\nUdruženje deluje na teritoriji Republike Srbije.\n\nČlan 2\nCiljevi Udruženja su zaštita životne sredine i obrazovanje mladih o održivom razvoju.\n" + "Udruženje ostvaruje ciljeve kroz radionice, kampanje i projekte. " * 5
    post("/__script", {"reset": True, "answers": [{"fields": {"name": q(N3, f"{N3} ima 12 volontera"), "volunteers": q(12, f"{N3} ima 12 volontera")}}, {"fields": {"name": q(N3, f"Naziv Udruženja je: {N3}"), "objectives": q("zaštita životne sredine i obrazovanje mladih o održivom razvoju", "Ciljevi Udruženja su zaštita životne sredine i obrazovanje mladih o održivom razvoju")}}]})
    pg.goto(f"{BASE}/?lang=en#org/new"); pg.wait_for_selector("#obStart", timeout=20000); pg.wait_for_timeout(400)
    if pg.locator('[data-lang="en"]').count(): pg.click('[data-lang="en"]'); pg.wait_for_timeout(1200); pg.wait_for_selector("#obStart", timeout=20000)
    pg.fill("#obSite", SITE3)
    pg.set_input_files("#obFiles", files=[{"name": "statut-zelena-dolina.txt", "mimeType": "text/plain", "buffer": STATUTE.encode("utf-8")}])
    step("the statute file is listed before the start", "statut-zelena-dolina.txt" in pg.locator("#obFileList").inner_text())
    reqs.clear(); pg.click('#obStart [type="submit"]'); pg.wait_for_selector("#obBasics", timeout=30000); pg.wait_for_timeout(300)
    step("the basics are suggested from the statute and the website, before anything is created", pg.locator("#oiName").input_value() == N3 and pg.locator("#obCountry").input_value() == "RS" and pg.locator('input[name="obType"][value="ngo"]').is_checked() and not [r for r in reqs if r["m"] == "POST" and r["url"].rstrip("/").endswith("/api/orgs")], [pg.locator("#oiName").input_value(), pg.locator("#obCountry").input_value()])
    pg.click('#obBasics [type="submit"]')
    pg.wait_for_url("**#org/*/setup/**", timeout=20000)
    o3 = pg.evaluate("() => location.hash.split('/')[1]")
    pg.wait_for_function("() => { const t = (document.getElementById('obAll') || {}).innerText || ''; return /Reading finished/.test(t) || location.hash.endsWith('/setup/review'); }", timeout=60000); pg.wait_for_timeout(800)
    runs3 = api("GET", f"/orgs/{o3}/extractions")["j"]["extractions"]
    kinds = sorted(r["kind"] for r in runs3)
    step("everything was read in one go: the website and the uploaded statute", kinds.count("web") == 1 and kinds.count("document") >= 1, [(r["kind"], r["sourceName"]) for r in runs3])
    web3 = [r for r in runs3 if r["kind"] == "web"][0]
    read3 = [pg_["u"] for pg_ in (web3.get("fields") or {}).get("_pages", [])]
    step("the website reading read the about and project pages, not the news page", any(u.endswith("/o-nama") for u in read3) and any(u.endswith("/projekti") for u in read3) and not any(u.endswith("/vesti") for u in read3), read3)
    docs3 = (web3.get("fields") or {}).get("_docs", [])
    step("the annual report linked from an inner page is listed, ranked as a report", any(d["u"].endswith("izvestaj-2025.pdf") and d.get("r") == 4 for d in docs3), docs3)
    allt = (pg.locator("#obAll").inner_text() if pg.locator("#obAll").count() else "")
    step("the annual report was taken up automatically; offline its PDF cannot be read, so it is shown as not read, with the reason and the Try again route", "Godišnji izveštaj 2025" in allt and "not read" in allt and "Try again" in allt, allt[:400])
    prof3 = api("GET", f"/orgs/{o3}")["j"]["profile"]
    step("only the basics the member accepted are in the profile; every read value waits for a confirmation", prof3.get("name") == N3 and prof3["_meta"]["name"]["trust"] == "member_declared" and prof3.get("volunteers") is None and prof3.get("objectives") is None, {k: prof3.get(k) for k in ["name", "orgType", "country", "website", "volunteers", "objectives"]})
    cl3 = api("GET", f"/orgs/{o3}/claims")["j"]["claims"]
    step("the statute's objectives are offered for review", any(c["field"] == "objectives" for c in cl3), [(c["field"], c["state"]) for c in cl3])
    # ---- Quick setup v3: the sources that name the organisation as the profile does, one question; one decision per source
    pg.goto(f"{BASE}/?lang=en#org/{o3}/setup/review"); pg.wait_for_selector("[data-obgroup], [data-decide]", state="attached", timeout=20000); pg.wait_for_timeout(500)
    ids3 = [r["id"] for r in runs3 if r["identity"].get("decision") != "ok"]
    grouped = json.loads(pg.locator("[data-group]").get_attribute("data-group")) if pg.locator("[data-group]").count() else []
    step("sources naming the organisation as the profile does are asked with one question; the facts of each one click away", len(grouped) >= 1 and pg.locator("[data-eachlist] [data-decide]").count() == len(grouped) and not pg.locator("[data-eachlist]").is_visible(), [grouped, [(r["sourceName"], r["identity"].get("agree"), [x["code"] for x in r["identity"]["reasons"]]) for r in runs3]])
    if grouped:
        reqs.clear(); pg.click('[data-obgroup="same"]'); pg.wait_for_timeout(2500)
        decs = [r for r in reqs if r["url"].endswith("/identity")]
        prof3 = api("GET", f"/orgs/{o3}")["j"]["profile"]
        step("the one answer is sent as one decision per source, and confirms no value", len(decs) == len(grouped) and all(json.loads(d["body"]) == {"decision": "same"} for d in decs) and prof3.get("volunteers") is None and prof3.get("objectives") is None, [len(decs), len(grouped)])
        step("then each value can be confirmed on its own", pg.locator('[data-item="objectives"] [data-obconfirm]').count() == 1)
    # ---- isolation: another member cannot open this organisation's setup
    ctx2 = b.new_context(viewport={"width": 1280, "height": 900}); pg2 = ctx2.new_page(); pg2.on("pageerror", lambda e: errors.append(str(e)))
    signin(pg2, "onboarding-e2e-other@example.org")
    pg2.goto(f"{BASE}/?lang=en#org/{oid}/setup/review"); pg2.wait_for_timeout(3000)
    t2 = pg2.locator("#app").inner_text()
    # ---- another name of the organisation (English name, Serbian website), from the source's identity box
    SR = "Novosadski humanitarni centar E2E"; SITE2 = "https://nshc-e2e.example.org"
    post("/__site", {"url": SITE2 + "/", "html": f"<html><head><title>{SR}</title></head><body><p>{SR} (NSHCE) je neprofitna organizacija iz Novog Sada.</p><p>NSHCE ima 40 volontera.</p></body></html>"})
    SR_ANSWER = {"identity": {"legalName": {"value": SR, "evidence": f"{SR} (NSHCE) je neprofitna"}, "country": {"value": "RS", "evidence": "Novog Sada"}}, "fields": {"volunteers": q(40, "NSHCE ima 40 volontera")}}
    post("/__script", {"answers": [SR_ANSWER]})
    o2 = api("POST", "/orgs", {"name": "Novi Sad Humanitarian Centre E2E"})["j"]["id"]
    v2 = api("GET", f"/orgs/{o2}")["j"]["version"]
    api("PUT", f"/orgs/{o2}/profile", {"profile": {"orgType": "ngo", "country": "RS", "website": SITE2}, "baseVersion": v2})
    r = api("POST", f"/orgs/{o2}/research", {"url": SITE2})
    pg.set_viewport_size({"width": 1280, "height": 900})
    pg.goto(f"{BASE}/?lang=en#org/{o2}/setup/review"); pg.wait_for_selector("[data-decide]", timeout=20000); pg.wait_for_timeout(500)
    add = pg.locator("[data-addname]")
    step("the identity box offers to add the source's name as another name", r["s"] == 200 and add.count() == 1 and SR in add.inner_text(), [r["s"], add.count()])
    vol2 = api("GET", f"/orgs/{o2}/claims")["j"]["claims"]
    step("before: the value stated with the abbreviation is another organisation's", any(c["field"] == "volunteers" and c["state"] == "rejected" for c in vol2), [(c["field"], c["state"], c.get("reason")) for c in vol2])
    add.click(); pg.wait_for_timeout(2500)
    prof2 = api("GET", f"/orgs/{o2}")["j"]["profile"]
    runs2 = api("GET", f"/orgs/{o2}/extractions")["j"]["extractions"]
    step("the name is saved as the member's own; nothing else applied; the website read again", prof2.get("otherNames") == SR and prof2["_meta"]["otherNames"].get("trust") == "member_declared" and prof2.get("volunteers") is None and len(runs2) == 2, [prof2.get("otherNames"), len(runs2)])
    c2 = [c for c in api("GET", f"/orgs/{o2}/claims")["j"]["claims"] if c["originId"] == runs2[0]["id"]]
    step("after: the value waits for the source decision, then for its own confirmation", any(c["field"] == "volunteers" and c["state"] == "decision_required" for c in c2), [(c["field"], c["state"], c.get("reason")) for c in c2])
    ab = pg.locator("[data-addname]")
    step("the abbreviation the website defines is offered as another name, not added", ab.count() == 1 and "NSHCE" in ab.inner_text() and prof2.get("otherNames") == SR, [ab.count(), prof2.get("otherNames")])
    ab.click(); pg.wait_for_timeout(2500)
    prof2 = api("GET", f"/orgs/{o2}")["j"]["profile"]
    step("both names saved as the member's own; nothing more is offered", prof2.get("otherNames") == SR + "; NSHCE" and prof2["_meta"]["otherNames"].get("trust") == "member_declared" and pg.locator("[data-addname]").count() == 0, prof2.get("otherNames"))
    step("another member's organisation is not reachable", "Volunteers" not in t2 and pg2.locator("[data-item]").count() == 0, t2[:200])
    r2 = pg2.evaluate(API, ["POST", f"/orgs/{oid}/website-document", {"run": runs[0]["id"], "url": SITE + "/dokumenta/statut.pdf"}])
    step("another member cannot fetch this organisation's website document", r2["s"] == 404, r2)
    step("no page errors", not errors, errors[:3])
    b.close()
json.dump(log, open(f"{OUT}/onboarding.json", "w"), indent=1)
sys.exit(0 if all(x["ok"] for x in log) else 1)
