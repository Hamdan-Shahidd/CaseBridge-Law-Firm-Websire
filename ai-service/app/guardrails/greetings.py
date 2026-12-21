"""A message that only greets gets a fixed reply, so it needs no model and works with any one.

Only a whole greeting counts. "Hello, can my landlord evict me?" is a question, and goes through
the usual checks. The Urdu and Roman Urdu wording needs the same review as `replies.py`.
"""

import re

from app.guardrails.advice import normalize

_HELP_EN = "I can answer questions about the firm and help you book a consultation. How can I help?"
_HELP_RU = (
    "Main firm ke baare mein sawalat ke jawab de sakta hoon aur consultation book karne mein "
    "madad kar sakta hoon. Aap ki kya madad karun?"
)
_HELP_UR = (
    "میں فرم کے بارے میں سوالات کے جواب دے سکتا ہوں اور مشاورت بُک کرنے میں مدد کر سکتا ہوں۔ "
    "میں آپ کی کیا مدد کروں؟"
)

GREETING = {"en": f"Hello. {_HELP_EN}", "ru": f"Adaab. {_HELP_RU}", "ur": f"آداب۔ {_HELP_UR}"}
# "Assalam o alaikum" is answered in kind.
SALAM = {"ru": f"Wa alaikum assalam. {_HELP_RU}", "ur": f"وعلیکم السلام۔ {_HELP_UR}"}

_SALAM_LATIN = r"a ?o ?a|(?:a ?s+ ?)?sala+m(?: ?(?:o|u|ul)? ?(?:a?l[ae]i?y?kum|alikum))?"
_SALAM_URDU = r"السلام علیکم|اسلام علیکم|سلام"
_ENGLISH = r"h+i+|he+l+o+|he+y+|good (?:morning|afternoon|evening|day)|how are you(?: doing)?"
_ROMAN = r"ada+b|(?:aa?p )?(?:kaise|kese|kaisay) (?:hain|hen|ho)|kya ha+l (?:hai|he|hy)"
_URDU = r"ہیلو|ہائے|آداب|(?:آپ )?کیسے (?:ہیں|ہو)|کیا حال ہے"
_TAIL = r"(?: (?:there|sir|madam|ji|جی|صاحب))?"
_PARTS = "|".join((_SALAM_LATIN, _SALAM_URDU, _ENGLISH, _ROMAN, _URDU))
_WHOLE = re.compile(rf"(?:(?:{_PARTS}){_TAIL}(?: |$))+")


def greeting_reply(message: str) -> str | None:
    """The reply to a message that is only a greeting, or None for anything else."""
    text = normalize(message)
    if not _WHOLE.fullmatch(text):
        return None
    if re.search(_SALAM_URDU, text):
        return SALAM["ur"]
    if re.search(rf"\b(?:{_SALAM_LATIN})\b", text):
        return SALAM["ru"]
    if re.search(_URDU, text):
        return GREETING["ur"]
    return GREETING["ru" if re.search(rf"\b(?:{_ROMAN})\b", text) else "en"]
