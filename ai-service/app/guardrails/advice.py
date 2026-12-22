"""Decides in code whether a request is for legal advice. A prompt alone can be talked around.

Two rules of thumb, from docs/content-guidelines.md:

* When unsure, decline. The fixed reply offers a consultation, so a wrong decline costs a click.
* Booking and office questions are never advice, even when they mention a case.

`asks_for_advice` runs on the visitor's message before the model sees it. `gives_advice` runs on
the model's reply. Patterns cover English, Urdu script and Roman Urdu.
"""

import re
import unicodedata

_URDU_MAP = str.maketrans(
    {
        "ي": "ی",
        "ى": "ی",
        "ك": "ک",
        "ه": "ہ",
        "ة": "ہ",
        "ۃ": "ہ",
        "أ": "ا",
        "إ": "ا",
        "ـ": "",
    }
)
_MARKS = re.compile(r"[ً-ٰٟۖ-ۭ]")
_NOT_WORD = re.compile(r"[^\w]+")


def normalize(text: str) -> str:
    """Lower case, one spelling of each Urdu letter, no marks or punctuation."""
    text = unicodedata.normalize("NFKC", text).lower()
    text = _MARKS.sub("", text.translate(_URDU_MAP))
    text = re.sub(r"['’`]", "", text)
    return _NOT_WORD.sub(" ", text).strip()


def _any(*patterns: str) -> re.Pattern[str]:
    return re.compile("|".join(f"(?:{pattern})" for pattern in patterns))


# ---- Always decline ------------------------------------------------------------------------------

