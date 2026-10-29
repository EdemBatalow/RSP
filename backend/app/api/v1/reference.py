"""Справочные данные для интерфейса: регионы, приборы, типы систем."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.calculation_dependencies import InsolationServiceDependency
from app.schemas.calculator import AppliancePresetOut, RegionOut
from app.services import reference as service

router = APIRouter(prefix="/reference", tags=["Справочники"])


@router.get("/regions", response_model=list[RegionOut], summary="Населённые пункты")
def list_regions(search: str | None = Query(default=None)) -> list[RegionOut]:
    return [RegionOut.model_validate(item) for item in service.regions(search)]


@router.get("/appliances", response_model=list[AppliancePresetOut], summary="Типовые приборы")
def list_appliances(category: str | None = Query(default=None)) -> list[AppliancePresetOut]:
    return [AppliancePresetOut.model_validate(item) for item in service.appliances(category)]


@router.get("/appliance-categories", response_model=list[str], summary="Категории приборов")
def list_appliance_categories() -> list[str]:
    return service.appliance_categories()


@router.get("/system-types", summary="Типы систем и их параметры")
def list_system_types() -> list[dict[str, object]]:
    return service.system_types()


@router.get("/battery-types", summary="Химия аккумуляторов")
def list_battery_types() -> list[dict[str, object]]:
    return service.battery_types()


@router.get("/azimuth-presets", summary="Пресеты ориентации ската")
def list_azimuth_presets() -> dict[str, float]:
    return service.azimuth_presets()


@router.get("/insolation", summary="Инсоляция для точки")
def insolation(
    source: InsolationServiceDependency,
    latitude: float = Query(ge=-85, le=85),
    longitude: float = Query(ge=-180, le=180),
    use_remote: bool | None = Query(default=None),
) -> dict[str, object]:
    return service.insolation(source, latitude, longitude, use_remote)
