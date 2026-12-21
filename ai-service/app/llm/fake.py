"""Providers that need no key and no network.

`ScriptedProvider` replays the turns a test gives it. `DemoProvider` is a small rule-based bot
that drives the real tools, so the widget works end to end before any model is paid for. It is
not a language model: it answers from the FAQ list and walks through the booking steps.
"""

import json
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel

from app.llm.base import LLMTurn, Message, S, ToolCall, ToolSpec, Usage

TO_BE_CONFIRMED = "[to be confirmed]"

TurnSource = LLMTurn | Callable[[str, list[Message]], LLMTurn]


def blank_for(schema: type[S]) -> S:
    """An instance whose text fields all say `[to be confirmed]`."""
    values: dict[str, Any] = {}
    for name, info in schema.model_fields.items():
        values[name] = [TO_BE_CONFIRMED] if "list" in str(info.annotation) else TO_BE_CONFIRMED
    return schema.model_validate(values)


@dataclass
class ScriptedProvider:
    """Returns the given turns in order and records what it was asked."""

    turns: Iterable[TurnSource] = ()
    results: Iterable[BaseModel] = ()
    name: str = "scripted"
    local: bool = True
    requests: list[tuple[str, list[Message], list[ToolSpec]]] = field(default_factory=lambda: [])
    structured_requests: list[tuple[str, str]] = field(default_factory=lambda: [])

    def __post_init__(self) -> None:
        self._turns = iter(self.turns)
        self._results = iter(self.results)

    async def complete(
        self, system: str, messages: list[Message], tools: list[ToolSpec]
    ) -> LLMTurn:
        self.requests.append((system, list(messages), tools))
        try:
            source = next(self._turns)
        except StopIteration:
            raise AssertionError("the model was called more often than the test expected") from None
        return source(system, messages) if callable(source) else source

    async def structured(self, system: str, prompt: str, schema: type[S]) -> tuple[S, Usage]:
        self.structured_requests.append((system, prompt))
        result = next(self._results, None)
        if result is None:
            return blank_for(schema), Usage()
        return schema.model_validate(result.model_dump()), Usage()


def text_turn(text: str) -> LLMTurn:
    return LLMTurn(text=text, usage=Usage(10, 5))


def call_turn(tool: str, **args: Any) -> LLMTurn:
    call = ToolCall(id=f"call-{tool}", name=tool, args=args)
    return LLMTurn(tool_calls=(call,), stop="tool", usage=Usage(10, 5))


# ---- The rule-based demo bot --------------------------------------------------------------------

_OFFER = re.compile(r"(\w+)=([^|;\]]+)\|([a-z_,]+)")
_FAQ = re.compile(r"Q: (.+)\nA: (.+)")
_EMAIL = re.compile(r"[^\s,;]+@[^\s,;]+\.[^\s,;]+")
_PHONE = re.compile(r"\+?\d[\d\s-]{8,}\d")
_WORD = re.compile(r"[a-z]{3,}")
_BOOKING_WORDS = ("book", "appointment", "slot")
_LAWYER_WORDS = ("lawyer", "advocate", "attorney", "wakeel", "wukala", "team", "وکیل", "وکلا")
_SERVICE_WORDS = ("service", "practice area", "provide", "offer", "cover", "what do you do")
_PLACE = ("where is", "where are", "located", "location", "based", "visit", "directions")
_CONTACT_WORDS = {
    "City": ("city", *_PLACE),
    "Office address": ("address", *_PLACE),
    "Phone": ("phone", "call you", "number", "contact"),
    "Email": ("email", "e-mail", "contact"),
}
_HOURS_WORDS = {"Office hours": ("hours", "open", "timing", "closed")}
_FACT_LINE = re.compile(r"^(City|Office address|Phone|Email|Office hours): (.+)$", re.MULTILINE)
_LAWYER_LINE = re.compile(r"^- (.+?) \([^)]*\): (.*)$", re.MULTILINE)
_AREAS = re.compile(r"^Practice areas: (.+)$", re.MULTILINE)
_AREA_LINE = re.compile(r"^\* (.+?): (.+)$", re.MULTILINE)
_NO_ANSWER = (
    "I can answer questions about the firm, its fees and hours, and help you book a consultation. "
    "Would you like to book one, or ask a person?"
)


def _offered(messages: list[Message]) -> list[tuple[str, str, list[str]]]:
    """The times last shown to the visitor, read from the note added to the assistant's turn."""
    for message in reversed(messages):
        if message.role == "assistant" and "Times shown" in message.text:
            return [(a, b.strip(), c.split(",")) for a, b, c in _OFFER.findall(message.text)]
    return []


