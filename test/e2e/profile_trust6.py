# Browser test of security remediation 6 (A5-1, A5-4, A5-5, A5-11, A5-12) (not part of npm test):
#   ORG_AI_PER_USER=200 node test/e2e/server.mjs 8799 &   then   python3 test/e2e/profile_trust6.py [http://localhost:8799] [output folder]
# Remediation 12 conversion (comprehensive closure, 9 December 2026). Each R11 check and what replaced it:
#   A5-12 the two-part statute: R11 matched it automatically and released its own text to the assistant. Remediation 12:
#         the member decides "It is our organisation" and allows sentences one at a time ("Choose the sentences the
#         assistant may use", added in this phase: the assistant page had no way to allow a sentence that is not a
#         value's quote); the allowed sentences on both sides of the cut reach the model, nothing else does (replaced);
#   A5-5  key changed, key missing, key back (kept);
#   A5-4  seven documents in one question: each read, decided by the member and one sentence allowed; six are used and
#         the page explains the limit (replaced: decision and allowance are the member's);
#   A5-11 the seat changes and changes back: the document needs a new decision and its earlier allowances no longer
#         count; after "Check again", the decision and a new allowance, it is used (kept, with the allowance binding);
#   A5-1  another association's statute naming us in its member list: not matched, nothing filled (kept);
#   Serbian texts with diacritics, and the page at 390 px (kept).
# The original suite is kept as evidence in the closure output folder (baseline/e2e-original/profile_trust6.py).
import json, sys, math, urllib.request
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

# The page's own split (site/org/app.js splitText, estTokens in site/org/lang.js), to place the marker paragraph on the cut.
CHUNK, PART_TOKENS = 14000, 4200
def est(s):
    wide = sum(1 for c in s if ord(c) > 127)
    return math.ceil((len(s) - wide) / 3.6 + wide / 2.2)
def split_text(text):
    parts, i = [], 0
    while i < len(text) and len(parts) < 6:
        end = min(len(text), i + CHUNK)
        for _ in range(8):
            e = est(text[i:end])
            if e <= PART_TOKENS: break
            end = i + math.floor(((end - i) * PART_TOKENS) / e * 0.97)
        ln = end - i
        if end < len(text):
            cut = text.rfind("\n", 0, end)
            if cut > i + ln * 0.6: end = cut
        parts.append(text[i:end]); i = end
    return parts

HEAD = "STATUT UDRUŽENJA ZELENI MOST\n\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Udruženje ima 8 zaposlenih i vodi radionice o zaštiti reka u školama."
# Remediation 9 (A7-4): every line refers to the organisation by its legal form ("Udruženje …"); a line naming no
# organisation ("Red 3 bloka 4: učenici i nastavnici …", as before) is no longer the organisation's own on its own.
LINE = "Udruženje je u redu {} bloka {} sa učenicima i nastavnicima iz Kraljeva čistilo obalu Ibra, sadilo drveće i beležilo vrste ptica u dnevnik volontera."
def block(n, marker=None):
    lines = [LINE.format(k, n) for k in range(10)]
    if marker: lines[5] = f"Udruženje vodi poseban program {marker}: mladi volonteri vode tribine o klimi i sajam razmene semena u mesnim zajednicama."
    return "\n".join(lines)
def long_doc(marker_at):
    return HEAD + "\n\n" + "\n\n".join(block(n, "k%dmarkerx" % n if n == marker_at else None) for n in range(18))
