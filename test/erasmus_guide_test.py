"""python test/erasmus_guide_test.py  (no network)

Reads the Erasmus+ Programme Guide 2027 (Version 1 of 18.11.2026) from fixtures: the text of seven web pages of
Part B and the text of the PDF pages that hold their award criteria (test/fixtures/erasmus-guide-2027, copied from
the official site on 1 December 2026). Every expected number below was checked by hand against both."""
import copy, json, os, sys
HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, "..", "ingest"))
import erasmus_guide as G

FX = os.path.join(HERE, "fixtures", "erasmus-guide-2027")
PAGES = {
    "key-action-2/capacity-building-higher-education": "key-action-2_capacity-building-higher-education.txt",
    "key-action-2/cooperation-partnerships": "key-action-2_cooperation-partnerships.txt",
    "key-action-2/small-scale-partnerships": "key-action-2_small-scale-partnerships.txt",
    "key-action-2/capacity-building-vet": "key-action-2_capacity-building-vet.txt",
    "jean-monnet-actions/higher-education-projects": "jean-monnet-actions_higher-education-projects.txt",
    "jean-monnet-actions/policy-debate": "jean-monnet-actions_policy-debate.txt",
    "key-action-2/erasmus-mundus-action": "key-action-2_erasmus-mundus-action.txt",
}
page_text = lambda slug: open(os.path.join(FX, PAGES[slug]), encoding="utf-8").read() if slug in PAGES else None
raw = json.load(open(os.path.join(FX, "pdf-pages.json"), encoding="utf-8"))
PDF_PAGES = [raw.get(str(i), "") for i in range(1, raw["_pages"] + 1)]

passed = 0
def ok(name):
    global passed
    passed += 1
    print("ok  ", name)

out = G.build(2027, "1", ("18", "11", "2026"), page_text, PDF_PAGES)
central = {s["key"]: (a, s) for a in out["centralised"] for s in a["sets"]}
assert out["guideYear"] == 2027 and out["guideVersion"] == "Version 1 of 18.11.2026" and out["pdf"]["used"]
ok("guide year and version; the PDF of the same version is used")

# --- Capacity Building in Higher Education (the example call ERASMUS-EDU-2027-CBHE-REGION-2) ---
a, s = central["CBHE"]
assert [(c["name"], c["max"], c["min"]) for c in s["criteria"]] == [
    ("Relevance of the project", 30, 15), ("Quality of the project design and implementation", 30, 15),
    ("Quality of the partnership and the cooperation arrangements", 20, 10),
    ("Sustainability, impact and dissemination of the expected results", 20, 10)], s["criteria"]
assert s["threshold"]["total"] == 60 and s["threshold"]["max"] == 100 and s["threshold"]["perCriterion"] == "explicit" and not s["threshold"]["conflicts"]
ok("CBHE: four criteria 30/30/20/20, minimum 15/15/10/10, total 60 of 100")
assert [c["pdfPage"] for c in s["criteria"]] == [332, 333, 333, 334] and s["threshold"]["pdfPage"] == 335 and s["pdfVerified"]
ok("CBHE: checked against the PDF, pages 332-335")
assert "ERASMUS-EDU-2027-CBHE-REGION-2" in s["pageTopicIds"] and s["topics"] == [r"^ERASMUS-EDU-2027-CBHE-"]
r2 = a["regions"]["ERASMUS-EDU-2027-CBHE-REGION-2"]
assert r2["code"] == "2" and r2["name"] == "Neighbourhood East" and r2["priorities"].startswith("Green Deal; Digital transformation; Integration of migrants")
assert a["strands"] == {"1": "Fostering access to cooperation in higher education", "2": "Partnerships for transformation in higher education", "3": "Structural reform projects"}
ok("CBHE: Region 2 is Neighbourhood East with its regional priorities; three strands")
rel = s["criteria"][0]["aspects"]
assert [x.get("label") for x in rel[:4]] == ["Purpose", "EU Values", "Objectives", "EU added value"] and not any(x.get("strand") for x in rel[:4])
assert [x["strand"] for x in rel[4:]] == [["2"], ["2"], ["3"], ["3"]] and rel[7]["regions"] == ["5a", "6", "8a", "9", "10", "11"]
comp = next(x for x in s["criteria"][2]["aspects"] if x.get("label") == "Composition")
assert [n["regions"] for n in comp["regionNotes"]] == [["2"], ["5a", "6", "7a", "8a"]] and "Region 2" not in comp["text"]
ok("CBHE: elements for all strands, for one strand, and for some regions are kept apart")
assert s["tieBreak"][0].startswith("Ex-aequo proposals will be prioritised") and "EU Delegation" in s["procedure"][0]
ok("CBHE: tie-break rule and the second step (EU Delegations) recorded")

