# r12-security-suite
# Remediation 12 browser test of PC-01 and PC-02 (follow-up of the Phase C independent audit, 11 December 2026).
# Not part of npm test (needs Chrome and the local server):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/trust_sources_r12.py [http://localhost:8799] [output folder]
# PC-01  A profile version is stored as earlier code could have written it, with a _trusted key (test route
#        /__seed-profile), next to the same profile without the key in a second organisation. The profile page (values to
#        confirm, unverified badges, identity box) and the applicant's facts form are the same for both; the API sends
#        no _trusted key.
# PC-02  A document read and decided under the current attribution policy is "confirmed as yours" with "Choose sentences".
#        The same reading marked as made under APV 12, with no APV, or with an APV that is not the number 13 (test route
#        /__run-apv) shows "read again" with "Read now" and no "Choose sentences". A website decided by the member shows
#        confirmed; marked APV 12 it shows "read again", not confirmed.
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
MD = {"trust": "member_declared", "status": "user_confirmed", "verified": True, "source": "manual"}
MC12 = {"source": "document", "sourceName": "plavi.pdf", "trust": "member_confirmed", "status": "user_confirmed", "verified": True, "apv": 12}
PROFILE = {"name": "TEST Trust Org (fictional)", "orgType": "university", "country": "RS", "city": "Novi Sad", "description": "Synthetic university for the trust test.",
  "legalName": "CANARY-PARTNER Udruženje Plavi Talas", "employees": 120, "volunteers": 40,
  "expertise": "CANARY-LEGACY-EXPERTISE water engineering", "previousProjects": "CANARY-LEGACY-TRACK Plavi Talas EU project 2022",
  "_meta": {"name": MD, "orgType": MD, "country": MD, "city": MD, "description": MD, "legalName": {"source": "document"},
            "employees": MC12, "volunteers": MC12, "expertise": {"source": "web", "verified": True}, "previousProjects": MC12}}
