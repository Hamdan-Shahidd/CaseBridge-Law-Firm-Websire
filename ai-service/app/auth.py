"""Every route except /health needs Express's token. Unset means the service answers nothing."""

import hashlib
import hmac
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request

from app.config import Settings


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode()).digest()


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


async def require_service_token(
    settings: Annotated[Settings, Depends(get_app_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    expected = settings.ai_service_token
    if expected is None:
        raise HTTPException(status_code=404)
    scheme, _, given = (authorization or "").partition(" ")
    # Digests make the comparison take the same time however much of the token is right.
    if scheme.lower() != "bearer" or not hmac.compare_digest(_digest(given), _digest(expected)):
        raise HTTPException(status_code=401)
