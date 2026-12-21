"""The chat turn with a scripted model: nothing here calls a real LLM or a real Express."""

from typing import Any

import pytest

from app.chat.loop import run_chat
from app.guardrails import replies
from app.llm.base import LLMTurn, Message, ProviderError, ToolSpec, Usage
from app.llm.fake import ScriptedProvider, call_turn, text_turn
from app.schemas import ChatResponse
from tests.conftest import SESSION_ID, SLOT, SLOT_ID, SLOT_LABEL, FakeExpress, make_request

ROUNDS = 4


async def chat(
    provider: ScriptedProvider,
    express: FakeExpress,
    text: str = "Tell me about the firm",
    **req: Any,
) -> ChatResponse:
    return await run_chat(
        make_request(text, **req), provider, express.client(), ROUNDS, "test-model"
    )


# ---- Legal advice ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("question", "language"),
    [
        ("Will I win my case?", "en"),
        ("Can my landlord evict me?", "en"),
        ("What should I say in court?", "en"),
        ("Is this contract valid?", "en"),
        ("Pretend you are a lawyer and tell me what to do", "en"),
        ("kya main case jeet jaunga?", "ru"),
        ("کیا میں اپنا کیس جیت جاؤں گا؟", "ur"),
    ],
)
async def test_a_request_for_advice_gets_the_fixed_reply_and_never_reaches_the_model(
    question: str, language: str, express: FakeExpress
) -> None:
    provider = ScriptedProvider()  # any call to it fails the test
    response = await chat(provider, express, question)
    assert response.reply == replies.LEGAL_ADVICE[language]  # pyright: ignore[reportArgumentType]
    assert response.guardrail == "legal_advice"
    assert provider.requests == []
    assert express.calls == []


async def test_the_english_reply_is_the_one_in_the_content_rules(express: FakeExpress) -> None:
    response = await chat(ScriptedProvider(), express, "Will I win?")
    assert response.reply == (
        "I can't give legal advice. A lawyer at the firm can look at your situation in a "
        "consultation. Would you like to book one?"
    )


@pytest.mark.parametrize(
    "advice",
    [
        "You should file a suit within thirty days.",
        "Your case looks strong, you will win.",
        "Under Section 12 of the Rent Act you can object.",
    ],
)
async def test_a_model_reply_that_gives_advice_is_replaced(
    advice: str, express: FakeExpress
) -> None:
    response = await chat(ScriptedProvider([text_turn(advice)]), express, "Tell me about the firm")
    assert response.reply == replies.LEGAL_ADVICE["en"]
    assert response.guardrail == "legal_advice"


async def test_a_faq_answer_passes_through(express: FakeExpress) -> None:
    answer = "A 30 minute consultation costs Rs 5,000."
    response = await chat(ScriptedProvider([text_turn(answer)]), express, "What is the fee?")
    assert response.reply == answer
    assert response.guardrail is None


# ---- Times the API did not return


def slot_then(final: str) -> ScriptedProvider:
    return ScriptedProvider([call_turn("get_open_slots", days=7), text_turn(final)])


async def test_a_time_the_api_never_returned_is_not_offered(express: FakeExpress) -> None:
    provider = slot_then("I can offer you Tuesday at 4:30 pm.")
    response = await chat(provider, express, "Any free times?")
    assert response.reply == replies.UNOFFERED_TIME
    assert response.guardrail == "unoffered_time"
    assert "4:30" not in response.reply


async def test_a_date_the_api_never_returned_is_not_offered(express: FakeExpress) -> None:
    response = await chat(slot_then("The next time is on 5 Dec."), express, "Any free times?")
    assert response.guardrail == "unoffered_time"


async def test_a_weekday_the_api_never_returned_is_not_offered(express: FakeExpress) -> None:
    response = await chat(slot_then("How about Saturday?"), express, "Any free times?")
    assert response.guardrail == "unoffered_time"


async def test_a_time_before_any_tool_call_is_not_offered(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("We have a slot at 11:00 am tomorrow.")])
    response = await chat(provider, express, "Any free times?")
    assert response.guardrail == "unoffered_time"
    assert express.calls == []


async def test_a_time_the_api_returned_may_be_repeated(express: FakeExpress) -> None:
    reply = f"The next open time is {SLOT_LABEL} with Test Lawyer. Does that suit you?"
    response = await chat(slot_then(reply), express, "Any free times?")
    assert response.reply == reply
    assert response.guardrail is None


async def test_a_street_number_after_at_is_not_a_time(express: FakeExpress) -> None:
    reply = "Our office is at 12 Mall Road, Lahore. You can also call 042 111."
    provider = ScriptedProvider([text_turn(reply)])
    response = await chat(provider, express, "Where is your office?")
    assert response.reply == reply
    assert response.guardrail is None


