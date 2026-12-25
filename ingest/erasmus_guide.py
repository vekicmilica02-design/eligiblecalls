"""Erasmus+ award criteria and decentralised rounds, read from the Erasmus+ Programme Guide of one call year.

Writes site/org/erasmus-<year>.json, the evaluation framework used by Organization Intelligence:
- "actions": actions run by the national agencies (KA210, KA220), with their rounds (read by
  ingest/sources/erasmus_na.py) and award criteria;
- "centralised": actions run by EACEA through the EU Funding & Tenders Portal (Capacity Building, Cooperation
  Partnerships submitted by European NGOs, Jean Monnet, Erasmus Mundus, Centres of Vocational Excellence, ...).
  The Portal's call documents for these topics only say that the award criteria are "described in the Erasmus+
  Programme Guide", so the criteria are read from the guide itself. Each Portal topic is matched to one set of
  criteria by its topic identifier, checked against the identifiers the guide page lists;
- "unavailable": actions whose criteria could not be read, with the reason.

Sources, all official:
- the guide's web version, Part B, one page per action (https://erasmus-plus.ec.europa.eu/programme-guide/part-b/...):
  criterion names, maximum scores, the elements evaluators consider, thresholds, tie-break rules;
- the guide's PDF of the same version: every criterion heading and threshold sentence is looked up there and its
  page number is recorded as the reference. A PDF of another version is not used.

Nothing is estimated. Per-criterion minimum scores come from the threshold sentence of the page: explicit numbers,
"at least N points in each of the categories", or "at least half of the maximum" when every half is a whole number.
When the sentence contradicts itself (e.g. "at least half" and "minimum 20 points" for a criterion of 30 points),
that criterion gets no minimum and the conflict is recorded with the sentence. A set whose criteria, maxima or
total threshold cannot be read is left out and listed under "unavailable".

The year's hand-encoded facts (deadlines, eligibility quotes of KA210 and KA220) are checked against the page:
the script refuses to write if a quoted sentence is no longer on it. site/org/erasmus-2026.json was written by the
previous version of this script from the 2026 guide, which is no longer online; it is kept unchanged.

    python ingest/erasmus_guide.py                    # the call year of the guide online (now 2027)
    GUIDE_YEAR=2027 python ingest/erasmus_guide.py    # refuses if the guide online belongs to another year
    python ingest/erasmus_guide.py --if-changed       # (data refresh) reads the guide's version line only, and the
                                                      # guide itself only when the version or the call year changed

The site rate-limits automated reading (HTTP 429): pages are fetched one at a time with a pause, and retried.
"""
import datetime, html, json, math, os, re, subprocess, sys, tempfile, time
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = "https://erasmus-plus.ec.europa.eu"
BASE = SITE + "/programme-guide/part-b/"
GUIDE_PAGE = SITE + "/erasmus-programme-guide"
UA = {"User-Agent": "eligiblecalls-ingest/1.0 (+https://eligiblecalls.pages.dev)"}
PAUSE = float(os.environ.get("GUIDE_PAUSE", "6"))

# The PDF of each call year's guide. Its first page carries the version line, which must match the web version.
PDF = {2027: SITE + "/sites/default/files/2026-11/programme-guide-erasmus-27_en.pdf"}

