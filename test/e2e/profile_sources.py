# Browser test of the assistant's document sources after security remediation 5 (F2, F3, F7) (not part of npm test):
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_sources.py [http://localhost:8799] [output folder]
# Checked:
#   F2  a document longer than six parts: the page reads six; the assistant's sources say how much was read; a question
#       whose words are only in the unread rest sends nothing of it; the rest sent directly is refused before the model;
#   F3  a document added only to the assistant is "not read and checked yet", has no "It is ours" button and gives the
#       model nothing; "Read and check" reads it like the Documents page, then it is used; the API refuses "same" for an
#       unread document;
#   F7  after the profile's seat changes, the document is "identity details changed" and gives the model nothing; "Check
#       again" opens the Documents page with the note and the decision buttons; in English and Serbian, at 390 px.
# Remediation 12 conversion (comprehensive closure, 9 December 2026). Each R11 check and what replaced it:
#   F2  six parts read, the annex never; the member decides the document (R11: matched automatically) and allows
#       sentences one at a time; a question about the annex sends nothing of it; the annex sent directly is refused
#       (kept, with the member's decision and allowance);
#   F3  an added document is "not read and checked yet" and gives nothing; the API refuses "same" for it; after "Read
#       and check", the member's decision and an allowed sentence, that sentence is used (kept, with the decision and
#       allowance; R11 matched it automatically);
#   F7  the seat changes: both documents need a decision again and give nothing; "Check again" opens the decision; one
#       decided again is usable and its earlier allowances no longer count; the other still waits (kept);
#   Serbian and 390 px (kept).
# The original suite is kept as evidence in the closure output folder (baseline/e2e-original/profile_sources.py).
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

# Remediation 7 (A6-1): the documents carry a report title, the positive subject evidence an automatic match now needs.
H1 = "Godišnji izveštaj Udruženja Zeleni Most za 2025\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
# Remediation 9 (A7-4): each filler sentence refers to the organisation by its legal form ("Udruženje …"). A sentence that
# names no organisation ("Radionica broj 5 u Kraljevu okupila je …", as before) is no longer the organisation's own on its
# own, so the questions below would reach no source text and leave the scripted answers unused.
FILL = "Udruženje je u Kraljevu održalo radionicu broj {} za učenike osnovne škole i nastavnike biologije, uz čišćenje obale Ibra i sadnju drveća."
paras = [H1]; i = 1
while sum(len(p) + 2 for p in paras) < 100000: paras.append(FILL.format(i)); i += 1
TAIL = "Prilog 3. Statut udruženja Plavi Talas iz Čačka, matični broj 28999999. Plavi Talas ima 77 volontera i partnere Grad Čačak i Fondaciju Sever, i sprovodi program Zelene ulice."
LONG = "\n\n".join(paras + [TAIL])
open(f"{OUT}/godisnji-izvestaj-dugacak.txt", "w", encoding="utf-8").write(LONG)
OWN = H1 + "\n\nUdruženje je u 2025. godini organizovalo dvanaest akcija čišćenja obala reka i sajam volontera u Kraljevu za mlade iz cele opštine."
open(f"{OUT}/plan-rada.txt", "w", encoding="utf-8").write(OWN)
q = lambda v, e: {"value": v, "evidence": e}
def answer_for(text):
    if "matični broj 28123456" in text:
        return {"identity": {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
                "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}, "fields": {"employees": {"value": 8, "evidence": "Udruženje ima 8 zaposlenih", "confidence": "high"}}, "missing": []}
    return {"identity": {}, "fields": {}, "missing": []}
GOOD = ("ENOUGH: yes\nANSWER: Udruženje ima osam zaposlenih koji vode radionice o zaštiti reka u školama, a rad se odvija iz sedišta u Kraljevu gde udruženje okuplja mlade, nastavnike i roditelje "
        "oko zajedničkih akcija čišćenja obala i edukacije o vodi, uz podršku lokalnih škola i institucija tokom cele godine.\nQUOTES:\n- Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama.\nGAPS: none")
PROBES = ["77 volontera", "Fondaciju Sever", "28999999", "Prilog 3"]   # words of the annex that the questions below do not contain

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    parts_sent = []
    def on_extract(route):
        body = json.loads(route.request.post_data or "{}")
        parts_sent.append({"part": body.get("part"), "parts": body.get("parts"), "text": body.get("text", "")})
        post("/__script", {"answers": [answer_for(body.get("text", ""))]})
        route.continue_()
    link = post("/api/auth/request", {"email": "sources-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo"}, "baseVersion": v})
    pg.route("**/api/orgs/*/extract", on_extract)

    def allow(name, want):
        row = pg.locator("#asSrc label.as-doc", has_text=name)
        row.locator("[data-assent]").click(); pg.wait_for_timeout(500)
        items = pg.locator("#asSrc .as-sent:not([hidden]) li[data-assi]"); n = items.count(); done = []; texts = []
        for i in range(n):
            li = items.nth(i); t = li.locator(".quote").inner_text(); texts.append(t)
            if want(t): li.locator("[data-asatt]").click(); pg.wait_for_timeout(400); done.append((t, li.locator("[data-asattmsg]").inner_text()))
        row.locator("[data-assent]").click(); pg.wait_for_timeout(200)
        return texts, done
    def ask(question):
        post("/__script", {"answers": [GOOD]})
        n0 = len(seen())
        pg.fill("#asQ", question); pg.click("#asAskForm button[type=submit]"); pg.wait_for_timeout(2500)
        return json.dumps(seen()[n0:], ensure_ascii=False), len(seen()) - n0

    # F2. A long document: six parts read, the annex at the end never; the member decides it.
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/godisnji-izvestaj-dugacak.txt")
    pg.wait_for_selector(".oi-card.fill", timeout=90000); pg.wait_for_timeout(800)
    sent_text = "".join(x["text"] for x in parts_sent)
    step("F2: the page sent six parts and none of the annex", len(parts_sent) == 6 and all(x["parts"] == 6 for x in parts_sent) and "Plavi Talas" not in sent_text, [(x["part"], len(x["text"])) for x in parts_sent])
    step("F2: the Documents page says only the first parts are analysed", "only the first 6 parts" in pg.locator("main").inner_text(), pg.locator("main").inner_text()[:200])
    step("F2: nothing is stored as an automatic match; the member is asked", not api("GET", f"/orgs/{oid}")["j"]["profile"].get("_sources") and pg.locator('[data-iddec="same"]').count() == 1)
    pg.click('[data-iddec="same"]'); pg.wait_for_timeout(1500)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    src = pg.locator("#asSrc").inner_text()
    step("F2: the assistant's sources: confirmed as yours by a member, and how much was read", "confirmed as yours by a member" in src and pg.locator("#asSrc [data-aspartial]").count() == 1 and "the rest is not used" in src, src[:400])
    texts, done = allow("godisnji-izvestaj-dugacak.txt", lambda t: "radionicu broj 3 " in t or "8 zaposlenih" in t)
    step("F2: the sentence list offers the read parts only (not the annex); two sentences allowed", len(done) == 2 and not any("Plavi Talas" in t or "Prilog 3" in t for t in texts), [len(texts), done])
    sent, calls = ask("Koliko volontera ima Plavi Talas i šta je program Zelene ulice?")
    step("F2: a question about the annex sends nothing of it", not any(w in sent for w in PROBES), sent[:200])
    h = next(k for k in api("GET", f"/orgs/{oid}")["j"]["profile"]["_sources"]).split(":", 1)[1]
    n0 = len(seen())
    forged = api("POST", f"/orgs/{oid}/assistant", {"lang": "sr", "question": "Koliko volontera?", "passages": [{"source": "godisnji-izvestaj-dugacak.txt", "hash": h, "text": TAIL}]})
    step("F2: the annex sent directly is refused before the model", forged["status"] == 409 and len(seen()) == n0 and any(x.get("why") == "not_in_released_part" for x in forged["j"].get("excluded", [])), forged)
    pg.screenshot(path=f"{OUT}/1-long-document-en.png", full_page=False)

    # F3. A document added only to the assistant.
    pg.set_input_files("#asFile", f"{OUT}/plan-rada.txt"); pg.wait_for_timeout(2000)
    row = pg.locator("#asSrc label.as-doc", has_text="plan-rada.txt")
    step("F3: the added document is 'not read and checked yet', with 'Read and check', no 'It is ours' and no sentence choice",
         "not read and checked yet" in row.inner_text() and row.locator("[data-asread]").count() == 1 and row.locator('[data-assrc="same"]').count() == 0 and row.locator("[data-assent]").count() == 0, row.inner_text())
    unread = api("POST", f"/orgs/{oid}/sources", {"kind": "document", "hash": "plan-neprocitan-1", "name": "plan-rada.txt", "decision": "same"})
    step("F3: the API refuses 'same' for a document never read", unread["status"] == 409 and unread["j"].get("error") == "document_not_read", unread)
    sent, calls = ask("Koliko akcija čišćenja obala je organizovano i šta je sajam volontera?")
    step("F3: before reading, the model receives nothing of the added document", "za mlade iz cele opštine" not in sent and "dvanaest akcija" not in sent, sent[:200])
    parts_sent.clear()
    row.locator("[data-asread]").click()
    pg.wait_for_function("() => { const l = [...document.querySelectorAll('#asSrc label.as-doc')].find((x) => x.textContent.includes('plan-rada.txt')); return l && l.querySelector('[data-asstate=undecided]'); }", timeout=60000)
    row = pg.locator("#asSrc label.as-doc", has_text="plan-rada.txt")
    step("F3: 'Read and check' read it like the Documents page; it now waits for the member's decision", len(parts_sent) == 1 and "waiting for your decision" in row.inner_text() and row.locator("[data-asopen]").count() == 1, row.inner_text())
    rid = [x["id"] for x in api("GET", f"/orgs/{oid}/extractions")["j"]["extractions"] if x["sourceName"] == "plan-rada.txt"][0]
    row.locator("[data-asopen]").click(); pg.wait_for_selector('.idn-box [data-iddec="same"]', timeout=20000); pg.wait_for_timeout(600)
    pg.click('.idn-box [data-iddec="same"]'); pg.wait_for_timeout(1500)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    texts, done = allow("plan-rada.txt", lambda t: "za mlade iz cele opštine" in t)
    step("F3: after the decision the member allows one sentence", len(done) == 1 and "Allowed" in done[0][1], done)
    sent, calls = ask("Koliko akcija čišćenja obala je organizovano i šta je sajam volontera (ponovo)?")
    step("F3: after reading, deciding and allowing, its sentence is used", "za mlade iz cele opštine" in sent, sent[:200])
    pg.screenshot(path=f"{OUT}/2-added-document-en.png", full_page=False)

    # F7. The seat changes: the decisions no longer apply; "Check again" opens the decision.
    prof = api("GET", f"/orgs/{oid}")["j"]
    put = api("PUT", f"/orgs/{oid}/profile", {"profile": {"city": "Valjevo"}, "baseVersion": prof["version"]})
    step("F7: the member changes the seat (a profile save)", put["status"] == 200, put)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    src = pg.locator("#asSrc").inner_text()
    step("F7: after the seat changed, the documents need a decision again", pg.locator("#asSrc [data-asstate=identity_review]").count() == 2 and "identity details changed" in src, src[:600])
    sent, calls = ask("Koliko zaposlenih ima udruženje i šta radi?")
    step("F7: nothing of them reaches the model", calls == 0 and "8 zaposlenih" not in sent, pg.locator("#asMsg").inner_text()[:200])
    pg.locator("#asSrc label.as-doc", has_text="plan-rada.txt").locator("[data-asrecheck]").click()
    pg.wait_for_selector(".idn-box", timeout=20000); pg.wait_for_timeout(800)
    box = pg.locator(".idn-box").inner_text()
    step("F7: 'Check again' opens the Documents page with the note and the decision buttons", "changed after this document was confirmed" in box and pg.locator('.idn-box [data-iddec="same"]').count() == 1, box[:300])
    pg.screenshot(path=f"{OUT}/3-identity-review-en.png", full_page=False)
    pg.click('.idn-box [data-iddec="same"]'); pg.wait_for_timeout(1500)
    st = api("GET", f"/orgs/{oid}/sources?keys=" + ",".join(["doc:" + h] + ["doc:" + k[4:] for k in api("GET", f"/orgs/{oid}")["j"]["profile"]["_sources"] if k != "doc:" + h]))["j"]["states"]
    step("F7: decided again: usable; the other document still waits", sorted(x["state"] for x in st.values()) == ["identity_review", "usable"], st)
    pg.goto(f"{BASE}/?lang=en#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    sent, calls = ask("Koliko akcija čišćenja obala je organizovano posle promene sedišta?")
    step("F7: the allowance made under the earlier seat no longer counts", "za mlade iz cele opštine" not in sent and calls == 0, calls)

    # Serbian and 390 px.
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/profile"); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    src = pg.locator("#asSrc").inner_text()
    step("Serbian: states with correct diacritics", "pročitano; član je potvrdio da je vaše" in src and "podaci o identitetu vaše organizacije su promenjeni" in src and "Proveri ponovo" in src, src[:400])
    mob = ctx.new_page(); mob.set_viewport_size({"width": 390, "height": 844}); mob.on("pageerror", lambda e: errors.append(str(e)))
    mob.goto(f"{BASE}/?lang=sr#org/{oid}/profile"); mob.wait_for_selector("#asSrc [data-asstate]", timeout=20000); mob.wait_for_timeout(1200)
    step("390 px Serbian: sources shown, no horizontal overflow", mob.locator("#asSrc [data-asstate]").count() >= 2 and mob.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    mob.screenshot(path=f"{OUT}/4-mobile-sr.png", full_page=True)
    api("PATCH", "/me", {"lang": "en"})
    step("no page errors", not errors, errors[:3])
    json.dump(log, open(f"{OUT}/profile_sources.json", "w"), indent=1, ensure_ascii=False)
    b.close()
print(f"\n{sum(1 for x in log if x['ok'])} of {len(log)} steps passed")
sys.exit(0 if all(x["ok"] for x in log) else 1)
