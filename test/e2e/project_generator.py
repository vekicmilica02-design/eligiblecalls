# Project Generator journey in a browser, against the local test server (test/e2e/server.mjs, scripted model).
#   node test/e2e/server.mjs 8799 &   then   python3 test/e2e/project_generator.py [output folder]
# Needs Python Playwright and Chrome (/usr/bin/google-chrome). Writes screenshots and pg-log.json to the output folder.
import json, re, sys, time, urllib.request
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8799"; OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/e2e"; log = []
def step(name, ok, detail=""):
    log.append({"step": name, "ok": bool(ok), "detail": detail}); print(("ok  " if ok else "FAIL"), name, detail)
def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"content-type": "application/json", "x-requested-with": "eligiblecalls", "origin": BASE}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    link = post("/api/auth/request", {"email": "pg-tester@example.org", "accept": True})["devLink"]
    pg.goto(BASE + "/"); pg.wait_for_timeout(1500)
    closeW = "() => { const w = document.getElementById('welcome'); if (w && w.open) w.close(); }"
    pg.evaluate(closeW)
    tok = link.split("#signin=")[1]
    pg.evaluate("async (t) => { await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls' }, body: JSON.stringify({ token: t }) }); }", tok)
    api = lambda m, path, body=None: pg.evaluate("""async ([m, path, body]) => { const r = await fetch('/api' + path, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'eligiblecalls', 'x-ec-client': 'r12-1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() }; }""", [m, path, body])
    me = api("GET", "/me"); step("signed in", me["status"] == 200 and me["j"]["user"]["email"] == "pg-tester@example.org")
    oid = api("POST", "/orgs", {"name": "Udruženje Zelena Dolina (test)"})["j"]["id"]
    prof = {"name": "Udruženje Zelena Dolina (test)", "orgType": "ngo", "country": "RS", "city": "Čačak", "yearEstablished": 2018,
            "description": "Fictional test association: environmental education in schools and river clean-up actions with young volunteers.",
            "activityAreas": ["environment", "education", "youth"], "targetGroups": ["youth", "students"], "employees": 2, "volunteers": 25, "euFunding": "none"}
    r = api("PUT", f"/orgs/{oid}/profile", {"profile": prof, "baseVersion": 1}); step("profile saved (API)", r["status"] == 200, str(r["j"])[:120])
    pg.goto(f"{BASE}/#org/{oid}/ideas"); pg.wait_for_selector(".pg-modes", timeout=20000)
    nav = pg.locator('.oi-nav a[aria-current="page"]').inner_text(); step("nav label renamed", nav.strip() == "Project Generator", nav)
    step("two modes shown", pg.locator(".pg-modes a").count() == 2)
    pg.screenshot(path=f"{OUT}/01-generator-gen-mode.png", full_page=False)
    pg.click('.pg-modes a[href$="/mine"]'); pg.wait_for_selector("#pgForm", timeout=15000)
    pg.fill("#pg-title", "Čista reka Morava")
    pg.fill("#pg-description", "Želimo da sa učenicima dve srednje škole u Čačku čistimo obale Zapadne Morave i da ih učimo o zagađenju plastikom.")
    pg.fill("#pg-targetGroups", "učenici srednjih škola")
    open(f"{OUT}/notes.txt", "w").write("Beleška: akcije čišćenja bi se održavale jednom mesečno, subotom.\n")
    pg.set_input_files("#pg-docs", f"{OUT}/notes.txt"); pg.wait_for_timeout(800)
    step("document read in browser", "notes.txt" in pg.locator("#pgDocsMsg").inner_text(), pg.locator("#pgDocsMsg").inner_text())
    pg.screenshot(path=f"{OUT}/02-submit-form.png", full_page=True)
    pg.click('#pgForm button[data-dev="1"]'); pg.wait_for_selector("#pgView", timeout=30000)
    pid = re.search(r"/p/([0-9a-f]+)", pg.url).group(1)
    chips = pg.locator("#pgView .src-chip").all_inner_texts()
    step("workspace shows sourced fields", {"Your input", "AI suggestion", "To confirm"} <= set(chips), str(sorted(set(chips))))
    x = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]; f = x["fields"]
    step("unsupported 'user' claim downgraded", next(i for i in f["partners"] if "Croatia" in i["t"])["src"] == "confirm")
    step("unsupported 'profile' claim downgraded", next(i for i in f["objectives"] if "every year" in i["t"])["src"] == "confirm")
    step("budget amount marked to confirm", next(i for i in f["budget"] if "EUR" in i["t"])["src"] == "confirm")
    step("submission kept as written", x["input"]["title"] == "Čista reka Morava" and x["input"]["docs"][0]["name"] == "notes.txt")
    step("questions asked", len(x["questions"]) == 2)
    sent = json.loads(urllib.request.urlopen(BASE + "/__seen").read())[-1]
    # Remediation 12 (closure 2026-12-09, A-06, owner decision D15): a document attached to a project is kept and shown but is
    # not model input, because no member attested its sentences. The R11 step expected the document text in the model request.
    step("document kept on the project but not sent to the model", "jednom mesečno" not in sent[1]["content"] and "<submission>" in sent[1]["content"] and "Čista reka Morava" in sent[1]["content"] and "jednom mesečno" in x["input"]["docs"][0]["text"])
    pg.screenshot(path=f"{OUT}/03-workspace.png", full_page=True)
    m_ok = pg.locator(".pg-call").count(); step("matching calls listed", m_ok > 0, f"{m_ok} calls")
    th = pg.locator(".pg-call .pg-scores").first.inner_text(); step("thematic relevance and eligibility shown apart", "Thematic relevance" in th and "Eligibility" in th, th.replace("\n", " ")[:120])
    # answer a question, develop again
    pg.fill("#pgq-0", "Partner iz Hrvatske se još nije javio; za sada nema dogovorenih partnera."); pg.click("#pgQ button[type=submit]"); pg.wait_for_timeout(1200)
    pg.click("#pgDev"); pg.wait_for_timeout(2500)
    x = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]
    conf = [k + ": " + i["t"] for k, v in x["fields"].items() for i in (v if isinstance(v, list) else [v]) if i["src"] == "confirm"]
    step("assumptions still marked after redevelopment", len(conf) >= 2, " / ".join(conf))
    step("answer kept after redevelopment", x["questions"][0]["answer"].startswith("Partner iz Hrvatske"))
    sent = json.loads(urllib.request.urlopen(BASE + "/__seen").read())[-1]
    step("answer sent as the member's input", "Answer: Partner iz Hrvatske" in sent[1]["content"])
    # edit title, confirm an item, restore
    pg.click("#pgEdit"); pg.fill("#pge-title", "Čista Zapadna Morava 2027"); pg.click("#pgEditForm button[type=submit]"); pg.wait_for_timeout(1200)
    x = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]
    step("edit becomes the member's value", x["fields"]["title"]["t"] == "Čista Zapadna Morava 2027" and x["fields"]["title"]["src"] == "user")
    # Remediation 12 (closure 2026-12-09, A-05): the R11 "This is correct" button is removed. It turned generated text into
    # the member's statement without the member writing it. The R12 behaviour tested instead: no confirm control is shown,
    # the API refuses the confirm request (410 confirm_removed) and changes nothing, the assumption stays marked, and a member
    # who agrees with an assumption makes it their own by editing it, which records it as the member's value.
    asm = [(k, j, i["t"]) for k, v in x["fields"].items() for j, i in enumerate(v if isinstance(v, list) else [v]) if i["src"] == "confirm"]
    step("no confirm control on assumptions", pg.locator("[data-confirm]").count() == 0 and pg.locator(".src-chip.src-confirm").count() >= 1, f"{pg.locator('.src-chip.src-confirm').count()} assumption chips")
    nrev = len(x["revisions"]); k0, j0, t0 = asm[0]
    r = api("PATCH", f"/orgs/{oid}/projects/{pid}", {"confirm": [k0 if not isinstance(x["fields"][k0], list) else f"{k0}:{j0}"]})
    y = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]
    step("confirm request refused and nothing changes", r["status"] == 410 and r["j"].get("error") == "confirm_removed" and len(y["revisions"]) == nrev and json.dumps(y["fields"], sort_keys=True) == json.dumps(x["fields"], sort_keys=True), f"{r['status']} {r['j'].get('error')}")
    pg.click("#pgEdit"); ta = pg.locator(f"#pge-{k0}"); lines = ta.input_value().split("\n") if isinstance(x["fields"][k0], list) else [ta.input_value()]
    # review F-08: a small change to an assumption keeps it an assumption (marked edited); only text the member rewrites is theirs
    lines[j0] = lines[j0] + " (provereno)"; ta.fill("\n".join(lines)); pg.click("#pgEditForm button[type=submit]"); pg.wait_for_timeout(1200)
    item = lambda y: y["fields"][k0][j0] if isinstance(y["fields"][k0], list) else y["fields"][k0]
    count = lambda y: sum(1 for v in y["fields"].values() for i in (v if isinstance(v, list) else [v]) if i["src"] == "confirm")
    y = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]; it = item(y)
    step("a small edit keeps the assumption marked", it["src"] == "confirm" and it.get("edited") is True and it["t"].endswith("(provereno)") and count(y) == len(asm), f"{k0}[{j0}] {it['src']}")
    pg.click("#pgEdit"); ta = pg.locator(f"#pge-{k0}"); lines = ta.input_value().split("\n") if isinstance(x["fields"][k0], list) else [ta.input_value()]
    own = "Udruženje ove godine prvi put vodi akcije sa dve škole u Čačku, uz pomoć dvadeset pet volontera."
    lines[j0] = own; ta.fill("\n".join(lines)); pg.click("#pgEditForm button[type=submit]"); pg.wait_for_timeout(1200)
    y = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]; it = item(y)
    step("text the member rewrites becomes the member's statement", it["src"] == "user" and it["t"] == own and it.get("origin") == "member" and count(y) == len(asm) - 1, f"{k0}[{j0}] {it['src']}; assumptions {len(asm)} -> {count(y)}")
    revs = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]["revisions"]; step("every change kept as a version", len(revs) >= 4, str([r["kind"] for r in revs]))
    pg.locator("[data-rev]").last.click(); pg.wait_for_timeout(800); step("an earlier version can be shown", pg.locator(".pg-rev .pg-field").count() > 0)
    pg.locator("[data-target]").first.click(); pg.wait_for_timeout(1200)
    tgt = api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]["target"]; step("target call saved", bool(tgt), tgt or "")
    pg.select_option("#pgStage", "ready"); pg.wait_for_timeout(1000)
    step("stage tracked", api("GET", f"/orgs/{oid}/projects/{pid}")["j"]["project"]["stage"] == "ready")
    pg.screenshot(path=f"{OUT}/04-workspace-after-edits.png", full_page=True)
    # Serbian
    pg.evaluate("document.querySelector('[data-lang=\"sr\"]') && document.querySelector('[data-lang=\"sr\"]').click()"); pg.wait_for_timeout(2000)
    body = pg.locator("#app").inner_text(); step("Serbian page text", "Koncept projekta" in body and "Generator projekata" in body)
    pg.screenshot(path=f"{OUT}/05-workspace-sr.png", full_page=False)
    # mobile
    mob = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True); mp = mob.new_page()
    mp.goto(BASE + "/"); mp.wait_for_timeout(500)
    for c in ctx.cookies(): mob.add_cookies([c])
    mp.goto(f"{BASE}/#org/{oid}/ideas/p/{pid}"); mp.wait_for_selector("#pgView", timeout=20000); mp.wait_for_timeout(800); mp.evaluate(closeW)
    sw = mp.evaluate("document.documentElement.scrollWidth"); step("mobile: no horizontal scroll", sw <= 392, f"scrollWidth {sw}")
    mp.screenshot(path=f"{OUT}/06-workspace-mobile.png", full_page=False)
    # generated idea -> workspace
    pg.evaluate("document.querySelector('[data-lang=\"en\"]') && document.querySelector('[data-lang=\"en\"]').click()"); pg.wait_for_timeout(1000)
    pg.goto(f"{BASE}/#org/{oid}/ideas"); pg.wait_for_selector(".pg-modes", timeout=20000); pg.wait_for_timeout(1500)
    gen = pg.locator("#oiGen")
    if gen.count() and gen.is_enabled():
        gen.click(); pg.wait_for_selector("[data-act=toproject]", timeout=60000)
        step("ideas generated from the profile", pg.locator("article.idea").count() > 0, f"{pg.locator('article.idea').count()} ideas")
        pg.screenshot(path=f"{OUT}/07-generated-ideas.png", full_page=False)
        pg.locator("[data-act=toproject]").first.click(); pg.wait_for_selector("#pgView", timeout=20000)
        y = api("GET", f"/orgs/{oid}/projects/" + re.search(r"/p/([0-9a-f]+)", pg.url).group(1))["j"]["project"]
        step("generated idea opened in workspace, all parts marked AI", y["origin"] == "generated" and all(i["src"] == "ai" for v in y["fields"].values() for i in (v if isinstance(v, list) else [v])))
        step("generated idea keeps its call as target", bool(y["target"]))
        ideas = api("GET", f"/orgs/{oid}/ideas")["j"]["ideas"]; step("call-based ideas list excludes own projects", all(i["callId"] for i in ideas), f"{len(ideas)} ideas")
        pg.screenshot(path=f"{OUT}/08-from-generated.png", full_page=True)
    else:
        step("ideas generation available", False, "button missing or disabled: " + pg.locator(".oi-main").inner_text()[:300])
    step("no script errors on the pages", not errors, "; ".join(errors)[:300])
    b.close()
json.dump(log, open(f"{OUT}/pg-log.json", "w"), indent=1, ensure_ascii=False)
print(sum(1 for x in log if x["ok"]), "of", len(log), "steps passed")
# Remediation 12 (closure 2026-12-09): exit non-zero when a step failed, so a runner cannot read a failed journey as a pass.
sys.exit(0 if log and all(x["ok"] for x in log) else 1)
