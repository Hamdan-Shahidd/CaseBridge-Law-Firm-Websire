from app.config import Settings
from app.llm.base import LLMProvider
from app.llm.fake import DemoProvider
from app.llm.gemini import GeminiProvider


def create_provider(settings: Settings) -> LLMProvider:
    if settings.llm_provider == "gemini":
        # Settings has already checked that the model and key are set.
        return GeminiProvider(
            api_key=settings.gemini_api_key or "",
            model=settings.llm_model or "",
            draft_model=settings.draft_model,
        )
    return DemoProvider()