# --- the 2027 thresholds of Cooperation Partnerships changed (70% of Relevance) ---
_, p = central["PCOOP"]
assert [(c["max"], c["min"]) for c in p["criteria"]] == [(25, 18), (30, 15), (20, 10), (25, 13)] and p["threshold"]["total"] == 70
na = {x["id"]: x for x in out["actions"]}
assert [(c["max"], c["min"]) for c in na["KA220"]["criteria"]] == [(25, 18), (30, 15), (20, 10), (25, 13)] and na["KA220"]["threshold"]["total"] == 70
assert [(c["max"], c["min"]) for c in na["KA210"]["criteria"]] == [(30, 21), (30, 15), (20, 10), (20, 10)] and na["KA210"]["threshold"]["total"] == 60
assert [r["deadline"] for r in na["KA220"]["rounds"]] == ["2027-03-09T12:00|Europe/Brussels", "2027-10-05T12:00|Europe/Brussels"]
ok("Cooperation and Small-scale Partnerships 2027: 70% of Relevance (18 and 21), totals 70 and 60, deadlines 9 March and 5 October")
assert p["criteria"] != s["criteria"] and central["PCOOP"][1]["topics"] != s["topics"]
ok("CBHE criteria and Cooperation Partnership criteria are separate sets")

# --- a contradictory sentence: no minimum is invented ---
_, v = central["CB-VET"]
assert [c["min"] for c in v["criteria"]] == [None, 15, 10, 10] and v["threshold"]["total"] == 70
assert v["threshold"]["conflicts"] == [{"criterion": "Relevance of the project", "stated": 20, "half": 15.0}]
ok("CB-VET: 'at least half' and 'minimum 20 points' for a criterion of 30 contradict; no minimum is applied, the conflict is recorded")

# --- pages with several sets ---
assert [central[k][1]["label"] for k in ("JM-MODULE", "JM-CHAIR", "JM-COE")] == [
    "The award criteria below apply for Jean Monnet Modules", "The award criteria below apply for Jean Monnet Chairs",
    "The award criteria below apply for Jean Monnet Centres of Excellence:"]
assert all([c["min"] for c in central[k][1]["criteria"]] == [15, 15, 15, 15] and central[k][1]["threshold"]["perCriterion"] == "each" for k in ("JM-MODULE", "JM-CHAIR", "JM-COE", "JM-NET"))
assert [c["pdfPage"] for c in central["JM-CHAIR"][1]["criteria"]][0] == 390
ok("Jean Monnet: Modules, Chairs and Centres of Excellence are three sets; 15 points in each criterion, total 70")
assert [c["min"] for c in central["EMJM"][1]["criteria"]] == [22, 15, 10, 10] and central["EMJM"][1]["threshold"]["total"] == 70
assert [c["min"] for c in central["EMDM"][1]["criteria"]] == [16, 12, 12, 10] and central["EMDM"][1]["threshold"]["total"] == 60
ok("Erasmus Mundus: Lot 1 needs 22 of 30 for Relevance (not half), Lot 2 has its own maxima and total")
assert central["JM-NET"][1]["topics"] == [r"^ERASMUS-JMO-2027-NETWORKS-HEI-"]
ok("Jean Monnet networks for schools are not matched to the higher-education networks' criteria")

# --- pages that cannot be read are reported, never guessed ---
un = {u["id"]: u for u in out["unavailable"]}
assert un["TEACH-ACA"]["reason"] == "page_unavailable" and "CBHE" not in un
assert "CB-YOUTH" in un and un["CB-YOUTH"]["reason"] == "page_unavailable" and un["CB-YOUTH"]["topics"] == [r"^ERASMUS-YOUTH-2027-CB(-|$)"]
ok("an action whose guide page is not available is listed as unavailable, with its topics")
broken = page_text("key-action-2/capacity-building-higher-education").replace("(maximum score 30 points)", "", 1)
out2 = G.build(2027, "1", ("18", "11", "2026"), lambda sl: broken if sl.endswith("higher-education") else page_text(sl), PDF_PAGES)
u = next(x for x in out2["unavailable"] if x["id"] == "CBHE")
assert u["reason"] == "not_parsed" and not any(x["id"] == "CBHE" for x in out2["centralised"]), u
ok("a page whose criteria cannot be read is listed as not parsed; no partial set is published")

# --- the PDF must be of the same version ---
old = list(PDF_PAGES); old[0] = "Erasmus+ Programme Guide Version 1 12/11/2025 (2026)"
out3 = G.build(2027, "1", ("18", "11", "2026"), page_text, old)
assert not out3["pdf"]["used"] and "another version" in out3["pdf"]["note"]
assert all(not s["pdfVerified"] and "no PDF of this version" in s["pdfProblems"] for a in out3["centralised"] for s in a["sets"])
ok("a PDF of another version is not used for checks or page numbers")
moved = list(PDF_PAGES)
moved[334] = moved[334].replace("at least 60 points", "at least 65 points")
out4 = G.build(2027, "1", ("18", "11", "2026"), page_text, moved)
c4 = next(s for a in out4["centralised"] for s in a["sets"] if s["key"] == "CBHE")
assert not c4["pdfVerified"] and any("threshold" in x for x in c4["pdfProblems"])
ok("a threshold that differs between the web page and the PDF is flagged")

