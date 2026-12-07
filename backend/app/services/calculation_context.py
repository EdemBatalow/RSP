"""Сборка входных данных расчёта из HTTP-запроса.

Между схемой запроса и расчётным ядром лежит слой, который ядру знать не положено:
где взять координаты по слагу региона, откуда приходит инсоляция, какая панель и
какой модуль аккумулятора считаются эталонными, какие цены в справочнике.

Раньше эта сборка жила прямо в эндпоинте расчёта. Теперь тем же входом
пользуется подбор конфигураций — иначе варианты комплектов считались бы по
слегка другим данным, чем сама станция.
"""

from __future__ import annotations

from typing import Protocol, cast

from app.core.errors import InputValidationError, NotFoundError
from app.data.regions import REGIONS_BY_SLUG
from app.services.calculations import (
    REFERENCE_PANEL_AREA_M2,
    REFERENCE_PANEL_W,
    BatteryModule,
    CalculationInput,
    Device,
    InverterChoice,
    calculate_tilt_losses,
    run_calculation,
)
from app.services.equipment_ports import (
    BatteryRecord,
    EquipmentRepository,
    InverterRecord,
    PanelRecord,
)
from app.services.equipment_selector import (
    as_module,
    get_battery_modules,
    get_price_hints,
    get_reference_battery,
    get_reference_panel,
)
from app.services.insolation import InsolationService
from app.services.solar_geometry import find_optimal_tilt, monthly_plane_of_array


class RoofParameters(Protocol):
    azimuth: float
    tilt: float | None


class DeviceParameters(Protocol):
    name: str
    power_w: float
    hours_per_day: float
    quantity: int
    surge_factor: float


class CalculationParameters(Protocol):
    region_slug: str | None
    latitude: float | None
    longitude: float | None
    use_remote_insolation: bool | None
    panel_id: int | None
    battery_chemistry: str
    devices: list[DeviceParameters] | None
    manual_daily_kwh: float | None
    autonomy_days: float
    system_type: str
    roof: RoofParameters
    panel_count_override: int | None
    inverter_id: int | None
    battery_id: int | None
    battery_count: int | None
    tariff_rub_kwh: float
    monthly_consumption_kwh: list[float] | None
    backup_hours: float
    essential_load_w: float


class TiltParameters(Protocol):
    region_slug: str | None
    latitude: float | None
    longitude: float | None
    use_remote_insolation: bool | None
    tilt: float | None
    azimuth: float


def resolve_point(
    region_slug: str | None, latitude: float | None, longitude: float | None
) -> tuple[float, float, str | None]:
    """Координаты объекта: либо из справочника регионов, либо переданные явно."""
    if region_slug:
        region = REGIONS_BY_SLUG.get(region_slug)
        if region is None:
            raise NotFoundError(f"Регион «{region_slug}» не найден")
        return region.latitude, region.longitude, region.name

    if latitude is None or longitude is None:
        raise InputValidationError("Укажите регион или координаты объекта")
    return latitude, longitude, None