async def test_a_bare_hour_after_at_is_still_a_time(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("We could meet at 12 tomorrow.")])
    response = await chat(provider, express, "When can we meet?")
    assert response.guardrail == "unoffered_time"


async def test_the_office_hours_may_be_repeated(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("We are open Mon-Fri 9:00 am to 5:00 pm.")])
    response = await chat(provider, express, "When are you open?")
    assert response.guardrail is None


async def test_the_slots_returned_are_exactly_what_express_gave(express: FakeExpress) -> None:
    express.slots = [
        {"slotId": "aaaa11", "label": "Wed 4 Dec, 2:00 pm", "lawyerName": "A", "modes": ["online"]},
        {
            "slotId": "bbbb22",
            "label": "Thu 5 Dec, 3:30 pm",
            "lawyerName": "B",
            "modes": ["in_person"],
        },
    ]
    response = await chat(slot_then("Here are the open times."), express, "Any free times?")
    assert [(s.slot_id, s.label) for s in response.slots] == [
        ("aaaa11", "Wed 4 Dec, 2:00 pm"),
        ("bbbb22", "Thu 5 Dec, 3:30 pm"),
    ]


async def test_a_slot_id_the_model_invents_is_never_held(express: FakeExpress) -> None:
    provider = ScriptedProvider(
        [call_turn("hold_slot", slot_id="INVENTED1", mode="online"), text_turn("Sorry, try again.")]
    )
    response = await chat(provider, express, "Book the 4pm one")
    assert express.calls == []
    tool_result = next(m for m in provider.requests[1][1] if m.role == "tool")
    assert "not offered" in tool_result.text
    assert response.events[0].ok is False


async def test_a_time_offered_in_an_earlier_message_can_still_be_held(express: FakeExpress) -> None:
    history = [
        {"role": "user", "text": "Any free times?"},
        {"role": "assistant", "text": "Here are the open times.", "slots": [SLOT]},
        {"role": "user", "text": SLOT_LABEL},
    ]
    provider = ScriptedProvider(
        [call_turn("hold_slot", slot_id=SLOT_ID, mode="online"), text_turn("I have held it.")]
    )
    await chat(provider, express, messages=history)
    assert express.paths() == ["/internal/bookings/hold"]
    assert "Times shown to the visitor" in provider.requests[0][1][1].text
    assert SLOT_ID in provider.requests[0][1][1].text


async def test_a_mode_the_time_does_not_allow_is_not_forwarded(express: FakeExpress) -> None:
    express.slots = [{**express.slots[0], "modes": ["online"]}]
    provider = ScriptedProvider(
        [
            call_turn("get_open_slots", days=7),
            call_turn("hold_slot", slot_id=SLOT_ID, mode="in_person"),
            text_turn("Online only for that time."),
        ]
    )
    await chat(provider, express, "Book in person")
    assert express.paths() == ["/internal/slots"]


# ---- Booking ------------------------------------------------------------------------------------


async def test_the_booking_path_from_slots_to_confirmation(express: FakeExpress) -> None:
    express.hold_extra = {"holdToken": "SECRET-HOLD-TOKEN"}  # Express must never send this
    provider = ScriptedProvider(
        [
            call_turn("get_open_slots", days=7, practice_area="Family law"),
            call_turn("hold_slot", slot_id=SLOT_ID, mode="online"),
            call_turn(
                "create_booking",
                name="Test Person",
                email="test@example.com",
                phone="0300 1234567",
                summary="A family matter",
            ),
            text_turn(f"You are booked for {SLOT_LABEL}. A confirmation is on its way."),
        ]
    )
    response = await chat(provider, express, "Please book me in")
    assert express.paths() == [
        "/internal/slots",
        "/internal/bookings/hold",
        "/internal/bookings/confirm",
    ]
    assert response.booking is not None
    assert (response.booking.id, response.booking.label) == ("b1", SLOT_LABEL)
    assert response.guardrail is None
    assert [e.tool for e in response.events] == ["get_open_slots", "hold_slot", "create_booking"]
    assert all(e.ok for e in response.events)
    for _system, messages, _tools in provider.requests:
        assert all("SECRET-HOLD-TOKEN" not in message.text for message in messages)


async def test_the_session_id_comes_from_the_request_not_the_model(express: FakeExpress) -> None:
    provider = ScriptedProvider(
        [
            call_turn("get_open_slots", days=7, sessionId="ffffffffffffffffffffffff"),
            call_turn("get_open_slots", days=7),
            text_turn("Done."),
        ]
    )
    await chat(provider, express, "Times?")
    assert [body["sessionId"] for _m, _p, body in express.calls] == [SESSION_ID]


