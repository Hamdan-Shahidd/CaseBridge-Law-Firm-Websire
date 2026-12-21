"""One visitor message in, one reply out, with the guardrails on both sides of the model."""

from app.chat.prompt import build_system, to_messages
from app.chat.tools import TOOLS, ChatState, run_tool
from app.express import ExpressClient
from app.guardrails import replies
from app.guardrails.advice import asks_for_advice, gives_advice
from app.guardrails.greetings import greeting_reply
from app.guardrails.slots import unoffered_time
from app.llm.base import LLMProvider, Message, ProviderError, Usage
from app.logs import log_event, log_problem
from app.schemas import ChatRequest, ChatResponse, Guardrail, SlotOption, UsageOut


def _response(
    request: ChatRequest,
    provider: LLMProvider,
    model: str | None,
    state: ChatState,
    usage: Usage,
    reply: str,
    guardrail: Guardrail | None = None,
) -> ChatResponse:
    response = ChatResponse(
        reply=reply,
        slots=state.shown,
        booking=state.booking,
        guardrail=guardrail,
        events=state.events,
        usage=UsageOut(
            provider=provider.name,
            model=model,
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
        ),
    )
    log_event(
        "chat.turn",
        session=request.session_id,
        provider=provider.name,
        model=model,
        guardrail=guardrail,
        tools=[f"{e.tool}:{'ok' if e.ok else 'error'}" for e in state.events],
        booked=state.booking is not None,
        tokens_in=usage.input_tokens,
        tokens_out=usage.output_tokens,
    )
    return response


def _known_slots(request: ChatRequest) -> list[SlotOption]:
    return [slot for message in request.messages for slot in message.slots]


def _allowed_text(request: ChatRequest, state: ChatState) -> list[str]:
    """Everything the API told us that a reply may repeat."""
    return [
        *(slot.label for slot in state.known.values()),
        state.booking.label if state.booking else "",
        request.firm.office_hours,
        *(f"{faq.question} {faq.answer}" for faq in request.faqs),
        *(area.description for area in request.area_details),
        *(lawyer.about for lawyer in request.lawyers),
    ]


async def run_chat(
    request: ChatRequest,
    provider: LLMProvider,
    express: ExpressClient,
    max_rounds: int,
    model: str | None = None,
) -> ChatResponse:
    state = ChatState(session_id=request.session_id)
    state.learn(_known_slots(request))
    usage = Usage()

    def done(reply: str, guardrail: Guardrail | None = None) -> ChatResponse:
        return _response(request, provider, model, state, usage, reply, guardrail)

    question = request.messages[-1].text
    greeting = greeting_reply(question)
    if greeting:
        return done(greeting)
    language = replies.detect_language(question)
    # The model never sees a request for advice, so no prompt can talk it into answering.
    if asks_for_advice(question):
        return done(replies.LEGAL_ADVICE[language], "legal_advice")

    system = build_system(request)
    messages: list[Message] = to_messages(request)
    for round_number in range(max_rounds + 1):
        try:
            turn = await provider.complete(system, messages, TOOLS)
        except ProviderError as error:
            # The provider's status, never visitor words, so a wrong key or model can be found.
            log_problem("chat.provider_error", session=request.session_id, error=str(error))
            return done(replies.UNAVAILABLE, "unavailable")
        usage += turn.usage

        if turn.stop == "refused":
            return done(replies.UNAVAILABLE, "unavailable")
        if turn.stop == "length":
            return done(replies.TOO_LONG, "unavailable")

        if turn.tool_calls:
            if round_number == max_rounds:
                return done(replies.UNAVAILABLE, "rounds")
            messages.append(Message(role="assistant", text=turn.text, tool_calls=turn.tool_calls))
            for call in turn.tool_calls:
                result = await run_tool(call, state, express)
                messages.append(
                    Message(role="tool", text=result, tool_call_id=call.id, tool_name=call.name)
                )
            continue

        reply = turn.text.strip()
        if not reply:
            return done(replies.UNAVAILABLE, "unavailable")
        if gives_advice(reply):
            return done(replies.LEGAL_ADVICE[language], "legal_advice")
        if unoffered_time(reply, _allowed_text(request, state)):
            return done(replies.UNOFFERED_TIME, "unoffered_time")
        return done(reply)
    return done(replies.UNAVAILABLE, "rounds")
