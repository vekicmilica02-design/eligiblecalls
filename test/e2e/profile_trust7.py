# Browser test of security remediation 7 (A6-1, A6-3) (not part of npm test):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_trust7.py [http://localhost:8799] [output folder]
# Remediation 12 conversion (comprehensive closure, 9 December 2026). Each R11 state and what replaced it:
#   automatically matched: removed (R-D6: no automatic decision). A statute whose own title names the organisation still
#     waits for the member; the page never says "matched automatically" and nothing is stored as an automatic match;
#     after the member's "It is ours" it is worded as confirmed by a member (replaced);
#   member confirmed, needs review (founder statute), rejected (mismatch) and rejected by the member's decision: kept;
#   one question with all sources selected: only the member-decided documents' sentences that the member allowed one at
#     a time ("Choose the sentences the assistant may use") reach the model; nothing of the others, and the page sends
#     passages of the usable documents only (replaced: allowance per sentence);
#   the Serbian states, the Serbian decided card and the page at 390 px (kept, with the R12 wording).
# The original suite is kept as evidence in the closure output folder (baseline/e2e-original/profile_trust7.py).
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
def seen():
    return json.loads(urllib.request.urlopen(BASE + "/__seen").read())

DOCS = {
    "statut-auto.txt": "Statut Udruženja Zeleni Most\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.",
    "izvestaj-clan.txt": "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. U 2025. godini udruženje je organizovalo sajam volontera i dvanaest akcija čišćenja obala.",
    "statut-osnivac.txt": "Statut Udruženja Plavi Talas\n\nOsnivač udruženja je Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje Plavi Talas ima 77 volontera i program Zelene ulice.",
    "statut-drugi.txt": "Statut Udruženja Plavi Talas\n\nUdruženje Plavi Talas, matični broj 28999999, sedište Čačak, Republika Srbija. Udruženje ima 41 volontera i vodi letnju školu plivanja.",
    "izvestaj-odbijen.txt": "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Kancelarija je preseljena, a tribina o klimi okupila je sto dvadeset roditelja.",
}
for n, t in DOCS.items(): open(f"{OUT}/{n}", "w", encoding="utf-8").write(t)
q = lambda v, e: {"value": v, "evidence": e}
ZM = lambda: {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
              "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
def answer_for(text):
    if "Osnivač udruženja" in text:   # the model takes the founder named in another association's statute for the subject
        return {"identity": ZM(), "fields": {"volunteers": {"value": 77, "evidence": "Udruženje Plavi Talas ima 77 volontera", "confidence": "high"}}, "missing": []}
    if "matični broj 28999999" in text:
        return {"identity": {"legalName": q("Udruženje Plavi Talas", "Udruženje Plavi Talas, matični broj 28999999"), "registrationNumber": q("MB 28999999", "Udruženje Plavi Talas, matični broj 28999999"),
                "registeredOffice": q("Čačak", "sedište Čačak"), "country": q("RS", "Republika Srbija")}, "fields": {"volunteers": {"value": 41, "evidence": "Udruženje ima 41 volontera", "confidence": "high"}}, "missing": []}
    if "matični broj 28123456" in text:
        f = {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}} if "8 zaposlenih" in text else {}
        return {"identity": ZM(), "fields": f, "missing": []}
    return {"identity": {}, "fields": {}, "missing": []}
GOOD = ("ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a u 2025. godini organizovalo je sajam volontera i dvanaest akcija čišćenja obala, "
        "uz učešće mladih, nastavnika i roditelja iz Kraljeva i okoline tokom cele godine.\nQUOTES:\n- Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.\nGAPS: none")
