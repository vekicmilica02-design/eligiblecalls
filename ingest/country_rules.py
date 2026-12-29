"""Country eligibility settled by reading the call's own sources (ingest/country_rules.json).

The Portal and the other sources often give no list of eligible countries in structured form. For those calls a
reviewer reads the call document, the work programme, the list of participating countries or the organiser's page and
records the verdict here, with the source. apply() then fills in only what build.py could not determine (code "C");
a rule marked "force" also replaces a conditional or derived code. Codes set by a rule are "Y" or "N", never a guess:
a call without a rule keeps the code build.py gave it.
"""
import datetime, json, os

PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "country_rules.json")

def load(path=PATH):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

def _eligible(spec, countries, programmes):
    if isinstance(spec, list):
        return set(spec)
    if spec == "ALL":
        return set(countries)
    if spec.startswith("ALL_EXCEPT:"):
        return set(countries) - set(spec.split(":", 1)[1].split())
    # The id of a programme with a published list in build.py (DIGITAL, SMP): full and partial participants.
    return {c for c, v in programmes[spec]["countries"].items() if v[0] in ("Y", "P")}

def apply(calls, countries, programmes, unreviewed=(), data=None):
    """Rewrites eligibility, reasons, ruleSource and countrySource of the calls a rule covers. Returns their ids.
    A programme-wide rule (by call id prefix) never applies to a call listed in `unreviewed` (a restriction nobody has read yet)."""
    data = data or load()
    checked = data["checked"]
    day = datetime.date.fromisoformat(checked)
    shown = f"{day.day} {day:%B %Y}"
    by_id = {i: r for r in data["rules"] for i in r["ids"]}
    by_prefix = [(p, r) for r in data["rules"] for p in r.get("prefixes", [])]
    done = []
    for c in calls:
        rule = by_id.get(c["id"])
        if rule is None and c["id"] not in unreviewed:
            rule = next((r for p, r in by_prefix if c["id"].startswith(p)), None)
        if rule is None:
            continue
        yes = _eligible(rule["eligible"], countries, programmes)
        reasons, emap, changed = [], {}, False
        for cc in countries:
            code, i = c["eligibility"][cc]
            note = c["reasons"][i]
            if code == "C" or rule.get("force"):
                code = "Y" if cc in yes else "N"
                text = (rule.get("notes") or {}).get(cc) or (rule["yes"] if code == "Y" else rule["no"])
                quote = f' The source says: "{rule["quote"]}"' if rule.get("quote") else ""
                note = f"{text}{quote} (Source checked {shown}.)"
                changed = True
            if note not in reasons:
                reasons.append(note)
            emap[cc] = [code, reasons.index(note)]
        if changed:
            c["eligibility"], c["reasons"] = emap, reasons
            c["ruleSource"] = "call"
            c["countrySource"] = {"url": rule.get("url") or c["url"], "checked": checked}
            done.append(c["id"])
    return done
