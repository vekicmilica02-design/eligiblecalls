"""python test/erasmus_countries_test.py  (no network)

Erasmus+ participating countries against the official text of the Programme Guide 2027, Part A "Eligible countries"
(web page and PDF pages 35-38 of Version 1 of 18.11.2026, saved as fixtures). The lists in ingest/build.py and
ingest/sources/erasmus_na.py must name exactly the third countries the guide lists as associated, and a Portal call is
judged by the list of its call year."""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FX = os.path.join(HERE, "fixtures", "erasmus-guide-2027")
sys.path.insert(0, os.path.join(HERE, "..", "ingest"))
from sources import erasmus_na as NA

n = 0
def ok(cond, msg):
    global n
    if not cond:
        print("FAIL", msg); sys.exit(1)
    n += 1

# build.py runs the whole import when executed; only the country lists and the eligibility rules are taken from it.
SRC = open(os.path.join(HERE, "..", "ingest", "build.py"), encoding="utf-8").read()
ns = {"re": re, "os": os, "json": json, "HERE": os.path.join(HERE, "..", "ingest")}
exec(SRC[SRC.index("EU27 = ["):SRC.index("def extra_eligibility")], ns)
B = ns

NAME_TO_CODE = {"Iceland": "IS", "Liechtenstein": "LI", "Norway": "NO", "North Macedonia": "MK", "Serbia": "RS",
                "Türkiye": "TR", "Switzerland": "CH", "United Kingdom": "GB"}

# --- the official text: the guide lists eight associated third countries, Switzerland and the UK among them
web = open(os.path.join(FX, "part-a_eligible-countries.txt"), encoding="utf-8").read()
pdf = json.load(open(os.path.join(FX, "part-a_eligible-countries.pdf-pages.json"), encoding="utf-8"))
ok(pdf["_version"] == "Version 1 18/11/2026 (2027)", "PDF fixture is the 2027 guide")
sec = web[web.index("Third countries associated to the Programme"):web.index("Third countries not associated to the Programme")]
web_assoc = sorted(NAME_TO_CODE[x.strip()] for x in sec.splitlines()[1:] if x.strip() in NAME_TO_CODE)
p36 = pdf["36"]
pdf_sec = p36[p36.index("Third countries associated to the Programme"):p36.index("\n52 ")]
pdf_assoc = sorted(NAME_TO_CODE[x.strip()] for x in pdf_sec.splitlines()[1:] if x.strip() in NAME_TO_CODE)
ok(web_assoc == pdf_assoc == sorted(NAME_TO_CODE.values()), f"web {web_assoc} and PDF {pdf_assoc} list the same eight countries")
ok("subject to complying with all the conditions of the respective association agreement" in web, "condition sentence on the web page")
ok("53 Subject to the signature of the Association Agreements" in p36, "footnote 53 on PDF page 36")
r14 = web[web.index("Region 14"):]
ok(r14.splitlines()[1].strip() == "Faroe Islands", "Region 14 is the Faroe Islands only")
ok("Georgian authorities are thus not eligible under any of the actions under this guide" in web, "Georgia footnote")

# --- build.py: the 2027 list says the same
L27 = B["ERASMUS_LISTS"][2027]["countries"]
build_assoc = sorted(c for c, (st, note) in L27.items() if c not in B["EU27"] and st == "Y")
ok(build_assoc == web_assoc, f"build.py 2027 associated {build_assoc}")
ok(L27["FO"][0] == "P" and "Region 14" in L27["FO"][1], "Faroe Islands: Region 14")
ok(L27["GE"][0] == "P" and "Georgian authorities" in L27["GE"][1], "Georgia: authorities excluded")
ok(all(L27[c][0] == "P" for c in ("AL", "BA", "XK", "ME", "UA", "MD", "AM")), "regions 1 and 2: some actions only")
ok("association agreement" in L27["CH"][1] and "association agreement" in L27["GB"][1], "CH and GB carry the guide's condition")
ok(B["PROGRAMMES"]["ERASMUS"]["list"]["version"] == "V1 – 18.11.2026 (Programme Guide 2027)", "programme page shows the 2027 list")
ok(B["PROGRAMMES"]["ERASMUS"]["countries"] is L27, "programme page uses the 2027 list")
# the 2026 list is unchanged
L26 = B["ERASMUS_LISTS"][2026]["countries"]
ok(sorted(c for c, (st, _) in L26.items() if c not in B["EU27"] and st == "Y") == ["IS", "LI", "MK", "NO", "RS", "TR"], "2026 list unchanged")
ok(L26["CH"][0] == "P" and L26["GB"][0] == "P", "2026: CH and GB not associated")

# --- erasmus_na.py: same associated countries
ok(sorted(NA.ASSOC_BY_YEAR[2027]) == web_assoc, "erasmus_na 2027 associated")
ok(sorted(NA.ASSOC_BY_YEAR[2026]) == sorted(c for c, (st, _) in L26.items() if c not in B["EU27"] and st == "Y"), "erasmus_na 2026 = build.py 2026")

# --- per call: the list of the call year
ok(B["erasmus_list_year"]("ERASMUS-EDU-2027-CBHE-REGION-2") == 2027, "2027 call")
ok(B["erasmus_list_year"]("ERASMUS-EDU-2026-EUED") == 2026, "2026 call")
ok(B["erasmus_list_year"]("ERASMUS-EDU-2025-X") == 2026, "older call: earliest list encoded")
ok(B["erasmus_list_year"]("ERASMUS-EDU-2028-X") == 2027, "later call: latest list encoded, never a future one")
def elig(cid):
    return B["eligibility"]({"id": cid, "type": "1", "conditions": ""}, "ERASMUS")
e27, e26 = elig("ERASMUS-EDU-2027-CBHE-REGION-2"), elig("ERASMUS-EDU-2026-EUED")
ok(e27["CH"][0] == "Y" and e27["GB"][0] == "Y" and e27["RS"][0] == "Y", "2027 call: CH, GB, RS eligible")
ok(e26["CH"][0] == "P" and e26["GB"][0] == "P" and e26["RS"][0] == "Y", "2026 call: CH and GB as before, RS eligible")
ok(e27["UA"][0] == "P" and e27["FO"][0] == "P", "2027 call: Ukraine and Faroe Islands with conditions")
# other programmes untouched
he = B["eligibility"]({"id": "HORIZON-CL4-2027-01-01", "type": "1", "conditions": ""}, "HORIZON")
ok(he["RS"][0] == "Y" and he["GB"][0] == "Y" and he["LI"][0] == "N", "Horizon Europe list unchanged")
print(f"erasmus countries: {n} checks passed")
