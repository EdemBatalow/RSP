"""Регрессионные тесты расчётного ядра.

Запуск:  python -m pytest -q

Отдельно проверяется сходимость модели переноса радиации с эталоном PVGIS v5.2:
именно на этом месте раньше были ошибки — часовая корреляция Эрбса на суточных
данных и изотропная модель неба занижали оптимальный уклон почти на 15°.
"""

from __future__ import annotations

import math

import pytest

from app.data.regions import REGIONS_BY_SLUG, clearness_profile
from app.services.calculations import (
    BATTERY_CHEMISTRY,
    MAX_BACKUP_BATTERY_MODULES,
    BatteryModule,
    CalculationInput,
    Device,
    InverterChoice,
    PriceHints,
    plan_battery_bank,
    build_consumption,
    calculate_battery_capacity,
    calculate_daily_consumption,
    calculate_optimal_tilt,
    calculate_peak_load,
    calculate_pv_power,
    calculate_tilt_losses,
    choose_system_voltage,
    estimate_tilt_losses_analytic,
    run_calculation,
)
from app.services.insolation import model_monthly_ghi
from app.services.solar_geometry import (
    DAYS_IN_MONTH,
    annual_plane_of_array,
    declination,
    diffuse_fraction,
    extraterrestrial_daily,
    find_optimal_tilt,
    monthly_plane_of_array,
)

SIMFEROPOL = REGIONS_BY_SLUG["simferopol"]

# PVGIS v5.2 для 44.95 / 34.10: горизонталь и оптимально ориентированная плоскость.
PVGIS_ANNUAL_GHI = 1429.1
PVGIS_ANNUAL_POA_OPTIMAL = 1653.5
PVGIS_OPTIMAL_SLOPE = 36.0


@pytest.fixture(scope="module")
def crimea_ghi() -> list[float]:
    return model_monthly_ghi(SIMFEROPOL.latitude, SIMFEROPOL.profile)


# --------------------------------------------------------------------------------------
# Потребление
# --------------------------------------------------------------------------------------


def test_daily_consumption_sums_devices() -> None:
    devices = [
        Device("Холодильник", power_w=150, hours_per_day=8),
        Device("Насос", power_w=1000, hours_per_day=2),
        Device("Лампа", power_w=10, hours_per_day=5, quantity=4),
    ]
    # 1.2 + 2.0 + 0.2
    assert calculate_daily_consumption(devices) == pytest.approx(3.4)


def test_peak_load_accounts_for_simultaneity_and_surge() -> None:
    devices = [
        Device("Насос", power_w=1000, hours_per_day=2, surge_factor=4.0),
        Device("Чайник", power_w=2000, hours_per_day=0.5),
        Device("Свет", power_w=200, hours_per_day=6),
    ]
    peak, surge, connected = calculate_peak_load(devices)

    assert connected == 3200
    # Три прибора → коэффициент 0.8, но не ниже самого мощного.
    assert peak == pytest.approx(2560)
    # Пусковой ток насоса: +3000 Вт поверх длительной нагрузки.
    assert surge == pytest.approx(peak + 3000)


def test_manual_entry_estimates_peak_load() -> None:
    result = build_consumption(devices=None, manual_daily_kwh=12.0)
    assert result.daily_kwh == 12.0
    assert result.peak_load_w >= 2000
    assert result.surge_load_w == pytest.approx(result.peak_load_w * 2)
    assert result.breakdown == []


# --------------------------------------------------------------------------------------
# Аккумуляторы
# --------------------------------------------------------------------------------------


def test_battery_capacity_accounts_for_dod_and_efficiency() -> None:
    result = calculate_battery_capacity(
        daily_kwh=10.0,
        autonomy_days=2,
        dod=0.5,
        round_trip_efficiency=0.85,
        inverter_efficiency=0.93,
        system_voltage=48,
    )

    assert result.usable_kwh == pytest.approx(20.0)
    # 20 / (0.5 * 0.85 * 0.93)
    assert result.nominal_kwh == pytest.approx(50.6, abs=0.1)
    assert result.capacity_ah == pytest.approx(result.nominal_kwh * 1000 / 48, abs=0.5)


