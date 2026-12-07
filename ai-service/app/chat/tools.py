"""The three tools the model may call. Each argument set is checked here before Express sees it."""

import json
import time
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.express import ExpressClient, ExpressError
from app.llm.base import ToolCall, ToolSpec
from app.schemas import BookingResult, SlotOption, ToolEvent


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OpenSlotsArgs(Strict):
    practice_area: str = Field(default="", max_length=100, description="Practice area, if known.")
    lawyer: str = Field(
        default="", max_length=100, description="A lawyer's slug, if one was named."
    )
    from_date: str = Field(
        default="",
        pattern=r"^(\d{4}-\d{2}-\d{2})?$",
        description="First day to look at, YYYY-MM-DD. Empty means today.",
    )
    days: int = Field(default=7, ge=1, le=14, description="How many days to look at.")


class HoldSlotArgs(Strict):
    slot_id: str = Field(
        pattern=r"^[A-Za-z0-9]{4,40}$",
        description="The slot_id of a time returned by get_open_slots.",
    )
    mode: Literal["in_person", "online"]


class CreateBookingArgs(Strict):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$", max_length=200)
    phone: str = Field(pattern=r"^\+?[\d\s-]{7,20}$")
    summary: str = Field(
        min_length=10, max_length=500, description="One or two lines on what to discuss."
    )


def _clean(node: Any) -> Any:
    if isinstance(node, dict):
        items: dict[str, Any] = node  # pyright: ignore[reportUnknownVariableType]
        return {key: _clean(value) for key, value in items.items() if key != "title"}
    return node


def _schema(model: type[BaseModel]) -> dict[str, Any]:
    schema: dict[str, Any] = _clean(model.model_json_schema())
    schema["additionalProperties"] = False
    return schema


TOOLS = [
    ToolSpec(
        "get_open_slots",
        "List the next open consultation times. Call this before offering any time.",
        _schema(OpenSlotsArgs),
    ),
    ToolSpec(
        "hold_slot",
        "Hold one of the times get_open_slots returned, for a few minutes, while the visitor "
        "gives their details.",
        _schema(HoldSlotArgs),
    ),
    ToolSpec(
        "create_booking",
        "Book the held time. Call only after the visitor has confirmed their details.",
        _schema(CreateBookingArgs),
    ),
]


@dataclass
class ChatState:
    """What this turn knows: the times Express offered, and what the tools did."""

    session_id: str
    known: dict[str, SlotOption] = field(default_factory=lambda: {})
    shown: list[SlotOption] = field(default_factory=lambda: [])
    booking: BookingResult | None = None
    events: list[ToolEvent] = field(default_factory=lambda: [])

    def learn(self, slots: list[SlotOption]) -> None:
        self.known.update({slot.slot_id: slot for slot in slots})


def _error(message: str) -> str:
    return json.dumps({"error": message})


async def _open_slots(args: OpenSlotsArgs, state: ChatState, express: ExpressClient) -> str:
    params = {
        "sessionId": state.session_id,
        "practiceArea": args.practice_area,
        "lawyer": args.lawyer,
        "from": args.from_date,
        "days": args.days,
    }
    data = await express.open_slots({key: value for key, value in params.items() if value != ""})
    slots = [SlotOption.model_validate(item) for item in data.get("slots", [])]
    state.learn(slots)
    state.shown = slots
    if not slots:
        return json.dumps({"slots": [], "note": "There are no open times in this period."})
    return json.dumps(
        {
            "slots": [
                {"slot_id": s.slot_id, "when": s.label, "lawyer": s.lawyer_name, "modes": s.modes}
                for s in slots
            ]
        }
    )


async def _hold(args: HoldSlotArgs, state: ChatState, express: ExpressClient) -> str:
    slot = state.known.get(args.slot_id)
    if slot is None:
        # Never forwarded: a time the API did not return cannot be held.
        return _error("That time was not offered. Call get_open_slots and choose from its times.")
    if args.mode not in slot.modes:
        return _error("That time does not allow that mode. Choose one of: " + ", ".join(slot.modes))
    data = await express.hold_slot(
        {"sessionId": state.session_id, "slotId": args.slot_id, "mode": args.mode}
    )
    return json.dumps(
        {
            "held": True,
            "when": slot.label,
            "lawyer": slot.lawyer_name,
            "minutes": data.get("minutes"),
        }
    )


async def _book(args: CreateBookingArgs, state: ChatState, express: ExpressClient) -> str:
    data = await express.create_booking({"sessionId": state.session_id, **args.model_dump()})
    state.booking = BookingResult.model_validate(data)
    return json.dumps(
        {"booked": True, "when": state.booking.label, "lawyer": state.booking.lawyer_name}
    )


async def run_tool(call: ToolCall, state: ChatState, express: ExpressClient) -> str:
    """Runs one call and returns the text the model reads. Never raises on bad input or Express."""
    started = time.monotonic()
    try:
        if call.name == "get_open_slots":
            result = await _open_slots(OpenSlotsArgs.model_validate(call.args), state, express)
        elif call.name == "hold_slot":
            result = await _hold(HoldSlotArgs.model_validate(call.args), state, express)
        elif call.name == "create_booking":
            result = await _book(CreateBookingArgs.model_validate(call.args), state, express)
        else:
            result = _error("There is no such tool.")
    except ValidationError as error:
        # Only field names go back, so the visitor's details are never echoed.
        fields = ", ".join(sorted({".".join(map(str, e["loc"])) for e in error.errors()}))
        result = _error(f"Invalid arguments: {fields}.")
    except ExpressError as error:
        result = _error(error.message)
    ok = not result.startswith('{"error"')
    state.events.append(
        ToolEvent(tool=call.name, ok=ok, ms=int((time.monotonic() - started) * 1000))
    )
    return result
