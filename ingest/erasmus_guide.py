"""Erasmus+ award criteria and decentralised rounds, read from the Programme Guide (HTML, Part B).

Writes site/org/erasmus-<year>.json, the evaluation framework used by Organization Intelligence.
Award criteria (names, maximum points, the "extent to which" points, thresholds) are parsed from
the official pages, so a new guide only needs a new run and a check of the diff. Eligibility facts
and deadlines are encoded by hand below, each with the sentence of the guide it comes from.

    GUIDE_YEAR=2027 python ingest/erasmus_guide.py   # writes site/org/erasmus-2027.json
    (site/org/erasmus-2026.json was written from the 2026 guide and is kept for reference; the Organization Intelligence
    workspace reads the 2027 file.)

The script refuses to write if the guide's version line or any criterion cannot be parsed.
"""
import html, json, os, re, sys, datetime
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
YEAR = int(os.environ.get("GUIDE_YEAR", "2027"))
OUT = os.path.join(HERE, "..", "site", "org", f"erasmus-{YEAR}.json")
BASE = "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/"
UA = {"User-Agent": "eligiblecalls-ingest/1.0"}

# Hand-encoded facts. Every "quote" is copied from the page named in "url" (2027 guide, version 1 of 18.11.2026);
# the script stops if a quote is no longer on the page.
ACTIONS = [
    {
        "id": "KA210", "slug": "key-action-2/small-scale-partnerships",
        "name": {"en": "Small-scale Partnerships", "sr": "Partnerstva malog obima"},
        "fields": ["school", "vet", "adult", "youth"],
        "managedBy": "national-agency",
        "rounds": [
            {"deadline": "{Y}-03-09T12:00|Europe/Brussels", "kind": "main",
             "quote": "Applicants have to submit their grant application by 9 March at 12:00:00 (midday Brussels time) for projects starting between 1 September and 31 December of the same year."},
            {"deadline": "{Y}-10-05T12:00|Europe/Brussels", "kind": "optional",
             "quote": "If the additional round is organised, applicants have to submit their grant application by 5 October at 12:00:00 (midday Brussels time ), for projects starting between 1 January and 31 August of the following year."},
        ],
        "rules": {
            "applicantCountries": "EU27+ASSOC",
            "minOrganisations": 2, "minCountries": 2,
            "minYearsEstablished": None,
            "lumpSums": [30000, 60000], "durationMonths": [6, 24],
        },
        "quotes": {
            "applicant": "Any participating organisation established in an EU Member State or third country associated to the Programme can be the applicant.",
            "partners": "A Small-scale Partnership is transnational and involves minimum two organisations from two different EU Member States or third countries associated to the Programme.",
            "lumpSums": "There are two pre-defined lump sums grants : EUR 30 000 and EUR 60 000.",
        },
    },
    {
        "id": "KA220", "slug": "key-action-2/cooperation-partnerships",
        "name": {"en": "Cooperation Partnerships", "sr": "Partnerstva za saradnju"},
        "fields": ["school", "vet", "adult", "youth", "higher"],
        "managedBy": "national-agency",
        "rounds": [
            {"deadline": "{Y}-03-09T12:00|Europe/Brussels", "kind": "main",
             "quote": "Applicants have to submit their grant application by 9 March at 12:00:00 (midday Brussels time) for projects starting between 1 September and 31 December of the same year."},
            {"deadline": "{Y}-10-05T12:00|Europe/Brussels", "kind": "optional",
             "quote": "If a second round is organised, applicants must submit their grant application by 5 October at 12:00:00 (midday Brussels time) for projects starting between 1 January and 31 August of the following year"},
        ],
        "rules": {
            "applicantCountries": "EU27+ASSOC",
            "minOrganisations": 3, "minCountries": 3,
            "minYearsEstablished": 2,
            "lumpSums": [120000, 250000, 400000], "durationMonths": [12, 36],
        },
        "quotes": {
            "applicant": "Any participating organisation established in an EU Member State or third country associated to the Programme can be the applicant/coordinator.",
            "established": "In order to be eligible, applicant/coordinator organisations must have been legally established at least 2 years before the application deadline.",
            "partners": "A Cooperation Partnership is a transnational project and must involve minimum three organisations from three different EU Member States or third countries associated to the Programme.",
            "nonAssociated": "However, organisations from third countries not associated to the Programme (regions 1 to 3, with the exception of Belarus) can be involved as partners (not as applicants), if their participation brings an essential added value to the project and as long as the minimum participation from three organisations from three different EU Member States or third countries associated to the Programme is fulfilled.",
        },
    },
]

