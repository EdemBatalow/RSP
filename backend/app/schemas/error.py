"""Единый формат ответа об ошибке — часть контракта API."""

from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, Field

#: Коды, которые возвращает API. Прочие ошибки фреймворка получают имя статуса (BAD_REQUEST…).
ERROR_CODES = (
    "VALIDATION_ERROR", "MALFORMED_JSON", "INVALID_INPUT", "UNAUTHORIZED", "FORBIDDEN",
    "NOT_FOUND", "METHOD_NOT_ALLOWED", "CONFLICT", "UNSUPPORTED_MEDIA_TYPE", "INTERNAL_ERROR",
)


class FieldIssue(BaseModel):
    field: str = Field(description="Имя поля в JSON, параметра запроса или пути; body — запрос целиком")
    issue: str = Field(description="Что не так со значением")


class ErrorBody(BaseModel):
    code: str = Field(
        description="Машиночитаемый код: по нему клиент выбирает реакцию. " + ", ".join(ERROR_CODES),
        json_schema_extra={"example": "VALIDATION_ERROR"},
    )
    message: str = Field(description="Сообщение для человека; для 500 — только общее")
    details: list[FieldIssue] = Field(default_factory=list, description="Ошибочные поля")
    requestId: str = Field(description="Совпадает с заголовком X-Request-ID и строкой журнала")
    timestamp: datetime = Field(description="Время ошибки в UTC, ISO 8601")


class Error(BaseModel):
    """Тело любого ответа 4xx/5xx: {"error": {...}}."""

    error: ErrorBody


ErrorResponse = Error
