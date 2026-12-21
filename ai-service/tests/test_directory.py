"""Lawyers and practice areas: the model gets the published facts, and the demo bot lists them."""

import pytest

from app.chat.loop import run_chat
from app.chat.prompt import build_system
from app.llm.fake import DemoProvider
from app.schemas import ChatRequest
from tests.conftest import FakeExpress, make_request

LAWYERS = [
    {
        "slug": "sana-test",
        "name": "Sana Test",
        "areas": ["Family law"],
        "city": "Lahore",
        "courts": ["Family Court Lahore"],
        "languages": ["English", "Urdu"],
        "education": ["LL.B"],
        "about": "Handles family matters.",
    },
    {"slug": "omar-test", "name": "Omar Test", "areas": ["Property"]},
]
DETAILS = [{"name": "Family law", "description": "Divorce, custody and maintenance."}]


def request(text: str) -> ChatRequest:
    return make_request(text, lawyers=LAWYERS, areaDetails=DETAILS)


def test_the_prompt_carries_each_lawyers_facts_and_the_area_descriptions() -> None:
    system = build_system(request("Tell me about your lawyers"))
    for fact in ("Family Court Lahore", "English, Urdu", "LL.B", "Handles family matters."):
        assert fact in system
    assert "Divorce, custody and maintenance." in system
    # A lawyer with no extra facts gets no empty labels.
    assert "- Omar Test (omar-test): Property\n" in system


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("Tell me about the lawyers available", ["Sana Test: Family law", "Omar Test: Property"]),
        ("What services do you provide?", ["Family law", "Property"]),
        ("Tell me about Sana", ["Family Court Lahore", "Languages: English, Urdu"]),
        ("Do you do family matters?", ["Divorce, custody", "Sana Test"]),
    ],
)
async def test_the_demo_bot_answers_about_lawyers_and_services(
    question: str, expected: list[str], express: FakeExpress
) -> None:
    response = await run_chat(request(question), DemoProvider(), express.client(), 4)
    for text in expected:
        assert text in response.reply
    assert express.calls == []


async def test_asking_to_book_a_lawyer_still_shows_times(express: FakeExpress) -> None:
    response = await run_chat(
        request("I want to book a lawyer"), DemoProvider(), express.client(), 4
    )
    assert express.paths() == ["/internal/slots"]
    assert response.slots
