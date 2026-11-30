"""python test/ukri_test.py  (no network): a UKRI summary that says who can apply makes the call UK-only."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ingest"))
from sources import ukri as U

assert U.uk_only("UK registered businesses can apply for a share of up to £25 million to support innovation.").startswith("UK registered businesses can apply")
assert U.uk_only("This competition is open to start ups, spin-outs, universities and UK registered SMEs.")
assert U.uk_only("Farming, growing or forestry businesses based in England can apply for a share of up to £5 million.")
assert U.uk_only("You must be based at a UK research organisation eligible for EPSRC funding.")
assert U.uk_only("Innovate UK will work with the Department of Health and Social Care to invest up to £7 million.") is None
assert U.uk_only("") is None
print("ok   ukri: UK-only sentences")

# Bilateral calls: the partner country is not "not eligible" (Germany Bilateral Collaborative R&D round 5 and
# UK-Netherlands co-innovation for quantum technology 2026, both checked on ukri.org on 30 Nov 2026).
assert U.partner_countries("Germany Bilateral Collaborative R&D: round 5", "UK registered SME's can apply for a share of up to £2.4 million for the purpose of developing innovative proposals with Germany.") == ["DE"]
assert U.partner_countries("UK-Netherlands co-innovation for quantum technology 2026", "UK registered businesses can apply for a share of up to £1.5 million.") == ["NL"]
assert U.partner_countries("Eureka collaborative R&D: Globalstars Japan 2027", "UK registered organisations can apply.") == []   # Japan is not one of the site's countries
assert U.partner_countries("Water4All 2026 call: sustainable water management", "Apply for funding to increase our understanding of water.") == []
assert U.partner_countries("Battery innovation: feasibility studies", "UK registered businesses can apply for a share of up to £25 million.") == []
assert U.partner_countries("Some UK call", "", "You must collaborate with at least one German small or medium enterprise.") == ["DE"]
import re as _re
_src = open(os.path.join(os.path.dirname(__file__), "..", "ingest", "build.py"), encoding="utf-8").read()
_ns = {"re": _re}
exec(_src[_src.index("EU27 = ["):_src.index("NO_LIST = {")], _ns)
exec(_src[_src.index("def extra_eligibility"):_src.index("# ---------- classification")], _ns)
_el = _ns["extra_eligibility"]({"type": "x", "sourceName": "UKRI", "countries": {"eligible": ["GB"], "complete": True, "ukri": True, "norway": False, "partners": ["DE"], "quote": ""}})
assert _el["GB"][0] == "Y" and _el["DE"][0] == "P" and "Bilateral call" in _el["DE"][1]
assert _el["NL"][0] == "N" and _el["RS"][0] == "N" and _el["FR"][0] == "N"
_el = _ns["extra_eligibility"]({"type": "x", "sourceName": "UKRI", "countries": {"eligible": ["GB"], "complete": True, "ukri": True, "norway": False, "quote": ""}})
assert _el["DE"][0] == "N"   # no partner named: unchanged
print("ok   ukri: bilateral partner countries are P, other countries unchanged")
