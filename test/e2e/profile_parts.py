# Browser test of documents whose parts name different organisations (R1) and registration labels (N1) (not part of
# npm test):   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_parts.py [http://localhost:8799] [output folder]
# A long document is uploaded on the Documents page; the page splits it into parts. Its first section is the
# organisation's own (MB 28123456, Kraljevo); the second states the organisation's name with another number (MB 28999999,
# Čačak) and one sentence about another association; the third names another association (MB 28999999). The local
# server's model is scripted per part (POST /__script) from the text of each part the page sends.
# Remediation 12 conversion (comprehensive closure, 9 December 2026). The R11 journey and what replaced each part:
#   - upload in parts; nothing added; the identity box names the disagreement (kept; the box reads the server's identity
#     comparison, restored in this phase);
#   - "It is our organisation": part 1 released, the other parts held. R11 added part 1's value at once; Remediation 12
#     adds nothing: part 1's value is a claim with its own Confirm, the held parts' values are not confirmable, and the
#     held parts are listed with one approval each (the list was lost in the R12 card and is restored in this phase);
#   - the assistant reads part 1 only: the member allows part 1's sentence (the sentence list offers released parts
#     only); nothing of parts 2 and 3 is sent; part 2 sent directly is refused (kept, with the allowance);
#   - approving part 2: R11 added its value unverified, marked with part 2, left it out of "Confirm all" and confirmed it
#     on its own. Remediation 12: approval adds nothing; part 2's own value is a claim confirmed on its own, keeping its
#     part; the other association's fact is not confirmable, with its reason in words; its sentence cannot be allowed;
#     part 2's own sentence can (replaced; "Confirm all" removed);
#   - an interrupted upload: its values are listed as not confirmable because not every part was read (replaced: there
#     is no "Fill now");
#   - Serbian and 390 px (kept, with the held-parts list instead of the removed profile badge).
# The original suite is kept as evidence in the closure output folder (baseline/e2e-original/profile_parts.py).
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

H1 = "Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
# Remediation 12 Phase C (11 December 2026, audit F-02, architecture review RC4 and A10-6): the part's identity block no
# longer widens the anchors, so "Udruženje ima 77 volontera", right after the sentence with the other number and seat, is
# no longer the organisation's own (node test C-PC-J1 asserts the original wording). The fact sentence now names the
# organisation, so part 2 still holds an own value and sentence and every step below keeps its meaning.
H2 = "Udruženje Zeleni Most, matični broj 28999999, sedište Čačak. Udruženje Zeleni Most ima 77 volontera koji vode akcije sadnje drveća. Partner Udruženje Plavi Talas osnovano je 2001. godine u Čačku."
H3 = "Plavi Talas, matični broj 28999999, organizuje letnji kamp za 120 dece svake godine na obali Zapadne Morave."
def section(head, filler, n=16000):
    paras = [head]
    i = 1
    while sum(len(p) + 2 for p in paras) < n:
        paras.append(filler.format(i)); i += 1
    return "\n\n".join(paras)
DOC = "\n\n".join([
    section(H1, "Radionica broj {} u Kraljevu okupila je učenike osnovne škole i nastavnike biologije oko čišćenja obale Ibra."),
    section(H2, "Volonterska akcija broj {} u Čačku obuhvatila je sadnju drveća u parku i uređenje dečjeg igrališta."),
    section(H3, "Smena kampa broj {} na Zapadnoj Moravi trajala je sedam dana uz sportske i kreativne radionice za decu."),
])
open(f"{OUT}/izvestaj-zeleni-most.txt", "w", encoding="utf-8").write(DOC)
q = lambda v, e: {"value": v, "evidence": e}
def answer_for(text):
    idn, fields = {}, {}
    if "matični broj 28123456" in text:
        idn = {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "matični broj 28123456"),
               "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}
        fields["employees"] = {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}
    elif "Zeleni Most, matični broj 28999999, sedište Čačak" in text:
        # another MB (written with another label) and seat next to the organisation's name, and another association's fact
        idn = {"registrationNumber": q("Matični broj 28999999", "matični broj 28999999"), "registeredOffice": q("Čačak", "sedište Čačak")}
        fields["volunteers"] = {"value": 77, "evidence": "Udruženje Zeleni Most ima 77 volontera", "confidence": "high"}
        fields["yearEstablished"] = {"value": 2001, "evidence": "Partner Udruženje Plavi Talas osnovano je 2001. godine", "confidence": "high"}
    elif "organizuje letnji kamp" in text:
        idn = {"registrationNumber": q("28999999", "matični broj 28999999")}
        fields["targetGroups"] = {"value": ["children"], "evidence": "letnji kamp za 120 dece", "confidence": "high"}
    return {"identity": idn, "fields": fields, "missing": []}
