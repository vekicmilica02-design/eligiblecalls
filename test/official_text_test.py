"""Official descriptions for calls without text (ingest/official_text.py). Run: python3 test/official_text_test.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ingest"))
from official_text import official_description, EMPTY_TEXT

text, src = official_description("HORIZON-EIC-2027-ACCELERATOR-01", "")
assert src == "https://eic.ec.europa.eu/eic-funding-opportunities/eic-accelerator_en" and "start-ups and SMEs" in text, (text, src)
print("ok   EIC Accelerator without a description gets the official page's text and its address")
assert official_description("HORIZON-EIC-2027-ACCELERATOR-01", "Portal text.") == ("Portal text.", None)
print("ok   a description of the call's own is kept")
assert official_description("HORIZON-CL3-2027-02-CS-ECCC-01", "") == ("", None)
print("ok   other calls without text stay without text")
assert all(url.startswith("https://") and text.strip() for _, url, text in EMPTY_TEXT)
print("ok   every entry names an https source")
print("\n4 tests passed")