PROBES = ["77 volontera", "Zelene ulice", "41 volontera", "letnju školu plivanja", "sto dvadeset roditelja"]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    def on_extract(route):
        body = json.loads(route.request.post_data or "{}")
        post("/__script", {"answers": [answer_for(body.get("text", ""))]})
        route.continue_()
    link = post("/api/auth/request", {"email": "trust7-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo"}, "baseVersion": v})
    pg.route("**/api/orgs/*/extract", on_extract)
    def set_lang(lang):
        api("PATCH", "/me", {"lang": lang}); pg.evaluate("(l) => localStorage.setItem('konkursi.lang', JSON.stringify(l))", lang)
    def upload(name, lang="en"):
        pg.goto(f"{BASE}/?lang={lang}#org/{oid}/documents"); pg.reload(); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
        pg.set_input_files("#oiFile", f"{OUT}/{name}")
        card = pg.locator(".oi-card.fill, .oi-card.idn-box", has_text=name)
        card.first.wait_for(timeout=60000); pg.wait_for_timeout(800)
        return card.first
    def profile_page(lang="en"):
        set_lang(lang)
        pg.goto(f"{BASE}/?lang={lang}#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(1000)
    def state_of(name):
        row = pg.locator("#asSrc label.as-doc", has_text=name)
        sp = row.locator("[data-asstate]")
        return sp.get_attribute("data-asstate"), sp.get_attribute("data-asdecision"), row.inner_text()
    prof0 = lambda: api("GET", f"/orgs/{oid}")["j"]["profile"]

    def allow(name, want):
        row = pg.locator("#asSrc label.as-doc", has_text=name)
        if row.locator("[data-assent]").count() == 0: return 0, []
        row.locator("[data-assent]").click(); pg.wait_for_timeout(500)
        items = pg.locator("#asSrc .as-sent:not([hidden]) li[data-assi]"); n = items.count(); done = []
        for i in range(n):
            li = items.nth(i); t = li.locator(".quote").inner_text()
            if want(t): li.locator("[data-asatt]").click(); pg.wait_for_timeout(400); done.append((t, li.locator("[data-asattmsg]").inner_text()))
        row.locator("[data-assent]").click(); pg.wait_for_timeout(200)
        return n, done

    # 1. A statute whose own title names the organisation: Remediation 12 records no automatic decision; the member decides.
    card = upload("statut-auto.txt")
    ctext = card.inner_text()
    step("own-title statute: waits for the member's decision; the page never says matched automatically", (card.locator(".idn-box").count() == 1 or "idn-box" in (card.get_attribute("class") or "")) and card.locator('[data-iddec="same"]').count() == 1 and "Matched automatically" not in ctext, ctext[:300])
    srcs = prof0().get("_sources", {})
    step("own-title statute: nothing stored as an automatic match", not any(x.get("decision") == "matched" for x in srcs.values()), srcs)
    card.locator('[data-iddec="same"]').click(); pg.wait_for_timeout(1500)
    step("own-title statute: the member's decision is stored; nothing is filled by it", sum(1 for x in prof0().get("_sources", {}).values() if x.get("decision") == "same") == 1 and prof0().get("employees") is None)

    # 2. Member confirmed: no own legal-name evidence; the member decides "It is ours".
    card = upload("izvestaj-clan.txt")
    step("member: a document without own legal-name evidence waits for a decision (identity box)", (card.locator(".idn-box").count() == 1 or "idn-box" in (card.get_attribute("class") or "")) and card.locator('[data-iddec="same"]').count() == 1, card.inner_text()[:300])
    card.locator('[data-iddec="same"]').click(); pg.wait_for_timeout(1500)
    srcs = prof0().get("_sources", {})
    step("member: stored as the member's decision", sum(1 for x in srcs.values() if x.get("decision") == "same") == 2, srcs)

    # 3. Needs review: another association's statute naming us as its founder, with our number.
    before = prof0()
    card = upload("statut-osnivac.txt")
    after = prof0()
    step("needs review: not matched, identity box with the decision buttons", (card.locator(".idn-box").count() == 1 or "idn-box" in (card.get_attribute("class") or "")) and card.locator('[data-iddec="same"]').count() == 1, card.inner_text()[:300])
    step("needs review: nothing filled (volunteers, employees unchanged), no matched record", after.get("volunteers") == before.get("volunteers") and after.get("employees") == before.get("employees")
         and not any(x.get("decision") == "matched" for x in after.get("_sources", {}).values()), {k: after.get(k) for k in ["volunteers", "employees"]})

    # 4. Rejected: another organisation's own statute (mismatch); a document the member marks as another organisation.
    card = upload("statut-drugi.txt")
    step("rejected: another organisation's statute is a mismatch and fills nothing", (card.locator(".idn-box").count() == 1 or "idn-box" in (card.get_attribute("class") or "")) and prof0().get("volunteers") is None, card.inner_text()[:300])
    card = upload("izvestaj-odbijen.txt")
    card.locator('[data-iddec="different"]').click(); pg.wait_for_timeout(1500)
    step("rejected: the member's 'another organisation' decision is stored", sum(1 for x in prof0().get("_sources", {}).values() if x.get("decision") == "different") == 1)

    # The states on the assistant's source list, in English.
    profile_page("en")
    sa, da, ta = state_of("statut-auto.txt"); sm, dm, tm = state_of("izvestaj-clan.txt"); so, _, to = state_of("statut-osnivac.txt"); sd, _, td = state_of("statut-drugi.txt"); sr_, _, tr_ = state_of("izvestaj-odbijen.txt")
    step("EN own-title statute: usable after the member's decision, 'confirmed as yours by a member', never 'matched automatically'", sa == "usable" and da == "same" and "confirmed as yours by a member" in ta and "matched automatically" not in ta, ta)
    step("EN member confirmed: usable, 'confirmed as yours by a member'", sm == "usable" and dm == "same" and "confirmed as yours by a member" in tm, tm)
    step("EN needs review: waiting for a decision, not used, with the button to decide", so == "undecided" and "not used" in to and pg.locator("#asSrc label.as-doc", has_text="statut-osnivac.txt").locator("[data-asopen]").count() == 1, to)
    step("EN rejected (mismatch): names another organisation, not used", sd == "mismatch" and "names another organisation" in td and "not used" in td, td)
    step("EN rejected (member decision): marked as another organisation, not used", sr_ == "different" and "another organisation" in tr_ and "not used" in tr_, tr_)
    step("EN only the usable documents offer the sentence choice", all(pg.locator("#asSrc label.as-doc", has_text=n).locator("[data-assent]").count() == (1 if n in ("statut-auto.txt", "izvestaj-clan.txt") else 0) for n in DOCS))
    pg.screenshot(path=f"{OUT}/1-states-en.png", full_page=False)

    # One question with every source selected: only the sentences the member allowed, of the usable documents.
    n1, d1 = allow("statut-auto.txt", lambda t: "8 zaposlenih" in t)
    n2, d2 = allow("izvestaj-clan.txt", lambda t: "sajam volontera" in t)
    step("assistant: one sentence allowed in each usable document", len(d1) == 1 and len(d2) == 1 and all("Allowed" in m for _, m in d1 + d2), [d1, d2])
    post("/__script", {"answers": [GOOD]})
    n0 = len(seen()); asked = []
    pg.on("request", lambda r: asked.append(json.loads(r.post_data or "{}")) if r.url.endswith("/assistant") and r.method == "POST" else None)
    pg.fill("#asQ", "Koliko zaposlenih i volontera ima udruženje i šta radi tokom godine?"); pg.click("#asAskForm button[type=submit]"); pg.wait_for_timeout(2500)
    sent = json.dumps(seen()[n0:], ensure_ascii=False)
    step("assistant: one model call with the two allowed sentences", len(seen()) - n0 == 1 and "8 zaposlenih" in sent and "sajam volontera" in sent, sent[:300])
    step("assistant: nothing of the needs-review or rejected documents reaches the model", not any(w in sent for w in PROBES), [w for w in PROBES if w in sent])
    step("assistant: a sentence of a usable document that was not allowed does not reach the model", "Republika Srbija. Udruženje ima 8" not in sent and "matični broj 28123456, sedište Kraljevo" not in sent, "")
    sent_src = sorted({x.get("source") for r in asked for x in r.get("passages", [])})
    step("assistant: the page sends passages of the two usable documents only", sent_src == ["izvestaj-clan.txt", "statut-auto.txt"], sent_src)

    # Serbian.
    profile_page("sr")
    sa, _, ta = state_of("statut-auto.txt"); sm, _, tm = state_of("izvestaj-clan.txt"); so, _, to = state_of("statut-osnivac.txt"); sd, _, td = state_of("statut-drugi.txt"); sr_, _, tr_ = state_of("izvestaj-odbijen.txt")
    step("SR statut s naslovom: 'član je potvrdio da je vaše', never 'automatski prepoznato'", sa == "usable" and "član je potvrdio da je vaše" in ta and "automatski prepoznato" not in ta, ta)
    step("SR potvrdio član: 'član je potvrdio da je vaše'", sm == "usable" and "član je potvrdio da je vaše" in tm, tm)
    step("SR čeka odluku: 'čeka vašu odluku', 'ne koristi se'", so == "undecided" and "čeka vašu odluku" in to and "ne koristi se" in to, to)
    step("SR odbijeno: 'navodi drugu organizaciju (odbijeno)'", sd == "mismatch" and "navodi drugu organizaciju (odbijeno)" in td and "ne koristi se" in td, td)
    step("SR odbijeno odlukom člana: 'označeno kao druga organizacija'", sr_ == "different" and "označeno kao druga organizacija" in tr_, tr_)
    pg.screenshot(path=f"{OUT}/2-states-sr.png", full_page=False)
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/documents"); pg.reload(); pg.wait_for_timeout(2000)
    rid = [x["id"] for x in api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"] if x["sourceName"] == "statut-auto.txt"][0]
    opener = pg.locator(f'[data-open="{rid}"]')
    if opener.count(): opener.first.click(); pg.wait_for_timeout(1500)
    dtext = pg.locator("#oiReview").inner_text() if pg.locator("#oiReview").count() else pg.locator("main").inner_text()
    step("SR documents page: the member's decision is worded 'Potvrdili ste…'; never 'Automatski prepoznato'", "Potvrdili ste da se ovaj izvor odnosi na vašu organizaciju" in dtext and "Automatski prepoznato" not in dtext, dtext[:300])

    mob = ctx.new_page(); mob.set_viewport_size({"width": 390, "height": 844}); mob.on("pageerror", lambda e: errors.append(str(e)))
    mob.goto(f"{BASE}/?lang=sr#org/{oid}/profile"); mob.wait_for_selector("#asSrc [data-asstate]", timeout=20000); mob.wait_for_timeout(1200)
    step("390 px Serbian: five sources shown, no horizontal overflow", mob.locator("#asSrc [data-asstate]").count() == 5 and mob.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    mob.screenshot(path=f"{OUT}/3-mobile-sr.png", full_page=False)
    step("no page errors", not errors, errors[:3])
    b.close()

passed = sum(1 for x in log if x["ok"])
print(f"{passed} of {len(log)} steps passed")
json.dump(log, open(f"{OUT}/profile_trust7.json", "w"), ensure_ascii=False, indent=1)
sys.exit(0 if passed == len(log) else 1)
