import time
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()
_started_at = time.monotonic()


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    service: Literal["ai"] = "ai"
    # camelCase to match the Express API's JSON.
    uptimeSeconds: int  # noqa: N815


class HealthResponse(BaseModel):
    data: Health


@router.get("/health")
async def health() -> HealthResponse:
    return HealthResponse(data=Health(uptimeSeconds=round(time.monotonic() - _started_at)))
