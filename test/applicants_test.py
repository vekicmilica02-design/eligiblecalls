"""Applicant types and their basis (ingest/applicants.py). Run: python3 test/applicants_test.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ingest"))
from applicants import classify

n = 0
def check(name, got, want):
    global n
    assert got == want, f"{name}: {got} != {want}"
    n += 1
    print("ok  ", name)

casc = lambda cond, desc="": ({"id": "FSTP-1", "type": "8", "title": "t", "conditions": cond, "description": desc}, cond + " " + desc)

# Stated eligibility sentence naming people only: individuals, basis stated (an organisation cannot apply).
t, _, b = classify(*casc("Aim of the call.\n Eligibility: Ukrainian artists, cultural practitioners, cultural managers, researchers, and other cultural and creative sector professionals \n Min. Grant: 2500"))
check("stated individuals", (t, b), (["researcher", "individual"], "stated"))
# Stated sentence naming organisations keeps the organisation tag.
t, _, b = classify(*casc("Eligibility: Organisations active in the field of arts and culture established in a Creative Europe country"))
check("stated organisations", (t[0], b), ("organisation", "stated"))
# Words anywhere in a research-programme call: researchers are mentioned, organisations apply. Before 30 Nov 2026 this
# was tagged "researcher" only and an organisation failed the applicant check.
t, _, b = classify(*casc("Proposals are submitted by consortia of research organisations.", "The call supports researchers working on biodiversity."))
check("keywords keep organisation", (t[:2], b), (["organisation", "university"], "keywords"))
# SME-only text stays SME-only (an SME word is not a word for organisations in general), basis keywords.
t, _, b = classify(*casc("Support for European SMEs in cyber resilience."))
check("sme only from keywords", (t, b), (["sme"], "keywords"))
# Nothing found: any organisation.
t, _, b = classify(*casc("Apply on the platform."))
check("nothing found", (t, b), (["organisation"], "keywords"))
# Programme rules are unchanged; the EIC Accelerator rule now covers every year, not only 2026.
t, _, b = classify({"id": "HORIZON-EIC-2027-ACCELERATOR-01", "type": "1", "title": "EIC Accelerator"}, "")
check("eic accelerator any year", (t, b), (["sme", "startup"], "rule"))
t, _, b = classify({"id": "HORIZON-CL6-2027-01-BIODIV-01", "type": "1", "title": "x"}, "researchers")
check("portal topic default", (t, b), (["organisation"], "default"))
t, _, b = classify({"id": "X-1", "type": "x", "title": "x", "applicants": ["ngo"]}, "")
check("source target groups", (t, b), (["ngo"], "source"))
print(f"applicants: {n} passed")
