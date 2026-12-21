"""The rule-based demo bot driving the real tools over HTTP, one request per visitor message."""

from typing import Any

from fastapi.testclient import TestClient

from app.llm.fake import DemoProvider
from tests.conftest import AUTH, SLOT_LABEL, FakeExpress, make_client, make_request


class Conversation:
    """Keeps the transcript the way Express does: text plus the times shown with each reply."""

    def __init__(self, client: TestClient) -> None:
        self.client = client
        self.messages: list[dict[str, Any]] = []

    def say(self, text: str) -> dict[str, Any]:
        self.messages.append({"role": "user", "text": text})
        payload = make_request().model_dump(by_alias=True)
        payload["messages"] = self.messages
        response = self.client.post("/chat", json=payload, headers=AUTH)
        assert response.status_code == 200, response.text
        data = response.json()
        self.messages.append({"role": "assistant", "text": data["reply"], "slots": data["slots"]})
        return data


def test_the_demo_bot_answers_from_the_faq(express: FakeExpress) -> None:
    chat = Conversation(make_client(DemoProvider(), express))
    assert "Rs 5,000" in chat.say("How much does a consultation cost?")["reply"]
    assert "Monday to Friday" in chat.say("What are your office hours?")["reply"]


def test_the_demo_bot_answers_about_the_firm_itself(express: FakeExpress) -> None:
    chat = Conversation(make_client(DemoProvider(), express))
    assert "12 Mall Road, Lahore" in chat.say("Where is your office located?")["reply"]
    assert "office@test-firm.example" in chat.say("What is your email address?")["reply"]
    assert "042 111" in chat.say("What is your phone number?")["reply"]
    assert "Lahore" in chat.say("Which city are you in?")["reply"]


def test_the_demo_bot_does_not_make_up_answers(express: FakeExpress) -> None:
    reply = Conversation(make_client(DemoProvider(), express)).say("Do you have a cafeteria?")
    assert "ask a person" in reply["reply"].lower()


def test_the_demo_bot_declines_legal_questions(express: FakeExpress) -> None:
    reply = Conversation(make_client(DemoProvider(), express)).say("Can my landlord evict me?")
    assert reply["guardrail"] == "legal_advice"
    assert express.calls == []


def test_a_visitor_can_book_from_start_to_finish(express: FakeExpress) -> None:
    chat = Conversation(make_client(DemoProvider(), express))

    offered = chat.say("I would like to book a consultation")
    assert [slot["label"] for slot in offered["slots"]] == [SLOT_LABEL]

    held = chat.say(SLOT_LABEL)
    assert "held that time" in held["reply"]

    booked = chat.say("Test Person, test@example.com, 0300 9876543, a family matter")
    assert booked["booking"] == {"id": "b1", "label": SLOT_LABEL, "lawyerName": "Test Lawyer"}
    assert express.paths() == [
        "/internal/slots",
        "/internal/bookings/hold",
        "/internal/bookings/confirm",
    ]
    confirm = express.calls[-1][2]
    assert (confirm["name"], confirm["email"], confirm["phone"]) == (
        "Test Person",
        "test@example.com",
        "0300 9876543",
    )


def test_the_demo_bot_holds_the_lawyer_the_visitor_chose(express: FakeExpress) -> None:
    express.slots = [
        {**express.slots[0], "slotId": "first1", "lawyerName": "One Lawyer"},
        {**express.slots[0], "slotId": "second2", "lawyerName": "Two Lawyer"},
    ]
    chat = Conversation(make_client(DemoProvider(), express))
    chat.say("I would like to book")
    chat.say(f"{SLOT_LABEL}, Two Lawyer")
    assert express.calls[-1][2]["slotId"] == "second2"


def test_the_demo_bot_cannot_hold_a_time_nobody_offered(express: FakeExpress) -> None:
    chat = Conversation(make_client(DemoProvider(), express))
    reply = chat.say("Please book Wed 4 Dec, 4:30 pm")
    assert "/internal/bookings/hold" not in express.paths()
    assert reply["slots"] != [] or "open times" in reply["reply"]
