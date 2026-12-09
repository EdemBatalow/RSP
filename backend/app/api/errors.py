"""Централизованная обработка ошибок.

Обработчики эндпоинтов и сервисы ответов об ошибках не формируют: они только выбрасывают
исключения. Здесь исключение превращается в код состояния и тело единого формата
(app/schemas/error.py). Для 5xx клиент получает общее сообщение, а полный текст и стек
вызовов уходят в журнал вместе с идентификатором запроса.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from datetime import UTC, datetime
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.request_context import current_request_id
from app.domain.errors import (
    ApplicationError, AuthenticationError, ConflictError, InvalidInputError, NotFoundError,
    PermissionDeniedError,
)
from app.schemas.error import ErrorBody, ErrorResponse, FieldIssue

logger = logging.getLogger("solarcalc.errors")

INTERNAL_MESSAGE = "Внутренняя ошибка сервера. Сообщите администратору идентификатор запроса."

#: Ошибки предметной области → (статус, код). Подклассы получают значение родителя.
DOMAIN_ERRORS: tuple[tuple[type[ApplicationError], int, str], ...] = (
    (InvalidInputError, 400, "INVALID_INPUT"),
    (AuthenticationError, 401, "UNAUTHORIZED"),
    (PermissionDeniedError, 403, "FORBIDDEN"),
    (NotFoundError, 404, "NOT_FOUND"),
    (ConflictError, 409, "CONFLICT"),
)

#: Ошибки фреймворка (неизвестный путь, неверный метод и т. п.).
HTTP_MESSAGES = {
    401: "Требуется авторизация",
    403: "Недостаточно прав",
    404: "Ресурс не найден",
    405: "Метод не поддерживается для этого адреса",
    415: "Неподдерживаемый тип содержимого",
}

#: Тело запроса не разбирается в JSON нужной структуры: синтаксис, тип значения, лишнее поле.
MALFORMED_TYPES = frozenset({
    "json_invalid", "json_type", "extra_forbidden", "model_type", "model_attributes_type",
    "dict_type", "list_type", "string_type", "int_type", "float_type", "bool_type",
    "int_parsing", "float_parsing", "bool_parsing", "decimal_parsing", "int_from_float",
    "decimal_type", "uuid_type",
})


def error_response(
    status: int,
    code: str,
    message: str,
    details: Sequence[FieldIssue] = (),
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = ErrorResponse(error=ErrorBody(
        code=code,
        message=message,
        details=list(details),
        requestId=current_request_id(),
        timestamp=datetime.now(UTC).replace(microsecond=0),
    ))
    return JSONResponse(
        status_code=status, content=body.model_dump(mode="json"), headers=headers
    )


def unexpected_error_response(exc: BaseException) -> JSONResponse:
    """Любая непредвиденная ошибка: подробности — только в журнал."""
    logger.error("Необработанная ошибка: %s", exc, exc_info=exc)
    return error_response(500, "INTERNAL_ERROR", INTERNAL_MESSAGE)


def field_name(location: Sequence[Any]) -> str:
    """('body', 'devices', 0, 'power_w') → 'devices[0].power_w'; ('query', 'limit') → 'limit'."""
    parts = list(location)
    if parts and parts[0] in {"body", "query", "path", "header", "cookie"}:
        parts = parts[1:]
    name = ""
    for part in parts:
        if isinstance(part, int):
            name += f"[{part}]"
        else:
            name += f".{part}" if name else str(part)
    return name or "body"


def validation_issues(errors: Sequence[dict[str, Any]]) -> tuple[str, list[FieldIssue]]:
    details: list[FieldIssue] = []
    malformed = False
    for error in errors:
        location = tuple(error.get("loc", ()))
        kind = error.get("type", "")
        in_body = bool(location) and location[0] == "body"
        if kind == "json_invalid":
            reason = (error.get("ctx") or {}).get("error")
            details.append(FieldIssue(field="body", issue=f"некорректный JSON: {reason}" if reason else "некорректный JSON"))
            malformed = True
            continue
        if kind == "extra_forbidden":
            details.append(FieldIssue(field=field_name(location), issue="неизвестное поле"))
            malformed = True
            continue
        malformed |= in_body and kind in MALFORMED_TYPES
        message = str(error.get("msg", "некорректное значение")).removeprefix("Value error, ")
        details.append(FieldIssue(field=field_name(location), issue=message))
    return ("MALFORMED_JSON" if malformed else "VALIDATION_ERROR"), details


async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    code, details = validation_issues(exc.errors())
    message = (
        "Тело запроса не является корректным JSON для этой операции"
        if code == "MALFORMED_JSON" else "Запрос не прошёл проверку"
    )
    logger.info("%s %s: %s", code, request.url.path, "; ".join(f"{d.field}: {d.issue}" for d in details))
    return error_response(400, code, message, details)


async def handle_application_error(request: Request, exc: ApplicationError) -> JSONResponse:
    for kind, status, code in DOMAIN_ERRORS:
        if isinstance(exc, kind):
            logger.info("%s %s: %s", code, request.url.path, exc.detail)
            headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
            return error_response(status, code, exc.detail, headers=headers)
    return unexpected_error_response(exc)


async def handle_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    status = exc.status_code
    if status >= 500:
        return unexpected_error_response(exc)
    phrase = HTTPStatus(status).phrase
    detail = exc.detail if isinstance(exc.detail, str) and exc.detail != phrase else None
    message = detail or HTTP_MESSAGES.get(status, phrase)
    code = {401: "UNAUTHORIZED", 403: "FORBIDDEN"}.get(status, HTTPStatus(status).name)
    return error_response(status, code, message, headers=exc.headers)


def register_error_handlers(app: FastAPI) -> None:
    """Непредвиденные исключения ловит RequestContextMiddleware и передаёт в unexpected_error_response."""
    app.add_exception_handler(RequestValidationError, handle_validation_error)  # type: ignore[arg-type]
    app.add_exception_handler(ApplicationError, handle_application_error)  # type: ignore[arg-type]
    app.add_exception_handler(StarletteHTTPException, handle_http_error)  # type: ignore[arg-type]
