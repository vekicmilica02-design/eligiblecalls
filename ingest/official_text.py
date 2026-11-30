"""Descriptions for calls whose source entry has no text, taken from the programme's official page.

The Portal topic of the EIC Accelerator is a title ("Short proposal") and a type of action, with no description, so the
assistant's search finds nothing to match a start-up's question against. The text below is the official page's own
wording (shortened, not reworded), with the page it comes from; it is used only when the source description is empty.
"""
import re

EMPTY_TEXT = [
    (r"^HORIZON-EIC-\d{4}-ACCELERATOR", "https://eic.ec.europa.eu/eic-funding-opportunities/eic-accelerator_en",
     "EIC Accelerator. Develop and scaleup innovations with the potential to create or disrupt markets (TRL 6-8). "
     "Single start-ups and SMEs, individuals intending to launch a SME and small mid-caps (can apply for equity only). "
     "Grant component up to EUR 2.5M for innovation activities (TRL 6 to 8). "
     "Investment component of EUR 1M up to EUR 10M for scaling up and other activities (TRL 6 to 9)."),
]


def official_description(call_id, description):
    """(text, source url) for a call with no description of its own, else (description, None)."""
    if (description or "").strip():
        return description, None
    for pattern, url, text in EMPTY_TEXT:
        if re.search(pattern, call_id or ""):
            return text, url
    return description, None