def build_calculation_input(
    equipment: EquipmentRepository, payload: CalculationParameters, source: InsolationService,
) -> CalculationInput:
    latitude, longitude, name = resolve_point(
        payload.region_slug, payload.latitude, payload.longitude
    )

    insolation = source.get(latitude, longitude, payload.use_remote_insolation)
    location_name = name or (insolation.region.name if insolation.region else None)

    panel = None
    if payload.panel_id is not None:
        panel = cast(PanelRecord | None, equipment.get_item("panels", payload.panel_id))
        if panel is None or not panel.is_active:
            raise NotFoundError("Модель панели не найдена")
    else:
        panel = get_reference_panel(equipment)

    # Аккумуляторы: выбранная модель или модули выбранного типа из каталога.
    # Если такого типа в каталоге нет, блок собирается из того, что есть, —
    # интерфейс и так предлагает только имеющиеся типы.
    chemistry = payload.battery_chemistry
    if payload.battery_id is not None:
        chosen_battery = cast(BatteryRecord | None, equipment.get_item("batteries", payload.battery_id))
        if chosen_battery is None or not chosen_battery.is_active:
            raise NotFoundError("Модель аккумулятора не найдена")
        chemistry = chosen_battery.type
        battery_modules = [as_module(chosen_battery)]
        reference_battery = chosen_battery
    else:
        battery_modules = get_battery_modules(equipment, chemistry)
        if not battery_modules:
            available = get_reference_battery(equipment, None)
            if available is not None:
                chemistry = available.type
                battery_modules = get_battery_modules(equipment, chemistry)
        reference_battery = get_reference_battery(equipment, chemistry)

    inverter_choice: InverterChoice | None = None
    if payload.inverter_id is not None:
        chosen_inverter = cast(InverterRecord | None, equipment.get_item("inverters", payload.inverter_id))
        if chosen_inverter is None or not chosen_inverter.is_active:
            raise NotFoundError("Модель инвертора не найдена")
        inverter_choice = InverterChoice(
            name=chosen_inverter.name,
            power_w=float(chosen_inverter.power_w),
            peak_power_w=float(chosen_inverter.peak_power_w) if chosen_inverter.peak_power_w else None,
            battery_voltage=chosen_inverter.battery_voltage,
        )

    battery_module = (
        BatteryModule(
            name=reference_battery.name,
            chemistry=reference_battery.type,
            capacity_ah=reference_battery.capacity_ah,
            voltage=reference_battery.voltage,
            dod=float(reference_battery.dod),
        )
        if reference_battery
        else None
    )

    devices = (
        [
            Device(
                name=item.name,
                power_w=item.power_w,
                hours_per_day=item.hours_per_day,
                quantity=item.quantity,
                surge_factor=item.surge_factor,
            )
            for item in payload.devices
        ]
        if payload.devices
        else None
    )

    return CalculationInput(
        devices=devices,
        manual_daily_kwh=payload.manual_daily_kwh,
        autonomy_days=payload.autonomy_days,
        system_type=payload.system_type,
        battery_chemistry=chemistry,
        latitude=latitude,
        longitude=longitude,
        azimuth=payload.roof.azimuth,
        tilt=payload.roof.tilt,
        monthly_ghi=insolation.monthly_ghi,
        location_name=location_name,
        insolation_source=insolation.source,
        panel_power_w=panel.power_w if panel else REFERENCE_PANEL_W,
        panel_area_m2=panel.area_m2 if panel else REFERENCE_PANEL_AREA_M2,
        prices=get_price_hints(equipment),
        panel_count_override=payload.panel_count_override,
        battery_module=battery_module,
        tariff_rub_kwh=payload.tariff_rub_kwh,
        monthly_consumption_kwh=payload.monthly_consumption_kwh,
        backup_hours=payload.backup_hours,
        essential_load_w=payload.essential_load_w,
        # Из этих модулей собирается блок резерва на часы отключения.
        battery_modules=battery_modules,
        battery_count=payload.battery_count,
        inverter=inverter_choice,
    )


class CalculationService:
    """Сценарии расчёта, доступные HTTP, CLI и тестам через одинаковые порты."""

    def __init__(self, equipment: EquipmentRepository, insolation: InsolationService) -> None:
        self.equipment = equipment
        self.insolation = insolation

    def build_input(self, payload: CalculationParameters) -> CalculationInput:
        return build_calculation_input(self.equipment, payload, self.insolation)

    def calculate(self, payload: CalculationParameters):
        return run_calculation(self.build_input(payload))

    def tilt(self, payload: TiltParameters) -> dict[str, object]:
        latitude, longitude, name = resolve_point(
            payload.region_slug, payload.latitude, payload.longitude,
        )
        profile = self.insolation.get(latitude, longitude, payload.use_remote_insolation)
        optimal = find_optimal_tilt(profile.monthly_ghi, latitude, 0.0, "year")
        used_tilt = payload.tilt if payload.tilt is not None else optimal
        tilt = calculate_tilt_losses(
            profile.monthly_ghi, latitude, used_tilt, payload.azimuth, optimal,
        )
        monthly_poa = [round(value, 3) for value in monthly_plane_of_array(
            profile.monthly_ghi, latitude, used_tilt, payload.azimuth,
        )]
        return {
            "latitude": round(latitude, 4), "longitude": round(longitude, 4),
            "location_name": name or (profile.region.name if profile.region else None),
            "insolation_source": profile.source,
            "optimal_year": tilt.optimal_year, "optimal_winter": tilt.optimal_winter,
            "optimal_summer": tilt.optimal_summer, "used_tilt": tilt.used_tilt,
            "azimuth": tilt.azimuth, "loss_percent": round(tilt.loss_ratio * 100, 1),
            "poa_annual_kwh_m2": tilt.poa_annual_kwh_m2,
            "poa_optimal_kwh_m2": tilt.poa_optimal_kwh_m2, "monthly_poa": monthly_poa,
            "monthly_ghi": [round(value, 3) for value in profile.monthly_ghi],
            "annual_ghi": profile.annual_ghi,
        }
