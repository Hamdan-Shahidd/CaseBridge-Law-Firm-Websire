"""What the service needs from a language model, free of any one provider's types."""

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, TypeVar

from pydantic import BaseModel

StopReason = Literal["end", "tool", "refused", "length"]
Role = Literal["user", "assistant", "tool"]

S = TypeVar("S", bound=BaseModel)


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    # JSON Schema for the arguments.
    parameters: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    args: dict[str, Any]
    # Opaque data a provider needs back when it sees this call again (Gemini's thought signature).
    signature: bytes | None = field(default=None, compare=False)


@dataclass(frozen=True)
class Message:
    """One entry of the conversation. A `tool` message answers the call named by `tool_call_id`."""

    role: Role
    text: str = ""
    tool_calls: tuple[ToolCall, ...] = ()
    tool_call_id: str | None = None
    tool_name: str | None = None


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0

    def __add__(self, other: "Usage") -> "Usage":
        return Usage(
            self.input_tokens + other.input_tokens, self.output_tokens + other.output_tokens
        )


@dataclass(frozen=True)
class LLMTurn:
    text: str = ""
    tool_calls: tuple[ToolCall, ...] = ()
    stop: StopReason = "end"
    usage: Usage = field(default_factory=Usage)


class LLMProvider(Protocol):
    name: str
    # True for providers that send nothing outside this machine.
    local: bool

    async def complete(
        self, system: str, messages: list[Message], tools: list[ToolSpec]
    ) -> LLMTurn: ...

    async def structured(self, system: str, prompt: str, schema: type[S]) -> tuple[S, Usage]: ...


class ProviderError(Exception):
    """The provider failed (network, quota, bad key). The message never holds visitor text."""
