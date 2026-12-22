"""Replies kept in code, never generated, so a prompt cannot talk the bot out of them.

The Urdu and Roman Urdu wording needs a person who reads Urdu to approve it before real use
(docs/content-guidelines.md). Until then `URDU_REVIEWED` stays False, as docs/architecture.md notes.
"""

import re
from typing import Literal

Language = Literal["en", "ur", "ru"]

URDU_REVIEWED = False

LEGAL_ADVICE: dict[Language, str] = {
    "en": (
        "I can't give legal advice. A lawyer at the firm can look at your situation in a "
        "consultation. Would you like to book one?"
    ),
    "ur": (
        "میں قانونی مشورہ نہیں دے سکتا۔ فرم کا کوئی وکیل مشاورت میں آپ کی صورتحال دیکھ سکتا ہے۔ "
        "کیا آپ مشاورت بُک کرنا چاہیں گے؟"
    ),
    "ru": (
        "Main qanooni mashwara nahi de sakta. Firm ka koi wakeel consultation mein aap ki "
        "surat-e-haal dekh sakta hai. Kya aap consultation book karna chahenge?"
    ),
}

# Shown when the service cannot answer for a reason that is not the visitor's fault.
UNAVAILABLE = (
    "I can't answer that right now. You can book a consultation, or ask a person to contact you."
)
TOO_LONG = (
    "I could not finish that. Please ask again in a shorter way, or ask a person to contact you."
)
UNOFFERED_TIME = (
    "I can only offer times from the firm's booking calendar. Would you like me to look up "
    "the open times?"
)

_URDU_SCRIPT = re.compile(r"[؀-ۿ]")
_ROMAN_URDU = re.compile(
    r"\b(kya|mera|meri|mere|hai|hain|nahi|nahin|karun|karoon|mujhe|aap|ap|kaise|kese|kitna|"
    r"chahiye|sakta|sakti|wakeel|muqadma|talaq|jaidad)\b",
    re.IGNORECASE,
)


def detect_language(text: str) -> Language:
    if _URDU_SCRIPT.search(text):
        return "ur"
    return "ru" if _ROMAN_URDU.search(text) else "en"