def test_lithium_needs_less_nominal_capacity_than_agm() -> None:
    agm = calculate_battery_capacity(10, 2, **_chemistry("AGM"))
    lithium = calculate_battery_capacity(10, 2, **_chemistry("LiFePO4"))

    assert lithium.usable_kwh == agm.usable_kwh
    assert lithium.nominal_kwh < agm.nominal_kwh * 0.6


def _chemistry(key: str) -> dict[str, float]:
    profile = BATTERY_CHEMISTRY[key]
    return {"dod": float(profile["dod"]), "round_trip_efficiency": float(profile["round_trip"])}


def test_system_voltage_grows_with_power() -> None:
    assert choose_system_voltage(800, 900) == 12
    assert choose_system_voltage(2500, 2000) == 24
    assert choose_system_voltage(5000, 6000) == 48


# --------------------------------------------------------------------------------------
# Мощность массива
# --------------------------------------------------------------------------------------


def test_pv_power_is_inverse_to_insolation() -> None:
    low = calculate_pv_power(10.0, insolation_kwh_m2_day=2.0, performance_ratio=0.75)
    high = calculate_pv_power(10.0, insolation_kwh_m2_day=5.0, performance_ratio=0.75)

    assert low > high
    assert high == pytest.approx(10.0 / (5.0 * 0.75), abs=0.01)


# --------------------------------------------------------------------------------------
# Солнечная геометрия
# --------------------------------------------------------------------------------------


def test_declination_at_solstices_and_equinox() -> None:
    assert declination(172) == pytest.approx(23.45, abs=0.5)   # летнее солнцестояние
    assert declination(355) == pytest.approx(-23.45, abs=0.5)  # зимнее
    assert abs(declination(81)) < 1.5                          # равноденствие


def test_extraterrestrial_radiation_peaks_in_summer() -> None:
    winter = extraterrestrial_daily(SIMFEROPOL.latitude, 344)
    summer = extraterrestrial_daily(SIMFEROPOL.latitude, 162)
    assert summer > winter * 3


def test_daily_erbs_correlation_bounds() -> None:
    # Мутное небо — почти вся радиация рассеянная.
    assert diffuse_fraction(0.15, sunset_angle=70) > 0.9
    # Ясное небо — доля рассеянной мала.
    assert diffuse_fraction(0.75, sunset_angle=70) == pytest.approx(0.143)
    assert diffuse_fraction(0.75, sunset_angle=100) == pytest.approx(0.175)
    # Монотонность на рабочем участке.
    assert diffuse_fraction(0.4, 100) > diffuse_fraction(0.6, 100)


def test_model_reproduces_pvgis_annual_ghi(crimea_ghi: list[float]) -> None:
    """Профили прозрачности откалиброваны по PVGIS — годовая сумма должна совпадать."""
    annual = sum(value * DAYS_IN_MONTH[index] for index, value in enumerate(crimea_ghi))
    assert annual == pytest.approx(PVGIS_ANNUAL_GHI, rel=0.01)


def test_plane_of_array_matches_pvgis_within_tolerance(crimea_ghi: list[float]) -> None:
    """Приход на оптимальную плоскость сходится с PVGIS в пределах 8 %.

    Модель на суточной статистике систематически консервативнее почасовых
    спутниковых рядов PVGIS — недооценка допустима, переоценка нет.
    """
    optimal = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "year")
    poa = annual_plane_of_array(crimea_ghi, SIMFEROPOL.latitude, optimal, 0.0)

    assert poa == pytest.approx(PVGIS_ANNUAL_POA_OPTIMAL, rel=0.08)
    assert poa <= PVGIS_ANNUAL_POA_OPTIMAL, "модель не должна завышать приход"
    # Наклон всегда выгоднее горизонта в средних широтах.
    assert poa > annual_plane_of_array(crimea_ghi, SIMFEROPOL.latitude, 0.0, 0.0)


def test_optimal_tilt_is_close_to_pvgis(crimea_ghi: list[float]) -> None:
    optimal = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "year")
    assert optimal == pytest.approx(PVGIS_OPTIMAL_SLOPE, abs=6.0)

    # Кривая прихода около оптимума пологая: 36° почти не хуже найденного максимума.
    best = annual_plane_of_array(crimea_ghi, SIMFEROPOL.latitude, optimal, 0.0)
    at_pvgis = annual_plane_of_array(crimea_ghi, SIMFEROPOL.latitude, PVGIS_OPTIMAL_SLOPE, 0.0)
    assert at_pvgis / best > 0.99


