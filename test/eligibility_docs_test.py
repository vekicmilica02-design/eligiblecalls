"""python test/eligibility_docs_test.py  (no network)"""
import os, sys
HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, "..", "ingest"))
import eligibility_docs as E

# A call document in the standard EU template, as pdftotext -layout prints it (table of contents first)
DOC = """Call: CREA-TEST-2027 — Test call
                         EU Grants: Call document (CREA): V1.1 – 30.09.2026
Table of contents
6. Eligibility ........................................ 9
7. Financial and operational capacity ................. 12

6. Eligibility

Eligible participants (eligible countries)
In order to be eligible, the applicants (beneficiaries and affiliated entities) must:
- be legal entities (public or private bodies)
- be established in one of the eligible countries.
Natural persons are NOT eligible (with the exception of self-employed persons).
Entities which do not have legal personality under their national law may exceptionally participate, provided that their representatives have the capacity to undertake legal obligations.
Consortium composition
Proposals must be submitted by a consortium of at least 3 applicants (beneficiaries; not affiliated entities), from 3 different eligible countries.
For CREA-OTHER-2027-TOPIC: proposals may be submitted by a single applicant only.
The coordinator must be non-profit.

7. Financial and operational capacity
Applicants must have stable and sufficient resources.
"""


def test_section_and_meta():
    head, body = E.doc_section(DOC)
    assert head == "6. Eligibility", head
    assert "Consortium composition" in body and "stable and sufficient" not in body
    m = E.doc_meta(DOC)
    assert m["version"] == "V1.1" and m["published"] == "2026-09-30", m


def test_conditions_keep_their_sentence():
    _, body = E.doc_section(DOC)
    by = {c["type"]: c for c in E.conditions(body, "CREA-TEST-2027")}
    assert by["minApplicants"]["value"] == 3 and "at least 3 applicants" in by["minApplicants"]["quote"], by.get("minApplicants")
    assert by["minCountries"]["value"] == 3
    assert by["naturalPersons"]["value"] is False
    assert by["legalEntity"]["value"] is True
    assert by["noLegalPersonality"]["value"] == "exceptional"
    assert by["coordinatorNonProfit"]["value"] is True
    for c in by.values():
        assert c["quote"] in E.sentences(body) or c["quote"][:60] in " ".join(E.sentences(body)), c


def test_other_topic_sentence_is_ignored():
    # the single-applicant sentence names another topic, so it must not give this topic a single-applicant rule
    text = "For CREA-OTHER-2027-TOPIC: proposals may be submitted by a single applicant only, which is eligible."
    assert not any(c["type"] == "minApplicants" for c in E.conditions(text, "CREA-TEST-2027"))
    assert any(c["type"] == "minApplicants" and c["value"] == 1 for c in E.conditions(text, "CREA-OTHER-2027-TOPIC"))


def test_eligible_countries_list():
    head = "In order to be eligible, the applicants must: \u2212 be legal entities (public or private bodies) \u2212 be established in one of the eligible countries, i.e.: "
    tail = " Beneficiaries and affiliated entities must register in the Participant Register."
    eu = E.countries_condition(head + "\u2212 EU Member States (including overseas countries and territories (OCTs))" + tail)
    assert eu["eu"] is True and eu["named"] == [] and eu["open"] is False and "EU Member States" in eu["quote"]
    eea = E.countries_condition(head + "\u2212 EU Member States (including OCTs) \u2212 EEA countries (Norway, Iceland, Liechtenstein)" + tail)
    assert sorted(eea["named"]) == ["IS", "LI", "NO"] and eea["open"] is False
    ua = E.countries_condition(head + "\u2212 EU Member States (including OCTs) \u2212 non-EU countries: \u2212 Ukraine Legal entities established in the non-government controlled areas are not eligible.")
    assert ua["named"] == ["UA"] and ua["open"] is False
    dk = E.countries_condition(head + "\u2212 EU Member States (including OCTs, excluding Denmark) \u2212 Serbia" + tail)
    assert dk["excluded"] == ["DK"] and dk["named"] == ["RS"]
    # a category the document does not enumerate: nothing can be concluded
    for open_list in ["\u2212 non-EU countries: \u2212 listed EEA countries and countries associated to the CERV Programme (list of participating countries)",
                      "\u2212 third countries that have an operational agreement with Europol"]:
        assert E.countries_condition(head + "\u2212 EU Member States " + open_list + tail)["open"] is True
    # no list sentence, or a list that cannot be delimited: no condition
    assert E.countries_condition("Applicants must be established in an eligible country.") is None
    assert E.countries_condition(head + "\u2212 EU Member States") is None
    assert any(c["type"] == "countries" for c in E.conditions(head + "\u2212 EU Member States (including OCTs)" + tail))
    # the short form "established in an EU Member State." (Just Transition Mechanism public sector loan facility)
    jtm = E.countries_condition("In order to be eligible, the applicants must: \u2212 be legal entities (public bodies or private bodies entrusted with a public service mission) established in an EU Member State. \u2212 be ...")
    assert jtm["eu"] is True and jtm["named"] == [] and jtm["open"] is False and jtm["quote"].startswith("In order to be eligible")
    assert E.countries_condition("Applicants must be established in an EU Member State or in a country associated to the programme.") is None


