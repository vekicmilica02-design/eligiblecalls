"""python3 test/deploy_needed_test.py — which data refreshes need a Cloudflare Pages build (ingest/deploy_needed.py)."""
import json, os, subprocess, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "ingest"))
import deploy_needed as D

def run(*a, cwd): subprocess.run(a, cwd=cwd, check=True, capture_output=True)

with tempfile.TemporaryDirectory() as d:
    run("git", "init", "-q", "-b", "main", cwd=d)
    run("git", "config", "user.email", "t@example.org", cwd=d); run("git", "config", "user.name", "t", cwd=d)
    os.makedirs(os.path.join(d, "site", "data"))
    w = lambda p, s: open(os.path.join(d, p), "w").write(s)
    calls = {"generated": "2026-11-29T14:17:30Z", "calls": [{"id": "A", "deadline": "2027-01-01", "verified": "2026-11-28"}]}
    w("site/data/calls.json", json.dumps(calls)); w("site/data/audit.md", "Imported 2026-11-29 14:17 Brussels\n- 448 calls\n")
    run("git", "add", "-A", cwd=d); run("git", "commit", "-q", "-m", "Data refresh 1", cwd=d)
    old = os.getcwd(); os.chdir(d)
    try:
        # only timestamps changed
        calls["generated"] = "2026-11-29T16:17:34Z"; calls["calls"][0]["verified"] = "2026-11-29"
        w("site/data/calls.json", json.dumps(calls)); w("site/data/audit.md", "Imported 2026-11-29 16:17 Brussels\n- 448 calls\n")
        run("git", "add", "-A", cwd=d)
        assert D.material_changes() == [], D.material_changes()
        assert D.decide([], 2.0)[0] == "skip"
        assert D.decide([], 6.5)[0] == "build", "the deployed data must not grow older than 6 hours"
        assert D.decide([], None)[0] == "build"
        age = D.hours_since_last_build(now=time.time())
        assert age is not None and age < 1, age
        # a real change: a deadline moved
        calls["calls"][0]["deadline"] = "2027-02-01"; w("site/data/calls.json", json.dumps(calls)); run("git", "add", "-A", cwd=d)
        assert D.material_changes() == ["site/data/calls.json"]
        assert D.decide(["site/data/calls.json"], 0.5)[0] == "build"
        # a new file (a new call page) always counts
        os.makedirs("site/call/B"); w("site/call/B/index.html", "<p>B</p>"); run("git", "add", "-A", cwd=d)
        assert "site/call/B/index.html" in D.material_changes()
        # skipped commits do not count as builds
        run("git", "commit", "-q", "-m", "[CF-Pages-Skip] Data refresh 2", cwd=d)
        assert D.hours_since_last_build(now=time.time() + 7200) >= 2
    finally:
        os.chdir(old)
print("deploy_needed: 9 checks passed")
