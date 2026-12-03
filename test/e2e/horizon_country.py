# Horizon Europe country eligibility in a browser: a Serbian organisation, synthetic Horizon Europe topics, and a stored
# AI check that read "Member States or Associated Countries" as "Serbia is not an EU Member State" (the production
# defect of 1 Dec 2026). The call list, the official-check file and the stored AI checks are replaced in the browser,
# so the result does not depend on the live data and no model is called.
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/horizon_country.py [output folder]
# Needs Python Playwright and Chrome (/usr/bin/google-chrome).
import copy, json, sys, urllib.request
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8799"; OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/e2e"; log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": detail}); print(("ok  " if ok else "FAIL"), name, detail)
def get(path): return json.loads(urllib.request.urlopen(BASE + path).read())
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls", "origin": BASE}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())

GA_B = "Unless otherwise provided for in the specific call/topic conditions, only legal entities forming a consortium are eligible to participate in actions provided that the consortium includes, as beneficiaries, three legal entities independent from each other and each established in a different country as follows: – at least one independent legal entity established in a Member State; and – at least two other independent legal entities, each established in different Member States or Associated Countries."
RESTRICT = "Participation is limited to legal entities established in Member States, Iceland and Norway and the following additional associated countries: Canada, Israel, Republic of Korea, New Zealand, Switzerland, and the United Kingdom."
THEME = dict(title="Trustworthy artificial intelligence for public administrations",
             description="Research and innovation actions on trustworthy artificial intelligence, data and digital services for public administrations and energy networks.",
             keywords=["artificial intelligence", "digital services", "public administration", "energy networks"], sectors=["digital", "innovation", "research", "energy"])
SYN = {
  "HORIZON-SYN-STANDARD": dict(THEME, rs=["Y", 1], conditions="Eligible countries: described in Annex B of the Work Programme General Annexes."),
  "HORIZON-SYN-STANDARD-2": dict(THEME, rs=["Y", 1], conditions="Eligible countries: described in Annex B of the Work Programme General Annexes."),
  "HORIZON-SYN-RESTRICTED": dict(THEME, rs=["N", 2], conditions=RESTRICT),
  "HORIZON-SYN-COORD": dict(THEME, rs=["Y", 1], conditions="The coordinator must be a legal entity established in an EU Member State."),
  "HORIZON-SYN-OCEAN": dict(THEME, rs=["Y", 1], conditions="Eligible countries: described in Annex B of the Work Programme General Annexes."),
}
REASONS = ["", "Associated to Horizon Europe.", "Participation is limited to Member States, Iceland, Norway and named associated countries; Serbia is not among them."]
def build_list():
    data = get("/data/list.json")
    tpl = next(c for c in data["calls"] if c.get("status") == "open" and c.get("nextDeadline") and c.get("kind") == "1")
    calls = []
    for cid, s in SYN.items():
        c = copy.deepcopy(tpl)
        c.update(id=cid, callId=cid, title=s["title"], callTitle="", programme="HORIZON", programmeName="Horizon Europe", description=s["description"],
                 descriptionTruncated=False, conditions=s["conditions"], conditionsTruncated=False, keywords=s["keywords"], sectors=s["sectors"],
                 applicants=["organisation"], applicantNote="Any eligible legal entity, unless the call conditions say otherwise.",
                 partnership="consortium", partnershipNote="", typesOfAction=[], tags=[], url="https://example.org/" + cid, ruleSource="programme-list" if s["rs"][0] == "Y" else "call",
                 eligibility={"RS": s["rs"], "DE": ["Y", 0], "NO": ["Y", 1]}, reasons=REASONS, funding={"maxPerGrant": 3000000})
        calls.append(c)
    data["calls"] = calls
    return data
