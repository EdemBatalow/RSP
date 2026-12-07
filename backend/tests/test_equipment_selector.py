"""Тесты подбора оборудования на изолированной базе в памяти.

Главное, что здесь проверяется, — блок аккумуляторов действительно отдаёт нагрузке
столько энергии, сколько требует запас автономности. Раньше подбор ориентировался
на номинальную ёмкость из расчёта: если в справочнике не было выбранной химии,
подставлялась другая, с вдвое меньшей глубиной разряда, и блок при том же номинале
покрывал лишь две трети заявленного запаса.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.data.catalog import BATTERIES, INVERTERS, PANELS, panel_efficiency
from app.db.session import Base
from app.models import Battery, Inverter, SolarPanel
from app.repositories.equipment import SqlAlchemyEquipmentRepository
from app.services.calculations import CalculationInput, run_calculation
from app.services.configurations import MAX_CONFIGURATIONS, build_configurations
from app.services.equipment_selector import (
    _bank_efficiency,
    get_price_hints,
    get_reference_battery,
    select_equipment,
)


@pytest.fixture(scope="module")
def db() -> Iterator[SqlAlchemyEquipmentRepository]:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    with factory() as session:
        for record in PANELS:
            payload = dict(record)
            payload["efficiency"] = panel_efficiency(
                int(payload["power_w"]), int(payload["width_mm"]), int(payload["height_mm"])
            )
            session.add(SolarPanel(**payload))
        for record in INVERTERS:
            session.add(Inverter(**record))
        for record in BATTERIES:
            session.add(Battery(**record))
        session.commit()
        yield SqlAlchemyEquipmentRepository(session)


# --------------------------------------------------------------------------------------
# Аккумуляторы
# --------------------------------------------------------------------------------------


@pytest.mark.parametrize("required_usable", [5.0, 16.0, 60.0])
def test_bank_delivers_required_usable_energy(db: SqlAlchemyEquipmentRepository, required_usable: float) -> None:
    """Блок автономного дома обязан покрывать запас автономности, а не номинал."""
    result = select_equipment(
        db,
        pv_power_w=5000,
        battery_usable_kwh=required_usable,
        inverter_power_w=5000,
        system_type="off_grid",
        system_voltage=48,
        chemistry="AGM",
    )
    batteries = result["batteries"]
    assert batteries is not None
    assert batteries["energy_to_load_kwh"] >= required_usable


def test_substituted_chemistry_is_resized_and_reported(db: SqlAlchemyEquipmentRepository) -> None:
    """Лития в каталоге нет — замена должна быть и озвучена, и правильно посчитана."""
    required = 60.0
    result = select_equipment(
        db,
        pv_power_w=9900,
        battery_usable_kwh=required,
        inverter_power_w=7810,
        system_type="off_grid",
        system_voltage=48,
        chemistry="LiFePO4",
    )

    assert result["chemistry_requested"] == "LiFePO4"
    assert result["chemistry_delivered"] != "LiFePO4"

    batteries = result["batteries"]
    assert batteries is not None
    # Свинцовый блок отдаёт половину номинала, поэтому номинал заметно выше запаса.
    assert batteries["total_nominal_kwh"] > required * 2
    assert batteries["energy_to_load_kwh"] >= required


@pytest.mark.parametrize("system_type", ["hybrid", "backup"])
@pytest.mark.parametrize("voltage", [12, 24, 48])
def test_backup_bank_has_at_most_four_batteries(
    db: SqlAlchemyEquipmentRepository, system_type: str, voltage: int
) -> None:
    """Резерв на часы отключения собирается как в магазине: 1–4 аккумулятора."""
    for required in (1.0, 3.0, 60.0):
        result = select_equipment(
            db,
            pv_power_w=0 if system_type == "backup" else 3000,
            battery_usable_kwh=required,
            inverter_power_w=1000,
            system_type=system_type,
            system_voltage=voltage,
            chemistry="AGM",
        )
        batteries = result["batteries"]
        assert batteries is not None
        assert 1 <= batteries["quantity"] <= 4
        assert batteries["series"] * batteries["voltage"] == result["system_voltage"]


def test_backup_bank_covers_moderate_need_with_bigger_modules(db: SqlAlchemyEquipmentRepository) -> None:
    """3 кВт·ч на 48 В не собрать из четырёх АКБ по 100 А·ч — берутся по 200 А·ч."""
    result = select_equipment(
        db, pv_power_w=4000, battery_usable_kwh=3.0, inverter_power_w=5000,
        system_type="hybrid", system_voltage=48, chemistry="AGM",
    )
    batteries = result["batteries"]
    assert batteries is not None
    assert batteries["quantity"] == 4
    assert batteries["capacity_ah"] >= 200
    assert batteries["energy_to_load_kwh"] >= 3.0


def test_backup_kit_has_no_panels(db: SqlAlchemyEquipmentRepository) -> None:
    result = select_equipment(
        db, pv_power_w=0, battery_usable_kwh=3.0, inverter_power_w=1000,
        system_type="backup", system_voltage=12, chemistry="AGM",
    )
    assert result["panels"] is None
    assert "panels" not in result["missing"]
    assert result["inverter"] is not None
    assert result["inverter"]["type"] in {"off_grid", "hybrid"}
    assert result["batteries"] is not None


def test_battery_topology_matches_bus_voltage(db: SqlAlchemyEquipmentRepository) -> None:
    result = select_equipment(
        db,
        pv_power_w=5000,
        battery_usable_kwh=20.0,
        inverter_power_w=5000,
        system_type="hybrid",
        system_voltage=48,
        chemistry="AGM",
    )
    batteries = result["batteries"]
    assert batteries is not None
    assert batteries["series"] * batteries["voltage"] == result["system_voltage"]
    assert batteries["quantity"] == batteries["series"] * batteries["strings"]


def test_reference_battery_respects_chemistry(db: SqlAlchemyEquipmentRepository) -> None:
    assert get_reference_battery(db, "AGM") is not None
    assert get_reference_battery(db, "GEL") is not None
    # Лития в каталоге магазина нет — молча подменять его нельзя.
    assert get_reference_battery(db, "LiFePO4") is None


def test_bank_efficiency_reflects_chemistry(db: SqlAlchemyEquipmentRepository) -> None:
    agm = get_reference_battery(db, "AGM")
    gel = get_reference_battery(db, "GEL")
    assert agm is not None and gel is not None
    assert _bank_efficiency(gel) > _bank_efficiency(agm)


# --------------------------------------------------------------------------------------
# Панели и инвертор
# --------------------------------------------------------------------------------------


def test_panels_cover_required_power(db: SqlAlchemyEquipmentRepository) -> None:
    result = select_equipment(
        db,
        pv_power_w=9900,
        battery_usable_kwh=0,
        inverter_power_w=8000,
        system_type="on_grid",
    )
    panels = result["panels"]
    assert panels is not None
    assert panels["total_power_kw"] * 1000 >= 9900


def test_single_inverter_preferred_over_parallel(db: SqlAlchemyEquipmentRepository) -> None:
    """Один достаточный аппарат лучше двух параллельно: проще монтаж, меньше отказов."""
    result = select_equipment(
        db,
        pv_power_w=4000,
        battery_usable_kwh=10.0,
        inverter_power_w=3140,
        surge_power_w=5500,
        system_type="hybrid",
        system_voltage=48,
        chemistry="AGM",
    )
    inverter = result["inverter"]
    assert inverter is not None
    assert inverter["quantity"] == 1
    assert inverter["power_w"] >= 3140


def test_bus_voltage_follows_selected_inverter(db: SqlAlchemyEquipmentRepository) -> None:
    """Шину задаёт инвертор: иначе блок и инвертор не соединить."""
    result = select_equipment(
        db,
        pv_power_w=4000,
        battery_usable_kwh=10.0,
        inverter_power_w=3140,
        system_type="hybrid",
        system_voltage=24,
        chemistry="AGM",
    )
    inverter = result["inverter"]
    assert inverter is not None
    if inverter["battery_voltage"]:
        assert result["system_voltage"] == inverter["battery_voltage"]


def test_on_grid_kit_has_no_batteries(db: SqlAlchemyEquipmentRepository) -> None:
    result = select_equipment(
        db,
        pv_power_w=5000,
        battery_usable_kwh=0,
        inverter_power_w=4500,
        system_type="on_grid",
    )
    assert result["batteries"] is None
    assert "batteries" not in result["missing"]


# --------------------------------------------------------------------------------------
# Варианты комплектации
# --------------------------------------------------------------------------------------


def _config_input(db, system_type: str = "hybrid", **overrides) -> CalculationInput:
    from app.data.regions import REGIONS_BY_SLUG
    from app.services.insolation import model_monthly_ghi

    region = REGIONS_BY_SLUG["simferopol"]
    defaults = dict(
        devices=None,
        manual_daily_kwh=None,
        monthly_consumption_kwh=[420, 380, 360, 300, 270, 265, 280, 280, 275, 310, 370, 415],
        autonomy_days=2,
        system_type=system_type,
        battery_chemistry="AGM",
        latitude=region.latitude,
        longitude=region.longitude,
        azimuth=0.0,
        tilt=30.0,
        monthly_ghi=model_monthly_ghi(region.latitude, region.profile),
        location_name=region.name,
        prices=get_price_hints(db),
        panel_power_w=550,
        panel_area_m2=2.58,
    )
    defaults.update(overrides)
    return CalculationInput(**defaults)  # type: ignore[arg-type]


def test_configurations_start_with_the_calculated_system(db) -> None:
    configs = build_configurations(db, _config_input(db))

    assert configs, "должен быть хотя бы расчётный вариант"
    assert configs[0]["key"] == "recommended"
    assert configs[0]["recommended"] is True
    assert sum(1 for item in configs if item["recommended"]) == 1
    assert len(configs) <= MAX_CONFIGURATIONS


def test_configurations_are_actually_different(db) -> None:
    """Вариант без отличий от расчётного показывать нельзя — это обман."""
    configs = build_configurations(db, _config_input(db), roof_capacity_panels=20)

    signatures = {
        (
            item["metrics"]["panel_count"],
            item["metrics"]["battery_nominal_kwh"],
            item["metrics"]["system_type"],
        )
        for item in configs
    }
    assert len(signatures) == len(configs)


def test_roof_variant_never_exceeds_the_roof(db) -> None:
    capacity = 14
    configs = build_configurations(
        db, _config_input(db), roof_capacity_panels=capacity
    )
    roof = next((item for item in configs if item["key"] == "roof_max"), None)
    assert roof is not None
    assert roof["metrics"]["panel_count"] == capacity

    for item in configs:
        roof_check = next(
            (check for check in item["compatibility"] if check["key"] == "roof"), None
        )
        assert roof_check is not None
        assert roof_check["ok"] == (item["metrics"]["panel_count"] <= capacity)


def test_variant_without_battery_is_cheaper(db) -> None:
    configs = build_configurations(db, _config_input(db))
    base = configs[0]
    grid = next((item for item in configs if item["key"] == "no_battery"), None)

    assert grid is not None, "у гибридной системы должен быть сетевой вариант для сравнения"
    assert grid["selection"]["batteries"] is None
    assert grid["metrics"]["total_price"] < base["metrics"]["total_price"]
    assert grid["metrics"]["autonomy_days"] == 0.0


def test_longer_autonomy_grows_only_the_battery(db) -> None:
    configs = build_configurations(db, _config_input(db))
    base = configs[0]
    longer = next((item for item in configs if item["key"] == "autonomy"), None)

    assert longer is not None
    assert longer["metrics"]["panel_count"] == base["metrics"]["panel_count"]
    assert longer["metrics"]["battery_nominal_kwh"] > base["metrics"]["battery_nominal_kwh"]


def test_compatibility_checks_are_grounded_in_the_selection(db) -> None:
    configs = build_configurations(db, _config_input(db))
    checks = {check["key"]: check for check in configs[0]["compatibility"]}

    assert "array" in checks and checks["array"]["ok"] is True
    assert "surge" in checks
    assert all(check["detail"] for check in checks.values()), "у проверки должно быть пояснение"


def test_off_grid_has_no_winter_variant(db) -> None:
    """Автономная станция уже считается по худшему месяцу — дублировать нечего."""
    configs = build_configurations(db, _config_input(db, system_type="off_grid"))
    assert all(item["key"] != "winter" for item in configs)


def test_hybrid_configurations_never_exceed_four_batteries(db) -> None:
    configs = build_configurations(db, _config_input(db), roof_capacity_panels=20)
    for item in configs:
        batteries = item["selection"]["batteries"]
        if batteries:
            assert batteries["quantity"] <= 4, item["key"]
            assert item["metrics"]["battery_sizing"] == "hours"
            assert item["metrics"]["backup_hours"] is not None


def test_backup_power_configurations_have_no_panels(db) -> None:
    from app.services.equipment_selector import get_battery_modules

    configs = build_configurations(
        db,
        _config_input(
            db, system_type="backup", backup_hours=6, essential_load_w=500,
            battery_modules=get_battery_modules(db, "AGM"),
        ),
        roof_capacity_panels=20,
    )
    keys = [item["key"] for item in configs]
    assert keys[0] == "recommended"
    assert not {"no_battery", "roof_max", "winter"} & set(keys)
    for item in configs:
        assert item["selection"]["panels"] is None
        assert "panels" not in item["selection"]["missing"]
        assert item["metrics"]["panel_count"] == 0
        assert item["selection"]["batteries"]["quantity"] <= 4
        checks = {check["key"] for check in item["compatibility"]}
        assert "backup_hours" in checks and "array" not in checks


def test_configuration_uses_the_same_bank_as_the_calculation(db) -> None:
    """Блок в комплекте совпадает с блоком в расчёте — без округления в другую сторону."""
    from app.services.equipment_selector import get_battery_modules

    for system_type in ("hybrid", "backup"):
        for essential in (300, 500, 800):
            base_input = _config_input(
                db, system_type=system_type, backup_hours=6, essential_load_w=essential,
                battery_modules=get_battery_modules(db, "AGM"),
            )
            config = build_configurations(db, base_input)[0]
            battery = run_calculation(base_input)["battery"]
            bank = config["selection"]["batteries"]
            assert bank["quantity"] == battery["module_count"], (system_type, essential)
            assert bank["name"] == battery["module_name"], (system_type, essential)
            assert config["metrics"]["backup_hours"] == battery["backup_hours_actual"]