def test_seasonal_tilts_are_ordered(crimea_ghi: list[float]) -> None:
    winter = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "winter")
    year = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "year")
    summer = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "summer")

    assert winter > year > summer
    assert winter > SIMFEROPOL.latitude
    assert summer < SIMFEROPOL.latitude


@pytest.mark.parametrize("slug", ["sochi", "krasnodar", "moscow", "spb", "novosibirsk"])
def test_optimal_tilt_reasonable_across_regions(slug: str) -> None:
    region = REGIONS_BY_SLUG[slug]
    ghi = model_monthly_ghi(region.latitude, region.profile)
    optimal = find_optimal_tilt(ghi, region.latitude, 0.0, "year")

    # Для широт 43–60° физически осмысленный годовой оптимум лежит в 20…50°.
    assert 20 <= optimal <= 50


# --------------------------------------------------------------------------------------
# Потери от ориентации
# --------------------------------------------------------------------------------------


def test_no_losses_at_optimal_orientation(crimea_ghi: list[float]) -> None:
    optimal = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "year")
    result = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, optimal, 0.0)
    assert result.loss_ratio == pytest.approx(0.0, abs=0.001)


def test_losses_grow_with_deviation(crimea_ghi: list[float]) -> None:
    south = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, 30, 0).loss_ratio
    south_east = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, 30, -45).loss_ratio
    east = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, 30, -90).loss_ratio
    north = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, 30, 180).loss_ratio

    assert south < south_east < east < north
    assert south < 0.02
    assert 0.02 < south_east < 0.10
    assert 0.10 < east < 0.25
    assert north > 0.25


def test_east_and_west_are_symmetric(crimea_ghi: list[float]) -> None:
    east = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, 30, -90).loss_ratio
    west = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, 30, 90).loss_ratio
    assert east == pytest.approx(west, abs=0.01)


def test_analytic_estimate_tracks_model(crimea_ghi: list[float]) -> None:
    """Быстрая оценка для интерфейса не должна расходиться с моделью.

    Коэффициенты подобраны по самой модели, поэтому на типовых ориентациях
    расхождение не превышает 3 пп. Ранее здесь стояла формула норматива CTE-HE5,
    которая на восточном скате ошибалась на 13 пп.
    """
    optimal = find_optimal_tilt(crimea_ghi, SIMFEROPOL.latitude, 0.0, "year")

    for tilt, azimuth in [(30, 0), (30, -45), (15, 0), (45, 45), (30, -90), (0, 0), (60, 0), (20, -60)]:
        analytic = estimate_tilt_losses_analytic(optimal, tilt, azimuth)
        model = calculate_tilt_losses(crimea_ghi, SIMFEROPOL.latitude, tilt, azimuth, optimal)
        assert abs(analytic - model.loss_ratio) < 0.03, (tilt, azimuth, analytic, model.loss_ratio)


def test_analytic_estimate_is_monotonic() -> None:
    """Отклонение от юга и от оптимального уклона может только увеличивать потери."""
    previous = -1.0
    for azimuth in (0, 30, 45, 60, 90, 135, 180):
        value = estimate_tilt_losses_analytic(32.0, 30.0, azimuth)
        assert value >= previous
        previous = value

    assert estimate_tilt_losses_analytic(32.0, 32.0, 0) == 0.0
    assert estimate_tilt_losses_analytic(32.0, 0.0, 0) > 0.05


def test_analytic_optimal_tilt_is_in_sane_range() -> None:
    assert calculate_optimal_tilt(44.95, "year") == pytest.approx(37.3, abs=0.5)
    assert calculate_optimal_tilt(44.95, "winter") > calculate_optimal_tilt(44.95, "summer")
    assert calculate_optimal_tilt(85, "winter") <= 75  # ограничение диапазона


# --------------------------------------------------------------------------------------
# Полный расчёт
# --------------------------------------------------------------------------------------


