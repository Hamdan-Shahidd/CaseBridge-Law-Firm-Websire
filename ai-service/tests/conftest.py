"""Shared fixtures: a fake Express that records what it is asked, and ready-made requests."""

import json
from collections.abc import Callable
from typing import Any

import httpx2 as httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.express import ExpressClient
from app.llm.base import LLMProvider
from app.main import create_app
from app.schemas import ChatRequest

SERVICE_TOKEN = "s" * 40
INTERNAL_TOKEN = "i" * 40
SESSION_ID = "0123456789abcdef01234567"
SLOT_ID = "k3p9x2"
SLOT_LABEL = "Tue 3 Dec, 10:00 am"
AUTH = {"Authorization": f"Bearer {SERVICE_TOKEN}"}

SLOT = {
    "slotId": SLOT_ID,
    "label": SLOT_LABEL,
    "lawyerName": "Test Lawyer",
    "modes": ["in_person", "online"],
}


class FakeExpress:
    """Stands in for the internal Express routes. `calls` lists (method, path, body or query)."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, Any]] = []
        self.slots: list[dict[str, Any]] = [SLOT]
        self.hold_extra: dict[str, Any] = {}
        self.fail: tuple[int, str, str] | None = None
        self.unreachable = False

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self._handle)

    def client(self) -> ExpressClient:
        return ExpressClient("http://express.test", INTERNAL_TOKEN, self.transport())

    def paths(self) -> list[str]:
        return [path for _method, path, _body in self.calls]

    def _handle(self, request: httpx.Request) -> httpx.Response:
        if self.unreachable:
            raise httpx.ConnectError("down", request=request)
        assert request.headers["authorization"] == f"Bearer {INTERNAL_TOKEN}"
        body: Any = json.loads(request.content) if request.content else dict(request.url.params)
        self.calls.append((request.method, request.url.path, body))
        if self.fail:
            status, code, message = self.fail
            return httpx.Response(status, json={"error": {"code": code, "message": message}})
        path = request.url.path
        if path == "/internal/slots":
            return httpx.Response(200, json={"data": {"slots": self.slots}})
        if path == "/internal/bookings/hold":
            return httpx.Response(200, json={"data": {"minutes": 10, **self.hold_extra}})
        return httpx.Response(
            200, json={"data": {"id": "b1", "label": SLOT_LABEL, "lawyerName": "Test Lawyer"}}
        )


@pytest.fixture
def express() -> FakeExpress:
    return FakeExpress()


def make_settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "app_env": "test",
        "ai_service_token": SERVICE_TOKEN,
        "internal_api_token": INTERNAL_TOKEN,
        **overrides,
    }
    return Settings.model_validate(values)


def make_request(text: str = "Tell me about the firm", **overrides: Any) -> ChatRequest:
    values: dict[str, Any] = {
        "sessionId": SESSION_ID,
        "messages": [{"role": "user", "text": text}],
        "faqs": [
            {
                "question": "How much is a consultation?",
                "answer": "A 30 minute consultation costs Rs 5,000.",
            },
            {
                "question": "What are your office hours?",
                "answer": "Monday to Friday, 9:00 am to 5:00 pm.",
            },
        ],
        "firm": {
            "name": "Test Firm",
            "officeHours": "Mon-Fri 9:00 am to 5:00 pm",
            "phone": "042 111",
            "city": "Lahore",
            "email": "office@test-firm.example",
            "address": "12 Mall Road, Lahore",
        },
        "practiceAreas": ["Family law", "Property"],
        "lawyers": [{"slug": "test-lawyer", "name": "Test Lawyer", "areas": ["Family law"]}],
        "today": "2026-12-02",
        **overrides,
    }
    return ChatRequest.model_validate(values)


def make_client(
    provider: LLMProvider,
    express: FakeExpress,
    raise_server_exceptions: bool = True,
    **settings: Any,
) -> TestClient:
    app = create_app(make_settings(**settings), provider, express.client())
    return TestClient(app, raise_server_exceptions=raise_server_exceptions)


Maker = Callable[..., TestClient]


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """A developer's own keys and tokens must never change what a test sees."""
    for name in (
        "GEMINI_API_KEY",
        "LLM_PROVIDER",
        "LLM_MODEL",
        "LLM_DRAFT_MODEL",
        "LLM_ALLOW_CASE_DATA",
        "AI_SERVICE_TOKEN",
        "INTERNAL_API_TOKEN",
        "EXPRESS_INTERNAL_URL",
        "CHAT_MAX_TOOL_ROUNDS",
        "AI_MAX_CONCURRENT",
        "AI_RATE_LIMIT_PER_MINUTE",
    ):
        monkeypatch.delenv(name, raising=False)
    # Nor their `.env` file.
    monkeypatch.setitem(Settings.model_config, "env_file", None)
