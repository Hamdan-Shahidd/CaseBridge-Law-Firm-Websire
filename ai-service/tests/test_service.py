"""The service around the model: tokens, limits, error shape, settings and logs."""

import logging

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.limits import RequestLimiter
from app.llm.base import LLMTurn, Message
from app.llm.fake import DemoProvider, ScriptedProvider, text_turn
from tests.conftest import AUTH, SERVICE_TOKEN, FakeExpress, make_client, make_request


def body(text: str = "Tell me about the firm") -> dict[str, object]:
    return make_request(text).model_dump(by_alias=True)


def ask(
    client: TestClient, text: str = "Tell me about the firm", headers: dict[str, str] | None = None
):  # noqa: ANN201
    return client.post("/chat", json=body(text), headers=AUTH if headers is None else headers)


# ---- Tokens -------------------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/chat", "/draft"])
def test_routes_need_the_service_token(path: str, express: FakeExpress) -> None:
    client = make_client(ScriptedProvider(), express)
    for headers in (
        {},
        {"Authorization": "Bearer wrong"},
        {"Authorization": f"Basic {SERVICE_TOKEN}"},
    ):
        response = client.post(path, json={}, headers=headers)
        assert response.status_code == 401
        assert response.json() == {"error": {"code": "UNAUTHORIZED", "message": "Unauthorized"}}


def test_a_token_that_is_almost_right_is_refused(express: FakeExpress) -> None:
    client = make_client(ScriptedProvider(), express)
    headers = {"Authorization": f"Bearer {SERVICE_TOKEN[:-1]}x"}
    assert ask(client, headers=headers).status_code == 401


def test_without_a_configured_token_the_routes_do_not_exist(express: FakeExpress) -> None:
    client = make_client(ScriptedProvider(), express, ai_service_token=None)
    assert ask(client).status_code == 404
    assert client.post("/draft", json={}, headers=AUTH).status_code == 404


def test_health_needs_no_token(express: FakeExpress) -> None:
    assert make_client(ScriptedProvider(), express).get("/health").status_code == 200


def test_short_tokens_are_not_accepted() -> None:
    with pytest.raises(ValidationError):
        Settings.model_validate({"app_env": "test", "ai_service_token": "short"})


# ---- Settings -----------------------------------------------------------------------------------


def test_gemini_needs_a_model_and_a_key() -> None:
    with pytest.raises(ValidationError, match="LLM_MODEL"):
        Settings.model_validate({"app_env": "test", "llm_provider": "gemini"})
    with pytest.raises(ValidationError):
        Settings.model_validate({"app_env": "test", "llm_provider": "gemini", "llm_model": "m"})
    settings = Settings.model_validate(
        {"app_env": "test", "llm_provider": "gemini", "llm_model": "m", "gemini_api_key": "k"}
    )
    assert settings.draft_model == "m"


def test_no_model_name_is_built_in() -> None:
    settings = Settings.model_validate({"app_env": "test"})
    assert settings.llm_provider == "fake"
    assert settings.llm_model is None
    assert settings.llm_allow_case_data is False


# ---- Input and errors


def test_a_bad_request_gets_the_standard_error_shape(express: FakeExpress) -> None:
    client = make_client(ScriptedProvider(), express)
    response = client.post("/chat", json={"sessionId": "nope"}, headers=AUTH)
    assert response.status_code == 400
    assert response.json() == {"error": {"code": "VALIDATION_ERROR", "message": "Invalid request"}}


def test_the_last_message_must_be_the_visitors(express: FakeExpress) -> None:
    client = make_client(ScriptedProvider(), express)
    payload = body()
    payload["messages"] = [{"role": "assistant", "text": "Hi", "slots": []}]
    assert client.post("/chat", json=payload, headers=AUTH).status_code == 400


def test_unknown_fields_are_refused(express: FakeExpress) -> None:
    client = make_client(ScriptedProvider(), express)
    assert client.post("/chat", json={**body(), "extra": 1}, headers=AUTH).status_code == 400


def test_a_crash_leaks_nothing(express: FakeExpress) -> None:
    def boom(_system: str, _messages: list[Message]) -> LLMTurn:
        raise RuntimeError("secret internal detail")

    client = make_client(ScriptedProvider([boom]), express, raise_server_exceptions=False)
    response = ask(client)
    assert response.status_code == 500
    assert response.json() == {
        "error": {"code": "INTERNAL_ERROR", "message": "Something went wrong"}
    }
    assert "secret" not in response.text


# ---- Limits -------------------------------------------------------------------------------------


def test_requests_over_the_minute_limit_get_429(express: FakeExpress) -> None:
    turns = [text_turn("Hello")] * 3
    client = make_client(ScriptedProvider(turns), express, ai_rate_limit_per_minute=2)
    assert [ask(client).status_code for _ in range(3)] == [200, 200, 429]
    assert ask(client).json()["error"]["code"] == "TOO_MANY_REQUESTS"


async def test_the_limiter_caps_requests_in_flight() -> None:
    limiter = RequestLimiter(max_concurrent=1, per_minute=100)
    async with limiter.slot():
        with pytest.raises(Exception) as caught:  # noqa: PT011
            async with limiter.slot():
                pass
        assert getattr(caught.value, "status_code", None) == 503
    async with limiter.slot():  # free again afterwards
        pass


async def test_the_limiter_forgets_old_requests() -> None:
    now = [0.0]
    limiter = RequestLimiter(max_concurrent=5, per_minute=1, clock=lambda: now[0])
    async with limiter.slot():
        pass
    now[0] = 61.0
    async with limiter.slot():
        pass


# ---- Logging ------------------------------------------------------------------------------------


def test_logs_hold_ids_and_counts_but_never_visitor_text(
    express: FakeExpress, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="casebridge.ai")
    client = make_client(DemoProvider(), express)
    words = "ZEBRA-TEXT-4711 test@example.com 0300 9876543"
    ask(client, words)
    ask(client, "Will I win ZEBRA-TEXT-4711?")
    assert "chat.turn" in caplog.text
    assert "ZEBRA" not in caplog.text
    assert "example.com" not in caplog.text
    assert "9876543" not in caplog.text