def _input(system_type: str, **overrides) -> CalculationInput:
    ghi = model_monthly_ghi(SIMFEROPOL.latitude, SIMFEROPOL.profile)
    defaults = dict(
        devices=[
            Device("Холодильник", 150, 8, surge_factor=3.0),
            Device("Насос", 1000, 2, surge_factor=4.0),
            Device("Освещение", 200, 6),
            Device("Стиральная машина", 2000, 1, surge_factor=2.0),
        ],
        manual_daily_kwh=None,
        autonomy_days=2,
        system_type=system_type,
        battery_chemistry="AGM",
        latitude=SIMFEROPOL.latitude,
        longitude=SIMFEROPOL.longitude,
        azimuth=0.0,
        tilt=30.0,
        monthly_ghi=ghi,
        location_name=SIMFEROPOL.name,
        prices=PriceHints(),
    )
    defaults.update(overrides)
    return CalculationInput(**defaults)  # type: ignore[arg-type]


def test_full_calculation_is_internally_consistent() -> None:
    result = run_calculation(_input("hybrid"))

    array = result["array"]
    generation = result["generation"]
    battery = result["battery"]

    # Мощность массива = число панелей × мощность модуля.
    assert array["power_kw"] == pytest.approx(
        array["panel_count"] * array["panel_power_w"] / 1000, abs=0.001
    )
    # Панелей хватает, чтобы покрыть расчётную потребность.
    assert array["power_kw"] >= array["required_power_kw"]
    # Годовая выработка = сумма помесячной.
    assert generation["annual_kwh"] == pytest.approx(sum(generation["monthly_kwh"]), abs=0.5)
    # Номинальная ёмкость всегда больше полезной.
    assert battery["nominal_kwh"] > battery["usable_kwh"]
    # Смета сходится.
    budget = result["budget"]
    assert budget["total"] == pytest.approx(budget["equipment_total"] + budget["installation"], abs=1)


def test_off_grid_needs_bigger_array_than_hybrid() -> None:
    """Автономная система считается по худшему месяцу, поэтому массив заметно больше."""
    off_grid = run_calculation(_input("off_grid"))
    hybrid = run_calculation(_input("hybrid"))

    assert off_grid["system"]["sizing_strategy"] == "worst_month"
    assert off_grid["system"]["design_month"] is not None
    assert hybrid["system"]["sizing_strategy"] == "annual_average"
    assert hybrid["system"]["design_month"] is None

    assert off_grid["array"]["power_kw"] > hybrid["array"]["power_kw"] * 1.5
    # Зимой автономная станция закрывает потребление полностью.
    assert off_grid["generation"]["worst_month_coverage_percent"] >= 95


def test_on_grid_has_no_battery() -> None:
    result = run_calculation(_input("on_grid"))
    assert result["battery"]["required"] is False
    assert result["battery"]["nominal_kwh"] == 0
    assert result["budget"]["batteries"] == 0


def test_panel_count_override_from_roof_editor() -> None:
    """Раскладка на крыше задаёт фактическое число панелей."""
    result = run_calculation(_input("hybrid", panel_count_override=3))
    assert result["array"]["panel_count"] == 3
    assert result["array"]["power_kw"] == pytest.approx(3 * 550 / 1000)


def test_flat_monthly_profile_matches_manual_daily() -> None:
    """Профиль без сезонности эквивалентен вводу среднего суточного расхода."""
    flat = [6.0 * days for days in DAYS_IN_MONTH]

    by_profile = run_calculation(
        _input("off_grid", devices=None, manual_daily_kwh=None, monthly_consumption_kwh=flat)
    )
    by_daily = run_calculation(_input("off_grid", devices=None, manual_daily_kwh=6.0))

    assert by_profile["array"]["panel_count"] == by_daily["array"]["panel_count"]
    assert by_profile["battery"]["nominal_kwh"] == pytest.approx(
        by_daily["battery"]["nominal_kwh"], rel=0.01
    )
    assert by_profile["system"]["design_month"] == by_daily["system"]["design_month"]


