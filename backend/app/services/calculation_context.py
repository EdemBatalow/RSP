"""Сборка входных данных расчёта из HTTP-запроса.

Между схемой запроса и расчётным ядром лежит слой, который ядру знать не положено:
где взять координаты по слагу региона, откуда приходит инсоляция, какая панель и
какой модуль аккумулятора считаются эталонными, какие цены в справочнике.

Раньше эта сборка жила прямо в эндпоинте расчёта. Теперь тем же входом
пользуется подбор конфигураций — иначе варианты комплектов считались бы по
слегка другим данным, чем сама станция.
"""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.data.regions import REGIONS_BY_SLUG
from app.models.equipment import SolarPanel
from app.schemas.calculator import CalculationRequest
from app.services.calculations import (
    REFERENCE_PANEL_AREA_M2,
    REFERENCE_PANEL_W,
    BatteryModule,
    CalculationInput,
    Device,
)
from app.services.equipment_selector import (
    get_price_hints,
    get_reference_battery,
    get_reference_panel,
)
from app.services.insolation import get_insolation


def resolve_point(
    region_slug: str | None, latitude: float | None, longitude: float | None
) -> tuple[float, float, str | None]:
    """Координаты объекта: либо из справочника регионов, либо переданные явно."""
    if region_slug:
        region = REGIONS_BY_SLUG.get(region_slug)
        if region is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Регион «{region_slug}» не найден",
            )
        return region.latitude, region.longitude, region.name

    if latitude is None or longitude is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Укажите регион или координаты объекта",
        )
    return latitude, longitude, None


def build_calculation_input(db: Session, payload: CalculationRequest) -> CalculationInput:
    latitude, longitude, name = resolve_point(
        payload.region_slug, payload.latitude, payload.longitude
    )

    insolation = get_insolation(db, latitude, longitude, payload.use_remote_insolation)
    location_name = name or (insolation.region.name if insolation.region else None)

    panel = None
    if payload.panel_id is not None:
        panel = db.get(SolarPanel, payload.panel_id)
        if panel is None or not panel.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Модель панели не найдена"
            )
    else:
        panel = get_reference_panel(db)

    # Модуль АКБ выбранного типа — чтобы показать количество батарей уже на шаге
    # результата. Если такого типа в справочнике нет, остаётся None и расчёт
    # предупредит пользователя о замене на шаге подбора.
    reference_battery = get_reference_battery(db, payload.battery_chemistry)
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
        battery_chemistry=payload.battery_chemistry,
        latitude=latitude,
        longitude=longitude,
        azimuth=payload.roof.azimuth,
        tilt=payload.roof.tilt,
        monthly_ghi=insolation.monthly_ghi,
        location_name=location_name,
        insolation_source=insolation.source,
        panel_power_w=panel.power_w if panel else REFERENCE_PANEL_W,
        panel_area_m2=panel.area_m2 if panel else REFERENCE_PANEL_AREA_M2,
        prices=get_price_hints(db),
        panel_count_override=payload.panel_count_override,
        battery_module=battery_module,
        tariff_rub_kwh=payload.tariff_rub_kwh,
        monthly_consumption_kwh=payload.monthly_consumption_kwh,
    )
