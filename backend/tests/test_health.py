"""Health check: 200, когда база отвечает, и 503, когда она недоступна."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.api.v1.health import get_health_service
from app.core.config import settings
from app.main import app
from app.services.health import HealthService


class FakeDatabase:
    def __init__(self, available: bool) -> None:
        self.available = available
        self.calls = 0

    def is_available(self) -> bool:
        self.calls += 1
        return self.available


@pytest.fixture
def database() -> FakeDatabase:
    return FakeDatabase(available=True)


@pytest.fixture
def client(database: FakeDatabase) -> Iterator[TestClient]:
    service = HealthService(
        settings.project_name, settings.app_version, settings.app_env, database=database
    )
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_health_service] = lambda: service
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        test_client.close()
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)


@pytest.mark.parametrize("path", ["/api/v1/health", "/health"])
def test_health_reports_metadata_and_available_database(
    client: TestClient, database: FakeDatabase, path: str
) -> None:
    first = client.get(path)
    second = client.get(path)

    assert first.status_code == 200
    assert first.headers["content-type"].startswith("application/json")
    payload = first.json()
    assert payload["status"] == "UP"
    assert payload["db"] == "UP"
    assert payload["timestamp"].endswith("Z")
    assert payload["app_name"] == settings.project_name
    assert payload["version"] == settings.app_version
    assert payload["environment"] == settings.app_env
    assert 0 <= payload["uptime_seconds"] <= second.json()["uptime_seconds"]
    assert database.calls == 2


@pytest.mark.parametrize("path", ["/api/v1/health", "/health"])
def test_health_returns_503_when_database_is_down(
    client: TestClient, database: FakeDatabase, path: str
) -> None:
    database.available = False

    response = client.get(path)

    assert response.status_code == 503
    assert response.json()["status"] == "DOWN"
    assert response.json()["db"] == "DOWN"
