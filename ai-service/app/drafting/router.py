from typing import Annotated

from fastapi import APIRouter, Depends

from app.auth import get_app_settings, require_service_token
from app.chat.router import get_provider
from app.config import Settings
from app.drafting.schemas import DraftRequest, DraftResponse
from app.drafting.service import draft
from app.limits import Limiter
from app.llm.base import LLMProvider

router = APIRouter(dependencies=[Depends(require_service_token)])


@router.post("/draft", response_model_by_alias=True)
async def make_draft(
    body: DraftRequest,
    limiter: Limiter,
    settings: Annotated[Settings, Depends(get_app_settings)],
    provider: Annotated[LLMProvider, Depends(get_provider)],
) -> DraftResponse:
    async with limiter.slot():
        return await draft(body, provider, settings.llm_allow_case_data, settings.draft_model)