def _answer(system: str, text: str) -> str | None:
    words = set(_WORD.findall(text.lower()))
    best, score = None, 1
    for question, answer in _FAQ.findall(system):
        overlap = len(words & set(_WORD.findall(question.lower())))
        if overlap > score:
            best, score = answer, overlap
    return best


def _contact(system: str, text: str, topics: dict[str, tuple[str, ...]]) -> str | None:
    """The firm's own city, address, phone, email and hours, from the facts in the prompt."""
    facts = dict(_FACT_LINE.findall(system))
    lines = [
        f"{label}: {facts[label]}"
        for label, words in topics.items()
        if label in facts and any(word in text for word in words)
    ]
    return "\n".join(lines) or None


def _directory(system: str, text: str) -> str | None:
    """Who the lawyers are and what the firm does, from the facts in the prompt."""
    lawyers = [(name, rest.split(" | ")) for name, rest in _LAWYER_LINE.findall(system)]
    found = _AREAS.search(system)
    areas = found.group(1).split(", ") if found else []
    words = set(re.findall(r"\w+", text))

    for name, facts in lawyers:
        if name.split()[0].lower() in words:
            return "\n".join([f"{name}: {facts[0]}", *facts[1:]])
    for area in areas:
        if area.split()[0].lower() in words:
            about = dict(_AREA_LINE.findall(system)).get(area, "")
            names = [name for name, facts in lawyers if area in facts[0].split(", ")]
            who = f"Lawyers: {', '.join(names)}" if names else ""
            return "\n".join(filter(None, [f"{area}. {about}".strip(), who]))
    if lawyers and any(word in text for word in _LAWYER_WORDS):
        lines = [f"{name}: {facts[0]}" for name, facts in lawyers]
        return "\n".join(["The firm's lawyers:", *lines, "Ask about one by name for details."])
    if areas and any(word in text for word in _SERVICE_WORDS):
        return "\n".join(["The firm's practice areas:", *areas, "Ask about one for details."])
    return None


class DemoProvider:
    name = "demo"
    local = True

    async def complete(
        self, system: str, messages: list[Message], tools: list[ToolSpec]
    ) -> LLMTurn:
        last = messages[-1]
        if last.role == "tool":
            return text_turn(self._after_tool(last))
        text = last.text
        lower = text.lower()

        # A time two lawyers share is told apart by the name, so exact matches come first.
        offered = _offered(messages)
        chosen = [o for o in offered if o[1].lower() in lower] or [
            o for o in offered if o[1].rsplit(", ", 1)[0].lower() in lower
        ]
        for slot_id, _label, modes in chosen[:1]:
            mode = "online" if "online" in lower and "online" in modes else modes[0]
            return call_turn("hold_slot", slot_id=slot_id, mode=mode)

        held = any("held that time" in m.text for m in messages if m.role == "assistant")
        email, phone = _EMAIL.search(text), _PHONE.search(text)
        if held and email and phone:
            name = re.split(r"[,;\n]", text)[0].strip()
            summary = text.replace(email.group(), "").replace(phone.group(), "")
            summary = " ".join(summary.split(","))[len(name) :].strip() or "Consultation"
            return call_turn(
                "create_booking",
                name=name,
                email=email.group(),
                phone=phone.group().strip(),
                summary=summary,
            )
        if any(word in lower for word in _BOOKING_WORDS):
            return call_turn("get_open_slots", days=7)
        answer = (
            _contact(system, lower, _CONTACT_WORDS)
            or _answer(system, text)
            or _contact(system, lower, _HOURS_WORDS)
            or _directory(system, lower)
        )
        if answer:
            return text_turn(answer)
        if "consultation" in lower or "available" in lower:
            return call_turn("get_open_slots", days=7)
        return text_turn(_NO_ANSWER)

    @staticmethod
    def _after_tool(message: Message) -> str:
        result: dict[str, Any]
        try:
            result = json.loads(message.text)
        except ValueError:
            result = {}
        if result.get("error"):
            return "Sorry, that did not work: " + str(result["error"]) + " Please try another time."
        if message.tool_name == "get_open_slots":
            return (
                "Here are the next open times. Choose one."
                if result.get("slots")
                else "There are no open times in the next week. You can ask a person to help."
            )
        if message.tool_name == "hold_slot":
            return (
                "I have held that time for you for a few minutes. Please send your full name, "
                "email, phone number and a short summary of what you would like to discuss, in one "
                "message."
            )
        return "Your consultation is booked. A confirmation has been sent to your email."

    async def structured(self, system: str, prompt: str, schema: type[S]) -> tuple[S, Usage]:
        return blank_for(schema), Usage()