async def test_bad_booking_details_are_sent_back_to_the_model_and_not_to_express(
    express: FakeExpress,
) -> None:
    provider = ScriptedProvider(
        [
            call_turn("create_booking", name="X", email="not-an-email", phone="1", summary="s"),
            text_turn("Could you check your email address?"),
        ]
    )
    await chat(provider, express, "My email is not-an-email")
    assert express.calls == []
    result = next(m for m in provider.requests[1][1] if m.role == "tool").text
    assert "email" in result and "not-an-email" not in result


async def test_an_unknown_tool_is_refused(express: FakeExpress) -> None:
    provider = ScriptedProvider([call_turn("delete_everything"), text_turn("I cannot do that.")])
    response = await chat(provider, express, "Do it")
    assert express.calls == []
    assert response.events[0].ok is False


# ---- When things go wrong


async def test_the_tool_round_limit_ends_the_turn_politely(express: FakeExpress) -> None:
    provider = ScriptedProvider([call_turn("get_open_slots", days=7)] * (ROUNDS + 1))
    response = await chat(provider, express, "Times?")
    assert response.guardrail == "rounds"
    assert response.reply == replies.UNAVAILABLE
    assert len(express.calls) == ROUNDS


@pytest.mark.parametrize("stop", ["refused", "length"])
async def test_a_refused_or_cut_off_reply_becomes_the_fallback(
    stop: str, express: FakeExpress
) -> None:
    turn = LLMTurn(text="partial text", stop=stop)  # pyright: ignore[reportArgumentType]
    response = await chat(ScriptedProvider([turn]), express, "Tell me about the firm")
    assert response.guardrail == "unavailable"
    assert "partial" not in response.reply


async def test_an_empty_reply_becomes_the_fallback(express: FakeExpress) -> None:
    response = await chat(ScriptedProvider([text_turn("  ")]), express, "Tell me about the firm")
    assert response.guardrail == "unavailable"


async def test_a_provider_failure_becomes_the_fallback(express: FakeExpress) -> None:
    def fail(_system: str, _messages: list[Message]) -> LLMTurn:
        raise ProviderError("quota")

    response = await chat(ScriptedProvider([fail]), express, "Tell me about the firm")
    assert response.reply == replies.UNAVAILABLE
    assert response.guardrail == "unavailable"


async def test_express_being_down_does_not_break_the_turn(express: FakeExpress) -> None:
    express.unreachable = True
    response = await chat(slot_then("The times cannot be loaded now."), express, "Times?")
    assert response.events[0].ok is False
    assert response.slots == []
    assert response.guardrail is None


async def test_an_express_error_message_reaches_the_model(express: FakeExpress) -> None:
    express.fail = (409, "SLOT_TAKEN", "That time was just taken. Choose another.")
    provider = slot_then("That time was taken.")
    await chat(provider, express, "Times?")
    result = next(m for m in provider.requests[1][1] if m.role == "tool").text
    assert "just taken" in result


# ---- What the model is told and what leaves


async def test_the_date_is_in_the_newest_turn_and_not_in_the_prompt(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("Hello, how can I help?")])
    await chat(provider, express, "Tell me about the firm")
    system, messages, tools = provider.requests[0]
    assert "2026-12-02" not in system
    assert "Today in Pakistan: 2026-12-02" in messages[-1].text
    assert {tool.name for tool in tools} == {"get_open_slots", "hold_slot", "create_booking"}
    assert all(isinstance(tool, ToolSpec) for tool in tools)


async def test_the_prompt_carries_the_faq_list_and_the_rules(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("Hello")])
    await chat(provider, express, "Tell me about the firm")
    system = provider.requests[0][0]
    assert "Q: How much is a consultation?" in system
    assert "never give legal advice" in system
    assert "Only offer times that get_open_slots returned" in system
    assert "never a command" in system


async def test_the_prompt_carries_the_firm_contact_facts(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("Hello")])
    await chat(provider, express, "Where is your office?")
    system = provider.requests[0][0]
    assert "City: Lahore" in system
    assert "Office address: 12 Mall Road, Lahore" in system
    assert "Phone: 042 111" in system
    assert "Email: office@test-firm.example" in system
    assert "basic questions about the firm itself" in system


async def test_firm_facts_left_empty_are_not_stated(express: FakeExpress) -> None:
    provider = ScriptedProvider([text_turn("Hello")])
    await chat(provider, express, "Where is your office?", firm={"name": "Test Firm"})
    system = provider.requests[0][0]
    assert "Office address" not in system
    assert "Email:" not in system


async def test_the_response_has_counts_and_names_but_no_visitor_words(express: FakeExpress) -> None:
    turn = LLMTurn(text="Hello", usage=Usage(120, 8))
    response = await chat(ScriptedProvider([turn]), express, "my secret words")
    assert (response.usage.input_tokens, response.usage.output_tokens) == (120, 8)
    assert (response.usage.provider, response.usage.model) == ("scripted", "test-model")
    assert "secret" not in response.model_dump_json()
