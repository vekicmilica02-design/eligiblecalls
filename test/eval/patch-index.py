"""Applies the current ingest/applicants.py to a frozen index, for the retrieval evaluation.

The evaluation reads the index frozen at retrieval-labels.json "indexCommit". The raw Portal data of that build is not in
the repository (ingest/raw.json is not committed), so the index cannot be rebuilt; the applicant tags and their basis are
recomputed from that commit's site/data/calls.json, which has every field ingest/applicants.py reads.
  python3 test/eval/patch-index.py <commit> <out.json>
"""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "ingest"))
from applicants import classify

commit, out = sys.argv[1], sys.argv[2]
show = lambda p: json.loads(subprocess.check_output(["git", "-C", ROOT, "show", f"{commit}:{p}"]))
index, calls = show("site/data/index.json"), {c["id"]: c for c in show("site/data/calls.json")["calls"]}
changed = 0
for e in index["calls"]:
    c = calls.get(e["id"])
    if not c:
        continue
    rec = {"id": c["id"], "type": c.get("kind"), "title": c["title"], "conditions": c.get("conditions"), "description": c.get("description"),
           "scope": c.get("scope", "eu"), "applicants": c.get("applicants") if c.get("kind") == "x" else None}
    full = " ".join([c.get("conditions") or "", c.get("description") or "", (c.get("cascade") or {}).get("howTo", "") or ""])
    tags, _, basis = classify(rec, full)
    if tags != e["a"]:
        changed += 1
    e["a"] = tags
    e.pop("ab", None)
    if basis in ("keywords", "stated"):
        e["ab"] = basis[0]
json.dump(index, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"{changed} calls with changed applicant tags; written {out}", file=sys.stderr)
