"""One JSON line per request. Fields are ids, names and counts: never visitor words or details."""

import json
import logging
from typing import Any

logger = logging.getLogger("casebridge.ai")


def log_event(event: str, **fields: Any) -> None:
    logger.info(json.dumps({"event": event, **fields}, default=str))
