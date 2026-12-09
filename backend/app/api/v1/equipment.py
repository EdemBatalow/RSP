"""HTTP-адаптер каталога оборудования и подбора комплекта."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.calculation_dependencies import CalculationServiceDependency
from app.api.catalog_dependencies import CatalogServiceDependency
from app.api.openapi import NOT_FOUND
from app.schemas.equipment import (
    BatteryOut, ConfigurationOut, ConfigurationsRequest,
    EquipmentSelectRequest, EquipmentSelectResponse, InverterOut, SolarPanelOut,
)

router = APIRouter(prefix="/equipment", tags=["Оборудование"])


@router.get("/panels", response_model=list[SolarPanelOut], summary="Список панелей")
def list_panels(
    service: CatalogServiceDependency,
    include_inactive: bool = Query(default=False),
    min_power_w: int | None = Query(default=None, ge=0),
):
    return service.list_panels(include_inactive=include_inactive, min_power_w=min_power_w)


@router.get("/inverters", response_model=list[InverterOut], summary="Список инверторов")
def list_inverters(
    service: CatalogServiceDependency,
    include_inactive: bool = Query(default=False),
    type: str | None = Query(default=None, description="hybrid / off_grid / on_grid"),
    battery_voltage: int | None = Query(default=None),
):
    return service.list_inverters(
        include_inactive=include_inactive, type=type, battery_voltage=battery_voltage
    )


@router.get("/batteries", response_model=list[BatteryOut], summary="Список аккумуляторов")
def list_batteries(
    service: CatalogServiceDependency,
    include_inactive: bool = Query(default=False),
    type: str | None = Query(default=None, description="AGM / GEL / LiFePO4"),
):
    return service.list_batteries(include_inactive=include_inactive, type=type)


@router.post("/select", response_model=EquipmentSelectResponse, summary="Подбор оборудования под расчёт")
def select_kit(payload: EquipmentSelectRequest, service: CatalogServiceDependency) -> EquipmentSelectResponse:
    return EquipmentSelectResponse.model_validate(service.select(payload.model_dump()))


@router.post(
    "/configurations", response_model=list[ConfigurationOut],
    summary="Готовые варианты комплектации под один и тот же дом", responses=NOT_FOUND,
)
def configurations(
    payload: ConfigurationsRequest,
    service: CatalogServiceDependency,
    calculation_service: CalculationServiceDependency,
) -> list[ConfigurationOut]:
    result = service.configurations(
        calculation_service.build_input(payload.calculation),
        roof_capacity_panels=payload.roof_capacity_panels,
        panel_id=payload.panel_id,
        # Модели, выбранные в расчёте, действуют и на подбор комплекта.
        inverter_id=payload.inverter_id or payload.calculation.inverter_id,
        battery_id=payload.battery_id or payload.calculation.battery_id,
    )
    return [ConfigurationOut.model_validate(item) for item in result]
