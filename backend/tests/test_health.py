"""Health check остаётся доступным без входа и соединения с БД."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.session import get_db
from app.main import app


def test_health_exposes_service_metadata_without_using_database() -> None:
    def unavailable_db():
        raise AssertionError("Health check не должен открывать сессию базы данных")

    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = unavailable_db
    client = TestClient(app)
    try:
        first = client.get("/api/v1/health")
        second = client.get("/api/v1/health")
        assert first.status_code == 200
        assert first.headers["content-type"].startswith("application/json")
        payload = first.json()
        assert payload["status"] == "pass"
        assert payload["app_name"] == settings.project_name
        assert payload["version"] == settings.app_version
        assert payload["environment"] == settings.app_env
        assert isinstance(payload["uptime_seconds"], (int, float))
        assert 0 <= payload["uptime_seconds"] <= second.json()["uptime_seconds"]

        legacy = client.get("/health")
        assert legacy.status_code == 200
        assert legacy.json()["status"] == "ok"
        assert legacy.json()["database"] in {"sqlite", "postgresql"}
    finally:
        client.close()
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
