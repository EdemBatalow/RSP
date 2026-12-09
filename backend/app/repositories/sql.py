"""Общий код SQL-репозиториев: запись в транзакции и перевод ошибок СУБД в доменные.

Сервисы не должны знать ни про SQLSTATE PostgreSQL, ни про текст ошибок SQLite:
репозиторий превращает их в ошибки предметной области.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Executable
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.orm import Session

from app.domain.errors import (
    AlreadyExistsError,
    ApplicationError,
    ConflictError,
    InvalidInputError,
)

#: SQLSTATE PostgreSQL → доменная ошибка.
POSTGRES_ERRORS: dict[str, type[ApplicationError]] = {
    "23505": AlreadyExistsError,   # unique_violation
    "23503": ConflictError,        # foreign_key_violation
    "23514": InvalidInputError,    # check_violation
    "23502": InvalidInputError,    # not_null_violation
    "22P02": InvalidInputError,    # invalid_text_representation
    "22001": InvalidInputError,    # string_data_right_truncation
    "22003": InvalidInputError,    # numeric_value_out_of_range
}

MESSAGES: dict[type[ApplicationError], str] = {
    AlreadyExistsError: "Запись с таким значением уже существует",
    ConflictError: "Операция нарушает связи между записями",
    InvalidInputError: "Данные не проходят ограничения базы данных",
}


def translate_error(error: IntegrityError | DataError) -> ApplicationError | None:
    """Доменная ошибка по исключению драйвера, или None, если ошибка неизвестна."""
    original = getattr(error, "orig", None)
    code = getattr(original, "sqlstate", None)
    kind = POSTGRES_ERRORS.get(code) if code else None
    if kind is None:
        # SQLite (локальный запуск и тесты) кодов SQLSTATE не даёт — только текст.
        text = str(original).lower()
        if "unique constraint" in text:
            kind = AlreadyExistsError
        elif "foreign key" in text:
            kind = ConflictError
        elif "check constraint" in text or "not null constraint" in text:
            kind = InvalidInputError
    return kind(MESSAGES[kind]) if kind is not None else None


@dataclass(frozen=True)
class WriteResult:
    rows: Sequence[dict[str, Any]]
    rowcount: int


def write(session: Session, statement: Executable) -> WriteResult:
    """Выполняет изменяющий запрос в транзакции; ошибки СУБД — доменные."""
    try:
        result = session.execute(statement)
        rows = [dict(row) for row in result.mappings()] if result.returns_rows else []
        rowcount = result.rowcount
        session.commit()
    except (IntegrityError, DataError) as error:
        session.rollback()
        domain_error = translate_error(error)
        if domain_error is None:
            raise
        raise domain_error from error
    return WriteResult(rows, rowcount)
