"""The bot may repeat a day or time only if the API gave it one.

The model is told this in the prompt, and this check enforces it: every time, calendar date and
weekday in a reply must also appear in the text the API returned (open-slot labels, the firm's
hours and the FAQ answers). A reply that names anything else is replaced.
"""

import re
from collections.abc import Iterable

_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
_MONTH = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"

_CLOCK = re.compile(r"\b(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?(?!\w)", re.IGNORECASE)
_HOUR_MERIDIEM = re.compile(
    r"\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?!\w)", re.IGNORECASE
)
# "at 12 Mall Road" is an address, so a number before a capitalised word is not an hour.
_AT_HOUR = re.compile(
    r"\bat\s+(\d{1,2})\b(?!\s*(?:%|years?|days?|hours?))(?!\s+(?-i:[A-Z]))", re.IGNORECASE
)
_DAY_MONTH = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+{_MONTH}\b", re.IGNORECASE)
_MONTH_DAY = re.compile(rf"\b{_MONTH}\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?\b", re.IGNORECASE)
_ISO = re.compile(r"\b\d{4}-(\d{2})-(\d{2})\b")
_WEEKDAY = re.compile(
    r"\b(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?s?\b", re.IGNORECASE
)


def _minutes(hour: int, minute: int, meridiem: str | None) -> set[int]:
    """Minutes after midnight this clock reading could mean. 10:00 with no am or pm is either."""
    if minute > 59 or hour > 24:
        return set()
    if meridiem:
        pm = meridiem.lower().startswith("p")
        return {(hour % 12 + (12 if pm else 0)) * 60 + minute}
    if hour > 12 or hour == 0:
        return {hour * 60 + minute}
    return {hour * 60 + minute, (hour % 12 + 12) * 60 + minute}


def times_in(text: str) -> list[set[int]]:
    found: list[set[int]] = []
    for hour, minute, meridiem in _CLOCK.findall(text):
        found.append(_minutes(int(hour), int(minute), meridiem or None))
    for hour, minute, meridiem in _HOUR_MERIDIEM.findall(text):
        found.append(_minutes(int(hour), int(minute or 0), meridiem))
    for hour in _AT_HOUR.findall(text):
        found.append(_minutes(int(hour), 0, None))
    return found


def dates_in(text: str) -> set[tuple[int, int]]:
    """(month, day) pairs written as `3 Dec`, `Dec 3` or `2026-12-03`."""
    found: set[tuple[int, int]] = set()
    for day, month in _DAY_MONTH.findall(text):
        found.add((_MONTHS.index(month.lower()[:3]) + 1, int(day)))
    for month, day in _MONTH_DAY.findall(text):
        found.add((_MONTHS.index(month.lower()[:3]) + 1, int(day)))
    for month, day in _ISO.findall(text):
        found.add((int(month), int(day)))
    return found


def weekdays_in(text: str) -> set[str]:
    return {match.lower() for match in _WEEKDAY.findall(text)}


def unoffered_time(reply: str, allowed_texts: Iterable[str]) -> bool:
    """True if the reply names a time, date or weekday that none of the allowed texts names."""
    allowed = "\n".join(allowed_texts)
    allowed_minutes = {minute for candidates in times_in(allowed) for minute in candidates}
    if any(not (candidates & allowed_minutes) for candidates in times_in(reply)):
        return True
    if not dates_in(reply) <= dates_in(allowed):
        return True
    return not weekdays_in(reply) <= weekdays_in(allowed)
