from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth import get_app_settings, require_service_token
from app.chat.loop import run_chat
from app.config import Settings
from app.express import ExpressClient
from app.limits import Limiter
from app.llm.base import LLMProvider
from app.schemas import ChatRequest, ChatResponse

router = APIRouter(dependencies=[Depends(require_service_token)])


def get_provider(request: Request) -> LLMProvider:
    provider: LLMProvider = request.app.state.provider
    return provider


def get_express(request: Request) -> ExpressClient:
    express: ExpressClient = request.app.state.express
    return express


@router.post("/chat", response_model_by_alias=True)
async def chat(
    body: ChatRequest,
    limiter: Limiter,
    settings: Annotated[Settings, Depends(get_app_settings)],
    provider: Annotated[LLMProvider, Depends(get_provider)],
    express: Annotated[ExpressClient, Depends(get_express)],
) -> ChatResponse:
    if body.messages[-1].role != "user":
        raise HTTPException(status_code=400)
    async with limiter.slot():
        return await run_chat(
            body, provider, express, settings.chat_max_tool_rounds, settings.llm_model
        )
