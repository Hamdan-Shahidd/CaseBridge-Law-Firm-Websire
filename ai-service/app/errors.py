"""Error responses in the same shape as the Express API: `{"error": {"code", "message"}}`."""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)


def error_response(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


async def handle_http_error(_request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, HTTPException)  # noqa: S101 - narrows the type for pyright
    status = HTTPStatus(error.status_code)
    return error_response(status, status.name, status.phrase)


async def handle_validation_error(_request: Request, _error: Exception) -> JSONResponse:
    return error_response(HTTPStatus.BAD_REQUEST, "VALIDATION_ERROR", "Invalid request")


async def handle_unexpected_error(_request: Request, error: Exception) -> JSONResponse:
    # Full detail goes to the log only. The response never includes messages or stack traces.
    logger.error("Unhandled error", exc_info=error)
    return error_response(
        HTTPStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "Something went wrong"
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(HTTPException, handle_http_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(Exception, handle_unexpected_error)
