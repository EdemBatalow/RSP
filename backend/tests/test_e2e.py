"""ЛР 10: сквозной сценарий через HTTP на настоящей базе.

С TEST_DATABASE_URL — PostgreSQL со схемой из SQL-миграций, без него — SQLite в памяти.
Сценарий: регистрация → вход → расчёт → проект → список и карточка → предложение →
конфликт и нарушение бизнес-правила → удаление.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.api.v1.health import get_health_service
from app.core.config import settings
from app.db.health import EngineDatabaseProbe
from app.db.seed import seed_batteries, seed_inverters, seed_panels
from app.db.session import get_db
from app.integrations.nasa_power import NasaPowerProvider
from app.main import app
from app.services.health import HealthService
from tests.db_support import make_engine

API = "/api/v1"
PASSWORD = "e2e-strong-password"
CALCULATION = {
    "monthly_consumption_kwh": [320, 290, 260, 220, 200, 190, 210, 220, 230, 260, 290, 330],
    "region_slug": "simferopol",
    "system_type": "hybrid",
    "battery_chemistry": "LiFePO4",
    "backup_hours": 6,
    "use_remote_insolation": False,
    "roof": {"azimuth": 0, "tilt": None},
}


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(NasaPowerProvider, "fetch", lambda *a, **k: pytest.fail("сеть в E2E не нужна"))
    engine = make_engine()
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as session:
        seed_panels(session), seed_inverters(session), seed_batteries(session)
        session.commit()

    def database() -> Iterator:
        with factory() as session:
            yield session

    health = HealthService(
        settings.project_name, settings.app_version, settings.app_env, EngineDatabaseProbe(engine)
    )
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = database
    app.dependency_overrides[get_health_service] = lambda: health
    client = TestClient(app)
    try:
        yield client
    finally:
        client.close()
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
        engine.dispose()


def test_full_project_and_offer_lifecycle(api: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="solarcalc.access")
    health = api.get(f"{API}/health")
    assert health.status_code == 200 and health.json()["db"] == "UP"

    # 1. Регистрация и вход
    email = "e2e-client@example.com"
    registered = api.post(f"{API}/auth/register", json={"email": email, "password": PASSWORD})
    assert registered.status_code == 201
    login = api.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200
    token = login.json()["access_token"]
    auth = {"Authorization": f"Bearer {token}"}

    # 2. Расчёт станции (публичный) и сохранение проекта
    calculation = api.post(f"{API}/calculate", json=CALCULATION)
    assert calculation.status_code == 200
    budget = calculation.json()["budget"]["total"]
    assert budget > 0
    created = api.post(
        f"{API}/projects",
        json={"title": "Дом в Симферополе", "input_data": CALCULATION, "calculation_result": calculation.json()},
        headers=auth,
    )
    assert created.status_code == 201
    project_uri = created.headers["location"]
    project_id = created.json()["id"]

    # 3. Список и карточка
    listed = api.get(f"{API}/projects?limit=10&offset=0", headers=auth)
    assert [item["id"] for item in listed.json()] == [project_id]
    assert listed.json()[0]["total_budget"] == budget
    assert api.get(project_uri, headers=auth).json()["title"] == "Дом в Симферополе"

    # 4. Коммерческое предложение и конфликт: второе действующее выдать нельзя
    offer = api.post(f"{API}/offers", json={"project_id": project_id, "valid_days": 7}, headers=auth)
    assert offer.status_code == 201
    assert offer.json()["total_price"] == pytest.approx(budget, abs=0.01)
    second = api.post(f"{API}/offers", json={"project_id": project_id}, headers=auth)
    assert second.status_code == 409 and second.json()["error"]["code"] == "CONFLICT"

    # 5. Нарушение бизнес-правила: проект без расчёта не даёт предложения
    draft = api.post(f"{API}/projects", json={"title": "Черновик", "input_data": {}}, headers=auth)
    no_budget = api.post(f"{API}/offers", json={"project_id": draft.json()["id"]}, headers=auth)
    assert no_budget.status_code == 400 and no_budget.json()["error"]["code"] == "INVALID_INPUT"

    # 6. Удаление: проект с предложением защищён, черновик удаляется
    blocked = api.delete(project_uri, headers=auth)
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "CONFLICT"
    cancelled = api.post(f"{API}/offers/{offer.json()['id']}/cancel", headers=auth)
    assert cancelled.json()["status"] == "cancelled"
    assert api.delete(draft.headers["location"], headers=auth).status_code == 204
    assert api.get(draft.headers["location"], headers=auth).status_code == 404

    # Журнал запросов: каждая запись с requestId, статусом и временем; токена и пароля нет
    entries = [record for record in caplog.records if record.name == "solarcalc.access"]
    assert len(entries) >= 14
    assert all(record.request_id != "-" and record.fields["latency_ms"] >= 0 for record in entries)
    assert {record.fields["userId"] for record in entries if record.fields["path"].startswith(f"{API}/projects")} == {
        registered.json()["user"]["id"]
    }
    journal = caplog.text + " ".join(str(record.__dict__) for record in caplog.records)
    assert token not in journal and PASSWORD not in journal
