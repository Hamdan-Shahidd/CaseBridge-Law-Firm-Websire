"""Google Gemini through the `google-genai` SDK.

The SDK's automatic function calling is switched off: the chat loop runs the tools itself so it can
cap the rounds, check every argument and log each call.
"""

from typing import Any

from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from app.llm.base import LLMTurn, Message, ProviderError, S, StopReason, ToolCall, ToolSpec, Usage

_CHAT_TOKENS = 1200
_DRAFT_TOKENS = 3000


def to_contents(messages: list[Message]) -> list[types.Content]:
    """The neutral transcript in Gemini's shape. Results of one round share a single turn."""
    contents: list[types.Content] = []
    for message in messages:
        if message.role == "user":
            contents.append(types.Content(role="user", parts=[types.Part(text=message.text)]))
        elif message.role == "assistant":
            parts: list[types.Part] = []
            if message.text:
                parts.append(types.Part(text=message.text))
            parts.extend(
                types.Part(
                    function_call=types.FunctionCall(name=call.name, args=call.args),
                    thought_signature=call.signature,
                )
                for call in message.tool_calls
            )
            contents.append(types.Content(role="model", parts=parts))
        else:
            part = types.Part(
                function_response=types.FunctionResponse(
                    name=message.tool_name or "", response={"result": message.text}
                )
            )
            last = contents[-1] if contents else None
            if last and last.role == "user" and last.parts and last.parts[0].function_response:
                last.parts.append(part)
            else:
                contents.append(types.Content(role="user", parts=[part]))
    return contents


def _stop(reason: Any, has_calls: bool) -> StopReason:
    name = getattr(reason, "name", str(reason or "STOP"))
    if name == "MAX_TOKENS":
        return "length"
    if name in ("STOP", "FINISH_REASON_UNSPECIFIED"):
        return "tool" if has_calls else "end"
    # Safety, recitation, blocklists, malformed calls: nothing the visitor should see.
    return "refused"


def _usage(response: types.GenerateContentResponse) -> Usage:
    meta = response.usage_metadata
    if meta is None:
        return Usage()
    return Usage(meta.prompt_token_count or 0, meta.candidates_token_count or 0)


class GeminiProvider:
    name = "gemini"
    local = False

    def __init__(
        self, api_key: str, model: str, draft_model: str | None = None, client: Any = None
    ) -> None:
        self._client: Any = client or genai.Client(api_key=api_key)
        self._model = model
        self._draft_model = draft_model or model

    async def _generate(
        self, model: str, contents: Any, config: types.GenerateContentConfig
    ) -> types.GenerateContentResponse:
        try:
            response = await self._client.aio.models.generate_content(
                model=model, contents=contents, config=config
            )
        except errors.APIError as error:
            # The status code is enough to diagnose; the message may echo the request.
            raise ProviderError(f"Gemini returned {error.code}") from None
        return response  # type: ignore[no-any-return]

    async def complete(
        self, system: str, messages: list[Message], tools: list[ToolSpec]
    ) -> LLMTurn:
        config = types.GenerateContentConfig(
            system_instruction=system,
            max_output_tokens=_CHAT_TOKENS,
            temperature=0.2,
            tools=[
                types.Tool(
                    function_declarations=[
                        types.FunctionDeclaration(
                            name=tool.name,
                            description=tool.description,
                            parameters_json_schema=tool.parameters,
                        )
                        for tool in tools
                    ]
                )
            ]
            if tools
            else None,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        )
        response = await self._generate(self._model, to_contents(messages), config)
        usage = _usage(response)
        if not response.candidates:
            return LLMTurn(stop="refused", usage=usage)

        candidate = response.candidates[0]
        parts = candidate.content.parts if candidate.content and candidate.content.parts else []
        text = "".join(part.text for part in parts if part.text and not part.thought)
        calls = tuple(
            ToolCall(
                id=part.function_call.id or f"call-{index}",
                name=part.function_call.name or "",
                args=dict(part.function_call.args or {}),
                signature=part.thought_signature,
            )
            for index, part in enumerate(p for p in parts if p.function_call)
            if part.function_call
        )
        return LLMTurn(
            text=text.strip(),
            tool_calls=calls,
            stop=_stop(candidate.finish_reason, bool(calls)),
            usage=usage,
        )

    async def structured(self, system: str, prompt: str, schema: type[S]) -> tuple[S, Usage]:
        config = types.GenerateContentConfig(
            system_instruction=system,
            max_output_tokens=_DRAFT_TOKENS,
            temperature=0.2,
            response_mime_type="application/json",
            response_schema=schema,
        )
        response = await self._generate(self._draft_model, prompt, config)
        try:
            return schema.model_validate_json(response.text or ""), _usage(response)
        except ValidationError:
            raise ProviderError("Gemini returned text that does not fit the schema") from None