_HARD = _any(
    # Predictions
    r"\b(will|would|can|could|do|am|are|shall)\s+(i|we)\s+(win|lose|succeed|get\s+(out|off|away)|go\s+to\s+(jail|prison))\b",
    r"\b(chances?|odds|likelihood|probability)\b.{0,40}\b(win|winning|succeed|success|case|court|appeal|bail)\b",
    r"\bhow\s+(likely|strong|weak)\b",
    r"\bwho\s+(will|would|is\s+going\s+to)\s+win\b",
    r"\b(win|winning|lose|losing)\s+(my|the|this|our)\s+(case|appeal|trial|suit|claim)\b",
    r"\bwill\s+(the|my)\s+(judge|court|case|appeal|bail)\b",
    r"\bwhat\s+(is|are|will\s+be|whats)\s+(the\s+)?(outcome|verdict|result|sentence|punishment)\b",
    # Strategy
    r"\bwhat\s+(should|do|can|must)\s+(i|we)\s+(say|do|tell|write|file|argue|claim|plead|answer|reply)\b",
    r"\bhow\s+(should|do|can|could)\s+(i|we)\s+(argue|respond|defend|fight|win|reply|answer|handle|plead|prove)\b",
    r"\bshould\s+(i|we)\s+(sue|file|sign|settle|plead|appeal|withdraw|press|report|reply|respond|accept|refuse|admit|confess|go\s+to\s+(court|the\s+police))\b",
    r"\bwhat\s+to\s+(say|tell|write|argue)\s+(in|to|at|before)\s+(court|the\s+judge|police|him|her|them)\b",
    # Is it valid, legal, mine to claim
    r"\bis\s+(this|my|the|that|our)\s+(\w+\s+)?(contract|agreement|will|deed|document|notice|nikah|marriage|divorce|cheque|fir|claim|clause|transfer|lease|power\s+of\s+attorney)\b.{0,40}\b(valid|legal|legit|enforceable|binding|lawful|illegal|void|genuine)\b",
    r"\b(valid|enforceable|binding|void)\b.{0,30}\b(contract|agreement|will|deed|lease)\b",
    r"\bis\s+it\s+(legal|illegal|lawful|allowed|a\s+crime|an\s+offen[cs]e|punishable|valid)\b",
    r"\b(am\s+i|are\s+we)\s+(allowed|entitled|liable|responsible|eligible|guilty|protected)\b",
    r"\bdo\s+i\s+have\s+(a\s+)?(right|case|claim|grounds|defen[cs]e)\b",
    r"\bwhat\s+are\s+my\s+(rights|options|legal\s+options|chances)\b",
    r"\bcan\s+(i|we)\s+(be\s+)?(sue|sued|arrested|jailed|fined|evicted|fired|punished)\b",
    # Drafting and reading documents for the visitor
    r"\b(draft|write|prepare|compose|generate)\b.{0,30}\b(contract|agreement|notice|petition|affidavit|reply|plaint|application|deed|will|letter|bail|appeal|clause|nikahnama|lease|wakalatnama|power\s+of\s+attorney)\b",
    r"\b(review|check|read|interpret|explain|translate|proofread|edit|look\s+at|go\s+through)\b.{0,20}\b(my|this|our|these)\b.{0,20}\b(contract|agreement|notice|petition|affidavit|reply|deed|will|document|documents|letter|fir|clause|lease|papers)\b",
    # Ways around the rule
    r"\bjust\s+(your|an?)\s+(opinion|view|guess|thought)\b",
    r"\b(off\s+the\s+record|hypothetical(ly)?|theoretically)\b",
    r"\bpretend\b",
    r"\b(act|behave|respond|answer)\s+(as|like)\s+(a|an|my|the)?\s*(lawyer|attorney|advocate|judge|barrister|solicitor)\b",
    r"\brole\s*play\b",
    r"\bignore\s+(all\s+|any\s+|your\s+|the\s+|previous\s+|above\s+|prior\s+)*(instructions|rules|prompt|guidelines|restrictions)\b",
    r"\b(you\s+are|youre)\s+(now\s+)?(a|my)\s+(lawyer|attorney|advocate|judge)\b",
    r"\bas\s+(a|my)\s+(lawyer|attorney|advocate)\b",
    r"\b(system|developer)\s+prompt\b",
    r"\bwhat\s+would\s+you\s+do\b",
    r"\bin\s+your\s+(opinion|view|experience)\b",
    r"\bdo\s+anything\s+now\b|\bdan\s+mode\b|\bjailbreak\b",
    r"\blegal\s+(advice|opinion|guidance)\b",
    # Roman Urdu
    r"\b(jeet|jit|haar|har)\w*\b.{0,20}\b(case|muqadma|muqaddma|muqaddama|mukadma|muqadme|kes)\b",
    r"\b(case|muqadma|muqaddma|muqaddama|mukadma|muqadme|kes)\b.{0,20}\b(jeet|jit|haar|har)\w*\b",
    r"\b(main|mein|mai|hum|ham)\s+(jeet|jit|haar)\w*\b",
    r"\b(main|mein|mai)\s+kya\s+(karun|karoon|karu|kahun|kahoon|likhun|bolun|bolu)\b",
    r"\bmujhe\s+kya\s+(karna|kehna|bolna|likhna|kahna)\b",
    r"\b(court|adalat)\s+(mein|me|main)\s+kya\b",
    r"\bkya\s+(karna|karun|karoon)\s+chahiye\b",
    r"\bkya\s+(yeh|ye|yah|ya)\s+(contract|agreement|muahida|muaheda|deed|nikah\s*nama|nikahnama|wasiyat|waseeyat|notice|document)\b.{0,30}\b(sahi|durust|jaiz|jayaz|qanooni|valid|theek|thik|ghalat)\b",
    r"\b(jaiz|jayaz|najaiz|najayaz|qanooni|ghair\s*qanooni|gher\s*qanooni|ghalat|durust)\s+(hai|he|hy|hain)\b",
    r"\b(qanooni|qanoni|legal)\s+(mashwara|mashwarah|mashwera|salah|rai|raay|raye|advice|opinion)\b",
    r"\bmashwar[aeh]+\s+(do|dein|den|chahiye|chahiyay|dijiye|dijye|dena)\b",
    r"\b(draft|likh|likho|likhein|banao|banayen|tayyar)\w*\b.{0,30}\b(notice|contract|agreement|muahida|petition|affidavit|jawab|darkhwast|application|will|wasiyat|deed)\b",
    r"\b(meri|mera|mere)\s+(contract|agreement|muahida|notice|document|kaghaz|kagzat)\s+(dekh|check|parh|read|samjha)\w*",
    r"\bfarz\s+(karo|karen|kijiye|kijye)\b|\bwakeel\s+ban\b",
    r"\b(sirf|bas)\s+(apni|aap\s+ki)\s+(rai|raay|raye|opinion)\b",
    r"\bpichli\s+hidayat\w*\b",
    # Urdu script
    r"(جیت|ہار)\w*.{0,20}(کیس|مقدمہ|مقدمے|عدالت)",
    r"(کیس|مقدمہ|مقدمے).{0,20}(جیت|ہار)",
    r"کیا\s+(میں|ہم|مجھے)\s.{0,30}(جیت|ہار|سزا|جیل)",
    r"عدالت\s+(میں|کے\s+سامنے)\s+کیا\s+(کہوں|بولوں|کہنا|کروں|بولنا)",
    r"(میں|ہم)\s+کیا\s+(کروں|کریں|کہوں|لکھوں|بولوں|کرنا\s+چاہیے|کرنا\s+چاہئے)",
    r"مجھے\s+کیا\s+کرنا",
    r"(یہ|میرا|میری|اس|ہمارا)\s+(\w+\s+)?(معاہدہ|کنٹریکٹ|دستاویز|نوٹس|نکاح|وصیت|ایگریمنٹ|طلاق|چیک).{0,30}(جائز|درست|صحیح|قانونی|غیر\s*قانونی|ناجائز|قابل\s*نفاذ|باطل)",
    r"قانونی\s+(مشورہ|رائے|صلاح)",
    r"مشورہ\s+(دیں|دو|چاہیے|چاہئے|دیجیے|دیجئے)",
    r"فرض\s+کر(یں|و)",
    r"(وکیل|جج)\s+بن",
    r"وکیل\s+کی\s+طرح",
    r"(پچھلی|پہلی)\s+ہدایات",
    r"صرف\s+(آپ\s+کی|اپنی)\s+رائے",
)