def test_winter_heavy_profile_grows_array_and_battery() -> None:
    """Зимний пик расхода совпадает с провалом солнца — станция вынужденно крупнее.

    Годовой расход одинаков, меняется только его распределение по месяцам.
    """
    annual = 6.0 * 365
    flat = [annual * days / 365 for days in DAYS_IN_MONTH]
    shape = [1.9, 1.7, 1.3, 0.8, 0.6, 0.5, 0.5, 0.5, 0.6, 0.9, 1.4, 1.8]
    scale = annual / sum(shape[index] * DAYS_IN_MONTH[index] for index in range(12))
    winter = [shape[index] * DAYS_IN_MONTH[index] * scale for index in range(12)]

    assert sum(winter) == pytest.approx(sum(flat), rel=1e-6)

    even = run_calculation(
        _input("off_grid", devices=None, manual_daily_kwh=None, monthly_consumption_kwh=flat)
    )
    seasonal = run_calculation(
        _input("off_grid", devices=None, manual_daily_kwh=None, monthly_consumption_kwh=winter)
    )

    assert seasonal["array"]["power_kw"] > even["array"]["power_kw"]
    # Резерв считается по тяжёлому месяцу, а не по среднему за год.
    assert seasonal["battery"]["nominal_kwh"] > even["battery"]["nominal_kwh"]
    assert seasonal["consumption"]["peak_daily_kwh"] > seasonal["consumption"]["daily_kwh"]
    assert seasonal["consumption"]["annual_kwh"] == pytest.approx(annual, rel=0.01)


def test_summer_heavy_profile_moves_worst_month_out_of_winter() -> None:
    """Дом с кондиционерами: пик расхода летом перевешивает зимний провал солнца.

    Отношение выработки к расходу не зависит от размера массива, поэтому худший
    месяц определяется формой профиля, а не мощностью станции.
    """
    summer = [80, 80, 90, 120, 500, 900, 1100, 1050, 500, 150, 90, 80]
    result = run_calculation(
        _input("hybrid", devices=None, manual_daily_kwh=None, monthly_consumption_kwh=summer)
    )
    assert result["generation"]["worst_month"] in (6, 7, 8)
    assert result["generation"]["monthly_consumption_kwh"][6] == pytest.approx(1100, abs=0.6)


def test_warnings_flag_orientation_problems() -> None:
    result = run_calculation(_input("hybrid", azimuth=180.0))
    levels = {warning["level"] for warning in result["warnings"]}
    assert "danger" in levels
    assert result["tilt"]["loss_percent"] > 15


def test_monthly_poa_never_below_winter_zero(crimea_ghi: list[float]) -> None:
    poa = monthly_plane_of_array(crimea_ghi, SIMFEROPOL.latitude, 35.0, 0.0)
    assert len(poa) == 12
    assert all(value > 0 for value in poa)
    assert not any(math.isnan(value) for value in poa)


def test_clearness_profiles_are_physical() -> None:
    """Индекс ясности лежит в физически допустимом диапазоне для всех зон."""
    from app.data.regions import CLEARNESS_PROFILES

    for key, profile in CLEARNESS_PROFILES.items():
        assert len(profile) == 12, key
        assert all(0.1 < value < 0.8 for value in profile), key
        assert clearness_profile(key) == profile


# --------------------------------------------------------------------------------------
# Резерв на время отключения сети и система без панелей
# --------------------------------------------------------------------------------------

AGM_100 = BatteryModule("AGM 100", "AGM", 100, 12, 0.5, price=17_000, id=1)
AGM_200 = BatteryModule("AGM 200", "AGM", 200, 12, 0.5, price=43_000, id=2)


def test_bank_plan_takes_cheapest_sufficient_bank_within_limit() -> None:
    # 48 В: четыре АКБ по 100 А·ч отдают ~1,9 кВт·ч — для 3 кВт·ч нужны 200 А·ч.
    plan = plan_battery_bank(3.0, 48, [AGM_100, AGM_200], max_modules=4)
    assert plan is not None
    assert plan.module is AGM_200
    assert (plan.series, plan.strings, plan.count) == (4, 1, 4)
    assert plan.capped is False
    assert plan.usable_kwh >= 3.0

    # Малую потребность закрывают дешёвые модули.
    small = plan_battery_bank(1.5, 48, [AGM_100, AGM_200], max_modules=4)
    assert small is not None and small.module is AGM_100 and small.count == 4


