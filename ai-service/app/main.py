from fastapi import FastAPI

from app import health
from app.config import Settings, get_settings
from app.errors import register_error_handlers


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    show_docs = settings.app_env != "production"

    app = FastAPI(
        title="CaseBridge AI service",
        docs_url="/docs" if show_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if show_docs else None,
    )
    register_error_handlers(app)
    app.include_router(health.router)
    return app


app = create_app()