# The stored AI checks as the server kept them before the fix: the country condition failed (first call) or left open
# with "RS, which is not a Member State" (second call); the restricted topic's fail is correct.
def checks(version):
    def row(cid, result, quote, reason, summary):
        return {"callId": cid, "profileVersion": version, "source": {"title": "Portal topic conditions and General Annex B", "url": "https://example.org/ga", "verified": "2026-12-01"},
                "conditions": [{"id": "c1", "condition": "Eligible countries", "quote": quote, "appliesTo": "applicant", "result": result, "field": "country", "reason": reason}],
                "summary": summary, "lang": "en", "at": 1795694608334, "model": "test"}
    return {"checks": [
        row("HORIZON-SYN-STANDARD", "fail", GA_B, "Serbia is not an EU Member State.", "The organisation is not eligible because Serbia is not an EU Member State."),
        row("HORIZON-SYN-STANDARD-2", "unknown", GA_B, "The organisation is established in RS, which is not a Member State.", ""),
        dict(row("HORIZON-SYN-COORD", "fail", "The coordinator must be a legal entity established in an EU Member State.", "Serbia is not an EU Member State.", ""),
             conditions=[{"id": "c1", "condition": "Coordinator established in a Member State", "quote": "The coordinator must be a legal entity established in an EU Member State.", "appliesTo": "coordinator", "result": "fail", "field": "country", "reason": "Serbia is not an EU Member State."}]),
        row("HORIZON-SYN-RESTRICTED", "fail", RESTRICT, "Serbia is not among the listed countries.", "Serbia is not eligible for this restricted topic."),
        # The production report of 3 Dec 2026 (HORIZON-MISS-2027-03-OCEAN-04): the country condition under no field, and
        # the consortium composition and minimum number of partners left open because the profile "does not show" them.
        dict(row("HORIZON-SYN-OCEAN", "unknown", GA_B, "", "Potentially eligible: verification required."), conditions=[
            {"id": "c1", "condition": "Eligible countries", "quote": "described in Annex B of the Work Programme General Annexes.", "appliesTo": "applicant", "result": "unknown", "field": "", "reason": "The organisation's country of establishment is RS, which is not a Member State or Associated Country."},
            {"id": "c2", "condition": "Consortium composition", "quote": GA_B, "appliesTo": "consortium", "result": "unknown", "field": "", "reason": "The organisation's profile does not provide information on the consortium composition."},
            {"id": "c3", "condition": "Minimum number of partners", "quote": GA_B, "appliesTo": "all", "result": "unknown", "field": "partnerCountries", "reason": "The organisation's profile does not provide information on the number of partners."},
            {"id": "c4", "condition": "Eligible countries", "quote": GA_B, "appliesTo": "consortium", "result": "unknown", "field": "partnerCountries", "reason": "The profile does not provide information on the countries of all consortium members."}]),
    ]}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    posts = []; pg.on("request", lambda r: posts.append(r.url) if r.method == "POST" and "/official-checks" in r.url else None)
    LIST = build_list()
    ctx.route("**/data/list.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LIST)))
    ctx.route("**/data/calls.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LIST)))
    def elig(route):
        e = json.loads(route.fetch().text())
        entry = {"kind": "horizon", "status": "verified", "title": "Portal topic conditions and General Annex B", "verified": "2026-12-01",
                 "conditions": [{"type": "minApplicants", "value": 3, "ref": "HE-GA-B"}, {"type": "minCountries", "value": 3, "ref": "HE-GA-B"}], "framework": "HE-GA-B", "hasText": True}
        e["calls"] = {k: entry for k in SYN}
        route.fulfill(status=200, content_type="application/json", body=json.dumps(e))
    ctx.route("**/org/eligibility.json*", elig)
    link = post("/api/auth/request", {"email": "horizon-country@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }")
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", link.split("#signin=")[1])
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    oid = api("POST", "/orgs", {"name": "Digitalni Servisi d.o.o. (test)"})["j"]["id"]
    prof = {"name": "Digitalni Servisi d.o.o. (test)", "orgType": "company", "country": "RS", "city": "Novi Sad", "yearEstablished": 2009, "employees": 120,
            "description": "Fictional Serbian company: trustworthy artificial intelligence, data and digital services for public administrations and energy networks; applied research and innovation.",
            "objectives": "Artificial intelligence, digital services, research and innovation.", "activityAreas": ["digital", "innovation", "research", "energy"],
            "targetGroups": ["adults", "smes"], "euFunding": "partner", "partnerCountries": ["HR", "SI", "DE"]}
    sv = api("PUT", f"/orgs/{oid}/profile", {"profile": prof, "baseVersion": 1}); step("profile saved", sv["status"] == 200, json.dumps(sv["j"])[:300])
    version = api("GET", f"/orgs/{oid}")["j"]["version"]
    STORED = checks(version)
    ctx.route(f"**/api/orgs/{oid}/official-checks", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(STORED)) if r.request.method == "GET" else r.continue_())

    pg.goto(f"{BASE}/#org/{oid}/matching/all"); pg.wait_for_selector("article.match-card", timeout=30000); pg.wait_for_timeout(800)
    cards = pg.evaluate("""() => [...document.querySelectorAll('article.match-card')].map((a) => ({ id: (a.querySelector('h3 a').getAttribute('href') || '').split('/').pop(),
        status: ((a.querySelector('.mc-meta .st') || {}).className || '').replace('st ', ''), score: parseInt(a.querySelector('.scn').textContent, 10), off: a.querySelector('.sc').classList.contains('sc-off'), text: a.innerText }))""")
    by = {c["id"]: c for c in cards}
    step("five synthetic Horizon topics listed", sorted(by) == sorted(SYN), str(sorted(by)))
    oc = by["HORIZON-SYN-OCEAN"]
    step("OCEAN-04 case, card: eligible, nothing to verify, consortium rules counted apart", oc["status"] == "eligible" and "To verify" not in oc["text"] and "0 to verify" in oc["text"] and "2 for the consortium" in oc["text"] and "not a Member State" not in oc["text"], oc["text"][:400].replace("\n", " "))
    step("coordinator-only rule: the call is not rejected", by["HORIZON-SYN-COORD"]["status"] != "ineligible", by["HORIZON-SYN-COORD"]["status"])
    step("standard topics: not ineligible despite the stored AI 'not an EU Member State' fail", by["HORIZON-SYN-STANDARD"]["status"] != "ineligible" and by["HORIZON-SYN-STANDARD-2"]["status"] != "ineligible", str({k: by[k]["status"] for k in by}))
    step("standard topics: high thematic score kept, not greyed", all(by[k]["score"] >= 70 and not by[k]["off"] for k in ["HORIZON-SYN-STANDARD", "HORIZON-SYN-STANDARD-2"]), str({k: by[k]["score"] for k in by}))
    step("restricted topic (Serbia not among the named countries): ineligible, greyed", by["HORIZON-SYN-RESTRICTED"]["status"] == "ineligible" and by["HORIZON-SYN-RESTRICTED"]["off"], by["HORIZON-SYN-RESTRICTED"]["status"])
    pg.screenshot(path=f"{OUT}/hc-01-matching.png", full_page=True)

    pg.goto(f"{BASE}/#org/{oid}/matching/high"); pg.wait_for_timeout(1500)
    ids = pg.evaluate("() => [...document.querySelectorAll('article.match-card h3 a')].map((a) => a.getAttribute('href').split('/').pop())")
    step("70%+ filter: the standard topics and the coordinator-only one, not the restricted one", sorted(ids) == ["HORIZON-SYN-COORD", "HORIZON-SYN-OCEAN", "HORIZON-SYN-STANDARD", "HORIZON-SYN-STANDARD-2"], str(ids))

    pg.goto(f"{BASE}/#org/{oid}/match/HORIZON-SYN-STANDARD"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    body = pg.inner_text("main") if pg.locator("main").count() else pg.inner_text("body")
    off = pg.inner_text(".oi-card.off")
    step("report: AI country condition met, with Serbia not an EU Member State but in the list, other conditions separate", pg.locator(".off-list .res.pass").count() == 1 and "Serbia is not an EU Member State, but the official list of participating countries of this programme includes it (Associated to Horizon Europe): the country condition is met. The other conditions of the call are checked separately." in off, off[:500].replace("\n", " "))
    step("report: the AI's own reading is shown as replaced", "The AI's reading, replaced by the list: Serbia is not an EU Member State." in off, "")
    step("report: the AI summary built on that reading is not shown", "not eligible because Serbia is not an EU Member State" not in off and "rested on its reading of the country condition" in off, "")
    role = pg.evaluate("() => { const h = [...document.querySelectorAll('main *')].find((x) => x.children.length === 0 && /^Possible role/.test(x.textContent.trim())); return h ? h.parentElement.innerText : ''; }")
    step("report: status eligible, coordinator and partner possible", "Eligible" in body.split("Mandatory eligibility: can you apply?")[1][:200] and "Coordinator possible" in role.replace(":", "").replace("\n", " ") and "Partner possible" in role.replace(":", "").replace("\n", " "), (body.split("Mandatory eligibility: can you apply?")[1][:120] + " || " + role).replace("\n", " "))
    pg.screenshot(path=f"{OUT}/hc-02-report-standard.png", full_page=True)

    pg.goto(f"{BASE}/#org/{oid}/match/HORIZON-SYN-OCEAN"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    body = pg.inner_text("main") if pg.locator("main").count() else pg.inner_text("body")
    off = pg.inner_text(".oi-card.off")
    res = pg.evaluate("() => [...document.querySelectorAll('.off-list .res')].map((x) => x.textContent)")
    step("OCEAN-04 case, report: eligible countries met twice, the two consortium rules as consortium requirements", res == ["Met", "Consortium requirement", "Consortium requirement", "Met"], str(res))
    step("OCEAN-04 case, report: status eligible, no 'to verify' row", "Eligible" in body.split("Mandatory eligibility: can you apply?")[1][:200] and pg.locator("table .res.unknown").count() == 0, body.split("Mandatory eligibility: can you apply?")[1][:160].replace("\n", " "))
    step("OCEAN-04 case, report: the consortium requirement explained, the AI's note kept", "This is a requirement for the consortium the project will form, not a condition on your organisation" in off and "The AI's note: The organisation's profile does not provide information on the consortium composition." in off, "")
    pg.screenshot(path=f"{OUT}/hc-02b-report-ocean.png", full_page=True)

    pg.goto(f"{BASE}/#org/{oid}/match/HORIZON-SYN-RESTRICTED"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    off = pg.inner_text(".oi-card.off")
    step("report, restricted topic: the AI fail is kept and its summary shown", pg.locator(".off-list .res.fail").count() == 1 and "Serbia is not eligible for this restricted topic." in off, off[:300].replace("\n", " "))
    pg.screenshot(path=f"{OUT}/hc-03-report-restricted.png", full_page=True)

    api("PATCH", "/me", {"lang": "sr"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('sr'))")
    pg.goto(f"{BASE}/?lang=sr#org/{oid}/match/HORIZON-SYN-STANDARD"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    off = pg.inner_text(".oi-card.off")
    step("Serbian: the corrected condition in Serbian", "Srbija nije država članica EU, ali se nalazi na zvaničnoj listi zemalja učesnica ovog programa (Pridružena programu Horizont Evropa): uslov o državi je ispunjen. Ostali uslovi poziva proveravaju se posebno." in off and "Tumačenje AI modela, zamenjeno listom" in off and "Associated to Horizon Europe" not in off, off[:500].replace("\n", " "))
    pg.screenshot(path=f"{OUT}/hc-04-report-sr.png", full_page=True)

    pg.goto(f"{BASE}/?lang=sr#org/{oid}/match/HORIZON-SYN-OCEAN"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    res = pg.evaluate("() => [...document.querySelectorAll('.off-list .res')].map((x) => x.textContent)")
    step("Serbian, OCEAN-04 case: Ispunjen and Uslov za konzorcijum", res == ["Ispunjen", "Uslov za konzorcijum", "Uslov za konzorcijum", "Ispunjen"] and "Za proveru" not in pg.inner_text(".oi-card.off"), str(res))
    pg.screenshot(path=f"{OUT}/hc-04b-report-ocean-sr.png", full_page=True)

    pg.goto(f"{BASE}/?lang=sr#org/{oid}/match/HORIZON-SYN-COORD"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    off = pg.inner_text(".oi-card.off")
    step("Serbian, coordinator-only rule: noted as coordinator only", "Ovaj uslov važi samo za koordinatora" in off, off[:300].replace("\n", " "))
    api("PATCH", "/me", {"lang": "en"}); pg.evaluate("() => localStorage.setItem('konkursi.lang', JSON.stringify('en'))")
    pg.goto(f"{BASE}/?lang=en#org/{oid}/match/HORIZON-SYN-COORD"); pg.wait_for_selector(".off-list", timeout=20000); pg.wait_for_timeout(800)
    body = pg.inner_text("main") if pg.locator("main").count() else pg.inner_text("body")
    role = pg.evaluate("() => { const h = [...document.querySelectorAll('main *')].find((x) => x.children.length === 0 && /^Possible role/.test(x.textContent.trim())); return h ? h.parentElement.innerText : ''; }").replace(":", "").replace("\n", " ")
    step("coordinator-only rule: coordinator not possible, partner possible", "Coordinator not possible" in role and "Partner possible" in role, role)
    step("no untranslated check codes on the report", "off.ai" not in body and "aiFix" not in body and "role.aiCoordinator" not in body, "")
    step("coordinator-only rule: explained on the report", "This condition applies to the coordinator only: your organisation can still take part as a partner." in pg.inner_text(".oi-card.off"), "")
    pg.screenshot(path=f"{OUT}/hc-05-report-coordinator.png", full_page=True)

    step("no official check was started (stored checks exist for every call)", not posts, str(posts))
    step("no page errors", not errors, "; ".join(errors)[:300])
    json.dump(log, open(f"{OUT}/hc-log.json", "w"), indent=1)
    b.close()
    sys.exit(0 if all(x["ok"] for x in log) else 1)
