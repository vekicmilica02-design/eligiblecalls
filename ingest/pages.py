"""Static pages for search engines: one page per current call, sitemap.xml and the 404 page.

The site itself is one page (site/index.html) whose views are hash routes, so search engines see a single URL. This
writes, from site/data/calls.json:
  site/call/<id>/index.html   one page per open or forthcoming call: title, deadline, funding, eligible countries,
                              summary, the official call page, and a link into the app (/#c-<id>)
  site/sitemap.xml            the home page and every call page
Pages of calls that are no longer listed are removed, so their address answers 404 (site/404.html).
The pages carry no import time, so a refresh that changes nothing about a call leaves its page unchanged
(see ingest/deploy_needed.py). Set SITE_URL for another domain.
"""
import datetime, html, json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deadlines as DL

ROOT = os.path.dirname(HERE)
SITE_DIR = os.environ.get("SITE_DIR", os.path.join(ROOT, "site"))
SITE = os.environ.get("SITE_URL", "https://eligiblecalls.pages.dev").rstrip("/")
OUT = os.path.join(SITE_DIR, "call")
ID_OK = re.compile(r"^[A-Za-z0-9._-]{1,150}$")
STATUS = {"open": "Open for submission", "forthcoming": "Forthcoming"}
ELIG = {"Y": "Eligible", "P": "Eligible with a condition", "N": "Not eligible", "C": "Check the call"}
e = lambda s: html.escape(str(s if s is not None else ""), quote=True)


def clip(s, n):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    if len(s) <= n:
        return s
    cut = s[: n - 1].rsplit(" ", 1)[0]
    return cut.rstrip(",;:.") + "…"


def money(v, cur):
    if not v:
        return None
    return f"{cur or 'EUR'} {round(v):,}".replace(",", " ")


def funding_line(f):
    cur = f.get("currency") or "EUR"
    per = f.get("maxPerGrant") or f.get("minPerGrant") or f.get("approxPerGrant")
    parts = []
    if per:
        parts.append(("about " if not (f.get("maxPerGrant") or f.get("minPerGrant")) else "up to ") + money(per, cur) + " per project")
    if f.get("topicBudget"):
        parts.append(money(f["topicBudget"], cur) + " in total")
    elif f.get("callBudget"):
        parts.append(str(f["callBudget"]))
    if f.get("expectedGrants"):
        parts.append(f"{f['expectedGrants']} grant{'s' if f['expectedGrants'] != 1 else ''} expected")
    return ", ".join(parts) or None


def deadline_line(d):
    try:
        dt, _ = DL.parse(d)
    except ValueError:
        return d
    return f"{dt.day} {dt.strftime('%B %Y')}, {DL.label(d)}"


def day(s):
    try:
        d = datetime.date.fromisoformat(str(s)[:10])
    except ValueError:
        return s
    return f"{d.day} {d.strftime('%B %Y')}"


def page(c, names):
    cid = c["id"]
    url = f"{SITE}/call/{cid}/"
    app = f"{SITE}/#c-{cid}"
    title = clip(c.get("title") or cid, 110)
    prog = c.get("programmeName") or c.get("programme") or ""
    nxt = c.get("nextDeadline")
    dl = deadline_line(nxt) if nxt else None
    status = STATUS.get(c.get("status"), c.get("status") or "")
    desc_bits = [f"{prog} call {cid}." if prog else f"Call {cid}."]
    if dl:
        desc_bits.append(f"Deadline {dl}.")
    yes = [names.get(k, k) for k, v in c.get("eligibility", {}).items() if v and v[0] in ("Y", "P")]
    desc_bits.append(f"Open to applicants from {len(yes)} of {len(c.get('eligibility', {}))} European countries listed on Eligible Calls." if yes else "Check the call for eligible countries.")
    meta = clip(" ".join(desc_bits), 300)
    fund = funding_line(c.get("funding") or {})
    groups = {k: [] for k in ELIG}
    for code, v in (c.get("eligibility") or {}).items():
        if v and v[0] in groups:
            groups[v[0]].append(names.get(code, code))
    rows = "".join(f"<tr><th scope=\"row\">{e(ELIG[k])}</th><td>{e(', '.join(sorted(v)))}</td></tr>" for k, v in groups.items() if v)
    reasons = [r for r in (c.get("reasons") or []) if r][:3]
    summary = clip(c.get("description"), 1400)
    ld = {
        "@context": "https://schema.org", "@type": "WebPage", "name": title, "url": url, "description": meta, "inLanguage": "en",
        "isPartOf": {"@type": "WebSite", "name": "Eligible Calls", "url": SITE + "/"},
        "breadcrumb": {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Eligible Calls", "item": SITE + "/"},
            {"@type": "ListItem", "position": 2, "name": title, "item": url}]},
    }
    if c.get("url"):
        ld["relatedLink"] = c["url"]
    facts = [("Call ID", cid), ("Programme", prog), ("Status", status), ("Deadline", dl), ("Opens", day(c["opens"]) if c.get("opens") else None), ("Funding", fund)]
    facts_html = "".join(f"<tr><th scope=\"row\">{e(k)}</th><td>{e(v)}</td></tr>" for k, v in facts if v)
    ld_json = json.dumps(ld, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)} ({e(cid)}) | Eligible Calls</title>
