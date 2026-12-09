"""Состояние сервиса: процесс и доступность базы данных, без HTTP и SQL."""

from collections.abc import Callable
from datetime import UTC, datetime
from time import monotonic
from typing import Protocol


class DatabaseProbe(Protocol):
    def is_available(self) -> bool: ...


class HealthService:
    def __init__(
        self, app_name: str, version: str, environment: str,
        database: DatabaseProbe,
        clock: Callable[[], float] = monotonic,
    ) -> None:
        self.app_name = app_name
        self.version = version
        self.environment = environment
        self.database = database
        self._clock = clock
        self._started_at = clock()

    def snapshot(self) -> dict[str, object]:
        """Без базы приложение не обслужит ни один запрос с данными, поэтому её отказ — DOWN."""
        state = "UP" if self.database.is_available() else "DOWN"
        return {
            "status": state,
            "db": state,
            "app_name": self.app_name,
            "version": self.version,
            "environment": self.environment,
            "uptime_seconds": round(max(0.0, self._clock() - self._started_at), 3),
            "timestamp": datetime.now(UTC).replace(microsecond=0),
        }
