"""ingest/country_rules.py: every verdict is Y or N with its source, and nothing settled by another rule is replaced."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ingest"))
import country_rules

CC = ["DE", "RS", "NO", "GB"]
PROG = {"DIGITAL": {"countries": {"DE": ["Y", ""], "RS": ["P", ""], "NO": ["Y", ""], "GB": ["N", ""]}}}

def call(cid, **codes):
    reasons = ["unknown", "kept"]
    el = {c: (["C", 0] if codes.get(c, "C") == "C" else [codes[c], 1]) for c in CC}
    return {"id": cid, "programme": "OTHER", "url": "https://example.org/" + cid, "eligibility": el, "reasons": reasons, "ruleSource": "none"}

code = lambda c: {k: v[0] for k, v in c["eligibility"].items()}
data = {"checked": "2026-12-29", "rules": [
    {"ids": ["A"], "eligible": ["DE"], "yes": "in", "no": "out", "quote": "only Germany", "url": "https://example.org/rule"},
    {"ids": ["D"], "eligible": "DIGITAL", "yes": "in", "no": "out", "force": True},
    {"ids": [], "prefixes": ["LIFE-"], "eligible": "ALL", "yes": "in", "no": "out"}]}

a, b, d, life, held = call("A", NO="Y"), call("B"), call("D", RS="P"), call("LIFE-1"), call("LIFE-2")
done = country_rules.apply([a, b, d, life, held], CC, PROG, unreviewed={"LIFE-2"}, data=data)
assert done == ["A", "D", "LIFE-1"]
assert code(a) == {"DE": "Y", "RS": "N", "NO": "Y", "GB": "N"}, "a code another rule settled stays"
assert a["reasons"][a["eligibility"]["RS"][1]] == 'out The source says: "only Germany" (Source checked 29 December 2026.)'
assert a["reasons"][a["eligibility"]["NO"][1]] == "kept"
assert a["ruleSource"] == "call" and a["countrySource"] == {"url": "https://example.org/rule", "checked": "2026-12-29"}
assert code(d) == {"DE": "Y", "RS": "Y", "NO": "Y", "GB": "N"}, "force replaces a conditional code"
assert set(code(life).values()) == {"Y"} and life["countrySource"]["url"] == "https://example.org/LIFE-1"
assert set(code(b).values()) == {"C"} and b["ruleSource"] == "none", "no rule: nothing is guessed"
assert set(code(held).values()) == {"C"}, "a restriction nobody read is not overridden by a programme rule"

real = country_rules.load()
ids = [i for r in real["rules"] for i in r["ids"]]
assert len(ids) == len(set(ids)), "one rule per call"
for r in real["rules"]:
    assert r["yes"] and (r["no"] or r["eligible"] == "ALL"), r
print("ok country rules")