# --- threshold sentences ---
crit = lambda *m: [{"name": n, "max": x} for n, x in m]
four = crit(("Relevance of the project", 25), ("Quality of the project design and implementation", 25), ("Quality of the partnership", 25), ("Impact", 25))
assert G.parse_threshold("To be considered for funding, proposals must score at least 70 points. Furthermore, they must score at 15 score points in each of the categories of the award criteria mentioned above.", four)[2] == [15, 15, 15, 15]
try:
    G.parse_threshold("To be considered for funding, proposals must score at least 70 points.", four); assert False
except ValueError as e:
    assert "no minimum" in str(e)
try:
    G.parse_threshold("proposals must score at least 60 points. Furthermore, they must score at least half of the maximum score points in each of the categories.", crit(("Relevance", 25), ("Quality of the project design", 25), ("Partnership", 25), ("Impact", 25))); assert False
except ValueError as e:
    assert "odd" in str(e)
ok("threshold sentences: 'N in each', a sentence without minimums and half of an odd maximum are not guessed")

# --- version line of the guide page ---
assert G.guide_version("<p>Version 1 of 18.11.2026</p> ... integral part of the 2027 Erasmus+ Call for Proposals") == (2027, "1", ("18", "11", "2026"))
try:
    G.guide_version("<p>no version here</p>"); assert False
except SystemExit:
    pass
ok("guide version line read, and refused when missing")

# --- eligibility of the EACEA actions: consortium, duration, maximum grant ---
def page(name):
    return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "erasmus-guide-2027", name), encoding="utf-8").read()
def cons(name):
    return [(b.get("consortium", {}).get("minApplicants"), b.get("consortium", {}).get("minCountries")) for b in G.eligibility_blocks(page(name))]
assert cons("key-action-2_capacity-building-vet.txt") == [(4, 3)]
assert cons("key-action-2_cooperation-partnerships.txt") == [(3, 3)]
assert cons("key-action-2_small-scale-partnerships.txt") == [(2, 2)]
assert cons("key-action-2_erasmus-mundus-action.txt") == [(3, 3), (None, None)], "Joint Masters, then Design Measures (no consortium section)"
assert cons("key-action-2_capacity-building-higher-education.txt") == [(None, None)], "national and multi-country projects differ: no number is guessed"
assert G.eligibility_blocks(page("key-action-2_cooperation-partnerships.txt"))[0]["duration"]["range"] == [12, 36]
assert G.funding_of(page("key-action-2_capacity-building-vet.txt"))["maxGrant"]["eur"] == 500000
cb = "\n".join(["Which are the criteria to be met to apply for a Capacity Building project in the field of youth?", "Who can apply?", "NGOs working in the field of youth", "Consortium composition (Number and profile of participating organisation)",
    "Proposals must be submitted by a consortium of at least 4 applicants (beneficiaries, not affiliated entities), which complies with the following conditions:",
    "minimum 1 legal entity from an EU Member State or third country associated to the Programme;",
    "minimum 2 legal entities from 2 different eligible third countries not associated to the Programme belonging to the same eligible Region mentioned above in “Who can apply”.",
    "Duration of the project", "Projects should normally last 12, 24 or 36 months (extensions are possible, if duly justified and through an amendment).", "Where to apply?", "To the European Education and Culture Executive Agency (EACEA).",
    "Projects targeting regions 1, 2 and 3 : the maximum EU contribution per project is EUR 300.000."])
e = G.eligibility_for_sets(cb, [{}])[0]
assert (e["consortium"]["minApplicants"], e["consortium"]["minCountries"]) == (4, 3)
assert [(p["n"], p["group"], p["countries"], p.get("sameRegion", False)) for p in e["consortium"]["parts"]] == [(1, "programme", 1, False), (2, "third", 2, True)]
assert e["duration"]["months"] == [12, 24, 36] and e["maxGrant"]["values"] == [300000]
types = "\n".join(["What are the criteria to be met?", "Number and profile of participating organisations", "A European Sport Event involves:",
    "European local events (Type I) : at least 3 organisations from 3 countries", "European local events (Type II) : a minimum of 6 organisations coming from 6 different countries"])
assert "minApplicants" not in G.eligibility_blocks(types)[0]["consortium"], "several kinds of project: no number"
ok("eligibility of EACEA actions: consortium minimums and parts where stated plainly, duration, maximum grant; none guessed")

print(f"erasmus guide: {passed} passed")
