"""Повторные попытки подключения при старте и проверка доступности базы."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError

from app.db.health import EngineDatabaseProbe
from app.db.session import wait_for_database


class FlakyEngine:
    """Отказывает в подключении заданное число раз, затем отвечает."""

    url = make_url("postgresql+psycopg://solarcalc@db:5432/solarcalc")

    def __init__(self, failures: int) -> None:
        self.failures = failures
        self.attempts = 0

    @contextmanager
    def connect(self) -> Iterator[FlakyEngine]:
        self.attempts += 1
        if self.attempts <= self.failures:
            raise OperationalError("SELECT 1", {}, ConnectionRefusedError("connection refused"))
        yield self

    def execute(self, statement: object) -> None:
        return None


def test_startup_retries_until_database_accepts_connections() -> None:
    engine = FlakyEngine(failures=3)
    pauses: list[float] = []

    wait_for_database(engine, attempts=10, delay=1.0, sleep=pauses.append)

    assert engine.attempts == 4
    assert pauses == [1.0, 2.0, 3.0]


def test_startup_gives_up_after_last_attempt() -> None:
    engine = FlakyEngine(failures=100)
    pauses: list[float] = []

    with pytest.raises(RuntimeError, match="после 5 попыток"):
        wait_for_database(engine, attempts=5, delay=1.0, sleep=pauses.append)

    assert engine.attempts == 5
    assert pauses == [1.0, 2.0, 3.0, 4.0]


def test_probe_reports_available_and_unavailable_database() -> None:
    available = create_engine("sqlite://")
    # На порту 1 никто не слушает: подключение отклоняется сразу.
    unavailable = create_engine(
        "postgresql+psycopg://user:secret@127.0.0.1:1/db", connect_args={"connect_timeout": 1}
    )
    try:
        assert EngineDatabaseProbe(available).is_available() is True
        assert EngineDatabaseProbe(unavailable).is_available() is False
    finally:
        available.dispose()
        unavailable.dispose()
