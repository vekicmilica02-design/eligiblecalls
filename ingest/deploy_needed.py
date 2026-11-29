"""Decide whether a data refresh needs a Cloudflare Pages build.

Pages builds every commit to main, and the free plan allows 500 builds a month. About half of the 2-hourly refreshes
change nothing but timestamps (the import time in changes.json, calls.json and index.json; the date each call page was
last checked). Such a commit is marked [CF-Pages-Skip], unless the deployed data would otherwise grow older than
MAX_AGE_HOURS (default 6), so the "Updated ... ago" line on the site stays well under its 12-hour warning.

Compares the staged files under site/ with HEAD. Prints "build" or "skip" and the reason; exit code 0 either way.
Usage (in the workflow, after git add):  python ingest/deploy_needed.py
"""
import json, os, re, subprocess, sys, time

VOLATILE_KEYS = {"generated", "updated", "fetchedAt", "verified", "checked", "lastVerified", "checkedAt"}
STAMP = re.compile(r"\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?(?:[+-]\d{2}:\d{2})?)?")
MAX_AGE_HOURS = float(os.environ.get("MAX_AGE_HOURS", "6"))


def git(*args, check=True):
    r = subprocess.run(["git", *args], capture_output=True)
    if check and r.returncode != 0:
        raise RuntimeError(r.stderr.decode("utf-8", "replace"))
    return r


def strip(o):
    if isinstance(o, dict):
        return {k: strip(v) for k, v in o.items() if k not in VOLATILE_KEYS}
    if isinstance(o, list):
        return [strip(x) for x in o]
    return o


def same_content(path, old, new):
    """True when two versions of a file differ only in timestamps."""
    if path.endswith(".json"):
        try:
            return strip(json.loads(old)) == strip(json.loads(new))
        except ValueError:
            return old == new
    if path.endswith(".md"):
        t = lambda b: STAMP.sub("<t>", b.decode("utf-8", "replace"))
        return t(old) == t(new)
    return old == new


def material_changes(paths=None):
    """Staged files under site/ whose content changed beyond timestamps (new and deleted files always count)."""
    if paths is None:
        out = git("diff", "--cached", "--name-status", "--no-renames", "--", "site").stdout.decode()
        paths = [line.split("\t", 1) for line in out.splitlines() if line.strip()]
    real = []
    for status, path in paths:
        if status != "M":
            real.append(path); continue
        old = git("show", f"HEAD:{path}").stdout
        new = git("show", f":{path}").stdout
        if not same_content(path, old, new):
            real.append(path)
    return real


def hours_since_last_build(now=None):
    """Hours since the newest commit on HEAD that Pages built (any commit without [CF-Pages-Skip])."""
    r = git("log", "-1", "--format=%ct", "--invert-grep", "--fixed-strings", "--grep=[CF-Pages-Skip]", check=False)
    ts = r.stdout.decode().strip()
    if not ts:
        return None   # history too shallow to tell: build
    return ((now or time.time()) - int(ts)) / 3600


def decide(real, age):
    if real:
        return "build", f"{len(real)} file(s) changed, e.g. {', '.join(real[:3])}"
    if age is None:
        return "build", "no earlier build found in the fetched history"
    if age >= MAX_AGE_HOURS:
        return "build", f"only timestamps changed, but the last build is {age:.1f} h old (limit {MAX_AGE_HOURS:g} h)"
    return "skip", f"only timestamps changed; last build {age:.1f} h ago"


if __name__ == "__main__":
    verdict, why = decide(material_changes(), hours_since_last_build())
    print(f"{verdict}: {why}", file=sys.stderr)
    print(verdict)