# Key Action 1 in the field of youth: learning mobility run by the national agencies. Funded by unit costs, so no lump sums.
def _ka1(id_, slug, en, sr, applicant, where, extra_quotes):
    return {
        "id": id_, "slug": slug, "name": {"en": en, "sr": sr}, "fields": ["youth"], "managedBy": "national-agency",
        "rounds": [
            {"deadline": "{Y}-02-11T12:00|Europe/Brussels", "kind": "main",
             "quote": "11 February at 12:00:00 (midday Brussels time) for projects starting between 1 June and 31 December of the same year"},
            {"deadline": "{Y}-10-05T12:00|Europe/Brussels", "kind": "main",
             "quote": "5 October at 12:00:00 (midday Brussels time) for projects starting between 1 February and 30 June of the following year"},
        ],
        "rules": {"applicantCountries": "EU27+ASSOC", "minOrganisations": extra_quotes.pop("_minOrg", None), "minCountries": extra_quotes.pop("_minCountries", None),
                  "minYearsEstablished": None, "lumpSums": None, "durationMonths": None},
        "quotes": {"applicant": applicant, "where": where, **extra_quotes},
    }

TWO_ORGS = "Minimum two participating organisations (at least one sending and at least one receiving organisation) from different countries must be involved."
ACTIONS += [
    _ka1("KA152", "key-action-1/youth-exchanges", "Youth Exchanges", "Razmene mladih",
         "Any eligible participating organisation or group established in an EU Member State or third country associated to the Programme can be the applicant.",
         "To the National Agency of the country in which the applicant is established.", {"partners": TWO_ORGS, "_minOrg": 2, "_minCountries": 2}),
    _ka1("KA153", "key-action-1/mobility-youth-workers", "Mobility projects for youth workers", "Projekti mobilnosti omladinskih radnika",
         "Any eligible participating organisation established in an EU Member State or third country associated to the Programme can be the applicant.",
         "To the National Agency of the country in which the applicant organisation is established.", {"partners": TWO_ORGS, "_minOrg": 2, "_minCountries": 2}),
    _ka1("KA154", "key-action-1/youth-participation", "Youth participation activities", "Aktivnosti učešća mladih",
         "Any eligible participating organisation established in an EU Member State or third country associated to the Programme can be the applicant.",
         "To the National Agency of the country in which the applicant organisation is established.", {}),
]

CRIT = re.compile(r"^(?P<name>[A-Z][^\n]{3,120}?)\s*\(maximum score (?P<max>\d+) points\)\s*$", re.M)
TOTAL = re.compile(r"proposals must score at least (\d+) points")
TOTAL_KA1 = re.compile(r"at least (\d+) out of the total 100 points", re.I)
NAMED_MIN = re.compile(r"at least (\d+)% of the maximum points for the criterion \W(\w[\w ]*?)\W \(i\.e\. a minimum \d+ points\) and at least (\d+)% of the maximum points for the rest")


