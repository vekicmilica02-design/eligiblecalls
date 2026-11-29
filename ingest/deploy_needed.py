"""Decide whether a data refresh needs a Cloudflare Pages build.

Pages builds every commit to main unless its message contains [CF-Pages-Skip], and the free plan allows 500 builds a
month. The refresh runs every 2 hours and most runs change some call (12 builds a day, about 360 a month, before code
changes and preview builds are counted). So a data commit is built only when:
  - something published changed since the last BUILT commit (timestamps and the order of list items do not count)
    and that build is at least MIN_GAP_HOURS old (default 4), or
  - the last build is MAX_AGE_HOURS old or more (default 6), whatever changed.
Otherwise the commit is marked [CF-Pages-Skip]; its data goes out with the next build, at most MAX_AGE_HOURS later.
That is at most 6 data builds a day (about 180 a month). Calls that close are hidden by the page itself at their
deadline, so the delay only affects new calls and changed details. Code merges always build.

Compares the staged files under site/ with the last built commit. Prints "build" or "skip" and the reason;
exit code 0 either way. Usage (in the workflow, after git add):  python ingest/deploy_needed.py
"""
import json, os, re, subprocess, sys, time

VOLATILE_KEYS = {"generated", "updated", "fetchedAt", "verified", "checked", "lastVerified", "checkedAt"}
STAMP = re.compile(r"\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?(?:[+-]\d{2}:\d{2})?)?")
MAX_AGE_HOURS = float(os.environ.get("MAX_AGE_HOURS", "6"))
MIN_GAP_HOURS = float(os.environ.get("MIN_GAP_HOURS", "4"))
SKIP = "[CF-Pages-Skip]"


def git(*args, check=True):
    r = subprocess.run(["git", *args], capture_output=True)
    if check and r.returncode != 0:
        raise RuntimeError(r.stderr.decode("utf-8", "replace"))
    return r


def strip(o):
    """The content without timestamps, and with every list in a fixed order. The readers of the call documents can
    return the same conditions in another order from one run to the next; a change of order alone is not worth a
    build, and the next build (at most MAX_AGE_HOURS later) publishes it anyway."""
    if isinstance(o, dict):
        return {k: strip(v) for k, v in o.items() if k not in VOLATILE_KEYS}
    if isinstance(o, list):
        return sorted((strip(x) for x in o), key=lambda x: json.dumps(x, sort_keys=True, ensure_ascii=False))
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


def last_built():
    """The newest commit on HEAD that Pages built (any commit without [CF-Pages-Skip]), or None."""
    r = git("log", "-1", "--format=%H", "--invert-grep", "--fixed-strings", f"--grep={SKIP}", check=False)
    return r.stdout.decode().strip() or None


def staged_paths(base=None):
    """(status, path) of the staged files under site/ that differ from `base` (default: the last built commit)."""
    base = base or last_built() or "HEAD"
    out = git("diff", "--cached", "--name-status", "--no-renames", base, "--", "site").stdout.decode()
    return [line.split("\t", 1) for line in out.splitlines() if line.strip()]


def material_changes(paths=None, base=None):
    """Staged files under site/ whose content differs from `base` (default: the last built commit) beyond timestamps
    and list order. New and deleted files always count."""
    base = base or last_built() or "HEAD"
    if paths is None:
        paths = staged_paths(base)
    real = []
    for status, path in paths:
        if status != "M":
            real.append(path); continue
        old = git("show", f"{base}:{path}").stdout
        new = git("show", f":{path}").stdout
        if not same_content(path, old, new):
            real.append(path)
    return real


def hours_since_last_build(now=None):
    """Hours since the newest commit on HEAD that Pages built (any commit without [CF-Pages-Skip])."""
    r = git("log", "-1", "--format=%ct", "--invert-grep", "--fixed-strings", f"--grep={SKIP}", check=False)
    ts = r.stdout.decode().strip()
    if not ts:
        return None   # history too shallow to tell: build
    return ((now or time.time()) - int(ts)) / 3600


def decide(real, age, pending=True):
    """pending: whether anything under site/ (timestamps included) differs from the last built commit."""
    if not pending:
        return "skip", "nothing under site/ differs from the last build"
    if age is None:
        return "build", "no earlier build found in the fetched history"
    if age >= MAX_AGE_HOURS:
        return "build", f"the last build is {age:.1f} h old (limit {MAX_AGE_HOURS:g} h)"
    if real and age >= MIN_GAP_HOURS:
        return "build", f"{len(real)} file(s) changed since the last build, e.g. {', '.join(real[:3])}"
    if real:
        return "skip", f"{len(real)} file(s) changed, but the last build is only {age:.1f} h old (at most one data build every {MIN_GAP_HOURS:g} h)"
    return "skip", f"only timestamps changed since the last build ({age:.1f} h ago)"


if __name__ == "__main__":
    base = last_built() or "HEAD"
    paths = staged_paths(base)
    verdict, why = decide(material_changes(paths, base), hours_since_last_build(), pending=bool(paths))
    print(f"{verdict}: {why}", file=sys.stderr)
    print(verdict)
