"""The Gemini adapter against a stub of the SDK client: no key, no network."""

from types import SimpleNamespace
from typing import Any

import pytest
from google.genai import errors, types
from pydantic import BaseModel

from app.llm.base import Message, ProviderError, ToolCall, ToolSpec
from app.llm.gemini import GeminiProvider, to_contents

TOOL = ToolSpec("get_open_slots", "List times", {"type": "object", "properties": {}})


def response(
    parts: list[types.Part] | None,
    finish: types.FinishReason | None = types.FinishReason.STOP,
) -> types.GenerateContentResponse:
    candidates = (
        [types.Candidate(content=types.Content(role="model", parts=parts), finish_reason=finish)]
        if parts is not None
        else []
    )
    return types.GenerateContentResponse(
        candidates=candidates,
        usage_metadata=types.GenerateContentResponseUsageMetadata(
            prompt_token_count=11, candidates_token_count=7
        ),
    )


class StubClient:
    def __init__(self, result: types.GenerateContentResponse | Exception) -> None:
        self.result = result
        self.calls: list[dict[str, Any]] = []
        self.aio = SimpleNamespace(models=SimpleNamespace(generate_content=self._generate))

    async def _generate(self, **kwargs: Any) -> types.GenerateContentResponse:
        self.calls.append(kwargs)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def provider(
    result: types.GenerateContentResponse | Exception,
) -> tuple[GeminiProvider, StubClient]:
    stub = StubClient(result)
    return GeminiProvider("key", "chat-model", "draft-model", client=stub), stub


async def test_a_text_reply() -> None:
    gemini, stub = provider(response([types.Part(text="Hello there ")]))
    turn = await gemini.complete("system", [Message(role="user", text="Hi")], [TOOL])
    assert (turn.text, turn.stop, turn.tool_calls) == ("Hello there", "end", ())
    assert (turn.usage.input_tokens, turn.usage.output_tokens) == (11, 7)
    assert stub.calls[0]["model"] == "chat-model"


async def test_automatic_function_calling_is_off_and_tools_are_declared() -> None:
    gemini, stub = provider(response([types.Part(text="ok")]))
    await gemini.complete("the system prompt", [Message(role="user", text="Hi")], [TOOL])
    config: Any = stub.calls[0]["config"]
    assert config.automatic_function_calling is not None
    assert config.automatic_function_calling.disable is True
    assert config.system_instruction == "the system prompt"
    assert config.tools is not None
    declarations = config.tools[0].function_declarations
    assert declarations is not None and declarations[0].name == "get_open_slots"


async def test_a_function_call_keeps_its_signature() -> None:
    call = types.Part(
        function_call=types.FunctionCall(
            name="hold_slot", args={"slot_id": "abc123", "mode": "online"}
        ),
        thought_signature=b"sig",
    )
    gemini, _ = provider(response([call]))
    turn = await gemini.complete("s", [Message(role="user", text="Book it")], [TOOL])
    assert turn.stop == "tool"
    assert turn.tool_calls[0].name == "hold_slot"
    assert turn.tool_calls[0].args == {"slot_id": "abc123", "mode": "online"}
    assert turn.tool_calls[0].signature == b"sig"


@pytest.mark.parametrize(
    ("finish", "stop"),
    [
        (types.FinishReason.SAFETY, "refused"),
        (types.FinishReason.PROHIBITED_CONTENT, "refused"),
        (types.FinishReason.MALFORMED_FUNCTION_CALL, "refused"),
        (types.FinishReason.MAX_TOKENS, "length"),
    ],
)
async def test_blocked_and_cut_off_replies(finish: types.FinishReason, stop: str) -> None:
    gemini, _ = provider(response([types.Part(text="partial")], finish))
    assert (await gemini.complete("s", [Message(role="user", text="Hi")], [])).stop == stop


async def test_no_candidates_means_refused() -> None:
    gemini, _ = provider(response(None))
    assert (await gemini.complete("s", [Message(role="user", text="Hi")], [])).stop == "refused"


async def test_thoughts_are_not_part_of_the_reply() -> None:
    parts = [types.Part(text="thinking out loud", thought=True), types.Part(text="Answer")]
    gemini, _ = provider(response(parts))
    assert (await gemini.complete("s", [Message(role="user", text="Hi")], [])).text == "Answer"


async def test_an_api_error_becomes_a_provider_error_without_the_message() -> None:
    error = errors.APIError(429, {"error": {"message": "quota for visitor text here"}})
    gemini, _ = provider(error)
    with pytest.raises(ProviderError) as caught:
        await gemini.complete("s", [Message(role="user", text="Hi")], [])
    assert "429" in str(caught.value)
    assert "visitor text" not in str(caught.value)


def test_results_of_one_round_share_a_turn_and_signatures_go_back() -> None:
    call_a = ToolCall("1", "get_open_slots", {"days": 7}, signature=b"sig")
    call_b = ToolCall("2", "get_open_slots", {"days": 3})
    contents = to_contents(
        [
            Message(role="user", text="Times?"),
            Message(role="assistant", text="", tool_calls=(call_a, call_b)),
            Message(
                role="tool", text='{"slots": []}', tool_call_id="1", tool_name="get_open_slots"
            ),
            Message(
                role="tool", text='{"slots": []}', tool_call_id="2", tool_name="get_open_slots"
            ),
        ]
    )
    assert [c.role for c in contents] == ["user", "model", "user"]
    model_parts = contents[1].parts or []
    assert model_parts[0].thought_signature == b"sig"
    assert len(contents[2].parts or []) == 2


class Notice(BaseModel):
    facts: str


async def test_structured_output_uses_the_draft_model() -> None:
    reply = types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(role="model", parts=[types.Part(text='{"facts": "F"}')]),
                finish_reason=types.FinishReason.STOP,
            )
        ]
    )
    gemini, stub = provider(reply)
    result, _usage = await gemini.structured("s", "prompt", Notice)
    assert result.facts == "F"
    assert stub.calls[0]["model"] == "draft-model"


async def test_structured_output_that_does_not_fit_is_a_provider_error() -> None:
    reply = types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(role="model", parts=[types.Part(text="not json")]),
                finish_reason=types.FinishReason.STOP,
            )
        ]
    )
    gemini, _ = provider(reply)
    with pytest.raises(ProviderError):
        await gemini.structured("s", "prompt", Notice)
