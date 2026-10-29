"""Информация о работающем процессе без HTTP, БД и внешних запросов."""

from collections.abc import Callable
from time import monotonic


class HealthService:
    def __init__(
        self, app_name: str, version: str, environment: str,
        clock: Callable[[], float] = monotonic,
    ) -> None:
        self.app_name = app_name
        self.version = version
        self.environment = environment
        self._clock = clock
        self._started_at = clock()

    def snapshot(self) -> dict[str, object]:
        return {
            "status": "pass",
            "app_name": self.app_name,
            "version": self.version,
            "environment": self.environment,
            "uptime_seconds": round(max(0.0, self._clock() - self._started_at), 3),
        }