# The block that the cut falls into.
text0 = long_doc(-1); p = split_text(text0); cut = len(p[0])
starts = []; pos = len(HEAD) + 2
for n in range(18): starts.append(pos); pos += len(block(n)) + 2
straddle = max(n for n in range(18) if starts[n] < cut)
LONG = long_doc(straddle)
parts = split_text(LONG)
assert len(parts) == 2 and starts[straddle] < len(parts[0]) < starts[straddle] + len(block(straddle)), (len(parts), len(parts[0]), starts[straddle])
MARK = "k%dmarkerx" % straddle
open(f"{OUT}/statut-dugacak.txt", "w", encoding="utf-8").write(LONG)
OTHER = "Statut Udruženja Plavi Talas, Čačak. Članice mreže su: Udruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija; Udruženje Beli Breg. Udruženje Plavi Talas ima 77 volontera i radi u školama."
open(f"{OUT}/statut-plavi-talas.txt", "w", encoding="utf-8").write(OTHER)
# Remediation 7 (A6-1): the reports carry a title, the positive subject evidence an automatic match now needs.
# Remediation 9 (A7-4): the last sentence refers to the organisation ("udruženja"); before, "Izveštaj broj {} opisuje …"
# named no organisation and is no longer released on its own.
SMALL = "Godišnji izveštaj Udruženja Zeleni Most\nUdruženje Zeleni Most, matični broj 28123456, sedište Kraljevo, Republika Srbija. Izveštaj broj {} udruženja opisuje radionice o zaštiti reka i akcije čišćenja obala u Kraljevu."
for k in range(7): open(f"{OUT}/izvestaj-{k}.txt", "w", encoding="utf-8").write(SMALL.format(k))
q = lambda v, e: {"value": v, "evidence": e}
def answer_for(text):
    if "Članice mreže su" in text:
        return {"identity": {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
                "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}, "fields": {"volunteers": {"value": 77, "evidence": "Udruženje Plavi Talas ima 77 volontera", "confidence": "high"}}, "missing": []}
    if "Udruženje Zeleni Most, matični broj 28123456" in text:
        return {"identity": {"legalName": q("Udruženje Zeleni Most", "Udruženje Zeleni Most, matični broj 28123456"), "registrationNumber": q("MB 28123456", "Udruženje Zeleni Most, matični broj 28123456"),
                "registeredOffice": q("Kraljevo", "sedište Kraljevo"), "country": q("RS", "Republika Srbija")}, "fields": {}, "missing": []}
    return {"identity": {}, "fields": {}, "missing": []}
GOOD = ("ENOUGH: yes\nANSWER: The association runs climate talks and a seed exchange fair in local communities, and young volunteers from Kraljevo clean the banks of the Ibar, plant trees "
        "and record bird species together with pupils and teachers throughout the school year, with the support of local schools.\nQUOTES:\n- mladi volonteri vode tribine o klimi\nGAPS: none")

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    def on_extract(route):
        body = json.loads(route.request.post_data or "{}")
        post("/__script", {"answers": [answer_for(body.get("text", ""))]})
        route.continue_()
    link = post("/api/auth/request", {"email": "trust6-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Udruženje Zeleni Most"})["j"]["id"]
    v = api("GET", f"/orgs/{oid}")["j"]["version"]
    api("PUT", f"/orgs/{oid}/profile", {"profile": {"name": "Udruženje Zeleni Most", "legalName": "Udruženje Zeleni Most", "registrationNumber": "MB 28123456", "city": "Kraljevo", "country": "RS", "orgType": "ngo"}, "baseVersion": v})
    pg.route("**/api/orgs/*/extract", on_extract)
    def ask(question, expect=True):
        if expect: post("/__script", {"answers": [GOOD]})   # queued only when the model is to be asked (a queued answer is never dropped)
        n0 = len(seen())
        pg.fill("#asQ", question); pg.click("#asAskForm button[type=submit]"); pg.wait_for_timeout(2500)
        return json.dumps(seen()[n0:], ensure_ascii=False), len(seen()) - n0
    def profile_page(lang="en"):
        api("PATCH", "/me", {"lang": lang}); pg.evaluate("(l) => localStorage.setItem('konkursi.lang', JSON.stringify(l))", lang)
        pg.goto(f"{BASE}/?lang={lang}#org/{oid}/profile"); pg.reload(); pg.wait_for_selector("#asSrc [data-asstate]", timeout=20000); pg.wait_for_timeout(800)
    def state_of(name):
        row = pg.locator("#asSrc label.as-doc", has_text=name)
        return row.locator("[data-asstate]").get_attribute("data-asstate"), row.inner_text()
    def state_run(name):
        key = [k for k, v in pg.evaluate("async () => { const r = await fetch('/api/orgs/' + location.hash.split('/')[1] + '/extractions', { headers: { 'x-requested-with': 'eligiblecalls' } }); return Object.fromEntries((await r.json()).extractions.map((x) => [x.id, x.sourceName])); }").items() if v == name]
        return key[0] if key else None

    def decide_on_documents():
        pg.wait_for_selector(".idn-box, .oi-card.fill", timeout=90000); pg.wait_for_timeout(800)
        if pg.locator('.idn-box [data-iddec="same"]').count(): pg.click('.idn-box [data-iddec="same"]'); pg.wait_for_timeout(1500)
    def allow(name, want):
        """Open the document's sentence list on the assistant card and allow the sentences for which want(text) is true."""
        row = pg.locator("#asSrc label.as-doc", has_text=name)
        row.locator("[data-assent]").click(); pg.wait_for_timeout(500)
        box = pg.locator("#asSrc .as-sent:not([hidden])")
        items = box.locator("li[data-assi]"); n = items.count(); done = []
        for i in range(n):
            li = items.nth(i); t = li.locator(".quote").inner_text()
            if want(t):
                li.locator("[data-asatt]").click(); pg.wait_for_timeout(400); done.append((t, li.locator("[data-asattmsg]").inner_text()))
        row.locator("[data-assent]").click(); pg.wait_for_timeout(200)
        return n, done

    # A5-12. A document read in two parts; the marker paragraph runs across the cut. Remediation 12: the member decides and
    # allows the sentences of that paragraph one at a time.
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/statut-dugacak.txt")
    decide_on_documents()
    profile_page()
    st, txt = state_of("statut-dugacak.txt")
    step("A5-12: the two-part statute is read, decided by the member and usable", st == "usable" and "confirmed as yours by a member" in txt, txt)
    sent, calls = ask(f"Šta je program {MARK}?", False)
    step("A5-12: before any sentence is allowed nothing reaches the model; the page says why", calls == 0 and MARK not in sent and "No sentence of the chosen sources is allowed yet" in pg.locator("#asMsg").inner_text(), pg.locator("#asMsg").inner_text()[:200])
    tail_line, head_line = parts[0].rstrip().split("\n")[-1], parts[1].lstrip().split("\n")[0]
    n_items, done = allow("statut-dugacak.txt", lambda t: f"bloka {straddle} " in t or MARK in t)
    step("A5-12: the sentence list offers the document's sentences; each allowed one is confirmed", n_items >= 20 and len(done) >= 10 and all("Allowed" in m for _, m in done), [n_items, len(done), [m for _, m in done][:2]])
    sent, calls = ask(f"Šta je program {MARK}?")
    step("A5-12: the allowed sentences on both sides of the part boundary reach the model whole", calls == 1 and MARK in sent and tail_line[:60] in sent and head_line[:60] in sent, [tail_line[:60], head_line[:60], sent[:200]])
    step("A5-12: a sentence that was not allowed does not reach the model", "bloka %d " % (straddle - 3) not in sent, "")
    pg.screenshot(path=f"{OUT}/1-boundary-en.png", full_page=False)
    # a sentence about another organisation cannot be allowed (the server refuses it)
    r = api("POST", f"/orgs/{oid}/extractions/{state_run('statut-dugacak.txt')}/sentences/attest", {"part": 1, "text": "Udruženje Plavi Talas iz Čačka ima 77 volontera u školama."})
    step("A5-12: the server refuses a sentence that is not in the reading", r["status"] == 409 and r["j"].get("error") == "not_attestable", r)

    # A5-5. Read under key 1, checked under key 2, then without a key.
    post("/__key", {"key": 2}); profile_page()
    st, txt = state_of("statut-dugacak.txt")
    step("A5-5: under another key the page says the reading can no longer be checked, with 'Read and check'", st == "fingerprint_invalid" and "can no longer be checked" in txt and pg.locator("#asSrc label.as-doc", has_text="statut-dugacak.txt").locator("[data-asread]").count() == 1, txt)
    sent, calls = ask(f"Šta je program {MARK}?", False)
    step("A5-5: under another key nothing reaches the model", calls == 0 and MARK not in sent, pg.locator("#asMsg").inner_text()[:200])
    post("/__key", {"key": None}); profile_page()
    st, txt = state_of("statut-dugacak.txt")
    step("A5-5: without a key the page says checks are not available", st == "fingerprint_unavailable" and "not available" in txt, txt)
    profile_page("sr")
    st, txt = state_of("statut-dugacak.txt")
    step("A5-5 Serbian: 'nije dostupna' with diacritics", "provera dokumenata trenutno nije dostupna" in txt and "ključa" in txt, txt)
    post("/__key", {"key": 2}); profile_page("sr")
    st, txt = state_of("statut-dugacak.txt")
    step("A5-5 Serbian: 'više ne može da se proveri'", "više ne može da se proveri" in txt and "ključ servera" in txt, txt)
    post("/__key", {"key": 1}); profile_page()
    st, txt = state_of("statut-dugacak.txt")
    sent, calls = ask(f"Šta je program {MARK} (ponovo)?")   # another question: the answer above is stored for 30 days
    step("A5-5: back under key 1: usable again, the allowed sentences count again", st == "usable" and calls == 1 and MARK in sent, [st, calls, pg.locator("#asMsg").inner_text()[:200]])

    # A5-4. Seven documents in one question: each read, decided by the member and one sentence allowed.
    for k in range(7):
        pg.set_input_files("#asFile", f"{OUT}/izvestaj-{k}.txt"); pg.wait_for_timeout(900)
        row = pg.locator("#asSrc label.as-doc", has_text=f"izvestaj-{k}.txt")
        row.locator("[data-asread]").click()
        try:
            pg.wait_for_function("(n) => { const l = [...document.querySelectorAll('#asSrc label.as-doc')].find((x) => x.textContent.includes(n)); return l && l.querySelector('[data-asstate=undecided], [data-asstate=usable]'); }", arg=f"izvestaj-{k}.txt", timeout=30000)
        except Exception:
            print("row after read:", pg.locator("#asSrc label.as-doc", has_text=f"izvestaj-{k}.txt").inner_text().replace("\n", " | "), pg.locator("#asFileMsg").inner_text(), pg.url); raise
        run = state_run(f"izvestaj-{k}.txt")
        api("POST", f"/orgs/{oid}/extractions/{run}/identity", {"decision": "same"})
        profile_page()
        allow(f"izvestaj-{k}.txt", lambda t: "Izveštaj broj" in t)
    pg.locator("#asSrc label.as-doc", has_text="statut-dugacak.txt").locator("[data-asdoc]").uncheck()   # the statute is left out: seven small reports only
    resp = []
    pg.on("response", lambda r: resp.append(r) if r.url.endswith("/assistant") else None)
    sent, calls = ask("Koje radionice i akcije čišćenja obala opisuju izveštaji?")
    note = pg.locator("[data-aslimit]")
    step("A5-4: seven documents: the model is asked once with six, and the page explains the limit", calls == 1 and sum(1 for k in range(7) if f"Izveštaj broj {k} " in sent) == 6 and note.count() >= 1 and "at most 6 documents" in note.first.inner_text(), [calls, note.count(), sum(1 for k in range(7) if f"Izveštaj broj {k} " in sent)])
    pg.screenshot(path=f"{OUT}/2-limit-en.png", full_page=False)
    pg.locator("#asSrc label.as-doc", has_text="statut-dugacak.txt").locator("[data-asdoc]").check()
    for k in range(7): pg.locator("#asSrc label.as-doc", has_text=f"izvestaj-{k}.txt").locator("[data-asdoc]").uncheck()

    # A5-11. The seat changes and changes back.
    for city in ["Valjevo", "Kraljevo"]:
        prof = api("GET", f"/orgs/{oid}")["j"]
        api("PUT", f"/orgs/{oid}/profile", {"profile": {"city": city}, "baseVersion": prof["version"]})
    profile_page()
    st, txt = state_of("statut-dugacak.txt")
    step("A5-11: after Kraljevo -> Valjevo -> Kraljevo the document still needs a decision", st == "identity_review" and "identity details changed" in txt, txt)
    sent, calls = ask(f"Šta je program {MARK}?", False)
    step("A5-11: nothing of it reaches the model", MARK not in sent, calls)
    pg.locator("#asSrc label.as-doc", has_text="statut-dugacak.txt").locator("[data-asrecheck]").click()
    decide_on_documents()
    profile_page()
    st, txt = state_of("statut-dugacak.txt")
    step("A5-11: after 'Check again' the document is decided under the current details and usable", st == "usable", txt)
    sent, calls = ask(f"Šta je program {MARK}?", False)
    step("A5-11: the allowances made under the earlier details no longer count", MARK not in sent and calls == 0, calls)
    allow("statut-dugacak.txt", lambda t: MARK in t)
    sent, calls = ask(f"Šta je program {MARK} (posle nove odluke)?")
    step("A5-11: allowed again under the current details: used", calls == 1 and MARK in sent, calls)
    pg.screenshot(path=f"{OUT}/3-sticky-en.png", full_page=False)

    # A5-1. Another association's statute that lists us as a member.
    prof0 = api("GET", f"/orgs/{oid}")["j"]
    pg.goto(f"{BASE}/?lang=en#org/{oid}/documents"); pg.wait_for_selector("#oiFile", state="attached", timeout=20000); pg.wait_for_timeout(600)
    pg.set_input_files("#oiFile", f"{OUT}/statut-plavi-talas.txt")
    pg.wait_for_selector(".idn-box, .oi-card.fill", timeout=90000); pg.wait_for_timeout(1000)
    prof1 = api("GET", f"/orgs/{oid}")["j"]
    srcs = prof1["profile"].get("_sources", {})
    step("A5-1: the other statute is not matched: nothing filled, no new version, not recorded", prof1["profile"].get("volunteers") is None and prof1["version"] == prof0["version"] and not any(x.get("name") == "statut-plavi-talas.txt" for x in srcs.values()), [prof1["version"], prof0["version"]])
    step("A5-1: the page asks the member to decide", pg.locator(".idn-box").count() >= 1, pg.locator("main").inner_text()[:300])
    pg.screenshot(path=f"{OUT}/4-member-list-en.png", full_page=False)

    # Serbian at 390 px.
    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    mob = ctx.new_page(); mob.set_viewport_size({"width": 390, "height": 844}); mob.on("pageerror", lambda e: errors.append(str(e)))
    mob.goto(f"{BASE}/?lang=sr#org/{oid}/profile"); mob.wait_for_selector("#asSrc [data-asstate]", timeout=20000); mob.wait_for_timeout(1200)
    step("390 px Serbian: sources shown, no horizontal overflow", mob.locator("#asSrc [data-asstate]").count() >= 2 and mob.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"))
    mob.screenshot(path=f"{OUT}/5-mobile-sr.png", full_page=True)
    api("PATCH", "/me", {"lang": "en"})
    step("no page errors", not errors, errors[:3])
    json.dump(log, open(f"{OUT}/profile_trust6.json", "w"), indent=1, ensure_ascii=False)
    b.close()
print(f"\n{sum(1 for x in log if x['ok'])} of {len(log)} steps passed")
sys.exit(0 if all(x["ok"] for x in log) else 1)
