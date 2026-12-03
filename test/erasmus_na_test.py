"""python test/erasmus_na_test.py  (no network)"""
import datetime, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ingest"))
from sources import common as C, erasmus_na as E

class R:  # fake page
    status_code = 200
    def __init__(self, text): self.text = text
pages = {}
C.get = lambda url, **kw: R(pages.get(url, "Small-scale Partnerships Cooperation Partnerships"))

C.NOW = datetime.datetime(2027, 1, 15, 10, 0, tzinfo=datetime.timezone.utc)
recs, st = E.run({}, {})
assert st["published"] == 4 and st["noFutureDeadline"] == 0, st
ka220 = [r for r in recs if r["erasmusAction"] == "KA220"]
assert [r["dl"][0] for r in ka220] == ["2027-03-09T12:00|Europe/Brussels", "2027-10-05T12:00|Europe/Brussels"]  # 2027 guide
assert "RS" in ka220[0]["countries"]["eligible"] and "AL" in ka220[0]["countries"]["partners"]
assert not [r for r in recs if r["erasmusAction"] == "KA210"][0]["countries"]["partners"]
# 2027 guide, Part A: Switzerland and the United Kingdom are associated (applicants), the Faroe Islands are not
assert all(c in r["countries"]["eligible"] for r in recs for c in ("CH", "GB", "RS")), "CH, GB and RS associated in 2027"
assert all("FO" not in r["countries"]["eligible"] for r in recs)
assert "possible additional round" in ka220[1]["title"]

C.NOW = datetime.datetime(2027, 6, 1, tzinfo=datetime.timezone.utc)
recs, st = E.run({}, {})
assert st["published"] == 2 and all("10-05" in r["dl"][0] for r in recs), st

C.get = lambda url, **kw: None  # guide page down: publish nothing
recs, st = E.run({}, {})
assert st["published"] == 0 and st["pageUnavailable"] == 2, st
# a guide year without an encoded list of associated countries is refused, not filled with another year's list
_lg = E.latest_guide
E.latest_guide = lambda: {**_lg(), "guideYear": 2031}
try:
    E.run({}, {}); raise SystemExit("FAIL: unknown guide year accepted")
except RuntimeError as e:
    assert "2031" in str(e)
E.latest_guide = _lg
print("ok   erasmus_na rounds")
