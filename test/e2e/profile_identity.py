# Browser test of source identity and value confirmation (not part of npm test):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_identity.py [http://localhost:8799] [output folder]
# Remediation 12 conversion (comprehensive closure, 9 December 2026). The R11 journey and what replaced each part:
#   - a statute of a differently named association is uploaded: nothing is added; the identity box names what the
#     source states and why it is not identified, and offers the three decisions (kept; the box reads the server's
#     identity comparison, GET /extractions identity, restored in this phase);
#   - "It is our organisation" on that statute: R11 listed its values as uncertain with "Use anyway" and the member took
#     the city. Remediation 12 (F-07): the source states another organisation, so every value is listed as not
#     confirmable, with its reason in words, and no Confirm or "let the assistant use" control (replaced, safer);
#   - the organisation's own statute decided the same way: R11 added its values unconfirmed. Remediation 12: the decision
#     adds nothing; each value has its own Confirm; one Confirm writes one value as member_confirmed (replaced);
#   - overview and matching notes about unconfirmed values, and "Confirm all" with its review list: removed (there are no
#     unconfirmed values in the profile, and no bulk confirmation); the profile shows the confirmed values with their
#     badge and has no Confirm all control;
#   - the assistant's source list shows the statute as confirmed by a member (kept, Remediation 12 wording);
#   - a statute with another seat is held back with the office difference named; "Another organisation" changes nothing
#     and its values are listed as not confirmable (kept);
#   - Serbian identity box and the page at 390 px (kept); a page reload keeps the decided state and the confirmed values;
#     a viewer sees no Confirm control and the API refuses the viewer's confirmation (added).
# The original suite is kept as evidence in the closure output folder (baseline/e2e-original/profile_identity.py).
# Needs Playwright and Chrome. Scripted model on the local server only (it says nothing about real model answers).
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": str(detail)[:400]}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls"})
    return json.loads(urllib.request.urlopen(req).read())
STATUTE = "\n".join([
    "STATUT UDRUŽENJA",
    "Naziv udruženja: Udruženje Zeleni Most Kraljevo.",
    "Sedište udruženja je u gradu Kraljevo.",
    "Udruženje je osnovano 2016. godine.",
    "Ciljevi udruženja su: zaštita životne sredine i obrazovanje mladih o klimatskim promenama.",
    "Udruženje ostvaruje svoje ciljeve kroz radionice, kampanje i saradnju sa školama.",
])
open(f"{OUT}/statut-zeleni-most.txt", "w", encoding="utf-8").write(STATUTE)
STATUTE_OWN = STATUTE.replace("Udruženje Zeleni Most Kraljevo.", "Udruženje Test Identitet.")
open(f"{OUT}/statut-vlastiti.txt", "w", encoding="utf-8").write(STATUTE_OWN)
def upload(pg, oid, path, lang="en"):
    pg.goto(f"{BASE}/?lang={lang}#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", path); pg.wait_for_selector(".idn-box", timeout=30000); pg.wait_for_timeout(1200)