def test_number_words_and_file_names():
    assert E.num("three") == 3 and E.num("4") == 4
    assert E.fname("A/B C:1") == "A_B_C_1.json"


# Country rules read from official documents for EU4Health and EIT Food EWA (ingest/build.py, PR #52). The rules are
# read from build.py without running the whole build, as in test/index_keywords_test.py.
def _build_rules():
    import re, json
    src = open(os.path.join(HERE, "..", "ingest", "build.py"), encoding="utf-8").read()
    a = src.index("EU27 = [")
    b = src.index("\n", src.index('CALL_RULES["EIT-open-call-implementing-participants-empowering-women-agrifood-ewa"] = _ewa'))
    ns = {"re": re, "json": json}
    exec(src[a:b], ns)
    return ns

def test_eu4h_participating_countries():
    # EU4Health list of participating countries V9.0 (01.10.2026), p. 1; call documents section 6.
    ns = _build_rules()
    p = ns["PROGRAMMES"]["EU4H"]
    assert p["complete"] is True   # a country that is not listed is N ("Not listed.")
    status = {c: p["countries"].get(c, ["N"])[0] for c in ns["COUNTRIES"]}
    yes = set(ns["EU27"]) | {"IS", "NO", "UA", "MD", "ME", "BA", "RS", "MK"}
    assert {c for c, s in status.items() if s == "Y"} == yes, status
    assert {c for c, s in status.items() if s == "N"} == set(ns["COUNTRIES"]) - yes
    assert len(yes) == 35 and len(ns["COUNTRIES"]) == 44
    assert "2026" in p["countries"]["RS"][1] and "2026" in p["countries"]["MK"][1]
    # Hungary: the public interest trust measure was lifted on 13 October 2026 (Council Implementing Decision (EU) 2026/2324).
    assert status["HU"] == "Y"

def test_ewa_ris_countries():
    # EIT Food EWA guidelines v1.0 (05.11.2026), section 5.2 and Annex 2 section 2.
    ns = _build_rules()
    rule = ns["CALL_RULES"]["EIT-open-call-implementing-participants-empowering-women-agrifood-ewa"]
    status = {c: rule(c)[0] for c in ns["COUNTRIES"]}
    ris = {"BG","HR","CZ","EE","GR","ES","IT","CY","LV","LT","HU","MT","PL","PT","RO","SI","SK","AL","BA","ME","MK","RS","TR"}
    assert {c for c, s in status.items() if s == "Y"} == ris, status
    assert status["UA"] == "P" and "not controlled by the government" in rule("UA")[1]
    assert {c for c, s in status.items() if s == "N"} == set(ns["COUNTRIES"]) - ris - {"UA"}
    assert (len(ris), list(status.values()).count("N")) == (23, 20)
    assert status["HU"] == "Y"   # lifted measure, as for EU4H
    assert all(status[c] == "N" for c in ["AT", "DE", "XK", "MD", "GE", "AM", "IS", "NO", "CH", "GB"])

if __name__ == "__main__":
    n = 0
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn(); n += 1; print("ok  ", name)
    print(f"{n} passed")
