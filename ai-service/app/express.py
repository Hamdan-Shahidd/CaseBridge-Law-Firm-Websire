"""The only door to business data. Express owns the rules; this service asks and repeats.

Calls carry the internal token. They are never retried: a booking must not be made twice.
"""

from typing import Any, cast

import httpx2 as httpx

from app.config import Settings


def _as_dict(value: Any) -> dict[str, Any]:
    return cast("dict[str, Any]", value) if isinstance(value, dict) else {}


class ExpressError(Exception):
    """Express answered with an error, or could not be reached."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class ExpressClient:
    def __init__(
        self, base_url: str, token: str | None, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self._client = httpx.AsyncClient(
            base_url=base_url,
            headers={"Authorization": f"Bearer {token}"} if token else {},
            timeout=httpx.Timeout(10.0),
            transport=transport,
        )

    @classmethod
    def from_settings(cls, settings: Settings) -> "ExpressClient":
        return cls(settings.express_internal_url, settings.internal_api_token)

    async def aclose(self) -> None:
        await self._client.aclose()

    async def _send(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        try:
            response = await self._client.request(method, path, **kwargs)
        except httpx.HTTPError:
            raise ExpressError(503, "UNREACHABLE", "The booking system is not reachable.") from None
        try:
            body = _as_dict(response.json())
        except ValueError:
            body = {}
        if response.status_code >= 400:
            error = _as_dict(body.get("error"))
            raise ExpressError(
                response.status_code,
                str(error.get("code", "ERROR")),
                str(error.get("message", "The booking system refused the request.")),
            )
        data = _as_dict(body.get("data"))
        if not data:
            raise ExpressError(502, "BAD_RESPONSE", "The booking system sent an unexpected answer.")
        return data

    async def open_slots(self, params: dict[str, Any]) -> dict[str, Any]:
        return await self._send("GET", "/internal/slots", params=params)

    async def hold_slot(self, body: dict[str, Any]) -> dict[str, Any]:
        return await self._send("POST", "/internal/bookings/hold", json=body)

    async def create_booking(self, body: dict[str, Any]) -> dict[str, Any]:
        return await self._send("POST", "/internal/bookings/confirm", json=body)
