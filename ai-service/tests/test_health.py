from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def client(app_env: str = "test") -> TestClient:
    return TestClient(create_app(Settings.model_validate({"app_env": app_env})))


def test_health_returns_service_status() -> None:
    response = client().get("/health")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["status"] == "ok"
    assert data["service"] == "ai"
    assert data["uptimeSeconds"] >= 0


def test_unknown_route_uses_the_error_shape() -> None:
    response = client().get("/nope")

    assert response.status_code == 404
    assert response.json() == {"error": {"code": "NOT_FOUND", "message": "Not Found"}}


def test_unexpected_error_leaks_nothing() -> None:
    app = create_app(Settings.model_validate({"app_env": "test"}))

    @app.get("/boom")
    async def boom() -> None:
        raise RuntimeError("password=hunter2")

    response = TestClient(app, raise_server_exceptions=False).get("/boom")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "hunter2" not in response.text


def test_docs_are_hidden_in_production() -> None:
    assert client("development").get("/docs").status_code == 200
    assert client("production").get("/docs").status_code == 404
    assert client("production").get("/openapi.json").status_code == 404
