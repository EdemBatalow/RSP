"""Справочник оборудования и подбор комплекта."""

from __future__ import annotations

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DbSession
from app.models.equipment import Battery, Inverter, SolarPanel
from app.schemas.calculator import CalculationRequest
from app.schemas.equipment import (
    BatteryOut,
    ConfigurationOut,
    EquipmentSelectRequest,
    EquipmentSelectResponse,
    InverterOut,
    SolarPanelOut,
)
from app.services.calculation_context import build_calculation_input
from app.services.configurations import build_configurations
from app.services.equipment_selector import select_equipment

router = APIRouter(prefix="/equipment", tags=["Оборудование"])


@router.get("/panels", response_model=list[SolarPanelOut], summary="Список панелей")
def list_panels(
    db: DbSession,
    include_inactive: bool = Query(default=False),
    min_power_w: int | None = Query(default=None, ge=0),
) -> list[SolarPanel]:
    query = select(SolarPanel)
    if not include_inactive:
        query = query.where(SolarPanel.is_active.is_(True))
    if min_power_w is not None:
        query = query.where(SolarPanel.power_w >= min_power_w)
    return list(db.scalars(query.order_by(SolarPanel.power_w.desc(), SolarPanel.price)).all())


@router.get("/inverters", response_model=list[InverterOut], summary="Список инверторов")
def list_inverters(
    db: DbSession,
    include_inactive: bool = Query(default=False),
    type: str | None = Query(default=None, description="hybrid / off_grid / on_grid"),
    battery_voltage: int | None = Query(default=None),
) -> list[Inverter]:
    query = select(Inverter)
    if not include_inactive:
        query = query.where(Inverter.is_active.is_(True))
    if type:
        query = query.where(Inverter.type == type)
    if battery_voltage:
        query = query.where(Inverter.battery_voltage == battery_voltage)
    return list(db.scalars(query.order_by(Inverter.power_w, Inverter.price)).all())


@router.get("/batteries", response_model=list[BatteryOut], summary="Список аккумуляторов")
def list_batteries(
    db: DbSession,
    include_inactive: bool = Query(default=False),
    type: str | None = Query(default=None, description="AGM / GEL / LiFePO4"),
) -> list[Battery]:
    query = select(Battery)
    if not include_inactive:
        query = query.where(Battery.is_active.is_(True))
    if type:
        query = query.where(Battery.type == type)
    return list(db.scalars(query.order_by(Battery.capacity_ah.desc(), Battery.price)).all())


@router.post(
    "/select",
    response_model=EquipmentSelectResponse,
    summary="Подбор оборудования под расчёт",
)
def select_kit(payload: EquipmentSelectRequest, db: DbSession) -> EquipmentSelectResponse:
    result = select_equipment(
        db,
        pv_power_w=payload.pv_power_kw * 1000.0,
        battery_usable_kwh=payload.battery_usable_kwh,
        inverter_power_w=payload.inverter_power_kw * 1000.0,
        surge_power_w=payload.surge_power_kw * 1000.0,
        system_type=payload.system_type,
        system_voltage=payload.system_voltage,
        chemistry=payload.chemistry,
        panel_id=payload.panel_id,
        inverter_id=payload.inverter_id,
        battery_id=payload.battery_id,
    )
    return EquipmentSelectResponse.model_validate(result)


class ConfigurationsRequest(BaseModel):
    """Те же исходные данные, что и у расчёта, плюс то, что известно о крыше."""

    calculation: CalculationRequest
    roof_capacity_panels: int | None = Field(
        default=None,
        ge=1,
        le=2000,
        description="Сколько посадочных мест на скате нашёл редактор раскладки",
    )
    panel_id: int | None = None
    inverter_id: int | None = None
    battery_id: int | None = None


@router.post(
    "/configurations",
    response_model=list[ConfigurationOut],
    summary="Готовые варианты комплектации под один и тот же дом",
)
def configurations(payload: ConfigurationsRequest, db: DbSession) -> list[ConfigurationOut]:
    base_input = build_calculation_input(db, payload.calculation)
    result = build_configurations(
        db,
        base_input,
        roof_capacity_panels=payload.roof_capacity_panels,
        panel_id=payload.panel_id,
        inverter_id=payload.inverter_id,
        battery_id=payload.battery_id,
    )
    return [ConfigurationOut.model_validate(item) for item in result]
