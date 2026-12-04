# Browser test of source identity and value confirmation (not part of npm test):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_identity.py [http://localhost:8799] [output folder]
# A statute of a differently named association is uploaded on the Documents page: nothing is added, the identity box
# explains why and offers the three decisions; "It is our organisation" adds the values as unconfirmed; the profile,
# the overview and the matching page say they are not used yet; Confirm and Confirm all make them count. The
# assistant's source list shows the document as confirmed. English and Serbian, 1280 px and 390 px.
# Needs Playwright and Chrome. Scripted model on the local server only (it says nothing about real model answers).
import json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8799"; OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": detail}); print(("ok  " if ok else "FAIL"), name, str(detail)[:300])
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
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "identity-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "TEST Identity Org (fictional)"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "TEST Identity Org (fictional)", "orgType": "ngo", "country": "RS", "description": "Environmental education with young people."}, "baseVersion": v})
    v0 = api("GET", f"/orgs/{oid}")["j"]

    # 1. Upload: the statute names another association; nothing is added and the identity box asks.
    pg.goto(f"{BASE}/#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/statut-zeleni-most.txt")
    pg.wait_for_selector(".idn-box", timeout=30000); pg.wait_for_timeout(800)
    box = pg.locator(".idn-box").inner_text()
    after_upload = api("GET", f"/orgs/{oid}")["j"]
    step("upload of another association's statute adds nothing", after_upload["version"] == v0["version"] and "city" not in after_upload["profile"], list(after_upload["profile"].keys()))
    step("identity box names the source's registered name and the reason", "Udruženje Zeleni Most Kraljevo" in box and "does not show which organisation" in box, box[:300])
    step("identity box offers three decisions", pg.locator("[data-iddec]").count() == 3)
    pg.screenshot(path=f"{OUT}/1-identity-box.png", full_page=False)
    ow = pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1")
    step("no horizontal overflow at 1280 px", ow)

    # 2. "It is our organisation": values added as unconfirmed.
    pg.click('[data-iddec="same"]'); pg.wait_for_selector(".oi-card.fill", timeout=20000); pg.wait_for_timeout(800)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    meta = prof.get("_meta", {})
    step("after 'same': city and year added, unverified", prof.get("city") == "Kraljevo" and meta.get("city", {}).get("status") == "unverified" and meta.get("yearEstablished", {}).get("status") == "unverified", {k: meta.get(k, {}).get("status") for k in ["city", "yearEstablished", "objectives"]})
    step("the decision is stored with the document's fingerprint", any(k.startswith("doc:") and s["decision"] == "same" for k, s in prof.get("_sources", {}).items()), list(prof.get("_sources", {}).items())[:1])
    pg.screenshot(path=f"{OUT}/2-filled.png", full_page=False)

    # 3. Overview and matching say the values are not used yet.
    pg.goto(f"{BASE}/#org/{oid}/matching/all"); pg.wait_for_timeout(2500)
    mtext = pg.locator("main").inner_text()
    step("matching page: note that unconfirmed values are not used", "not used for matching or eligibility until you confirm" in mtext)
    pg.goto(f"{BASE}/#org/{oid}"); pg.wait_for_timeout(2000)
    step("overview: same note", "not used for matching or eligibility until you confirm" in pg.locator("main").inner_text())

    # 4. Profile: badges, Confirm one, Confirm all.
    pg.goto(f"{BASE}/#org/{oid}/profile"); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(1000)
    n_unver = pg.locator("#oiProfile .prov.unver", has_text="not confirmed").count()
    step("profile: unconfirmed values carry a badge and a Confirm button", n_unver >= 3 and pg.locator("#oiProfile [data-confirm]").count() == n_unver, n_unver)
    pg.screenshot(path=f"{OUT}/3-profile-unconfirmed.png", full_page=False)
    pg.click('[data-confirm="city"]'); pg.wait_for_timeout(1500)
    meta = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"]
    step("Confirm on one field: user_confirmed, quote kept", meta["city"]["status"] == "user_confirmed" and meta["city"].get("evidence") and meta["yearEstablished"]["status"] == "unverified", meta["city"])
    pg.wait_for_selector("#stConfirmAll", timeout=10000); pg.click("#stConfirmAll"); pg.wait_for_timeout(1500)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("Confirm all: nothing left unverified", all(m.get("status") != "unverified" for m in prof["_meta"].values()), {k: m.get("status") for k, m in prof["_meta"].items()})
    step("profile note gone after confirming", pg.locator("#stNote").count() == 0)

    # 5. The assistant lists the uploaded statute as confirmed.
    srcs = pg.locator("#asSrc").inner_text()
    step("assistant sources: the statute is confirmed as yours", "statut-zeleni-most.txt" in srcs and "confirmed as yours" in srcs, srcs[:200])

    # 6. A second statute, of a different seat: held back again; 'Another organisation' discards it.
    open(f"{OUT}/statut-drugi.txt", "w", encoding="utf-8").write(STATUTE.replace("Kraljevo.", "Beograd.").replace("gradu Kraljevo", "gradu Beograd"))
    pg.goto(f"{BASE}/#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/statut-drugi.txt"); pg.wait_for_selector(".idn-box", timeout=30000); pg.wait_for_timeout(800)
    box2 = pg.locator(".idn-box").inner_text()
    step("a statute with another seat: held back, office conflict named", "Registered office differs" in box2, box2[:300])
    pg.click('[data-iddec="different"]'); pg.wait_for_timeout(1500)
    prof2 = api("GET", f"/orgs/{oid}")["j"]["profile"]
    step("'Another organisation': nothing changed", prof2.get("city") == "Kraljevo" and "Marked as another organisation" in pg.locator("#oiReview").inner_text())

    # 7. Serbian: the identity box of the held-back statute, then a phone-width screen.
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    open(f"{OUT}/statut-treci.txt", "w", encoding="utf-8").write(STATUTE.replace("Kraljevo.", "Niš.").replace("gradu Kraljevo", "gradu Niš").replace("2016", "2018"))
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(800)
    pg.set_input_files("#oiFile", f"{OUT}/statut-treci.txt"); pg.wait_for_selector(".idn-box", timeout=30000); pg.wait_for_timeout(800)
    sr = pg.locator(".idn-box").inner_text()
    step("Serbian: identity box in Serbian", "Na koju organizaciju se odnosi ovaj izvor?" in sr and "Sedište se razlikuje" in sr and "To je naša organizacija" in sr, sr[:300])
    pg.screenshot(path=f"{OUT}/4-identity-sr.png", full_page=False)
    m = ctx.new_page(); m.set_viewport_size({"width": 390, "height": 844}); m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(f"{BASE}/?lang=sr#org/{oid}/documents"); m.wait_for_timeout(2500)
    opener = m.locator("[data-open]").first
    n_open = opener.count()
    if n_open: opener.click(); m.wait_for_timeout(1200)
    step("390 px: identity box shown, no horizontal overflow", m.locator(".idn-box").count() == 1 and m.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"),
         {"openers": n_open, "boxes": m.locator(".idn-box").count(), "width": m.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]"), "review": m.locator("#oiReview").inner_text()[:200]})
    m.screenshot(path=f"{OUT}/5-mobile-sr.png", full_page=True)
    step("no page errors", not errors, errors[:3])
    json.dump(log, open(f"{OUT}/result.json", "w"), indent=1, ensure_ascii=False)
    b.close()
print(f"\n{sum(1 for x in log if x['ok'])} of {len(log)} steps passed")
sys.exit(0 if all(x["ok"] for x in log) else 1)