<meta name="description" content="{e(meta)}">
<link rel="canonical" href="{e(url)}">
<link rel="icon" href="/logo.svg" type="image/svg+xml">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Eligible Calls">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(meta)}">
<meta property="og:url" content="{e(url)}">
<meta name="twitter:card" content="summary">
<link rel="stylesheet" href="/static-page.css">
<script type="application/ld+json">{ld_json}</script>
</head>
<body>
<header class="sp-top"><a class="sp-brand" href="/">Eligible Calls</a><span>European funding calls</span></header>
<main class="sp-main">
<p class="sp-crumb"><a href="/">All open calls</a></p>
<h1>{e(title)}</h1>
<p class="sp-lede">{e(prog)}</p>
<p class="sp-actions"><a class="sp-btn" href="{e(app)}">Check eligibility for your country</a>{f' <a class="sp-btn sp-ghost" href="{e(c["url"])}" rel="noopener">Official call page</a>' if c.get("url") else ""}</p>
<table class="sp-facts">{facts_html}</table>
{f'<h2>Summary</h2><p>{e(summary)}</p>' if summary else ""}
<h2>Who can apply, by country</h2>
{f'<table class="sp-elig">{rows}</table>' if rows else "<p>Eligibility is set by the call's own rules: check the official call page.</p>"}
{"".join(f"<p class=\"sp-note\">{e(r)}</p>" for r in reasons)}
<p class="sp-fine">Eligible Calls is an independent directory. The official funding body is the authoritative source for deadlines, eligibility and amounts.</p>
</main>
</body>
</html>
"""


def main():
    data = json.load(open(os.path.join(SITE_DIR, "data", "calls.json"), encoding="utf-8"))
    tax = json.load(open(os.path.join(SITE_DIR, "data", "taxonomy.json"), encoding="utf-8"))
    names = {c["id"]: c["en"] for c in tax.get("countries", [])}
    calls = [c for c in data["calls"] if c.get("status") in STATUS and ID_OK.match(c.get("id") or "")]
    keep = set()
    os.makedirs(OUT, exist_ok=True)
    for c in calls:
        d = os.path.join(OUT, c["id"])
        os.makedirs(d, exist_ok=True)
        p = os.path.join(d, "index.html")
        new = page(c, names)
        if not os.path.exists(p) or open(p, encoding="utf-8").read() != new:
            open(p, "w", encoding="utf-8").write(new)
        keep.add(c["id"])
    removed = 0
    for name in os.listdir(OUT):
        full = os.path.join(OUT, name)
        if os.path.isdir(full) and name not in keep:
            shutil.rmtree(full); removed += 1
    urls = [SITE + "/"] + [f"{SITE}/call/{cid}/" for cid in sorted(keep)]
    sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + \
         "".join(f"  <url><loc>{e(u)}</loc></url>\n" for u in urls) + "</urlset>\n"
    open(os.path.join(SITE_DIR, "sitemap.xml"), "w", encoding="utf-8").write(sm)
    print(f"call pages: {len(keep)} written, {removed} removed; sitemap: {len(urls)} URLs")


if __name__ == "__main__":
    main()
