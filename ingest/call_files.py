"""Writes one small file per call: site/org/call/<call id>.json.

Each file holds what the organisation features need about one call: the call's record from site/data/index.json, the
country list its eligibility codes refer to, its award criteria (site/org/criteria.json, with the framework a Horizon
Europe call points to), its application form (site/org/forms.json) and its official eligibility entry
(site/org/eligibility.json).

Why: the server functions run on Cloudflare's free plan, which stops a request after 10 ms of CPU. Parsing the full
index (1.2 MB) takes about 50 ms on a fresh server instance, and the criteria and forms files (0.5 MB each) about 25 ms
each, so writing, evaluating or explaining an application failed after every deploy. A call file is a few kilobytes.

Run after build.py, award_criteria.py, eligibility_docs.py and app_forms.py. Files of calls no longer in the index are
removed. A file is rewritten only when its content changed, so unchanged calls make no commit.
"""
import json
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SITE = os.path.join(ROOT, "site")
OUT = os.path.join(SITE, "org", "call")
SAFE = re.compile(r"[^A-Za-z0-9._-]")
READY = "_ready.json"


def file_name(call_id):
    """Same rule as callFileName in src/org/callfile.js."""
    return SAFE.sub("_", call_id) + ".json"


def load(rel, default=None):
    try:
        with open(os.path.join(SITE, rel), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


TEXT_MAX = 12000
LUMP = re.compile(r"form of a lump sum|lump sum grant|funded (?:as|through) a lump sum", re.I)


def guide_sets(guides):
    """(compiled topic patterns, entry) for each set of each EACEA action in the Erasmus+ Programme Guide files."""
    out = []
    for g in guides:
        for a in g.get("centralised") or []:
            for st in a.get("sets") or []:
                e = st.get("eligibility")
                if not e:
                    continue
                pats = [re.compile(r) for r in st.get("topics") or []]
                out.append((pats, {"action": a["id"], "actionName": a.get("name"), "set": st["key"], "setName": st.get("name"), "url": a.get("url"),
                                   "guideYear": g.get("guideYear"), "guideVersion": g.get("guideVersion"), **e}))
    return out


def call_file(c, index, crit, forms, elig, texts=None, conds=None, gsets=None):
    cid = c["id"]
    out = {
        "countries": index.get("countries", []),
        "countryNames": index.get("countryNames", {}),
        "call": c,
        "crit": None,
        "forms": None,
        "elig": None,
    }
    # The full topic text (expected outcomes, scope, mandatory initiatives) from site/data/calls.json. The index keeps
    # an excerpt of about 700 characters only, and the application writer must see every requirement of the call
    # (src/org/proposal.js reads the requirements from this text, site/org/plancheck.js callRequirements).
    t = (texts or {}).get(cid)
    if t:
        out["text"] = t[:TEXT_MAX]
    # Lump sum funding, from the call's conditions (same wording as callLumpSum in site/org/templates.js).
    cond = (conds or {}).get(cid) or ""
    if LUMP.search(cond):
        out["lumpSum"] = True
    e = (crit.get("calls") or {}).get(cid) if crit else None
    if e:
        fws = {}
        if e.get("kind") == "framework" and e.get("framework") in (crit.get("frameworks") or {}):
            fws[e["framework"]] = crit["frameworks"][e["framework"]]
        out["crit"] = {"calls": {cid: e}, "frameworks": fws}
    fc = (forms.get("calls") or {}).get(cid) if forms else None
    if fc:
        # templateFor (site/org/templates.js) uses a form only when the topic page links at most 4; a page listing
        # every Horizon Europe template is a general list, and its form texts are not needed.
        names = fc.get("forms", [])
        files = {f: forms["forms"][f] for f in names if f in (forms.get("forms") or {})} if len(names) <= 4 else {}
        out["forms"] = {"calls": {cid: fc}, "forms": files}
    # Erasmus+ actions run by EACEA: their eligibility in the Programme Guide (who can apply, the consortium, the
    # duration, the maximum grant), read by ingest/erasmus_guide.py. The call documents of these actions are not read.
    for pats, g in gsets or []:
        if any(p.search(cid) for p in pats):
            out["guide"] = g
            break
    el = (elig.get("calls") or {}).get(cid) if elig else None
    if el:
        out["elig"] = {"calls": {cid: el}, "frameworks": elig.get("frameworks") or {}}
    return out


def main():
    index = load("data/index.json")
    if not index or not index.get("calls"):
        print("call_files: no index, nothing written", file=sys.stderr)
        return 1
    crit = load("org/criteria.json", {})
    forms = load("org/forms.json", {})
    elig = load("org/eligibility.json", {})
    full = load("data/calls.json", {})
    rows = full if isinstance(full, list) else (full.get("calls") or [])
    texts = {r["id"]: r.get("description") or "" for r in rows if isinstance(r, dict) and r.get("id") and r.get("description")}
    conds = {r["id"]: r.get("conditions") or "" for r in rows if isinstance(r, dict) and r.get("id") and r.get("conditions")}
    guides = []
    for name in sorted(os.listdir(os.path.join(SITE, "org"))):
        if re.fullmatch(r"erasmus-\d{4}\.json", name):
            g = load("org/" + name)
            if g:
                guides.append(g)
    gsets = guide_sets(guides)
    os.makedirs(OUT, exist_ok=True)
    keep, written = set(), 0
    for c in index["calls"]:
        name = file_name(c["id"])
        keep.add(name)
        body = json.dumps(call_file(c, index, crit, forms, elig, texts, conds, gsets), ensure_ascii=False, separators=(",", ":"))
        path = os.path.join(OUT, name)
        try:
            with open(path, encoding="utf-8") as f:
                if f.read() == body:
                    continue
        except OSError:
            pass
        with open(path, "w", encoding="utf-8") as f:
            f.write(body)
        written += 1
    # Tells the server that the call files exist: a call without a file is then not in the published data, and the
    # server does not fall back to the full files (src/org/callfile.js).
    keep.add(READY)
    with open(os.path.join(OUT, READY), "w", encoding="utf-8") as f:
        f.write(json.dumps({"calls": len(index["calls"])}))
    removed = 0
    for name in os.listdir(OUT):
        if name.endswith(".json") and name not in keep:
            os.remove(os.path.join(OUT, name))
            removed += 1
    print(f"call_files: {len(keep)} calls, {written} written, {removed} removed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
