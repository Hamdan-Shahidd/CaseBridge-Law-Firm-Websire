from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import health
from app.chat import router as chat_router
from app.config import Settings, get_settings
from app.drafting import router as draft_router
from app.errors import register_error_handlers
from app.express import ExpressClient
from app.limits import RequestLimiter
from app.llm.base import LLMProvider
from app.llm.factory import create_provider


def create_app(
    settings: Settings | None = None,
    provider: LLMProvider | None = None,
    express: ExpressClient | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    show_docs = settings.app_env != "production"
    express_client = express or ExpressClient.from_settings(settings)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
        yield
        await express_client.aclose()

    app = FastAPI(
        title="CaseBridge AI service",
        docs_url="/docs" if show_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if show_docs else None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.provider = provider or create_provider(settings)
    app.state.express = express_client
    app.state.limiter = RequestLimiter(
        settings.ai_max_concurrent, settings.ai_rate_limit_per_minute
    )
    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(chat_router.router)
    app.include_router(draft_router.router)
    return app


app = create_app()