GOOD = ("ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje "
        "oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.\nGAPS: none")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    parts_sent = []
    def on_extract(route):
        body = json.loads(route.request.post_data or "{}")
        parts_sent.append({"part": body.get("part"), "parts": body.get("parts"), "chars": len(body.get("text", ""))})
        post("/__script", {"answers": [answer_for(body.get("text", ""))]})
        route.continue_()
    link = post("/api/auth/request", {"email": "parts-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo"}, "baseVersion": v})
    v0 = api("GET", f"/orgs/{oid}")["j"]["version"]

    # 1. Upload: the page sends the document in parts; nothing is added, the identity box names the disagreement.
    pg.route("**/api/orgs/*/extract", on_extract)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/izvestaj-zeleni-most.txt")
    pg.wait_for_selector(".idn-box", timeout=60000); pg.wait_for_timeout(800)
    n_parts = len(parts_sent)
    step("the page sent the document in parts", n_parts >= 3 and all(x["parts"] == n_parts for x in parts_sent), parts_sent)
    box = pg.locator(".idn-box").inner_text()
    after = api("GET", f"/orgs/{oid}")["j"]
    step("before a decision nothing is added", after["version"] == v0 and "employees" not in after["profile"] and "volunteers" not in after["profile"])
    step("identity box: parts state different identity details (both MBs named)", "Parts of this source state different identity details" in box and "28999999" in box, box[:400])
    pg.screenshot(path=f"{OUT}/1-identity-conflict-en.png", full_page=False)

    def allow(name, want):
        row = pg.locator("#asSrc label.as-doc", has_text=name)
        row.locator("[data-assent]").click(); pg.wait_for_timeout(500)
        items = pg.locator("#asSrc .as-sent:not([hidden]) li[data-assi]"); n = items.count(); done = []; texts = []
        for i in range(n):
            li = items.nth(i); t = li.locator(".quote").inner_text(); texts.append(t)
            if want(t): li.locator("[data-asatt]").click(); pg.wait_for_timeout(400); done.append((t, li.locator("[data-asattmsg]").inner_text()))
        row.locator("[data-assent]").click(); pg.wait_for_timeout(200)
        return texts, done
    def claims(): return {c["field"]: c for c in api("GET", f"/orgs/{oid}/claims")["j"]["claims"]}

    # 2. "It is our organisation": part 1 released, the other parts held back; the decision adds nothing.
    pg.click('[data-iddec="same"]'); pg.wait_for_selector(".oi-card.fill [data-claims] li", timeout=20000); pg.wait_for_timeout(800)
    card = pg.locator(".oi-card.fill").first.inner_text()
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    key = next(k for k, s in prof.get("_sources", {}).items() if s.get("conflict"))
    conflict = prof["_sources"][key]["conflict"]
    step("after \"same\": only part 1 agrees; the others are held back", conflict["parts"].get("1") == "agrees" and all(st != "agrees" for n, st in conflict["parts"].items() if n != "1") and conflict["parts"].get("2") == "conflicting", conflict["parts"])
    cl = claims()
    step("the decision adds nothing; part 1's value has its own Confirm; the held parts' values are not confirmable",
         prof.get("employees") is None and "volunteers" not in prof and cl["employees"]["state"] == "pending" and cl["volunteers"]["reason"] == "held_part" and cl["targetGroups"]["reason"] in ("held_part", "other_organisation")
         and pg.locator('.oi-card.fill [data-cconfirm="employees"]').count() == 1 and pg.locator('.oi-card.fill [data-cconfirm="volunteers"]').count() == 0, {k: (cl[k]["state"], cl[k].get("reason")) for k in ["employees", "volunteers", "targetGroups"]})
    step("card lists the held-back parts with an approve button each, and no 'Use anyway'",
         "Held back: parts of this document" in card and pg.locator("[data-approve-part]").count() == n_parts - 1 and pg.locator('[data-take]').count() == 0, card[:500])
    pg.click('.oi-card.fill [data-cconfirm="employees"]'); pg.wait_for_timeout(1800)
    m1 = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"].get("employees", {})
    step("Confirm on part 1's value: member_confirmed, part 1", api("GET", f"/orgs/{oid}")["j"]["profile"].get("employees") == 8 and m1.get("trust") == "member_confirmed" and m1.get("parts") == [1], m1)
    pg.screenshot(path=f"{OUT}/2-held-parts-en.png", full_page=True)

    # 3. The assistant reads part 1 only; the server refuses part 2 sent directly.
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(1500)
    src = pg.locator("#asSrc").inner_text()
    step("assistant sources: the document is confirmed with its held-back parts named", "izvestaj-zeleni-most.txt" in src and "held back" in src, src[:300])
    texts, done = allow("izvestaj-zeleni-most.txt", lambda t: "8 zaposlenih" in t)
    step("the sentence list offers part 1's sentences only; the member allows one", len(done) == 1 and not any("77 volontera" in t or "Plavi Talas" in t or "letnji kamp" in t for t in texts), [len(texts), done])
    post("/__script", {"answers": [GOOD]})
    n0 = len(seen())
    pg.fill("#asQ", "Koliko zaposlenih i volontera ima udruženje?"); pg.click("#asAskForm button[type=submit]"); pg.wait_for_timeout(2500)
    sent = json.dumps(seen()[n0:], ensure_ascii=False)
    step("assistant: part 1's allowed sentence sent to the model, nothing of parts 2 and 3", "8 zaposlenih" in sent and "77 volontera" not in sent and "Plavi Talas" not in sent and "letnji kamp" not in sent, sent[:200])
    h = key[4:]
    forged = api("POST", f"/orgs/{oid}/assistant", {"lang": "sr", "question": "Koliko volontera?", "passages": [{"source": "izvestaj-zeleni-most.txt", "hash": h, "text": H2}]})
    step("server: part 2 sent directly is refused", forged["status"] == 409 and any(x.get("why") == "conflicting_part" for x in forged["j"].get("excluded", [])), forged)

    # 4. Approve part 2: its own value becomes a claim confirmed on its own; the other association's fact is not confirmable.
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_timeout(1500)
    if pg.locator('[data-approve-part="2"]').count() == 0: pg.locator(f'[data-open="{conflict["run"]}"]').first.click(); pg.wait_for_timeout(1000)
    v_before = api("GET", f"/orgs/{oid}")["j"]["version"]
    pg.click('[data-approve-part="2"]'); pg.wait_for_timeout(1800)
    prof = api("GET", f"/orgs/{oid}")["j"]["profile"]
    cl = claims()
    step("part 2 approved: nothing is added by the approval; its own value is a pending claim; part 3 stays held",
         "volunteers" not in prof and cl["volunteers"]["state"] == "pending" and cl["targetGroups"].get("reason") in ("held_part", "other_organisation") and pg.locator('[data-approve-part="3"]').count() == 1 and pg.locator('[data-approve-part="2"]').count() == 0, {k: (cl[k]["state"], cl[k].get("reason")) for k in ["volunteers", "targetGroups", "yearEstablished"]})
    main = pg.locator(".oi-card.fill").first.inner_text()
    step("part 2 approved: the other association's fact is not confirmable, the reason is shown, no 'Use anyway'",
         cl["yearEstablished"]["state"] == "rejected" and "the sentence is about another organisation" in main and pg.locator('[data-cconfirm="yearEstablished"]').count() == 0 and pg.locator('[data-take]').count() == 0, main[:400])
    pg.click('.oi-card.fill [data-cconfirm="volunteers"]'); pg.wait_for_timeout(1800)
    m = api("GET", f"/orgs/{oid}")["j"]["profile"]["_meta"].get("volunteers", {})
    step("single explicit confirmation of part 2's value: member_confirmed, its part kept", api("GET", f"/orgs/{oid}")["j"]["profile"].get("volunteers") == 77 and m.get("trust") == "member_confirmed" and m.get("parts") == [2], m)
    pg.screenshot(path=f"{OUT}/2b-other-organisation-fact-en.png", full_page=True)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(1500)
    texts, done = allow("izvestaj-zeleni-most.txt", lambda t: "77 volontera" in t or "Plavi Talas" in t)
    ok77 = [m for t, m in done if "77 volontera" in t]; okpt = [m for t, m in done if "Plavi Talas" in t]
    step("after approval: part 2's own sentence can be allowed; the other association's sentence is refused", ok77 and "Allowed" in ok77[0] and okpt and "Allowed" not in okpt[0], done)
    post("/__script", {"answers": [GOOD]})
    n0 = len(seen())
    a2 = api("POST", f"/orgs/{oid}/assistant", {"lang": "sr", "question": "Koliko volontera ima udruženje?", "passages": [{"source": "izvestaj-zeleni-most.txt", "hash": h, "text": H2}]})
    sent = json.dumps(seen()[n0:], ensure_ascii=False)
    step("assistant after approval: part 2's allowed sentence is sent, the other association's sentence is not",
         a2["status"] == 200 and "77 volontera" in sent and "Plavi Talas" not in sent and any(x.get("why") == "not_attested" for x in a2["j"].get("excluded", [])), [a2["status"], a2["j"].get("excluded")])
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(1200)
    step("profile: both values confirmed, no Confirm all", pg.locator("#stConfirmAll").count() == 0 and len(pg.evaluate("() => [...document.querySelectorAll('#oiProfile .prov.ok')].map((x) => x.textContent)")) >= 2)
    pg.screenshot(path=f"{OUT}/3-profile-en.png", full_page=False)

    # 5. An interrupted upload: part 1 of 3 only; its values are not confirmable because not every part was read.
    post("/__script", {"answers": [answer_for(H1 + " Dodatni tekst prvog dela dokumenta o radu udruženja u školama.")]})
    x = api("POST", f"/orgs/{oid}/extract", {"sourceName": "prekinuto.txt", "text": H1 + " Dodatni tekst prvog dela dokumenta o radu udruženja u školama.", "part": 1, "parts": 3, "sourceHash": "prekinuto-upload"})
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.reload(); pg.wait_for_timeout(1500)
    pg.locator(f'[data-open="{x["j"]["id"]}"]').click(); pg.wait_for_timeout(1500)
    itxt = pg.locator("#oiReview").inner_text()
    r = api("POST", f"/orgs/{oid}/extractions/{x['j']['id']}/identity", {"decision": "same"})
    step("interrupted upload: no Confirm; the page says not every part was read; the decision is refused", "not every part was read" in itxt and pg.locator("#oiReview [data-cconfirm]").count() == 0 and r["status"] == 409, [itxt[:300], r])

    # 6. Serbian, desktop and 390 px.
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#oiProfile", timeout=20000); pg.wait_for_timeout(1500)
    step("Serbian: assistant sources name the held-back parts", "zadržan" in pg.locator("#asSrc").inner_text(), pg.locator("#asSrc").inner_text()[:200])
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/documents"); pg.wait_for_timeout(1500)
    run_id = conflict["run"]
    pg.locator(f'[data-open="{run_id}"]').click(); pg.wait_for_timeout(1000)
    txt = pg.locator("main").inner_text()
    step("Serbian: held-back parts and their approve buttons", "Zadržano: delovi ovog dokumenta" in txt and "Deo 3 se odnosi na našu organizaciju" in txt, txt[:300])
    pg.screenshot(path=f"{OUT}/4-held-parts-sr.png", full_page=True)
    mob = ctx.new_page(); mob.set_viewport_size({"width": 390, "height": 844}); mob.on("pageerror", lambda e: errors.append(str(e)))
    mob.goto(f"{BASE}/?lang=sr#org/{oid}/documents"); mob.wait_for_timeout(2000)
    mob.locator(f'[data-open="{run_id}"]').click(); mob.wait_for_timeout(1000)
    step("390 px Serbian: held-back parts shown, no horizontal overflow", "Zadržano" in mob.locator("main").inner_text() and mob.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    mob.screenshot(path=f"{OUT}/5-mobile-sr.png", full_page=True)
    api("PATCH", "/me", {"lang": "en"}); mob.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('en'))")
    mob.goto(f"{BASE}/?lang=en#org/{oid}/documents"); mob.wait_for_timeout(2000)
    mob.locator(f'[data-open="{run_id}"]').click(); mob.wait_for_timeout(1000)
    step("390 px English: held-back part 3 shown, no horizontal overflow", "Held back" in mob.locator("main").inner_text() and mob.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    mob.screenshot(path=f"{OUT}/6-mobile-en.png", full_page=True)
    step("no page errors", not errors, errors[:3])
    json.dump(log, open(f"{OUT}/profile_parts.json", "w"), indent=1, ensure_ascii=False)
    b.close()
print(f"\n{sum(1 for x in log if x['ok'])} of {len(log)} steps passed")
sys.exit(0 if all(x["ok"] for x in log) else 1)
