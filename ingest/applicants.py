"""Applicant types of a call and where they come from (used by ingest/build.py).

Returns (tags, note, basis). basis says how far the tags can be trusted:
  "stated"   the call's own eligibility sentence names the applicants (cascade calls: the "Eligibility:" line)
  "source"   the source lists its target groups in a structured field
  "rule"     a programme rule (ERC, EIC Accelerator, prizes, external action)
  "default"  nothing stated: any eligible legal entity
  "keywords" guessed from words anywhere in the call text; the page and the ranking treat these as uncertain

Until 30 Nov 2026 cascade and other-source calls were tagged from words anywhere in their text and the
"organisation" tag was dropped as soon as one word matched, so a research-programme call that mentioned researchers
became "researchers only" and an organisation was ranked down or failed the applicant check. Now organisation words
keep the organisation tag, a university is tagged as such (not as an individual researcher), and person-only tags
from keywords are marked uncertain.
"""
import re

ELIG_LINE = re.compile(r"(?:^|\n)\s*(?:Eligibility|Eligible applicants|Who can apply|Target applicants)\s*:\s*(.+)", re.I)
# Words for organisations in general (any legal entity). Words for one kind of organisation (SMEs, universities, NGOs)
# give that kind's tag instead, so an SME-only cascade call stays SME-only.
ORG_WORDS = re.compile(r"\borgani[sz]ations?\b|\binstitutions?\b|\bentit(?:y|ies)\b|\blegal persons?\b|\bconsorti(?:um|a)\b|"
                       r"\bmunicipal|\bpublic (?:bodies|body|authorit)|\bcooperatives?\b|\bassociations?\b|\bfoundations?\b|\bclusters?\b", re.I)
TAGS = [
    ("sme", re.compile(r"\bSMEs?\b|small and medium|\bstart-?ups?\b|\bcompan(?:y|ies)\b|\benterprises?\b", re.I)),
    ("startup", re.compile(r"\bstart-?ups?\b|scale-?ups?\b", re.I)),
    ("university", re.compile(r"\buniversit|higher education institution|research organi[sz]ation|research institut|research performing", re.I)),
    ("researcher", re.compile(r"\bresearchers?\b|\bpost-?docs?\b|\bph\.?d\b|doctoral candidates?", re.I)),
    ("student", re.compile(r"\bstudents?\b|master'?s (?:degree|programme|student)|\bscholarships?\b", re.I)),
    ("individual", re.compile(r"\bartists?\b|\bprofessionals\b|\bpractitioners\b|\bindividuals?\b|\bnatural persons?\b|\bfreelanc|\bjournalists\b|\bfact-?checkers\b", re.I)),
    ("ngo", re.compile(r"\bCSOs?\b|civil society|\bNGOs?\b|non-profit|non-governmental", re.I)),
]
PERSON = {"researcher", "student", "individual"}


def _tags(text):
    t = [tag for tag, rx in TAGS if rx.search(text)]
    if "startup" in t and "sme" not in t:
        t.insert(0, "sme")
    return t


def classify(rec, fulltext):
    cid = rec["id"]
    if rec["type"] == "x" and rec.get("applicants"):
        return list(rec["applicants"]), "From the source's target groups; check the call page.", "source"
    if rec.get("scope") == "rs":
        return ["organisation"], "The call text does not name the applicant types in a form read automatically; check the call page.", "default"
    if rec["type"] in ("8", "x"):
        m = ELIG_LINE.search(rec.get("conditions") or "")
        if m:
            stated = m.group(1).strip()[:400]
            tags = _tags(stated)
            if ORG_WORDS.search(stated) or not tags:
                tags = ["organisation"] + [x for x in tags if x not in ("organisation",)]
            return list(dict.fromkeys(tags)), "From the call's eligibility sentence; check the call page.", "stated"
        tags = _tags(fulltext)
        # Words found anywhere in the text: an organisation word keeps the organisation tag; person words alone are a
        # guess (marked "keywords", shown as uncertain, never used to exclude an organisation).
        if not tags or ORG_WORDS.search(fulltext):
            tags = ["organisation"] + tags
        return list(dict.fromkeys(tags)), "Derived from words in the call text, not from a stated list of applicants; check the call page.", "keywords"
    if "PRIZE" in cid:
        return ["individual"], "Prize: see rules of contest.", "rule"
    if cid.startswith("ERC-"):
        return ["researcher"], "ERC grants: a Principal Investigator applies with a host institution.", "rule"
    if re.search(r"EIC-\d{4}-ACCELERATOR", cid):
        return ["sme", "startup"], "EIC Accelerator: single SMEs and start-ups.", "rule"
    if re.search(r"EIC-\d{4}-DEFENCE", cid):
        return ["sme", "startup"], "Limited to SMEs, start-ups and small mid-caps (call text).", "rule"
    if rec["type"] == "2":
        return ["organisation", "ngo"], "External action grants: see the guidelines for applicants.", "rule"
    a = ["organisation"]
    if cid.startswith(("CERV", "JUST")):
        a += ["ngo", "public"]
    if cid.startswith(("CEF", "I3", "JTM")):
        a += ["public"]
    if cid.startswith("HORIZON-MSCA"):
        a += ["university"]
    return a, "Any eligible legal entity, unless the call conditions say otherwise.", "default"