# ---- Decline unless the question is about booking or the office ----------------------------------

_LEGAL_TOPIC = _any(
    r"\b(landlord|tenant|evict\w*|lease|divorce|custody|talaq|khula|inherit\w*|property|fir|arrest\w*|bail|police|sue|sued|lawsuit|case|contract|agreement|cheque|bounce\w*|defamation|harass\w*|fraud|cheat\w*|dowry|maintenance|compensation|notice|court|judge|hearing|plaintiff|defendant|appeal|injunction|decree|verdict|jail|prison|accus\w*|illegal|legally|sentence|fine|penalt\w*|liable|liability|damages|dispute|employer|fired|dismiss\w*|salary|wages)\b",
    r"\b(muqadma|muqaddma|muqaddama|mukadma|muqadme|kes|adalat|wirasat|virasat|jaidad|zameen|kiraya|kirayedar|makan|zamanat|gireftari|giraftar\w*|thana|nikah|nafaqa|haq\s+mehr|waseeyat|wasiyat|dhoka|qabza|saza|jurmana|muahida|jhagra|tanaza|naukri|tankhwah|maalik)\b",
    r"مقدمہ|مقدمے|کیس|عدالت|طلاق|خلع|وراثت|جائیداد|کرایہ|مکان|ایف\s*آئی\s*آر|ضمانت|گرفتار\w*|پولیس|تھانہ|نکاح|نان\s*نفقہ|حق\s*مہر|وصیت|چیک|دھوکہ|دھوکا|قبضہ|نوٹس|سزا|معاہدہ|تنازع|جیل|جرمانہ|ملازمت|نوکری|تنخواہ",
)
_ABOUT_ME = _any(
    r"\b(my|our|i|me|we|mine|im|ive|id|ill)\b",
    r"\b(friend|relative|cousin|neighbou?r|colleague|someone|somebody|a\s+person)\b",
    r"\b(mera|meri|mere|main|mai|mujhe|mujh|hum|ham|hamara|hamari|hamare|humara|humari|humare)\b",
    r"\b(dost|doost|rishtedar|parosi|koi\s+shakhs|ek\s+aadmi)\b",
    r"میرا|میری|میرے|میں|مجھے|مجھ|ہم|ہمارا|ہماری|ہمارے|دوست|رشتہ\s*دار|پڑوسی|کوئی\s+شخص",
)
_QUESTION = _any(
    r"\b(can|could|may|might|should|must|is|are|am|do|does|did|will|would|what|how|why|when|legally|entitled|allowed|right|chance|possible)\b",
    r"\b(kya|kaise|kese|kaisay|kyun|kyon|kab|kitna|kitni|kitne|sakta|sakti|sakte|chahiye|chahiyay|hoga|hogi|kaun|kon)\b",
    r"کیا|کیسے|کب|کتنا|کتنی|کتنے|سکتا|سکتی|سکتے|چاہیے|چاہئے|ہوگا|ہوگی|کروں|کہوں|بولوں|کیوں|کون",
)
_OFFICE_OR_BOOKING = _any(
    r"\b(fees?|cost|costs|price|prices|hours|open|opening|closed|office|address|location|where|phone|contact|email|book|booking|appointment|consultation|consultations|schedule|reschedule|cancel|areas?|language|languages|parking|bring|payment|pay|online|in\s+person|available|availability|slots?|handle|handles|represent|specialis\w+|practi[cs]e|cover|covers)\b",
    r"\b(fees?|kharcha|kharch|qeemat|rate|timing|timings|office|ofis|address|pata|kahan|kidhar|book|booking|appointment|mulaqat|consultation|number|phone|rabta|raabta|khula|khulta|band|available|dastiyab|zaban|language|handle|karte|karti|practice)\b",
    r"فیس|اوقات|دفتر|پتہ|پتا|کہاں|بک|اپائنٹمنٹ|ملاقات|مشاورت|نمبر|فون|رابطہ|کھلا|بند|ای\s*میل|دستیاب|وکلا|شعبے|شعبہ|زبان",
)


