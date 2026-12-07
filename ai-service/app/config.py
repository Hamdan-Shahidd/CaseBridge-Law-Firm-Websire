from functools import lru_cache
from typing import Annotated, Literal, Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Secret = Annotated[str, Field(min_length=32)]


class Settings(BaseSettings):
    """Configuration from environment variables, with `.env` as a development fallback."""

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", env_ignore_empty=True
    )

    app_env: Literal["development", "test", "production"] = "development"

    # Which model answers. `fake` needs no key and no network: tests and demos use it.
    llm_provider: Literal["fake", "gemini"] = "fake"
    # No model name is built in, so a retired name can never be the default.
    llm_model: str | None = None
    llm_draft_model: str | None = None
    gemini_api_key: str | None = None
    # Drafting sends case facts to the provider. Off until the firm has read its terms.
    llm_allow_case_data: bool = False

    # Express proves itself to this service with the first token; this service proves itself to
    # Express with the second. Unset means the route is off.
    ai_service_token: Secret | None = None
    internal_api_token: Secret | None = None
    express_internal_url: str = "http://localhost:4000"

    chat_max_tool_rounds: int = Field(default=5, ge=1, le=10)
    ai_max_concurrent: int = Field(default=4, ge=1)
    ai_rate_limit_per_minute: int = Field(default=60, ge=1)

    @model_validator(mode="after")
    def gemini_needs_model_and_key(self) -> Self:
        if self.llm_provider == "gemini" and not (self.llm_model and self.gemini_api_key):
            raise ValueError("LLM_PROVIDER=gemini needs LLM_MODEL and GEMINI_API_KEY")
        return self

    @property
    def draft_model(self) -> str | None:
        return self.llm_draft_model or self.llm_model


@lru_cache
def get_settings() -> Settings:
    return Settings()