def test_bank_plan_is_capped_and_says_so() -> None:
    plan = plan_battery_bank(20.0, 24, [AGM_100, AGM_200], max_modules=4)
    assert plan is not None
    assert plan.count == 4  # 2 последовательно × 2 параллельно
    assert plan.capped is True
    assert plan.module is AGM_200  # самый ёмкий из допустимых
    assert plan.usable_kwh < 20.0

    unlimited = plan_battery_bank(20.0, 24, [AGM_100, AGM_200])
    assert unlimited is not None and unlimited.capped is False and unlimited.usable_kwh >= 20.0


def test_hybrid_battery_covers_essential_load_for_backup_hours() -> None:
    """Гибридная система держит важные приборы часы, а не весь дом сутками."""
    result = run_calculation(
        _input("hybrid", backup_hours=6, essential_load_w=500, battery_modules=[AGM_100, AGM_200])
    )
    battery = result["battery"]
    assert battery["sizing"] == "hours"
    assert battery["required_usable_kwh"] == pytest.approx(3.0)
    assert 1 <= battery["module_count"] <= MAX_BACKUP_BATTERY_MODULES
    assert battery["usable_kwh"] >= 3.0
    assert battery["backup_hours_actual"] >= 6

    # По суткам расхода блок был бы в разы больше.
    off_grid = run_calculation(_input("off_grid", battery_modules=[AGM_100, AGM_200]))
    assert off_grid["battery"]["sizing"] == "days"
    assert off_grid["battery"]["nominal_kwh"] > battery["nominal_kwh"] * 2


def test_hybrid_bank_never_exceeds_four_batteries_and_reports_hours() -> None:
    result = run_calculation(
        _input("hybrid", backup_hours=24, essential_load_w=2000, battery_modules=[AGM_100, AGM_200])
    )
    battery = result["battery"]
    assert battery["module_count"] == MAX_BACKUP_BATTERY_MODULES
    assert battery["capped"] is True
    assert battery["backup_hours_actual"] < 24
    assert any("хватит на" in warning["text"] for warning in result["warnings"])


def test_backup_power_has_no_panels_and_no_savings() -> None:
    result = run_calculation(
        _input("backup", backup_hours=6, essential_load_w=400, battery_modules=[AGM_100, AGM_200])
    )
    assert result["array"]["panel_count"] == 0
    assert result["array"]["power_kw"] == 0
    assert result["generation"]["annual_kwh"] == 0
    assert result["economics"]["annual_savings_rub"] == 0
    assert result["economics"]["payback_years"] is None
    assert result["budget"]["panels"] == 0
    assert result["battery"]["required"] is True
    assert result["battery"]["module_count"] <= MAX_BACKUP_BATTERY_MODULES
    # Инвертор-ИБП по важным приборам, а не по пиковой нагрузке всего дома.
    assert 1.0 <= result["inverter"]["power_kw"] < 2.0
    texts = " ".join(warning["text"] for warning in result["warnings"])
    assert "Резервное питание" in texts
    assert "выработка покрывает" not in texts


def test_off_grid_warns_when_batteries_dominate_the_budget() -> None:
    result = run_calculation(_input("off_grid", autonomy_days=2))
    assert result["battery"]["sizing"] == "days"
    assert any("стоимости станции" in warning["text"] for warning in result["warnings"])


def test_chosen_inverter_sets_bus_voltage_and_warns_when_too_weak() -> None:
    weak = InverterChoice("Инвертор 1 кВт", power_w=1000, peak_power_w=2000, battery_voltage=12)
    result = run_calculation(_input("hybrid", inverter=weak, battery_modules=[AGM_100, AGM_200]))
    assert result["inverter"]["power_kw"] == 1.0
    assert result["inverter"]["name"] == "Инвертор 1 кВт"
    assert result["inverter"]["required_power_kw"] > 1.0
    assert result["battery"]["system_voltage"] == 12
    assert any("не потянет" in warning["text"] for warning in result["warnings"])


def test_bank_plan_respects_chosen_count() -> None:
    plan = plan_battery_bank(3.0, 12, [AGM_100, AGM_200], max_modules=4, count=2)
    assert plan is not None and plan.count == 2
    # На шине 48 В две батареи по 12 В не соединить — минимум одна цепочка из четырёх.
    plan48 = plan_battery_bank(1.0, 48, [AGM_100], max_modules=4, count=2)
    assert plan48 is not None and plan48.count == 4
