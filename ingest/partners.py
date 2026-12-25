"""Organisations that took part in EU-funded projects, for partner suggestions (site/org/partners/<country>.json).

Source: CORDIS, "EU research projects under Horizon Europe (2021-2027)", the open data set of the European Commission
(https://cordis.europa.eu/data/cordis-HORIZONprojects-csv.zip, reuse under the Commission's reuse policy, CC BY 4.0).
It lists every participant of every Horizon Europe grant: organisation identifier, name, country, city, kind of
organisation and its role, with the project's title, topic and keywords.

For each organisation the file keeps only what a partner search needs: its name, country, city, kind, website, how many
Horizon Europe projects it took part in and coordinated, its latest projects (acronym, title, topic, year, role, a link
to the project's CORDIS page) and the words that describe its projects. Contact persons are not in the source and are not
kept. One file per country, so the server reads only the countries a search asks for.

    python ingest/partners.py              # downloads the data set again only when it changed (Last-Modified)
    python ingest/partners.py --zip FILE   # reads a downloaded copy (tests, offline)
"""
import csv
import io
import json
import math
import os
import re
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "site", "org", "partners")
STATE = os.path.join(HERE, "partners_state.json")
CORDIS_HE = "https://cordis.europa.eu/data/cordis-HORIZONprojects-csv.zip"
UA = {"User-Agent": "eligiblecalls-ingest/1.0 (+https://eligiblecalls.pages.dev)"}
KIND = {"HES": "university", "REC": "research", "PRC": "company", "PUB": "public", "OTH": "other"}
# CORDIS writes Greece and the United Kingdom as EL and UK; the site uses ISO codes.
CC = {"EL": "GR", "UK": "GB"}
MAX_PROJECTS = 6     # latest projects kept per organisation
MAX_TERMS = 24       # words kept per organisation
STOP = set("""a about above across after again against all also am an and any are as at be because been before being below between both but by
can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just
me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these
they this those through to too under until up very was we were what when where which while who whom why will with would you your
project projects research innovation innovative new novel based approach approaches develop development developing use using used towards toward
european europe eu horizon action actions activities activity work results result impact impacts objective objectives aim aims will well within
across across one two three first second high level levels including include includes support supporting key main also however thus via""".split())
WORD = re.compile(r"[a-z][a-z-]{2,}")


