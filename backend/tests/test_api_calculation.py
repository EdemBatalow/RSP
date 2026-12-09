"""Расчётный HTTP-контракт через сервисы, каталог и настоящий кэш в памяти."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.data.catalog import BATTERIES, INVERTERS, PANELS, panel_efficiency
from app.db.session import Base, get_db
from app.integrations.nasa_power import NasaPowerProvider
from app.main import app
from app.models import Battery, InsolationCache, Inverter, SolarPanel


CALCULATION = {
    "manual_daily_kwh": 10,
    "region_slug": "simferopol",
    "system_type": "hybrid",
    "battery_chemistry": "AGM",
    "use_remote_insolation": False,
    "roof": {"azimuth": 0, "tilt": 30},
}


@pytest.fixture
def seeded_api(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, sessionmaker]]:
    def unexpected_network(*args, **kwargs):
        raise AssertionError("HTTP-регрессия не должна обращаться к NASA POWER")

    monkeypatch.setattr(NasaPowerProvider, "fetch", unexpected_network)
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as session:
        for record in PANELS:
            payload = dict(record)
            payload["efficiency"] = panel_efficiency(
                int(payload["power_w"]), int(payload["width_mm"]), int(payload["height_mm"]),
            )
            session.add(SolarPanel(**payload))
        session.add_all(Inverter(**record) for record in INVERTERS)
        session.add_all(Battery(**record) for record in BATTERIES)
        session.commit()

    def isolated_db():
        with factory() as session:
            yield session

    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = isolated_db
    # Lifespan не запускается: основная solarcalc.db не используется.
    client = TestClient(app)
    try:
        yield client, factory
    finally:
        client.close()
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
        engine.dispose()


def test_calculation_result_is_preserved_when_radiation_comes_from_cache(seeded_api) -> None:
    client, factory = seeded_api
    first_response = client.post("/api/v1/calculate", json=CALCULATION)
    assert first_response.status_code == 200, first_response.text
    first = first_response.json()
    assert first["consumption"]["daily_kwh"] == 10
    assert first["array"]["power_kw"] > 0
    assert first["array"]["panel_count"] > 0
    assert len(first["generation"]["monthly_kwh"]) == 12
    assert first["location"]["insolation_source"] == "model"

    reference = client.get(
        "/api/v1/reference/insolation",
        params={"latitude": 44.95, "longitude": 34.10, "use_remote": False},
    )
    assert reference.status_code == 200, reference.text
    radiation = reference.json()
    assert radiation["source"] == "cache"
    assert radiation["monthly_ghi"] == first["location"]["monthly_ghi"]
    assert radiation["annual_ghi"] == first["location"]["annual_ghi"]

    cached_response = client.post("/api/v1/calculate", json=CALCULATION)
    assert cached_response.status_code == 200, cached_response.text
    cached = cached_response.json()
    assert cached["location"]["insolation_source"] == "cache"
    first["location"]["insolation_source"] = "cache"
    assert cached == first

    with factory() as session:
        rows = session.scalars(select(InsolationCache).order_by(InsolationCache.month)).all()
        assert [row.month for row in rows] == list(range(1, 13))
        assert all(float(row.avg_kwh_per_m2) > 0 for row in rows)


def test_tilt_and_region_reference_keep_the_public_response_shape(seeded_api) -> None:
    client, _ = seeded_api
    regions = client.get("/api/v1/reference/regions", params={"search": "Симферополь"})
    assert regions.status_code == 200
    assert any(region["slug"] == "simferopol" for region in regions.json())

    response = client.post(
        "/api/v1/calculate/tilt",
        json={"region_slug": "simferopol", "tilt": 30, "azimuth": 0, "use_remote_insolation": False},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["used_tilt"] == 30
    assert 15 < result["optimal_year"] < 60
    assert 0 <= result["loss_percent"] <= 100
    assert len(result["monthly_poa"]) == len(result["monthly_ghi"]) == 12
    assert result["poa_annual_kwh_m2"] > 0


def test_equipment_filters_and_configuration_assembly(seeded_api) -> None:
    client, _ = seeded_api
    panels = client.get("/api/v1/equipment/panels", params={"min_power_w": 500})
    assert panels.status_code == 200
    assert panels.json()
    assert all(panel["power_w"] >= 500 for panel in panels.json())

    inverters = client.get(
        "/api/v1/equipment/inverters", params={"type": "hybrid", "battery_voltage": 48},
    )
    assert inverters.status_code == 200
    assert inverters.json()
    assert all(item["type"] == "hybrid" and item["battery_voltage"] == 48 for item in inverters.json())

    batteries = client.get("/api/v1/equipment/batteries", params={"type": "AGM"})
    assert batteries.status_code == 200
    assert batteries.json()
    assert all(item["type"] == "AGM" for item in batteries.json())

    response = client.post(
        "/api/v1/equipment/configurations", json={"calculation": CALCULATION},
    )
    assert response.status_code == 200, response.text
    configurations = response.json()
    assert configurations
    assert sum(item["recommended"] for item in configurations) == 1
    for item in configurations:
        metrics = item["metrics"]
        assert metrics["total_price"] == item["selection"]["totals"]["total"]
        assert metrics["annual_generation_kwh"] == pytest.approx(
            sum(metrics["monthly_generation_kwh"]), abs=1,
        )


@pytest.mark.parametrize("missing", [{"region_slug": "not-a-region"}, {"panel_id": 999999}])
def test_unknown_calculation_resources_return_404(seeded_api, missing: dict) -> None:
    client, _ = seeded_api
    response = client.post("/api/v1/calculate", json={**CALCULATION, **missing})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def _battery_and_inverter_ids(factory, battery_ah: int, inverter_voltage: int) -> tuple[int, int]:
    with factory() as session:
        battery = session.scalars(
            select(Battery).where(Battery.capacity_ah == battery_ah, Battery.type == "AGM")
        ).first()
        inverter = session.scalars(
            select(Inverter).where(Inverter.battery_voltage == inverter_voltage)
        ).first()
        return battery.id, inverter.id


def test_missing_chemistry_is_built_from_catalog_without_warning(seeded_api) -> None:
    client, _ = seeded_api
    response = client.post(
        "/api/v1/calculate", json={**CALCULATION, "system_type": "backup", "battery_chemistry": "LiFePO4"}
    )
    assert response.status_code == 200, response.text
    battery = response.json()["battery"]
    assert battery["chemistry"] in {"AGM", "GEL"}
    assert battery["module_count"] and battery["module_count"] >= 1
    assert not any("нет аккумуляторов" in w["text"] for w in response.json()["warnings"])


def test_chosen_inverter_and_battery_count_shape_the_bank(seeded_api) -> None:
    client, factory = seeded_api
    battery_id, inverter_id = _battery_and_inverter_ids(factory, 100, 12)
    body = {
        **CALCULATION, "system_type": "backup", "essential_load_w": 400, "backup_hours": 6,
        "battery_id": battery_id, "inverter_id": inverter_id, "battery_count": 2,
    }
    result = client.post("/api/v1/calculate", json=body)
    assert result.status_code == 200, result.text
    data = result.json()
    assert data["battery"]["system_voltage"] == 12
    assert data["battery"]["module_count"] == 2
    assert data["inverter"]["name"]
    # Двух АКБ по 100 А·ч на 6 ч при 400 Вт не хватает — расчёт говорит, на сколько хватит.
    assert data["battery"]["backup_hours_actual"] < 6
    assert any("Добавьте аккумуляторы" in w["text"] for w in data["warnings"])

    configs = client.post(
        "/api/v1/equipment/configurations", json={"calculation": body}
    )
    assert configs.status_code == 200, configs.text
    recommended = configs.json()[0]
    assert recommended["selection"]["batteries"]["quantity"] == 2
    assert recommended["selection"]["batteries"]["id"] == battery_id
    assert recommended["selection"]["inverter"]["id"] == inverter_id


def test_count_is_rounded_to_whole_strings_on_48_volt_bus(seeded_api) -> None:
    client, factory = seeded_api
    battery_id, inverter_id = _battery_and_inverter_ids(factory, 200, 48)
    body = {
        **CALCULATION, "battery_id": battery_id, "inverter_id": inverter_id, "battery_count": 2,
    }
    data = client.post("/api/v1/calculate", json=body).json()
    assert data["battery"]["system_voltage"] == 48
    assert data["battery"]["module_count"] == 4  # меньше одной цепочки на 48 В не собрать


def test_unknown_models_are_reported(seeded_api) -> None:
    client, _ = seeded_api
    assert client.post("/api/v1/calculate", json={**CALCULATION, "inverter_id": 99999}).status_code == 404
    assert client.post("/api/v1/calculate", json={**CALCULATION, "battery_id": 99999}).status_code == 404
