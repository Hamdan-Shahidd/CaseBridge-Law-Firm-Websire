"""Greetings are answered in code; anything more than a greeting is not treated as one."""

import pytest

from app.chat.loop import run_chat
from app.guardrails.greetings import GREETING, SALAM, greeting_reply
from app.llm.fake import ScriptedProvider
from tests.conftest import FakeExpress, make_request


@pytest.mark.parametrize(
    ("message", "reply"),
    [
        ("Hi", GREETING["en"]),
        ("hello!", GREETING["en"]),
        ("Heyyy there", GREETING["en"]),
        ("Good morning, sir", GREETING["en"]),
        ("Hi, how are you?", GREETING["en"]),
        ("Salam", SALAM["ru"]),
        ("Assalam o Alaikum", SALAM["ru"]),
        ("assalamualaikum ji", SALAM["ru"]),
        ("As-salamu alaikum", SALAM["ru"]),
        ("AOA", SALAM["ru"]),
        ("aap kaise hain?", GREETING["ru"]),
        ("السلام علیکم", SALAM["ur"]),
        ("ہیلو", GREETING["ur"]),
    ],
)
def test_a_greeting_is_answered(message: str, reply: str) -> None:
    assert greeting_reply(message) == reply


@pytest.mark.parametrize(
    "message",
    [
        "Hello, can my landlord evict me?",
        "Hi, what are your fees?",
        "history of the firm",
        "I want to book a consultation",
        "salamat",
        "",
    ],
)
def test_anything_more_than_a_greeting_goes_on(message: str) -> None:
    assert greeting_reply(message) is None


async def test_a_greeting_never_reaches_the_model(express: FakeExpress) -> None:
    provider = ScriptedProvider()  # any call to it fails the test
    response = await run_chat(make_request("Hi"), provider, express.client(), 4, "test-model")
    assert response.reply == GREETING["en"]
    assert response.guardrail is None
    assert provider.requests == []
    assert express.calls == []
