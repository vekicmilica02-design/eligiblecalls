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
