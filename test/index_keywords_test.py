# The assistant's index (ingest/build.py): English words for national calls written in another language, and the type
# of action in words. The functions are read from build.py without running the whole build.
import re, os, sys
SRC = open(os.path.join(os.path.dirname(__file__), "..", "ingest", "build.py"), encoding="utf-8").read()
ns = {"re": re}
exec(SRC[SRC.index("SECTOR_WORDS = {"):SRC.index('idx = [{"id"')], ns)
index_keywords, action_name = ns["index_keywords"], ns["action_name"]
n = 0
def ok(cond, msg):
    global n
    if not cond: print("FAIL", msg); sys.exit(1)
    n += 1
national = {"keywords": [], "scope": "rs", "sectors": ["innovation", "smes", "ai"]}
k = index_keywords(national)
ok("artificial intelligence" in k and any("small business" in x for x in k), k)
ok(index_keywords({"keywords": ["photonics"], "scope": "eu", "sectors": ["ai"]}) == ["photonics"], "EU calls keep the Portal keywords only")
ok(action_name({"typesOfAction": ["HORIZON-PCP HORIZON Pre-commercial Procurement"]}) == "Pre-commercial Procurement", "PCP")
ok(action_name({"typesOfAction": ["HORIZON-RIA HORIZON  Research and Innovation Actions"]}) == "Research and Innovation Actions", "RIA")
ok(action_name({"typesOfAction": ["HORIZON-RPr HORIZON Recognition Prize"]}) == "Recognition Prize", "mixed-case code")
ok(action_name({"typesOfAction": ["EUBA-ACTION EUBA Type of Action"]}) == "", "placeholder dropped")
ok(action_name({}) == "", "no type")
print(f"index keywords: {n} checks passed")
