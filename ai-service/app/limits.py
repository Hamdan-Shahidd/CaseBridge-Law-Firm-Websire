"""Protects the model quota: a cap on requests in flight and on requests per minute.

Express is the main gate (per address, per conversation, per day). This is the backstop for a
caller that bypasses it.
"""

import time
from collections import deque
from collections.abc import AsyncGenerator, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, HTTPException, Request


class RequestLimiter:
    def __init__(
        self,
        max_concurrent: int,
        per_minute: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._max_concurrent = max_concurrent
        self._per_minute = per_minute
        self._clock = clock
        self._active = 0
        self._starts: deque[float] = deque()

    @asynccontextmanager
    async def slot(self) -> AsyncGenerator[None]:
        now = self._clock()
        while self._starts and now - self._starts[0] >= 60:
            self._starts.popleft()
        if len(self._starts) >= self._per_minute:
            raise HTTPException(status_code=429)
        if self._active >= self._max_concurrent:
            raise HTTPException(status_code=503)
        self._starts.append(now)
        self._active += 1
        try:
            yield
        finally:
            self._active -= 1


def get_limiter(request: Request) -> RequestLimiter:
    limiter: RequestLimiter = request.app.state.limiter
    return limiter


Limiter = Annotated[RequestLimiter, Depends(get_limiter)]
