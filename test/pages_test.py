"""python3 test/pages_test.py — static call pages, sitemap and removal of closed calls (ingest/pages.py)."""
import json, os, re, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))

def call(i, **kw):
    c = {"id": i, "title": "Call " + i, "programmeName": "Horizon Europe", "status": "open", "nextDeadline": "2027-03-18", "opens": "2026-11-17",
         "url": "https://ec.europa.eu/topic/" + i, "description": "Summary of " + i, "funding": {"maxPerGrant": 1500000, "topicBudget": 6000000, "expectedGrants": 4, "currency": "EUR"},
         "eligibility": {"RS": ["Y", 0], "DE": ["Y", 0], "LI": ["N", 0], "GB": ["C", 0]}, "reasons": ["Participation is limited to ..."]}
    c.update(kw); return c

with tempfile.TemporaryDirectory() as d:
    os.makedirs(os.path.join(d, "data"))
    tax = {"countries": [{"id": "RS", "en": "Serbia"}, {"id": "DE", "en": "Germany"}, {"id": "LI", "en": "Liechtenstein"}, {"id": "GB", "en": "United Kingdom"}]}
    calls = [call("HORIZON-A-01"), call("UKRI-b", status="forthcoming", nextDeadline="2027-01-05T16:00|Europe/London"),
             call("X-CLOSED", status="closed"), call("bad/../id"),
             call("XSS-1", title='Bad <script>alert(1)</script> "quoted" title', description="</script><b>x</b>")]
    json.dump({"calls": calls}, open(os.path.join(d, "data", "calls.json"), "w")); json.dump(tax, open(os.path.join(d, "data", "taxonomy.json"), "w"))
    os.makedirs(os.path.join(d, "call", "OLD-CALL")); open(os.path.join(d, "call", "OLD-CALL", "index.html"), "w").write("old")
    env = {**os.environ, "SITE_DIR": d, "SITE_URL": "https://example.test/"}
    out = subprocess.run([sys.executable, os.path.join(HERE, "..", "ingest", "pages.py")], env=env, capture_output=True, text=True, check=True).stdout
    assert "3 written, 1 removed" in out, out
    assert sorted(os.listdir(os.path.join(d, "call"))) == ["HORIZON-A-01", "UKRI-b", "XSS-1"], "closed, malformed and stale calls have no page"
    h = open(os.path.join(d, "call", "HORIZON-A-01", "index.html")).read()
    assert "<title>Call HORIZON-A-01 (HORIZON-A-01) | Eligible Calls</title>" in h
    assert '<link rel="canonical" href="https://example.test/call/HORIZON-A-01/">' in h
    assert 'property="og:url" content="https://example.test/call/HORIZON-A-01/"' in h
    assert 'href="https://example.test/#c-HORIZON-A-01"' in h, "link into the app"
    assert "Deadline 18 March 2027, 17:00 Brussels time." in h
    assert "up to EUR 1 500 000 per project, EUR 6 000 000 in total, 4 grants expected" in h
    assert re.search(r"<th scope=\"row\">Eligible</th><td>Germany, Serbia</td>", h)
    assert re.search(r"<th scope=\"row\">Not eligible</th><td>Liechtenstein</td>", h)
    ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h).group(1))
    assert ld["@type"] == "WebPage" and ld["breadcrumb"]["itemListElement"][1]["item"] == "https://example.test/call/HORIZON-A-01/"
    u = open(os.path.join(d, "call", "UKRI-b", "index.html")).read()
    assert "Forthcoming" in u and "5 January 2027, 16:00 London time" in u
    x = open(os.path.join(d, "call", "XSS-1", "index.html")).read()
    assert "<script>alert" not in x and "&lt;script&gt;" in x and "&quot;quoted&quot;" in x
    assert x.count("</script>") == 1, "only the JSON-LD block closes a script"
    sm = open(os.path.join(d, "sitemap.xml")).read()
    assert sm.count("<url>") == 4 and "https://example.test/call/UKRI-b/" in sm and "X-CLOSED" not in sm
    before = os.path.getmtime(os.path.join(d, "call", "HORIZON-A-01", "index.html"))
    subprocess.run([sys.executable, os.path.join(HERE, "..", "ingest", "pages.py")], env=env, capture_output=True, check=True)
    assert os.path.getmtime(os.path.join(d, "call", "HORIZON-A-01", "index.html")) == before, "an unchanged page is not rewritten"
print("pages: 17 checks passed")