# ---------------------------------------------------------------------------------------------------
# Actions run by the national agencies. Every "quote" is copied from the page named by "slug" (guide of the year).
ROUNDS = {
    2027: {
        "KA210": [
            {"deadline": "{Y}-03-09T12:00|Europe/Brussels", "kind": "main",
             "quote": "Applicants have to submit their grant application by 9 March at 12:00:00 (midday Brussels time) for projects starting between 1 September and 31 December of the same year."},
            {"deadline": "{Y}-10-05T12:00|Europe/Brussels", "kind": "optional",
             "quote": "If the additional round is organised, applicants have to submit their grant application by 5 October at 12:00:00 (midday Brussels time ), for projects starting between 1 January and 31 August of the following year."},
        ],
        "KA220": [
            {"deadline": "{Y}-03-09T12:00|Europe/Brussels", "kind": "main",
             "quote": "Applicants have to submit their grant application by 9 March at 12:00:00 (midday Brussels time) for projects starting between 1 September and 31 December of the same year."},
            {"deadline": "{Y}-10-05T12:00|Europe/Brussels", "kind": "optional",
             "quote": "If a second round is organised, applicants must submit their grant application by 5 October at 12:00:00 (midday Brussels time) for projects starting between 1 January and 31 August of the following year"},
        ],
    },
}
ACTIONS = [
    {
        "id": "KA210", "slug": "key-action-2/small-scale-partnerships",
        "name": {"en": "Small-scale Partnerships", "sr": "Partnerstva malog obima"},
        "fields": ["school", "vet", "adult", "youth"],
        "managedBy": "national-agency",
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

# Actions run by EACEA (Portal topics). "topics": regular expressions for the Portal topic identifiers, with {Y} for the
# call year; each must match at least one identifier the guide page lists. Pages with several sets of criteria (lots,
# topics, Jean Monnet Modules/Chairs/Centres) have one entry per set, in page order; "label" must match the words that
# introduce the set on the page when the page names them.
CENTRAL = [
    {"id": "CBHE", "slug": "key-action-2/capacity-building-higher-education",
     "name": {"en": "Capacity Building in the field of Higher Education", "sr": "Izgradnja kapaciteta u oblasti visokog obrazovanja"},
     "sets": [{"key": "CBHE", "topics": [r"^ERASMUS-EDU-{Y}-CBHE-"]}], "regions": True, "strands": True},
    {"id": "CB-VET", "slug": "key-action-2/capacity-building-vet",
     "name": {"en": "Capacity Building in the field of Vocational Education and Training", "sr": "Izgradnja kapaciteta u oblasti stručnog obrazovanja i obuke"},
     "sets": [{"key": "CB-VET", "topics": [r"^ERASMUS-EDU-{Y}-CB-VET-"]}]},
    {"id": "CB-YOUTH", "slug": "key-action-2/capacity-building-youth",
     "name": {"en": "Capacity Building in the field of Youth", "sr": "Izgradnja kapaciteta u oblasti omladine"},
     "sets": [{"key": "CB-YOUTH", "topics": [r"^ERASMUS-YOUTH-{Y}-CB(-|$)"]}]},
    {"id": "CB-SPORT", "slug": "key-action-2/capacity-building-sport",
     "name": {"en": "Capacity Building in the field of Sport", "sr": "Izgradnja kapaciteta u oblasti sporta"},
     "sets": [{"key": "CB-SPORT", "topics": [r"^ERASMUS-SPORT-{Y}-CB$"]}]},
    {"id": "PCOOP", "slug": "key-action-2/cooperation-partnerships",
     "name": {"en": "Cooperation Partnerships (submitted to EACEA)", "sr": "Partnerstva za saradnju (prijave EACEA)"},
     "sets": [{"key": "PCOOP", "topics": [r"^ERASMUS-(EDU|YOUTH)-{Y}-PCOOP-ENGO$", r"^ERASMUS-SPORT-{Y}-SCP$"]}]},
    {"id": "SSCP", "slug": "key-action-2/small-scale-partnerships",
     "name": {"en": "Small-scale Partnerships in the field of sport", "sr": "Partnerstva malog obima u oblasti sporta"},
     "sets": [{"key": "SSCP", "topics": [r"^ERASMUS-SPORT-{Y}-SSCP$"]}]},
    {"id": "COVE", "slug": "key-action-2/centres-of-vocational-excellence",
     "name": {"en": "Centres of Vocational Excellence", "sr": "Centri stručne izvrsnosti"},
     "sets": [{"key": "COVE-TOP1", "name": {"en": "Topic 1: Centres of Vocational Excellence", "sr": "Tema 1: Centri stručne izvrsnosti"}, "topics": [r"^ERASMUS-EDU-{Y}-PEX-COVE-TOP1$"]},
              {"key": "COVE-TOP2", "name": {"en": "Topic 2: European Community of Practice for Erasmus+ Centres of Vocational Excellence", "sr": "Tema 2: Evropska zajednica prakse centara stručne izvrsnosti"}, "topics": [r"^ERASMUS-EDU-{Y}-PEX-COVE-TOP2$"]}]},
    {"id": "EM", "slug": "key-action-2/erasmus-mundus-action",
     "name": {"en": "Erasmus Mundus", "sr": "Erasmus Mundus"},
     "sets": [{"key": "EMJM", "name": {"en": "Lot 1: Erasmus Mundus Joint Masters", "sr": "Lot 1: Erasmus Mundus zajednički master programi"}, "topics": [r"^ERASMUS-EDU-{Y}-PEX-EMJM-MOB$"]},
              {"key": "EMDM", "name": {"en": "Lot 2: Erasmus Mundus Design Measures", "sr": "Lot 2: Erasmus Mundus mere za osmišljavanje programa"}, "topics": [r"^ERASMUS-EDU-{Y}-EMJM-DESIGN$"]}]},
    {"id": "ALL-INNO", "slug": "key-action-2/alliances-for-innovation",
     "name": {"en": "Alliances for Innovation", "sr": "Savezi za inovacije"},
     "sets": [{"key": "ALL-INNO-1", "label": r"Topic 1", "name": {"en": "Topic 1: Alliances for Education and Enterprises", "sr": "Tema 1: Savezi obrazovanja i preduzeća"}, "topics": [r"^ERASMUS-EDU-{Y}-PI-ALL-INNO-EDU-ENTERP$"]},
              {"key": "ALL-INNO-2", "label": r"Topic 2", "name": {"en": "Topic 2: Alliances for Sectoral Cooperation on Skills", "sr": "Tema 2: Savezi za sektorsku saradnju u oblasti veština"}, "topics": [r"^ERASMUS-EDU-{Y}-PI-ALL-INNO-BLUEPRINT$"]}]},
    {"id": "VIRT-EXCH", "slug": "key-action-1/virtual-exchanges",
     "name": {"en": "Erasmus+ Virtual Exchanges", "sr": "Erasmus+ virtuelne razmene"},
     "sets": [{"key": "VIRT-EXCH", "topics": [r"^ERASMUS-EDU-{Y}-VIRT-EXCH-"]}]},
    {"id": "TEACH-ACA", "slug": "key-action-2/erasmus-teacher-academies",
     "name": {"en": "Erasmus+ Teacher Academies", "sr": "Erasmus+ akademije za nastavnike"},
     "sets": [{"key": "TEACH-ACA", "topics": [r"^ERASMUS-EDU-{Y}-PEX-TEACH-ACA$"]}]},
    {"id": "SPORT-EV", "slug": "key-action-2/not-for-profit-european-sport-events",
     "name": {"en": "Not-for-profit European Sport Events", "sr": "Neprofitni evropski sportski događaji"},
     "sets": [{"key": "SPORT-EV", "topics": [r"^ERASMUS-SPORT-{Y}-(LSS|S)NCESE$"]}]},
    {"id": "EYT", "slug": "key-action-3/european-youth-together",
     "name": {"en": "European Youth Together", "sr": "Evropska omladina zajedno"},
     "sets": [{"key": "EYT", "topics": [r"^ERASMUS-YOUTH-{Y}-YOUTH-TOG$"]}]},
    {"id": "JM-HEI", "slug": "jean-monnet-actions/higher-education-projects",
     "name": {"en": "Jean Monnet actions in the field of higher education", "sr": "Žan Mone aktivnosti u oblasti visokog obrazovanja"},
     "sets": [{"key": "JM-MODULE", "label": r"Jean Monnet Modules", "name": {"en": "Jean Monnet Modules", "sr": "Žan Mone moduli"}, "topics": [r"^ERASMUS-JMO-{Y}-HEI-TCH-RSCH-MODULE$"]},
              {"key": "JM-CHAIR", "label": r"Jean Monnet Chairs", "name": {"en": "Jean Monnet Chairs", "sr": "Žan Mone katedre"}, "topics": [r"^ERASMUS-JMO-{Y}-HEI-TCH-RSCH-CHAIR$"]},
              {"key": "JM-COE", "label": r"Jean Monnet Centres of Excellence", "name": {"en": "Jean Monnet Centres of Excellence", "sr": "Žan Mone centri izvrsnosti"}, "topics": [r"(?i)^ERASMUS-JMO-{Y}-HEI-TCH-RSCH-COE$"]}]},
    {"id": "JM-NET", "slug": "jean-monnet-actions/policy-debate",
     "name": {"en": "Jean Monnet policy debate (networks)", "sr": "Žan Mone debata o politikama (mreže)"},
     "sets": [{"key": "JM-NET", "topics": [r"^ERASMUS-JMO-{Y}-NETWORKS-HEI-"]}]},
    {"id": "JM-NET-SCH", "slug": "jean-monnet-actions/networks",
     "name": {"en": "Jean Monnet Networks in other fields of education and training", "sr": "Žan Mone mreže u drugim oblastima obrazovanja i obuke"},
     "sets": [{"key": "JM-NET-SCH", "topics": [r"^ERASMUS-JMO-{Y}-NETWORKS-SCHOOLS$"]}]},
    {"id": "JM-LEU", "slug": "jean-monnet-actions/learning-eu",
     "name": {"en": "Jean Monnet Learning EU initiatives in other fields of education and training", "sr": "Žan Mone inicijative „Učenje o EU” u drugim oblastima obrazovanja i obuke"},
     "sets": [{"key": "JM-LEU", "topics": [r"^ERASMUS-JMO-{Y}-OFET-LEARNING-EU$"]}]},
    {"id": "JM-TT", "slug": "jean-monnet-actions/teacher-training",
     "name": {"en": "Jean Monnet teacher training", "sr": "Žan Mone obuka nastavnika"},
     "sets": [{"key": "JM-TT", "topics": [r"^ERASMUS-JMO-{Y}-OFET-TT$"]}]},
]

# ---------------------------------------------------------------------------------------------------
# Reading pages

def text_of_html(t):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", t, flags=re.S)
    t = re.sub(r"<(br|p|li|tr|h[1-6]|div)[^>]*>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t)).replace("\xad", "")
    t = re.sub(r"[ \t ]+", " ", t)
    return "\n".join(x.strip() for x in t.split("\n") if x.strip())


_last = [0.0]
def fetch(url, binary=False, tries=4):
    for k in range(tries):
        wait = PAUSE - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            r = requests.get(url, timeout=120, headers=UA, allow_redirects=True)
        except requests.RequestException:
            r = None
        if r is not None and r.status_code == 200:
            return r.content if binary else r.text
        if r is not None and r.status_code in (403, 404, 410):
            return None
        time.sleep(PAUSE * (k + 2))   # 429 or a server error: wait longer each time
    return None


# ---------------------------------------------------------------------------------------------------
# Parsing an award-criteria section

N = lambda s: re.sub(r"\s+", " ", str(s or "")).strip()
KEY = lambda s: re.sub(r"[^a-z0-9]+", "", str(s or "").lower())   # for comparing web and PDF text

HEAD = re.compile(r"^(?P<name>[A-Z][^\n]{2,140}?)\s*[-–—]?\s*\(\s*maximum score:?\s*(?:points\s*)?(?P<max>\d{1,3})(?:\s*points)?\s*\)\s*:?\s*$")
STRAND = re.compile(r"^In particular for Strands? (\d)(?:\s*(?:and|,)\s*(\d))?\s*:?\s*$", re.I)
REGIONS = re.compile(r"\b[Rr]egions? ((?:\d{1,2}a?)(?:\s*(?:,|and)\s*\d{1,2}a?)*)")
LABEL = re.compile(r"^(?P<label>[A-Z][A-Za-z’'/ -]{2,45}?)\s*:\s+(?P<text>\S.+)$")
TOTAL = re.compile(r"must score at least (\d{1,3}) points")
SET_START = re.compile(r"^(Award criteria\b.*|.*award criteria (?:below )?apply\b.*|The following award criteria apply.*)$", re.I)
END = re.compile(r"^(What are the funding rules\?|Additional information|Setting up a project|Which are the criteria|What else should you know)", re.I)
REGION_SENT = re.compile(r"(For Regions? [^:.]{1,40}? countries:[^.]*\.)")


def region_list(s):
    m = REGIONS.search(s)
    return re.findall(r"\d{1,2}a?", m.group(1)) if m else []


def crit_key(name):
    n = name.lower()
    for k in ("relevance", "design", "partnership", "impact"):
        if k in n:
            return k
    return re.sub(r"[^a-z]+", " ", n).split()[0]


def parse_aspects(lines, strands):
    """The lines under one criterion heading: [{label, text, strand, regions, regionNotes}]."""
    out, strand = [], None
    for ln in lines:
        m = STRAND.match(ln)
        if m:
            strand = [x for x in m.groups() if x] if strands else None
            continue
        if ln.rstrip(":").strip().lower() in ("the extent to which", "the extent to which the proposal"):
            continue
        a = {"text": ln}
        lm = LABEL.match(ln)
        if lm and len(lm.group("label").split()) <= 6:
            a = {"label": lm.group("label").strip(), "text": lm.group("text").strip()}
        if strand:
            a["strand"] = strand
        # "Important: Regarding Regions 5a, 6 ..." / "In regions 5a, 6 ...": the whole element is regional
        if re.match(r"^(Important:\s*)?(Regarding|In|For) regions?\b", ln, re.I) and region_list(ln):
            a["regions"] = region_list(ln)
        # "For Region 2 countries: ..." inside an element: kept apart, shown only for the topics of those regions
        notes = []
        for s in REGION_SENT.findall(a["text"]):
            notes.append({"regions": region_list(s), "text": s.strip()})
            a["text"] = N(a["text"].replace(s, " "))
        if notes:
            a["regionNotes"] = notes
        out.append(a)
    return out


def parse_threshold(sentence, crits):
    """Total and per-criterion minimum scores from the threshold sentence. Returns (total, outOf, mins, rule, conflicts)
    or raises ValueError when the sentence does not give a minimum for every criterion."""
    s = N(sentence)
    m = TOTAL.search(s)
    if not m:
        raise ValueError("no total threshold")
    total = int(m.group(1))
    om = re.search(r"out of (?:the total )?(\d{2,3})", s)
    out_of = int(om.group(1)) if om else None
    rest = s[m.end():]
    keys = [crit_key(c["name"]) for c in crits]
    if len(set(keys)) != len(keys):
        raise ValueError("criteria names not distinct")
    mins, rule, conflicts = {}, None, []
    each = re.search(r"at (?:least )?(\d{1,2}) (?:score )?points in each of the (?:categories|award criteria)", rest)
    half = re.search(r"at least half of the maximum (?:score )?points in each of the", rest)
    if each:
        mins = {k: int(each.group(1)) for k in keys}; rule = "each"
    else:
        # Numbers of points (not percentages), in order. Each owns the criterion words after it, up to the next number;
        # when there are none, the words before it, back to the previous number ("criterion “relevance” (i.e. a minimum 18 points)").
        nums = [x for x in re.finditer(r"(\d{1,2})\s*(?:score\s*)?points?\b", rest)]
        for i, x in enumerate(nums):
            after = rest[x.end(): nums[i + 1].start() if i + 1 < len(nums) else len(rest)]
            before = rest[(nums[i - 1].end() if i else 0): x.start()]
            found = [k for k in keys if re.search(r"\b" + k, after.lower())]
            if not found:
                found = [k for k in keys if re.search(r"\b" + k, before.lower()) and k not in mins]
            for k in found:
                if k in mins and mins[k] != int(x.group(1)):
                    raise ValueError(f"two minimums for {k}")
                mins[k] = int(x.group(1))
        if mins:
            rule = "explicit"
    if half:
        if not mins:
            if any(c["max"] % 2 for c in crits):
                raise ValueError("half of an odd maximum")
            mins = {k: c["max"] // 2 for k, c in zip(keys, crits)}; rule = "half"
        else:
            for k, c in zip(keys, crits):
                if k in mins and mins[k] != math.ceil(c["max"] / 2):
                    conflicts.append({"criterion": c["name"], "stated": mins[k], "half": c["max"] / 2})
                    mins[k] = None
    missing = [c["name"] for k, c in zip(keys, crits) if k not in mins]
    if missing:
        raise ValueError("no minimum for " + ", ".join(missing))
    for k, c in zip(keys, crits):
        if mins[k] is not None and not (0 < mins[k] <= c["max"]):
            raise ValueError(f"minimum {mins[k]} outside 0..{c['max']}")
    return total, out_of, [mins[k] for k in keys], rule, conflicts


def split_sets(lines):
    """Award-criteria sets of a page: [{label, heads: [(name, max, line)], start, end, threshold: line}]."""
    sets, cur, label = [], None, ""
    for i, ln in enumerate(lines):
        if END.match(ln) and cur and cur["heads"]:
            cur["end"] = i; sets.append(cur); cur = None
            continue
        if SET_START.match(ln):
            if cur and cur["heads"]:
                cur["end"] = i; sets.append(cur); cur = None
            label = ln
            continue
        h = HEAD.match(ln)
        if h:
            name = N(h.group("name")).rstrip(" -–—")
            if cur and any(KEY(n) == KEY(name) for n, _, _ in cur["heads"]):
                cur["end"] = i; sets.append(cur); cur = None
            if cur is None:
                cur = {"label": label, "heads": [], "start": i}
            cur["heads"].append((name, int(h.group("max")), i))
    if cur and cur["heads"]:
        cur["end"] = len(lines); sets.append(cur)
    for s in sets:
        s["threshold"] = next((i for i in range(s["heads"][-1][2] + 1, s["end"]) if TOTAL.search(lines[i])), None)
    return sets


def parse_set(lines, s, strands):
    heads = s["heads"]
    stop = s["threshold"] if s["threshold"] is not None else s["end"]
    crits = []
    for k, (name, mx, i) in enumerate(heads):
        j = heads[k + 1][2] if k + 1 < len(heads) else stop
        crits.append({"id": f"c{k + 1}", "name": name, "max": mx, "aspects": parse_aspects(lines[i + 1:j], strands)})
    if s["threshold"] is None:
        raise ValueError("no threshold sentence")
    sentence = lines[s["threshold"]]
    total, out_of, mins, rule, conflicts = parse_threshold(sentence, crits)
    mx = sum(c["max"] for c in crits)
    if out_of is not None and out_of != mx:
        raise ValueError(f"maxima add up to {mx}, the page says out of {out_of}")
    if not (0 < total <= mx):
        raise ValueError(f"total threshold {total} outside 0..{mx}")
    for c, m in zip(crits, mins):
        c["min"] = m
    after = lines[s["threshold"] + 1: s["end"]]
    tie = [N(x) for x in after if re.search(r"ex-aequo|same total score|priority will be based on|prioritised according|further prioritisation", x, re.I)][:4]
    step2 = []
    if "Step 2" in after:
        k = after.index("Step 2")
        step2 = [N(x) for x in after[k + 1:k + 3]]
    return {"criteria": crits, "threshold": {"total": total, "max": mx, "perCriterion": rule, "sentence": N(sentence), "conflicts": conflicts},
            "tieBreak": tie, "procedure": step2}


def page_topic_ids(t, year):
    return sorted(set(re.findall(rf"\bERASMUS-[A-Z]+-{year}-[A-Za-z0-9-]*[A-Za-z0-9]", t)))


def cbhe_regions(lines, year):
    """Topic identifier -> {code, name, priorities} from the CBHE page ("Region 2 - Neighbourhood East" ... "Topic ID: ...",
    and the regional priorities listed "in each regional context")."""
    names, out = {}, {}
    for i, ln in enumerate(lines):
        m = re.match(r"^Region (\w+) - (.+)$", ln)
        if m:
            for nxt in lines[i + 1:i + 4]:
                t = re.match(rf"^Topic ID: (ERASMUS-EDU-{year}-CBHE-[A-Za-z0-9-]+)$", nxt)
                if t:
                    names[t.group(1)] = (m.group(1), m.group(2).strip())
                    break
    pri = {}
    i = next((k for k, x in enumerate(lines) if "in each regional context" in x), None)
    if i is not None:
        for ln in lines[i + 1:i + 16]:
            m = re.match(r"^([A-Z][A-Za-z -]{2,30}?) : (.+)$", ln)
            if not m:
                break
            pri[m.group(1).strip().lower()] = m.group(2).strip()
    for tid, (code, name) in names.items():
        out[tid] = {"code": code, "name": name, "priorities": pri.get(name.lower())}
    return out


def strand_names(lines):
    out = {}
    for ln in lines:
        m = re.match(r"^Strand (\d): (.{5,90})$", ln)
        if m and m.group(1) not in out:
            out[m.group(1)] = m.group(2).strip()
    return out


# ---------------------------------------------------------------------------------------------------
# The PDF of the same version: page references and a second check of the text

class Pdf:
    def __init__(self, pages):
        self.pages = [N(p) for p in pages]
        self.raw = " ".join(self.pages)
        self.offsets, o = [], 0
        for p in self.pages:
            self.offsets.append(o); o += len(p) + 1
        self.low = self.raw.lower()

    def page_at(self, pos):
        page = 1
        for i, o in enumerate(self.offsets):
            if o <= pos:
                page = i + 1
            else:
                break
        return page

    def finds(self, text):
        """Positions of text in the PDF, ignoring spacing, punctuation and bullets between words."""
        words = re.findall(r"[a-z0-9]+", str(text or "").lower())[:30]
        if len(words) < 6:
            return []
        rx = re.compile(r"[^a-z0-9]{0,8}".join(re.escape(w) for w in words))
        return [m.start() for m in rx.finditer(self.low)]


def pdf_text(data):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data); f.flush()
        out = subprocess.run(["pdftotext", "-enc", "UTF-8", f.name, "-"], capture_output=True, timeout=300)
    if out.returncode:
        raise RuntimeError("pdftotext failed")
    return out.stdout.decode("utf-8", "replace").split("\f")


THRESHOLD_END = re.compile(r"\s(Ex-aequo|Ex aequo|In cases where|If this does not|Following this|What are the funding rules|Step 2|Additional information|In addition,)", re.I)


def pdf_check(pdf, p, ids=(), after=0):
    """Checks a set against the PDF of the same version and records page numbers. Every element of each criterion is
    looked up; the set is anchored either on an element found only once in the whole guide or on one of the set's
    topic identifiers, whichever places all criteria in order close together (sentences repeated in several actions
    are thus not mistaken for this one). The maximum scores printed with the headings must be the same, and the PDF's
    own threshold paragraph must give the same total and minimum scores. Returns the problems found."""
    if not pdf:
        return ["no PDF of this version"]
    # "after": where the previous set of the same page ends in the PDF (the sets of a page follow each other there too)
    hits = [[[x for x in pdf.finds(a["text"]) if x >= after] for a in c["aspects"] if len(a["text"]) > 60] for c in p["criteria"]]
    occ = [sorted({x for h in hs for x in h}) for hs in hits]
    refs = sorted({h[0] for hs in hits for h in hs if len(h) == 1}
                  | {m.start() for t in ids for m in re.finditer(re.escape(t.lower()) + r"(?![a-z0-9-])", pdf.low) if m.start() >= after})
    if not refs:
        return ["no element of the criteria found once in the PDF"]

    def place(ref):
        pages, problems, last = [], [], None
        for c, hits in zip(p["criteria"], occ):
            later = [x for x in hits if last is None or x >= last]   # the criteria follow each other in the PDF
            at = min(later, key=lambda x: abs(x - ref)) if later else None
            if at is None or abs(at - ref) > 30000:
                pages.append(None); problems.append(f"no element of '{c['name']}' found in the PDF near the rest of the set")
                continue
            pages.append(min(x for x in later if at - 6000 <= x <= at)); last = at   # the criterion starts at its first element
        return problems, pages, last

    def spread(x):
        got = [v for v in x[1] if v is not None]
        return (len(x[0]), (max(got) - min(got)) if got else 0)
    problems, pos, last = min((place(r) for r in refs), key=spread)
    for c, at in zip(p["criteria"], pos):
        if at is not None:
            c["pdfPage"] = pdf.page_at(at)
    if last is None:
        return problems
    m = re.search(r"to be considered for (funding|award)", pdf.low[last:])
    if not m:
        return problems + ["threshold sentence not found in the PDF"]
    tp = last + m.start()
    p["_end"] = tp
    para = pdf.raw[tp:tp + 1200]
    e = THRESHOLD_END.search(para)
    sentence = para[:e.start()] if e else para[:900]
    p["threshold"]["pdfPage"] = pdf.page_at(tp)
    first = min(x for x in pos if x is not None)
    maxima = [int(x) for x in re.findall(r"maximum\s*(?:score:?)?\s*(?:points\s*)?(\d{1,3})\s*(?:points)?\s*\)", pdf.low[max(0, first - 2500):tp])]
    want = [c["max"] for c in p["criteria"]]
    if sorted(maxima[-len(want):]) != sorted(want):
        problems.append(f"maximum scores in the PDF {maxima[-len(want):]}, on the page {want}")
    try:
        total, _, mins, _, _ = parse_threshold(sentence, p["criteria"])
        if total != p["threshold"]["total"] or mins != [c["min"] for c in p["criteria"]]:
            problems.append(f"the PDF's threshold sentence gives {total} and {mins}: {sentence[:400]}")
    except ValueError as e:
        problems.append(f"the PDF's threshold sentence could not be read ({e}): {sentence[:400]}")
    return problems


# ---------------------------------------------------------------------------------------------------

# ---------------------------------------------------------------------------------------------------
# Eligibility of an EACEA action: who can apply, the consortium, the duration, the maximum grant and the funding model,
# each as the guide's own text, with the numbers read from it only where the wording is unambiguous. The generator uses
# the numbers (minimum applicants and countries, the parts of the consortium) and gives the texts to the model.

SCHEMA = 2   # version of this file's layout: a new layout reads the guide again even when its version is unchanged
ELIG_START = re.compile(r"^(?:Which|What) are the criteria to be met\b", re.I)
ELIG_END = re.compile(r"^(?:Award criteria\b|What are the award criteria|Where to apply\?|When to apply\?|How to apply\?|Setting up a project|What else should you know)", re.I)
SUB = [("who", re.compile(r"^(?:Who can apply\??|Eligible participating organisations\b.*|Eligible participants\b.*)$", re.I)),
       ("consortium", re.compile(r"^(?:Consortium composition\b.*|Number and profile of participating organisations?\b.*|Composition of the consortium\b.*)$", re.I)),
       ("venue", re.compile(r"^(?:Geographic(?:al)? (?:location|coverage)\b.*|Venue(?:\(s\))? of the activit\w*\b.*)$", re.I)),
       ("duration", re.compile(r"^Duration of (?:the )?projects?\b.*$", re.I)),
       ("other", re.compile(r"^(?:Priorities addressed|Eligibility criteria|Other criteria|Additional eligibility criteria|Where to apply\?|When to apply\?)\s*$", re.I))]
WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12}
NUMW = r"(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"
ORGS = r"(?:applicants|organisations|organizations|HEIs|legal entities|entities|beneficiaries|full partners|partners|institutions|VET providers)"


def _num(v):
    return int(v) if str(v).isdigit() else WORDS.get(str(v).lower())


def _clean(lines):
    """Lines of a block as text: footnote numbers left on their own line by the page are dropped."""
    out = []
    for l in lines:
        l = l.strip()
        if not l or re.fullmatch(r"\d{1,2}", l):
            continue
        # a line the page broke (a footnote mark, an open bracket, a phrase cut after "at least"), not a new list item
        if out and (re.match(r"^[,.;:)]", l) or re.search(r"[(]$", out[-1]) or re.search(r"\b(?:the|of|and|or|to|from|in|a|an|for|at|least|by|with)$", out[-1], re.I)):
            out[-1] = out[-1] + " " + l
        else:
            out.append(l)
    return "\n".join(out)


def consortium_numbers(text):
    """Minimum applicants and countries, and the parts of the consortium, where the text states them plainly."""
    flat = N(text)
    out = {}
    # the whole consortium's minimum, not a per-country one ("each of these countries must involve at least 1 HEI")
    m = next((x for x in re.finditer(r"(?:consortium of|must be submitted by|must include|(?:must )?involv(?:es?|ing)\s+(?=minimum|a minimum|at least))\s*(?:a minimum of |minimum of |at least |minimum )?" + NUMW + r"\s+" + ORGS, flat, re.I)
              if not re.search(r"\b(?:each|country|countries)\b[^.;:]{0,25}$", flat[max(0, x.start() - 40):x.start()], re.I)
              and not (x.group(0).lower().startswith("involving") and not re.search(r"applicants|beneficiaries", x.group(0), re.I))), None)
    if m:
        out["minApplicants"] = _num(m.group(1))
        tail = re.sub(r"\([^)]*\)", "", flat[m.end():m.end() + 200])
        c = re.match(r"[^.;:]*?\bfrom (?:at least |a minimum of |minimum )?" + NUMW + r"\s+(?:different\s+)?(?:eligible\s+)?(?:countries|EU Member States)", tail, re.I)
        if c:
            out["minCountries"] = _num(c.group(1))
    # "minimum 6 independent entities from 6 different eligible countries": the whole consortium's countries
    if "minCountries" not in out:
        cs = [_num(x.group(1)) for x in re.finditer(r"\bfrom (?:at least |a minimum of |minimum )?" + NUMW + r"\s+(?:different\s+)?(?:eligible\s+)?countries\b", flat, re.I)]
        if cs:
            out["minCountries"] = max(cs)
    parts = []
    for l in re.split(r"[:;]\s+|\n", text):
        q = re.match(r"^(?:minimum|at least)\s+" + NUMW + r"\s+(?:[\w-]+\s+){0,3}?" + ORGS[:-1] + r"|legal entity|organisation|entity|HEI)\b(.*)$", l.strip(), re.I) \
            or re.match(r"^(?:minimum|at least)\s+" + NUMW + r"\s+(?:legal entit(?:y|ies)|organi[sz]ations?|entit(?:y|ies)|HEIs?)\b(.*)$", l.strip(), re.I)
        if not q:
            continue
        rest = q.group(q.lastindex)
        group = "third" if re.search(r"not associated", rest, re.I) else "programme" if re.search(r"Member State|associated to the Programme", rest, re.I) else None
        if not group:
            continue
        nc = re.search(r"from\s+" + NUMW + r"\s+different", rest, re.I)
        n = _num(q.group(1))
        # "7 entities from different EU Member States": as many countries as entities
        parts.append({"n": n, "group": group, "countries": _num(nc.group(1)) if nc else n if re.search(r"from different", rest, re.I) else 1,
                      **({"sameRegion": True} if re.search(r"same (?:eligible )?region", rest, re.I) else {}), "text": l.strip()})
    # several kinds of project with their own minimums ("Type I: ...", "Type II: ...", "European-wide events: ..."):
    # which one the applicant writes is not known here, so no numbers
    if len(re.findall(r"(?m)^[^:\n]{3,60}\s?:\s*(?:at least|a minimum of|minimum)\s+\d", text)) >= 2:
        return {}
    if parts:
        out["parts"] = parts
        if "minCountries" not in out:
            out["minCountries"] = sum(p["countries"] for p in parts)
    return out


def eligibility_blocks(t):
    """Each "criteria to be met" section of the page: {who, consortium, venue, duration} texts and numbers."""
    lines = t.split("\n")
    blocks, cur, key = [], None, None
    for l in lines:
        s = l.strip()
        if ELIG_START.match(s) or (cur is None and re.match(r"^Eligibility criteria\s*$", s, re.I)) or re.match(r"^For .{5,160}?:\s*in order to be eligible\b", s, re.I):
            cur = {"title": s, "_": {}}
            blocks.append(cur)
            key = None
            continue
        if cur is None:
            continue
        if ELIG_END.match(s) and not re.match(r"^(?:Where|When) to apply", s, re.I) or (key and re.match(r"^(?:Where|When) to apply\?", s, re.I)):
            cur = None
            continue
        sub = next((k for k, rx in SUB if rx.match(s)), None)
        if sub:
            key = sub
            cur["_"].setdefault(key, [])
            continue
        if key:
            cur["_"][key].append(l)
    out = []
    for b in blocks:
        e = {"title": b["title"]}
        for k in ("who", "consortium", "duration"):
            if b["_"].get(k):
                e[k] = {"text": _clean(b["_"][k])[:2500]}
        if "consortium" in e:
            e["consortium"].update(consortium_numbers(e["consortium"]["text"]))
        if "duration" in e:
            ms = sorted({int(x) for x in re.findall(r"\b(\d{1,3})\b(?=[^.]{0,30}?months)", N(e["duration"]["text"])) if 3 <= int(x) <= 96})
            if ms:
                e["duration"]["months"] = ms
            rng = re.search(r"between\s+(\d{1,3})\s+and\s+(\d{1,3})\s+months", N(e["duration"]["text"]), re.I)
            if rng:
                e["duration"]["range"] = [int(rng.group(1)), int(rng.group(2))]
        if len(e) > 1:
            out.append(e)
    return out


def funding_of(t):
    """The maximum EU grant sentence(s) and the funding model of the page."""
    flat = N(t)
    out = {}
    found = [m for m in re.finditer(r"[^.]*\bmaximum (?:EU )?(?:grant|contribution)(?: amount)? per (?:project|grant) is (?:EUR|€)\s?(\d{1,3}(?:[  ,.]?\d{3})*)\b[^.]*\.?", flat, re.I)]
    if found:
        vals = [int(re.sub(r"[^\d]", "", m.group(1))) for m in found]
        out["maxGrant"] = {"text": " ".join(m.group(0).strip() for m in found)[:600], "values": vals, **({"eur": vals[0]} if len(set(vals)) == 1 else {})}
    l = re.search(r"[^.]*\blump sum\b[^.]*\.", flat, re.I)
    if l:
        out["lumpSum"] = {"text": l.group(0).strip()[:400]}
    return out


def eligibility_for_sets(t, cfgs):
    """The eligibility of each set: one section per set when the page has as many, the same section for all sets when the
    page has one, else the sections' texts without numbers (which set a number belongs to is not certain)."""
    blocks, fund = eligibility_blocks(t), funding_of(t)
    if not blocks:
        return [None] * len(cfgs)
    if len(blocks) == len(cfgs):
        return [{**b, **fund} for b in blocks]
    if len(blocks) == 1:
        return [{**blocks[0], **fund} for _ in cfgs]
    joined = {"title": " / ".join(b["title"] for b in blocks), "ambiguous": True}
    for k in ("who", "consortium", "duration"):
        txt = "\n\n".join(b[k]["text"] for b in blocks if k in b)
        if txt:
            joined[k] = {"text": txt[:4000]}
    return [{**joined, **fund} for _ in cfgs]


def topic_res(cfg, year):
    return [r.replace("{Y}", str(year)) for r in cfg["topics"]]


def central_action(a, t, year, pdf):
    """One EACEA action from its page text: {id, name, url, sets, ...}, or raises ValueError with the reason."""
    lines = t.split("\n")
    ids = page_topic_ids(t, year)
    found = split_sets(lines)
    if not found:
        raise ValueError("no award criteria section on the page")
    cfgs = a["sets"]
    if len(found) != len(cfgs):
        raise ValueError(f"{len(found)} sets of award criteria on the page, {len(cfgs)} expected")
    sets, end = [], 0
    elig = eligibility_for_sets(t, cfgs)
    for i, (cfg, s) in enumerate(zip(cfgs, found)):
        if cfg.get("label") and not re.search(cfg["label"], s["label"]):
            raise ValueError(f"set {cfg['key']}: introduced by '{s['label'][:80]}', expected '{cfg['label']}'")
        res = topic_res(cfg, year)
        listed = [x for x in ids if any(re.search(r, x) for r in res)]
        if not listed:
            raise ValueError(f"set {cfg['key']}: none of the topic identifiers on the page matches {res}")
        p = parse_set(lines, s, a.get("strands"))
        problems = pdf_check(pdf, p, listed, end)
        end = p.pop("_end", end)
        sets.append({"key": cfg["key"], **({"name": cfg["name"]} if cfg.get("name") else {}), "label": s["label"], "topics": res, "pageTopicIds": listed, **p,
                     "pdfVerified": not problems, **({"pdfProblems": problems} if problems else {}), **({"eligibility": elig[i]} if elig[i] else {})})
    out = {"id": a["id"], "name": a["name"], "url": BASE + a["slug"], "sets": sets}
    if a.get("strands"):
        out["strands"] = strand_names(lines)
    if a.get("regions"):
        out["regions"] = cbhe_regions(lines, year)
    return out


def national_action(a, t, year, pdf):
    flat = N(t)
    for q in a["quotes"].values():
        if N(q) not in flat:
            raise SystemExit(f"{a['id']}: quoted sentence no longer on the page: {q[:80]}")
    rounds = ROUNDS.get(year, {}).get(a["id"])
    if not rounds:
        raise SystemExit(f"{a['id']}: no deadlines encoded for {year}")
    for r in rounds:
        if N(r["quote"]) not in flat:
            raise SystemExit(f"{a['id']}: deadline sentence no longer on the page: {r['quote'][:80]}")
    lines = t.split("\n")
    found = split_sets(lines)
    if len(found) != 1:
        raise SystemExit(f"{a['id']}: {len(found)} sets of award criteria")
    p = parse_set(lines, found[0], False)
    problems = pdf_check(pdf, p)
    p.pop("_end", None)
    return {k: v for k, v in a.items() if k != "slug"} | {
        "url": BASE + a["slug"], "rounds": [{**r, "deadline": r["deadline"].replace("{Y}", str(year))} for r in rounds],
        "criteria": [{**c, "points": [x["text"] for x in c["aspects"]]} for c in p["criteria"]],
        "threshold": p["threshold"], "tieBreak": p["tieBreak"][0] if p["tieBreak"] else None,
        "pdfVerified": not problems, **({"pdfProblems": problems} if problems else {}),
    }


def guide_version(t):
    ver = re.search(r"Version\s+(\d+(?:\.\d+)?)\s+of\s+(\d{2})\.(\d{2})\.(\d{4})", t or "")
    call = re.search(r"(20\d\d) Erasmus\+ Call for Proposals", t or "")
    if not ver or not call:
        raise SystemExit("guide version line not found")
    return int(call.group(1)), ver.group(1), (ver.group(2), ver.group(3), ver.group(4))


def build(year, num, date, page_text, pdf_pages, pdf_note=None):
    """The whole file from the pages' text (page_text(slug) -> text or None) and the PDF's pages (or None)."""
    d, m, y = date
    version = f"Version {num} of {d}.{m}.{y}"
    pdf = None
    if pdf_pages:
        head = N(pdf_pages[0])
        if f"Version {num} {d}/{m}/{y} ({year})" in head:
            pdf = Pdf(pdf_pages)
        else:
            pdf_note = "The PDF found is of another version: " + head[:160]
    actions = []
    for a in ACTIONS:
        t = page_text(a["slug"])
        if not t:
            raise SystemExit(f"{a['id']}: page not available")
        actions.append(national_action(a, t, year, pdf))
    central, unavailable = [], []
    for a in CENTRAL:
        url = BASE + a["slug"]
        topics = [r for s in a["sets"] for r in topic_res(s, year)]
        t = page_text(a["slug"])
        if not t:
            unavailable.append({"id": a["id"], "name": a["name"], "url": url, "topics": topics, "reason": "page_unavailable",
                                "detail": "The guide page for this action could not be opened."})
            continue
        try:
            central.append(central_action(a, t, year, pdf))
        except ValueError as e:
            unavailable.append({"id": a["id"], "name": a["name"], "url": url, "topics": topics, "reason": "not_parsed", "detail": str(e)})
    return {"programme": "Erasmus+", "schema": SCHEMA, "guideYear": year, "callYear": year, "guideVersion": version,
            "guideUrl": GUIDE_PAGE, "pdf": {"url": PDF.get(year), "used": bool(pdf), **({"note": pdf_note} if pdf_note else {})},
            "countriesUrl": SITE + "/programme-guide/part-a/eligible-countries",
            "nationalAgenciesUrl": SITE + "/about-erasmus/contacts/national-agencies",
            "retrieved": datetime.date.today().isoformat(),
            "notice": "Preliminary self-assessment aid. Evaluators score against the official guide of the call year; the guide prevails.",
            "actions": actions, "centralised": central, "unavailable": unavailable}


def main():
    year, num, date = guide_version(fetch(GUIDE_PAGE))
    want = int(os.environ.get("GUIDE_YEAR", year))
    if want != year:
        raise SystemExit(f"the guide online belongs to the {year} call, not {want}")
    path = os.path.join(HERE, "..", "site", "org", f"erasmus-{year}.json")
    version = f"Version {num} of {'.'.join(date)}"
    prev = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    if "--if-changed" in sys.argv and prev.get("guideVersion") == version and prev.get("schema") == SCHEMA:
        print(f"Erasmus+ Programme Guide {year}: {version}, unchanged; nothing read")
        return
    pages, note = None, None
    if PDF.get(year):
        data = fetch(PDF[year], binary=True)
        if data:
            pages = pdf_text(data)
        else:
            note = "The PDF could not be downloaded."
    else:
        note = "No PDF address known for this year."
    cache = {}
    def page_text(slug):
        if slug not in cache:
            t = fetch(BASE + slug)
            cache[slug] = text_of_html(t) if t else None
        return cache[slug]
    out = build(year, num, date, page_text, pages, note)
    json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for a in out["actions"]:
        print(a["id"], [(c["max"], c["min"], c.get("pdfPage")) for c in a["criteria"]], "total", a["threshold"]["total"], "pdf", a["pdfVerified"])
    for a in out["centralised"]:
        for s in a["sets"]:
            print(s["key"], [(c["max"], c["min"], c.get("pdfPage")) for c in s["criteria"]], "total", s["threshold"]["total"], s["threshold"]["perCriterion"],
                  "CONFLICT" if s["threshold"]["conflicts"] else "", "pdf", s["pdfVerified"], s.get("pdfProblems", ""))
    for u in out["unavailable"]:
        print("UNAVAILABLE", u["id"], u["reason"], u["detail"])


if __name__ == "__main__":
    main()
