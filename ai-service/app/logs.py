"""One JSON line per request. Fields are ids, names and counts: never visitor words or details."""

import json
import logging
from typing import Any

logger = logging.getLogger("casebridge.ai")


def log_event(event: str, **fields: Any) -> None:
    logger.info(json.dumps({"event": event, **fields}, default=str))


def log_problem(event: str, **fields: Any) -> None:
    """A warning, so it shows in the terminal even when nothing has set up logging."""
    logger.warning(json.dumps({"event": event, **fields}, default=str))