def claims_text(pg):
    pg.wait_for_selector("[data-claims] li, [data-claims] p", timeout=20000); pg.wait_for_timeout(500)
    return pg.locator(".oi-card.fill").first.inner_text()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "identity-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    API = """async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }"""
    api = lambda m, path, body=None: pg.evaluate(API, [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Test Identitet"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Test Identitet", "orgType": "ngo", "country": "RS", "description": "Environmental education with young people."}, "baseVersion": v})
    v0 = api("GET", f"/orgs/{oid}")["j"]

    # 1. Upload: the statute names another association; nothing is added and the identity box says what it states and asks.
    upload(pg, oid, f"{OUT}/statut-zeleni-most.txt")
    box = pg.locator(".idn-box").first.inner_text()
    after_upload = api("GET", f"/orgs/{oid}")["j"]
    step("upload of another association's statute adds nothing", after_upload["version"] == v0["version"] and "city" not in after_upload["profile"], list(after_upload["profile"].keys()))
    step("identity box names the source's registered name and the reason", "Udruženje Zeleni Most Kraljevo" in box and pg.locator(".idn-box .idn-r li").count() >= 1, box[:400])
    step("identity box offers three decisions", pg.locator("[data-iddec]").count() == 3)
    step("identity box says the decision adds nothing (no 'added as unconfirmed')", "adds nothing to the profile" in box and "added as unconfirmed" not in box, box[-300:])
    pg.screenshot(path=f"{OUT}/1-identity-box.png", full_page=False)
    step("no horizontal overflow at 1280 px", pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))

    # 2. "It is our organisation" on another association's statute (Remediation 12, F-07): every value is listed as not
    # confirmable with its reason in words; there is nothing to confirm or to let the assistant use.
    pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
    ctext = claims_text(pg)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("after 'same': nothing added; every value is listed as not confirmable", prof.get("city") is None and prof.get("yearEstablished") is None and "cannot be confirmed" in ctext
         and pg.locator(".oi-card.fill [data-cconfirm]").count() == 0 and pg.locator(".oi-card.fill [data-attest]").count() == 0, ctext[:400])
    step("the reasons are words, not keys", "cl.reason." not in ctext and ("another organisation" in ctext), ctext[:400])
    step("the decision is stored with the document's fingerprint", any(k.startswith("doc:") and s["decision"] == "same" for k, s in prof.get("_sources", {}).items()), list(prof.get("_sources", {}).keys()))
    cl = [c for c in api("GET", f"/orgs/{oid}/claims")["j"]["claims"] if c["field"] == "city"][0]
    r = api("POST", f"/orgs/{oid}/claims/confirm", {"origin": "run", "originId": cl["originId"], "field": "city", "valueHash": "0" * 64, "baseVersion": api("GET", f"/orgs/{oid}")["j"]["version"]})
    step("the API refuses to confirm the city from that statute", r["status"] == 409 and r["j"].get("error") == "not_confirmable", r)
    pg.screenshot(path=f"{OUT}/2-not-confirmable.png", full_page=False)

    # 2b. The organisation's own statute, decided the same way: the decision adds nothing; each value has its own Confirm.
    upload(pg, oid, f"{OUT}/statut-vlastiti.txt")
    pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
    ctext = claims_text(pg)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    nconf = pg.locator(".oi-card.fill [data-cconfirm]").count()
    step("own statute after 'same': the decision adds nothing; each value has its own Confirm, nothing pre-selected",
         prof.get("yearEstablished") is None and prof.get("objectives") is None and nconf >= 4 and pg.locator(".oi-card.fill input[type=checkbox]").count() == 0, {"confirm buttons": nconf})
    pg.click('.oi-card.fill [data-cconfirm="yearEstablished"]'); pg.wait_for_timeout(1800)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]; meta = prof.get("_meta", {})
    step("one Confirm writes one value as member_confirmed, with its quote; the others stay out",
         prof.get("yearEstablished") == 2016 and meta["yearEstablished"].get("trust") == "member_confirmed" and meta["yearEstablished"].get("evidence") and prof.get("objectives") is None and prof.get("city") is None, meta.get("yearEstablished"))
    pg.click('.oi-card.fill [data-cconfirm="city"]'); pg.wait_for_timeout(1800)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("the city is confirmed on its own", prof.get("city") == "Kraljevo" and prof["_meta"]["city"].get("trust") == "member_confirmed", prof.get("_meta", {}).get("city"))
    # a reload keeps the decided state and the confirmed values; confirmed values have no Confirm button any more
    pg.reload(); pg.wait_for_timeout(2500)
    opener = pg.locator("[data-open]").first
    if opener.count() and pg.locator(".oi-card.fill").count() == 0: opener.click(); pg.wait_for_timeout(1500)
    rt = claims_text(pg) if pg.locator(".oi-card.fill").count() else pg.locator("main").inner_text()
    step("after a reload: decided, the two values confirmed, no Confirm button for them",
         pg.locator('.oi-card.fill [data-cconfirm="yearEstablished"]').count() == 0 and pg.locator('.oi-card.fill [data-cconfirm="city"]').count() == 0 and "Confirmed." in rt, rt[:300])

    # 3. Profile: confirmed values carry their badge; there is no Confirm all and no unconfirmed note.
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(1200)
    badges = pg.evaluate("() => [...document.querySelectorAll('#oiProfile .prov.ok')].map((x) => x.textContent)")
    step("profile: confirmed values carry the confirmed badge", len(badges) >= 2 and all("confirmed by you" in x for x in badges), badges)
    step("profile: no Confirm all control and no per-field Confirm of document values", pg.locator("#stConfirmAll").count() == 0 and pg.locator("#oiProfile [data-confirm]").count() == 0)
    pg.screenshot(path=f"{OUT}/3-profile-confirmed.png", full_page=False)

    # 4. The assistant lists the own statute as confirmed by a member.
    srcs = pg.locator("#asSrc").inner_text() if pg.locator("#asSrc").count() else ""
    step("assistant sources: the statute is confirmed as yours by a member", "statut-vlastiti.txt" in srcs and "confirmed as yours" in srcs, srcs[:300])

    # 5. A statute with another seat: held back with the office named; 'Another organisation' changes nothing.
    open(f"{OUT}/statut-drugi.txt", "w", encoding="utf-8").write(STATUTE_OWN.replace("gradu Kraljevo", "gradu Beograd"))
    upload(pg, oid, f"{OUT}/statut-drugi.txt")
    box2 = pg.locator(".idn-box").first.inner_text()
    step("a statute with another seat: held back, office difference named", ("office" in box2.lower() and "Beograd" in box2), box2[:500])
    pg.click('[data-iddec="different"]'); pg.wait_for_timeout(1500)
    prof2 = api("GET", f"/orgs/{oid}")["j"]["profile"]
    rv = pg.locator("#oiReview").inner_text()
    step("'Another organisation': nothing changed; its values are not confirmable", prof2.get("city") == "Kraljevo" and "Marked as another organisation" in rv and pg.locator('[data-claims] [data-cconfirm]').count() == 0, rv[:300])

    # 6. A viewer sees the values but cannot confirm them; the API refuses the viewer.
    vlink = post("/api/auth/request", {"email": "identity-viewer@example.org", "accept": True})["devLink"]
    api("POST", f"/orgs/{oid}/members", {"email": "identity-viewer@example.org", "role": "viewer"})
    vctx = b.new_context(viewport={"width": 1280, "height": 900}); vp = vctx.new_page(); vp.on("pageerror", lambda e: errors.append(str(e)))
    vp.goto(BASE + "/"); vp.wait_for_timeout(1200)
    vp.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    vp.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", vlink.split("#signin=")[1])
    vp.goto(f"{BASE}/?lang=en#org/{oid}/documents"); vp.wait_for_timeout(2500)
    vo = vp.locator("[data-open]").first
    if vo.count(): vo.click(); vp.wait_for_timeout(1500)
    vcl = [c for c in vp.evaluate(API, ["GET", f"/orgs/{oid}/claims", None])["j"]["claims"] if c["state"] == "pending" and not c["confirmed"]]
    vr = vp.evaluate(API, ["POST", f"/orgs/{oid}/claims/confirm", {"origin": "run", "originId": vcl[0]["originId"], "field": vcl[0]["field"], "valueHash": vcl[0]["hash"], "baseVersion": api("GET", f"/orgs/{oid}")["j"]["version"]}]) if vcl else {"status": None}
    step("viewer: no Confirm control on the page; the API refuses the viewer's confirmation (403)", vp.locator("[data-cconfirm]").count() == 0 and vr["status"] == 403, {"buttons": vp.locator("[data-cconfirm]").count(), "api": vr})
    vctx.close()

    # 7. Serbian: the identity box of a held-back statute, then a phone-width screen.
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    open(f"{OUT}/statut-treci.txt", "w", encoding="utf-8").write(STATUTE_OWN.replace("gradu Kraljevo", "gradu Niš").replace("2016", "2018"))
    upload(pg, oid, f"{OUT}/statut-treci.txt", lang="sr")
    sr = pg.locator(".idn-box").first.inner_text()
    step("Serbian: identity box in Serbian", "Na koju organizaciju se odnosi ovaj izvor?" in sr and "To je naša organizacija" in sr and "Ova odluka ništa ne dodaje u profil" in sr, sr[:400])
    pg.screenshot(path=f"{OUT}/4-identity-sr.png", full_page=False)
    m = ctx.new_page(); m.set_viewport_size({"width": 390, "height": 844}); m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(f"{BASE}/?lang=sr#org/{oid}/documents"); m.wait_for_timeout(2500)
    opener = m.locator("[data-open]").first
    n_open = opener.count()
    if n_open: opener.click(); m.wait_for_timeout(1200)
    step("390 px: identity box shown, no horizontal overflow", m.locator(".idn-box").count() >= 1 and m.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"),
         {"openers": n_open, "boxes": m.locator(".idn-box").count(), "width": m.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")})
    m.screenshot(path=f"{OUT}/5-mobile-sr.png", full_page=True)
    step("no page errors", not errors, errors[:3])
    json.dump(log, open(f"{OUT}/profile_identity.json", "w"), indent=1, ensure_ascii=False)
    b.close()
print(f"\n{sum(1 for x in log if x['ok'])} of {len(log)} steps passed")
sys.exit(0 if all(x["ok"] for x in log) else 1)