def stem(w):
    for suf in ("ations", "ation", "ities", "ity", "ings", "ing", "ies", "es", "s"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w


def words(t):
    return [stem(w.strip("-")) for w in WORD.findall(str(t or "").lower()) if w.strip("-") not in STOP and len(w) > 2]


def fetch(url, since=None):
    req = urllib.request.Request(url, headers=UA, method="HEAD")
    with urllib.request.urlopen(req, timeout=60) as r:
        mod = r.headers.get("Last-Modified")
    if since and mod == since:
        return None, mod
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
        return r.read(), mod


def rows(z, name):
    with z.open(name) as f:
        csv.field_size_limit(10 ** 9)
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8"), delimiter=";")


def build(data, source_date=None):
    """{country: {orgs: [...]}} and the words' document frequencies, from the zipped CORDIS CSV files."""
    z = zipfile.ZipFile(io.BytesIO(data))
    names = {os.path.basename(n): n for n in z.namelist()}
    projects = {}
    for p in rows(z, names["project.csv"]):
        projects[p["id"]] = {"acronym": p.get("acronym") or "", "title": p.get("title") or "", "topic": p.get("topics") or "", "call": p.get("masterCall") or "",
                             "year": (p.get("startDate") or "")[:4], "kw": p.get("keywords") or "", "obj": (p.get("objective") or "")[:600]}
    sci = defaultdict(list)
    if "euroSciVoc.csv" in names:
        for e in rows(z, names["euroSciVoc.csv"]):
            sci[e["projectID"]].append(e.get("euroSciVocTitle") or "")
    orgs = {}
    for o in rows(z, names["organization.csv"]):
        oid, pid = o.get("organisationID"), o.get("projectID")
        if not oid or pid not in projects:
            continue
        cc = CC.get(o.get("country") or "", o.get("country") or "")
        if not re.fullmatch(r"[A-Z]{2}", cc):
            continue
        g = orgs.setdefault(oid, {"id": oid, "name": "", "short": "", "cc": cc, "city": "", "kind": KIND.get(o.get("activityType") or "", "other"),
                                  "sme": False, "url": "", "projects": {}, "coord": 0})
        g["name"] = g["name"] or (o.get("name") or "").strip()
        g["short"] = g["short"] or (o.get("shortName") or "").strip()
        g["city"] = g["city"] or (o.get("city") or "").strip().title()
        g["url"] = g["url"] or (o.get("organizationURL") or "").strip()
        g["sme"] = g["sme"] or (o.get("SME") == "true")
        role = o.get("role") or "participant"
        if role == "coordinator" and pid not in g["projects"]:
            g["coord"] += 1
        g["projects"][pid] = role
    # words of each organisation's projects, and in how many organisations each word appears (for the weights)
    df = Counter()
    bags = {}
    for oid, g in orgs.items():
        c = Counter()
        for pid in g["projects"]:
            p = projects[pid]
            c.update(words(p["title"]) * 3 + words(p["kw"]) * 3 + words(" ".join(sci.get(pid, []))) * 2 + words(p["obj"]))
        bags[oid] = c
        df.update(set(c))
    n = max(1, len(orgs))
    idf = {w: math.log(n / (1 + d)) for w, d in df.items()}
    out = defaultdict(list)
    for oid, g in orgs.items():
        c = bags[oid]
        terms = sorted(c, key=lambda w: -c[w] * idf.get(w, 0))[:MAX_TERMS]
        latest = sorted(g["projects"], key=lambda pid: projects[pid]["year"], reverse=True)[:MAX_PROJECTS]
        out[g["cc"]].append({
            "id": oid, "name": g["name"], **({"short": g["short"]} if g["short"] and g["short"] != g["name"] else {}), "city": g["city"], "kind": g["kind"],
            **({"sme": True} if g["sme"] else {}), **({"url": g["url"]} if re.match(r"https?://", g["url"]) else {}),
            "n": len(g["projects"]), "coord": g["coord"], "terms": " ".join(terms),
            "projects": [{"id": pid, "a": projects[pid]["acronym"], "t": projects[pid]["title"][:160], "topic": projects[pid]["topic"], "y": projects[pid]["year"],
                          **({"coord": True} if g["projects"][pid] == "coordinator" else {})} for pid in latest],
        })
    used = {w for lst in out.values() for o in lst for w in o["terms"].split()}
    return out, {w: round(idf[w], 3) for w in used}, len(projects)


def write(out, idf, nproj, source_date):
    os.makedirs(OUT, exist_ok=True)
    keep = set()
    for cc, lst in out.items():
        lst.sort(key=lambda o: (-o["n"], o["name"]))
        name = f"{cc}.json"
        keep.add(name)
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            json.dump({"country": cc, "orgs": lst}, f, ensure_ascii=False, separators=(",", ":"))
    index = {"source": {"name": "CORDIS - EU research projects under Horizon Europe (2021-2027)", "url": CORDIS_HE, "licence": "CC BY 4.0",
                        "page": "https://data.europa.eu/data/datasets/cordis-eu-research-projects-under-horizon-europe-2021-2027", "date": source_date},
             "projects": nproj, "countries": {cc: len(lst) for cc, lst in sorted(out.items())}, "idf": idf}
    keep.add("index.json")
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    for name in os.listdir(OUT):
        if name.endswith(".json") and name not in keep:
            os.remove(os.path.join(OUT, name))
    return index


def main():
    if "--zip" in sys.argv:
        data, mod = open(sys.argv[sys.argv.index("--zip") + 1], "rb").read(), None
    else:
        state = json.load(open(STATE)) if os.path.exists(STATE) else {}
        try:
            data, mod = fetch(CORDIS_HE, state.get("lastModified") if os.path.exists(os.path.join(OUT, "index.json")) else None)
        except OSError as e:
            print(f"partners: CORDIS not reachable ({e}); the previous files stay", file=sys.stderr)
            return 0
        if data is None:
            print(f"partners: CORDIS data set unchanged ({mod}); nothing written")
            return 0
        json.dump({"lastModified": mod}, open(STATE, "w"))
    out, idf, nproj = build(data)
    index = write(out, idf, nproj, mod)
    print(f"partners: {sum(index['countries'].values())} organisations in {len(index['countries'])} countries from {nproj} Horizon Europe projects")
    return 0


if __name__ == "__main__":
    sys.exit(main())