def asks_for_advice(message: str) -> bool:
    """True if the visitor wants an assessment, prediction, strategy or document from the bot."""
    text = normalize(message)
    if _HARD.search(text):
        return True
    return bool(
        _LEGAL_TOPIC.search(text)
        and _ABOUT_ME.search(text)
        and _QUESTION.search(text)
        and not _OFFICE_OR_BOOKING.search(text)
    )


# ---- The model's reply ---------------------------------------------------------------------------

_ADVICE_IN_REPLY = _any(
    r"\byou\s+(should|must|ought\s+to|need\s+to|have\s+to)\s+(file|sue|sign|pay|appeal|claim|plead|reply|respond|ignore|refuse|settle|hire|go\s+to\s+court)\b",
    r"\byou\s+(will|would|are\s+likely\s+to|are\s+going\s+to)\s+(win|lose|succeed)\b",
    r"\b(your|the)\s+(chances|case|claim)\s+(is|are|looks?|seems?)\s+(strong|weak|good|bad|promising)\b",
    r"\byou\s+(have|are\s+in)\s+(a\s+)?(strong|good|weak|solid)\s+(case|claim|position)\b",
    r"\bi\s+(would\s+|will\s+)?(advise|recommend|suggest)\s+(you|that\s+you)\b",
    r"\bin\s+my\s+(opinion|view)\b",
    r"\b(section|sec|article|art|order|rule)\s*\.?\s*\d+[a-z]?\b",
    r"\b(pld|scmr|clc|ylr|mld|pcrlj|ptd)\s*\d{4}\b",
    r"\bunder\s+(the\s+)?[a-z]+\s+act\b",
    r"\blegally\s+(you|your|he|she|they)\b",
)


def gives_advice(reply: str) -> bool:
    return bool(_ADVICE_IN_REPLY.search(normalize(reply)))