H = "Godišnji izveštaj Udruženja Zeleni Most za 2025\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
open(f"{OUT}/izvestaj-pc02.txt", "w", encoding="utf-8").write(H + "\n\nUdruženje je u 2025. godini organizovalo dvanaest akcija čišćenja obala reka u Kraljevu.")
IDA = {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
       "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
SITE = "https://zelenimost-pc02.example.org"
SITE_HTML = "<html><head><title>Udruženje Zeleni Most</title></head><body><h1>Udruženje Zeleni Most</h1><p>Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija.</p><p>Udruženje Zeleni Most ima 25 volontera i vodi radionice u školama.</p></body></html>"

CRASH = None
try:
 with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    sent = []; pg.on("request", lambda r: sent.append(r.post_data or "") if "/proposal" in r.url and r.method == "POST" else None)
    link = post("/api/auth/request", {"email": "trust-sources-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) }; }""", [m, path, body])

    # ---------------------------------------------------------------- PC-01
    view = {}
    for label, prof in (("without", PROFILE), ("with", {**PROFILE, "_trusted": True})):
        oid = api("POST", "/orgs", {"name": PROFILE["name"]})["j"]["id"]
        seeded = post("/__seed-profile", {"orgId": oid, "profile": prof})
        got = api("GET", f"/orgs/{oid}")["j"]
        step(f"PC-01 ({label} key): the API sends the stored profile without a _trusted key", got["version"] == seeded["version"] and "_trusted" not in got["profile"], list(got["profile"].keys())[:20])
        pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(1500)
        main = pg.locator("main").inner_text()
        view[label] = {
            "lconfirm": pg.evaluate("() => [...document.querySelectorAll('[data-lconfirm]')].map((x) => x.dataset.lconfirm).sort()"),
            "unver": pg.locator("#oiProfile .prov.unver").count(),
            "disabled": pg.evaluate("() => [...document.querySelectorAll('#oiProfile input, #oiProfile textarea, #oiProfile select')].filter((x) => x.disabled || x.readOnly).map((x) => x.name || x.id).sort()"),
            "partner_in_identity": "CANARY-PARTNER" in (pg.locator(".idn-box").inner_text() if pg.locator(".idn-box").count() else ""),
        }
        pg.screenshot(path=f"{OUT}/pc01-profile-{label}-key.png", full_page=False)
        idea = post("/__seed-idea", {"email": "trust-sources-tester@example.org", "orgId": oid, "profileVersion": seeded["version"]})["id"]
        pg.goto(f"{BASE}/?lang=en#org/{oid}/ideas"); pg.wait_for_selector(f'article.idea[data-idea="{idea}"]', timeout=25000); pg.wait_for_timeout(800)
        pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
        card = pg.locator(f'article.idea[data-idea="{idea}"]'); start = card.locator('[data-act="appstart"]')
        if start.count():
            start.evaluate("(b) => { b.disabled = false; }"); start.click(); pg.wait_for_selector("[data-appform]", timeout=10000); pg.wait_for_timeout(400)
            view[label]["facts"] = [card.locator(f'[data-appform] textarea[name="{n}"]').input_value() for n in ("team", "track", "extra")]
            if label == "with": card.locator('[data-appform] [type="submit"]').click(); pg.wait_for_timeout(2500)
        else:
            view[label]["facts"] = None
    step("PC-01: the profile page with the stored key equals the page without it (values to confirm, unverified badges, locked inputs)",
         {k: view["with"][k] for k in ("lconfirm", "unver", "disabled")} == {k: view["without"][k] for k in ("lconfirm", "unver", "disabled")} and len(view["with"]["lconfirm"]) >= 4, json.dumps(view)[:400])
    step("PC-01: with the key, the partner's legal name and the APV 12 values still wait for the member's confirmation",
         all(f in view["with"]["lconfirm"] for f in ("legalName", "employees", "volunteers", "expertise", "previousProjects")) and not view["with"]["partner_in_identity"], view["with"]["lconfirm"])
    facts = view["with"]["facts"]
    step("PC-01: the facts form with the key offers no legacy or partner value and equals the form without the key",
         facts is not None and facts == view["without"]["facts"] and not any(w in " ".join(facts) for w in ("CANARY", "120", "Plavi Talas")), facts)
    step("PC-01: the facts the page sends carry no legacy or partner value", sent and all("CANARY" not in s for s in sent), sent[:1])

    # ---------------------------------------------------------------- PC-02
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo", "website": SITE}, "baseVersion": v})
    pg.route("**/api/orgs/*/extract", lambda route: (post("/__script", {"answers": [{"identity": IDA, "fields": {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}}, "missing": []}]}), route.continue_()))
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/izvestaj-pc02.txt"); pg.wait_for_selector('[data-iddec="same"]', timeout=90000); pg.wait_for_timeout(600)
    pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
    run = [x["id"] for x in api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"] if x["sourceName"] == "izvestaj-pc02.txt"][0]
    post("/__site", {"url": SITE + "/", "html": SITE_HTML})
    post("/__script", {"answers": [{"identity": IDA, "fields": {"volunteers": q(25, "Udruženje Zeleni Most ima 25 volontera")}, "missing": []}]})
    rr = api("POST", f"/orgs/{oid}/research", {"url": SITE})
    dec = api("POST", f"/orgs/{oid}/sources", {"kind": "web", "url": SITE, "decision": "same", "run": (rr["j"] or {}).get("id")})
    step("PC-02 setup: the website was read and decided 'same' by the member", rr["status"] == 200 and dec["status"] == 200, [rr["status"], json.dumps(rr["j"])[:160], dec])
    wrun = (rr["j"] or {}).get("id")

    def sources():
        pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
        row = pg.locator("#asSrc label.as-doc", has_text="izvestaj-pc02.txt")
        web = pg.locator("#asSrc [data-asweb]")
        return {"state": row.locator("[data-asstate]").get_attribute("data-asstate"), "text": row.inner_text(),
                "read": row.locator("[data-asread]").count(), "choose": row.locator("[data-assent]").count(),
                "web": web.get_attribute("data-asweb") if web.count() else None, "webstate": web.get_attribute("data-asstate") if web.count() else None,
                "webtext": web.inner_text() if web.count() else "", "webbuttons": pg.locator("#asSrc [data-assrc]").count()}
    s = sources()
    step("PC-02 (F) a current reading decided by the member: confirmed, 'Choose sentences', no 'Read now'",
         s["state"] == "usable" and "confirmed as yours by a member" in s["text"] and s["choose"] == 1 and s["read"] == 0, s)
    step("PC-02 (F) the website decided by the member under the current APV shows confirmed", s["web"] == "ok" and "confirmed" in s["webtext"].lower(), s)
    pg.screenshot(path=f"{OUT}/pc02-1-current-en.png", full_page=False)
    for label, apv in (("B APV 12", 12), ("C no APV", None), ("D APV as the string '13'", "13"), ("D APV 14", 14)):
        r = post("/__run-apv", {"run": run, "apv": apv})
        s = sources()
        step(f"PC-02 ({label}) the document is not usable: 'read again', 'Read now', no 'Choose sentences', not confirmed",
             s["state"] == "needs_reread" and s["read"] == 1 and s["choose"] == 0 and "confirmed as yours" not in s["text"] and "read it again" in s["text"], [r, s])
        if label.startswith("B"): pg.screenshot(path=f"{OUT}/pc02-2-apv12-en.png", full_page=False)
    post("/__run-apv", {"run": run, "apv": 13})
    s = sources()
    step("PC-02 (A) the same reading back at APV 13 is usable again (the state follows the stored reading)", s["state"] == "usable" and s["choose"] == 1, s)
    post("/__run-apv", {"run": wrun, "apv": 12})
    s = sources()
    step("PC-02 (B) the website reading marked APV 12: 'read again', not confirmed, no 'It is ours' buttons",
         s["web"] == "stale" and s["webstate"] == "needs_reread" and "confirmed" not in s["webtext"].lower() and s["webbuttons"] == 0, s)
    pg.screenshot(path=f"{OUT}/pc02-3-website-apv12-en.png", full_page=False)
    post("/__run-apv", {"run": wrun, "apv": None})
    s = sources()
    step("PC-02 (C) the website reading without APV: 'read again'", s["web"] == "stale" and s["webstate"] == "needs_reread", s)
    # E: the backend refuses what the page shows as stale
    post("/__run-apv", {"run": run, "apv": 12})
    att = api("POST", f"/orgs/{oid}/extractions/{run}/sentences/attest", {"part": 1, "text": "Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."})
    step("PC-02 (E) the backend refuses the reading the page shows as 'read again' (attestation: stale_reading)", att["status"] == 409 and (att["j"] or {}).get("error") == "stale_reading", att)
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/profile"); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    row = pg.locator("#asSrc label.as-doc", has_text="izvestaj-pc02.txt")
    step("PC-02 Serbian: the stale reading says 'pročitano pre sadašnjih provera', offers 'Pročitaj i proveri' and no sentence choice",
         row.locator("[data-asstate]").get_attribute("data-asstate") == "needs_reread" and "pročitano pre sadašnjih provera" in row.inner_text() and "Pročitaj i proveri" in row.inner_text() and row.locator("[data-assent]").count() == 0, row.inner_text())
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
    step("PC-02 at 390 px: no horizontal overflow", pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    pg.screenshot(path=f"{OUT}/pc02-4-sr-390.png", full_page=False)
    step("no page errors", not errors, errors[:3])
    b.close()
except Exception:
    # PCFA-09 (AUD-PCFA-08): an exception keeps the steps recorded so far and is reported as a crash, never as a pass
    CRASH = traceback.format_exc()[-2000:]; print("CRASH", CRASH[-400:])
json.dump({"suite": "trust_sources_r12", "complete": CRASH is None, "crash": CRASH, "crashes": [], "steps": log}, open(f"{OUT}/trust_sources_r12.json", "w"), indent=1)
sys.exit(0 if CRASH is None and all(x["ok"] for x in log) else 1)
