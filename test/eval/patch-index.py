"""Applies the current ingest/applicants.py and ingest/official_text.py to a frozen index, for the retrieval evaluation.

The evaluation reads the index frozen at retrieval-labels.json "indexCommit". The raw Portal data of that build is not in
the repository (ingest/raw.json is not committed), so the index cannot be rebuilt; the applicant tags and their basis are
recomputed from that commit's site/data/calls.json, which has every field ingest/applicants.py reads.
  python3 test/eval/patch-index.py <commit> <out.json>
"""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "ingest"))
from applicants import classify
from official_text import official_description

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
# Official descriptions for calls without one (ingest/build.py): the excerpt and its search terms, weight 1 as there.
import re, unicodedata
STOP = set(("the and for with that this from are our we you your have has was were will can not but all any its into about what which who how when where why their they them also more most than then there these those such only other some very just over under onto via per our ours i me my am is be been being do does did a an of to in on at by or as it if so no yes "
            "i u na za sa se je su da od do po iz kao koji koja koje ili ali smo ste sam bi biti mi vi oni ona ono to taj ta te tu ovo ovaj ova kako sta šta gde kada zašto zasto koliko").split())
def terms(t):   # the same as ingest/build.py terms()
    t = "".join(ch for ch in unicodedata.normalize("NFD", (t or "").lower()) if not 0x300 <= ord(ch) <= 0x36f).replace("đ", "dj")
    return [w[:-2] if len(w) > 5 else w for w in re.split(r"[^a-z0-9]+", t) if len(w) > 2 and w not in STOP]
filled = 0
for pos, e in enumerate(index["calls"]):
    text, src = official_description(e["id"], e.get("x") or "")
    if not src:
        continue
    filled += 1
    e["x"] = text if len(text) <= 700 else text[:700].rsplit(" ", 1)[0] + "..."
    e["n"] = (e.get("n") or []) + [f"Description taken from the official programme page ({src}): the source entry has none."]
    tf = {}
    for term in terms(e["x"]):
        tf[term] = tf.get(term, 0) + 1
    for term, w in tf.items():
        post = index["inv"].setdefault(term, [])
        for j in range(0, len(post), 2):
            if post[j] == pos:
                post[j + 1] += w
                break
        else:
            post += [pos, w]
print(f"{filled} calls given an official description", file=sys.stderr)
json.dump(index, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"{changed} calls with changed applicant tags; written {out}", file=sys.stderr)