def text_of(url):
    import time
    for wait in (0, 10, 30, 60):
        time.sleep(wait or 2)
        r = requests.get(url, timeout=60, headers=UA)
        if r.status_code != 429:
            break
    r.raise_for_status()
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", r.text, flags=re.S)
    t = re.sub(r"<(br|p|li|tr|h[1-6]|div)[^>]*>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t)).replace("­", "")
    t = re.sub(r"[ \t ]+", " ", t)
    return "\n".join(x.strip() for x in t.split("\n") if x.strip())


def criteria(t):
    i = t.find("Award criteria")
    m_end = re.compile(r"What are the funding rules|^Funding rules", re.M).search(t, i)
    if i < 0 or not m_end:
        raise SystemExit("award criteria section not found")
    sec = t[i:m_end.start()]
    heads = list(CRIT.finditer(sec))
    out = []
    for k, h in enumerate(heads):
        body = sec[h.end(): heads[k + 1].start() if k + 1 < len(heads) else len(sec)]
        stops = [x for x in (body.find("To be considered for funding"), body.find("In cases where two or more")) if x >= 0]
        body = body[: min(stops) if stops else len(body)]
        pts = [x.strip(" ;") for x in body.split("\n") if x.strip() and x.strip() != "The extent to which:"]
        out.append({"name": h.group("name").strip(), "max": int(h.group("max")), "points": pts})
    m = TOTAL.search(sec) or TOTAL_KA1.search(sec)
    if not out or not m:
        raise SystemExit("criteria or threshold not parsed")
    total = int(m.group(1))
    # Per criterion: "at least half of the maximum score points in each of the categories" (2026 partnerships, youth
    # mobility), or since 2027 for partnerships "at least 70% of the maximum points for the criterion “relevance” ...
    # and at least 50% of the maximum points for the rest".
    named = NAMED_MIN.search(sec)
    per = "half of each maximum, rounded up"
    if named:
        p1, crit_name, p2 = int(named.group(1)), named.group(2).lower(), int(named.group(3))
        per = f"at least {p1}% of the maximum for {crit_name} and at least {p2}% of the maximum for each other criterion, rounded up"
        hit = [c for c in out if c["name"].lower().startswith(crit_name)]
        if len(hit) != 1:
            raise SystemExit(f"criterion '{crit_name}' of the threshold sentence not found")
        for c in out:
            c["min"] = -(-c["max"] * (p1 if c is hit[0] else p2) // 100)
    elif re.search(r"at least half of the maximum (?:score )?points in each of the (?:categories|three award criteria)", sec, re.I):
        for c in out:
            c["min"] = -(-c["max"] // 2)
    else:
        raise SystemExit("per-criterion threshold sentence not found")
    tie = re.search(r"In cases where two or more applications (?:have )?receive[d]? the same total score[^\n]*", sec)
    return out, total, tie.group(0) if tie else None, sec, per


def main():
    g = requests.get("https://erasmus-plus.ec.europa.eu/erasmus-programme-guide", timeout=60, headers=UA)
    g.raise_for_status()
    ver = re.search(r"Version\s+(\d+(?:\.\d+)?)\s+of\s+(\d{2}\.\d{2}\.\d{4})", g.text)
    call = re.search(r"(20\d\d) Erasmus\+ Call for Proposals", g.text)
    if not ver or not call:
        raise SystemExit("guide version line not found")
    if int(call.group(1)) != YEAR:
        raise SystemExit(f"the guide online belongs to the {call.group(1)} call, not {YEAR}")
    actions = []
    for a in ACTIONS:
        url = BASE + a["slug"]
        t = text_of(url)
        crit, total, tie, sec, per = criteria(t)
        for q in a["quotes"].values():
            if re.sub(r"\s+", " ", q) not in re.sub(r"\s+", " ", t):
                raise SystemExit(f"{a['id']}: quoted sentence no longer on the page: {q[:80]}")
        for r in a["rounds"]:
            if re.sub(r"\s+", " ", r["quote"]) not in re.sub(r"\s+", " ", t):
                raise SystemExit(f"{a['id']}: deadline sentence no longer on the page: {r['quote'][:80]}")
        rounds = [{**r, "deadline": r["deadline"].replace("{Y}", str(YEAR))} for r in a["rounds"]]
        actions.append({k: v for k, v in a.items() if k not in ("slug", "rounds")} | {
            "url": url, "rounds": rounds,
            "criteria": [{"id": f"c{i + 1}", **c} for i, c in enumerate(crit)],
            "threshold": {"total": total, "perCriterion": per},
            "tieBreak": tie,
        })
    out = {"programme": "Erasmus+", "guideYear": YEAR, "callYear": int(call.group(1)),
           "guideVersion": f"Version {ver.group(1)} of {ver.group(2)}",
           "guideUrl": "https://erasmus-plus.ec.europa.eu/erasmus-programme-guide",
           "countriesUrl": "https://erasmus-plus.ec.europa.eu/programme-guide/part-a/eligible-countries",
           "nationalAgenciesUrl": "https://erasmus-plus.ec.europa.eu/about-erasmus/contacts/national-agencies",
           "retrieved": datetime.date.today().isoformat(),
           "notice": "Preliminary self-assessment aid. Evaluators score against the official guide of the call year; the guide prevails.",
           "actions": actions}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for a in actions:
        print(a["id"], [(c["name"], c["max"], c["min"], len(c["points"])) for c in a["criteria"]], "total", a["threshold"]["total"])


if __name__ == "__main__":
    main()
