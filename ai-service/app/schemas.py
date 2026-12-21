"""The JSON that crosses the wire between Express and this service. Field names are camelCase."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class Wire(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class SlotOption(Wire):
    """One open time Express offered. `slot_id` is what the model passes to `hold_slot`."""

    slot_id: str = Field(max_length=40)
    label: str = Field(max_length=120)
    lawyer_name: str = Field(max_length=120)
    modes: list[Literal["in_person", "online"]]


class ChatMessage(Wire):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)
    # The times shown beside an assistant message, so a later turn can still refer to them.
    slots: list[SlotOption] = Field(default_factory=lambda: [], max_length=12)


class Faq(Wire):
    question: str = Field(max_length=300)
    answer: str = Field(max_length=2000)


class Lawyer(Wire):
    slug: str = Field(max_length=100)
    name: str = Field(max_length=120)
    areas: list[str] = Field(default_factory=lambda: [], max_length=20)
    city: str = Field(default="", max_length=100)
    courts: list[str] = Field(default_factory=lambda: [], max_length=10)
    languages: list[str] = Field(default_factory=lambda: [], max_length=10)
    education: list[str] = Field(default_factory=lambda: [], max_length=10)
    about: str = Field(default="", max_length=600)


class PracticeArea(Wire):
    name: str = Field(max_length=200)
    description: str = Field(default="", max_length=600)


class Firm(Wire):
    name: str = Field(max_length=120)
    office_hours: str = Field(default="", max_length=300)
    phone: str = Field(default="", max_length=40)
    city: str = Field(default="", max_length=100)
    email: str = Field(default="", max_length=200)
    address: str = Field(default="", max_length=300)


class ChatRequest(Wire):
    session_id: str = Field(pattern=r"^[0-9a-f]{24}$")
    messages: list[ChatMessage] = Field(min_length=1, max_length=60)
    faqs: list[Faq] = Field(default_factory=lambda: [], max_length=60)
    firm: Firm
    practice_areas: list[str] = Field(default_factory=lambda: [], max_length=40)
    lawyers: list[Lawyer] = Field(default_factory=lambda: [], max_length=40)
    area_details: list[PracticeArea] = Field(default_factory=lambda: [], max_length=40)
    today: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class BookingResult(Wire):
    id: str
    label: str
    lawyer_name: str


class ToolEvent(Wire):
    """What happened, never with the visitor's words or details."""

    tool: str
    ok: bool
    ms: int


class UsageOut(Wire):
    provider: str
    model: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0


Guardrail = Literal["legal_advice", "unoffered_time", "unavailable", "rounds"]


class ChatResponse(Wire):
    reply: str
    slots: list[SlotOption] = Field(default_factory=lambda: [])
    booking: BookingResult | None = None
    guardrail: Guardrail | None = None
    events: list[ToolEvent] = Field(default_factory=lambda: [])
    usage: UsageOut
