"""python test/erasmus_na_test.py  (no network)"""
import datetime, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ingest"))
from sources import common as C, erasmus_na as E

class R:  # fake page
    status_code = 200
    def __init__(self, text): self.text = text
pages = {}
C.get = lambda url, **kw: R(pages.get(url, "Small-scale Partnerships Cooperation Partnerships Youth Exchanges Mobility projects for youth workers Youth participation activities"))

# 2027 guide (site/org/erasmus-2027.json): KA210, KA220 and the youth mobility actions KA152, KA153, KA154, two rounds each.
C.NOW = datetime.datetime(2027, 1, 15, 10, 0, tzinfo=datetime.timezone.utc)
recs, st = E.run({}, {})
assert st["guideYear"] == 2027 and st["published"] == 10 and st["noFutureDeadline"] == 0, st
ka220 = [r for r in recs if r["erasmusAction"] == "KA220"]
assert [r["dl"][0] for r in ka220] == ["2027-03-09T12:00|Europe/Brussels", "2027-10-05T12:00|Europe/Brussels"]
ka152 = [r for r in recs if r["erasmusAction"] == "KA152"]
assert [r["dl"][0] for r in ka152] == ["2027-02-11T12:00|Europe/Brussels", "2027-10-05T12:00|Europe/Brussels"]
assert "RS" in ka152[0]["countries"]["eligible"] and ka152[0]["budget"] is None and "unit costs" in ka152[0]["description"]
assert ka152[0]["sectors"] == ["youth"] and "Youth Exchanges (KA152)" in ka152[0]["title"]
assert "RS" in ka220[0]["countries"]["eligible"] and "AL" in ka220[0]["countries"]["partners"]
assert not [r for r in recs if r["erasmusAction"] == "KA210"][0]["countries"]["partners"]
assert "possible additional round" in ka220[1]["title"]

C.NOW = datetime.datetime(2027, 6, 1, tzinfo=datetime.timezone.utc)
recs, st = E.run({}, {})
assert st["published"] == 5 and all("10-05" in r["dl"][0] for r in recs), st

C.get = lambda url, **kw: None  # guide page down: publish nothing
recs, st = E.run({}, {})
assert st["published"] == 0 and st["pageUnavailable"] == 5, st
print("ok   erasmus_na rounds")
