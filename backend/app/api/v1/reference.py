"""Справочные данные для интерфейса: регионы, приборы, типы систем."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.deps import DbSession
from app.data.appliances import APPLIANCE_CATEGORIES, APPLIANCE_PRESETS
from app.data.regions import REGIONS
from app.schemas.calculator import AppliancePresetOut, RegionOut
from app.services.calculations import AZIMUTH_PRESETS, BATTERY_CHEMISTRY, SYSTEM_PROFILES
from app.services.insolation import get_insolation

router = APIRouter(prefix="/reference", tags=["Справочники"])


@router.get("/regions", response_model=list[RegionOut], summary="Населённые пункты")
def list_regions(search: str | None = Query(default=None)) -> list[RegionOut]:
    regions = REGIONS
    if search:
        needle = search.strip().lower()
        regions = tuple(
            region
            for region in REGIONS
            if needle in region.name.lower() or needle in region.area.lower()
        )
    return [
        RegionOut(
            slug=region.slug,
            name=region.name,
            area=region.area,
            latitude=region.latitude,
            longitude=region.longitude,
        )
        for region in regions
    ]


@router.get("/appliances", response_model=list[AppliancePresetOut], summary="Типовые приборы")
def list_appliances(category: str | None = Query(default=None)) -> list[AppliancePresetOut]:
    presets = APPLIANCE_PRESETS
    if category:
        presets = [item for item in presets if item["category"] == category]
    return [AppliancePresetOut(**item) for item in presets]  # type: ignore[arg-type]


@router.get("/appliance-categories", response_model=list[str], summary="Категории приборов")
def list_appliance_categories() -> list[str]:
    return APPLIANCE_CATEGORIES


@router.get("/system-types", summary="Типы систем и их параметры")
def list_system_types() -> list[dict[str, object]]:
    return [
        {
            "key": profile.key,
            "label": profile.label,
            "performance_ratio": profile.performance_ratio,
            "needs_battery": profile.needs_battery,
            "sizing_strategy": profile.sizing_strategy,
        }
        for profile in SYSTEM_PROFILES.values()
    ]


@router.get("/battery-types", summary="Химия аккумуляторов")
def list_battery_types() -> list[dict[str, object]]:
    return [
        {
            "key": key,
            "label": value["label"],
            "dod": value["dod"],
            "round_trip": value["round_trip"],
        }
        for key, value in BATTERY_CHEMISTRY.items()
    ]


@router.get("/azimuth-presets", summary="Пресеты ориентации ската")
def list_azimuth_presets() -> dict[str, float]:
    return AZIMUTH_PRESETS


@router.get("/insolation", summary="Инсоляция для точки")
def insolation(
    db: DbSession,
    latitude: float = Query(ge=-85, le=85),
    longitude: float = Query(ge=-180, le=180),
    use_remote: bool | None = Query(default=None),
) -> dict[str, object]:
    profile = get_insolation(db, latitude, longitude, use_remote)
    return {
        "latitude": profile.latitude,
        "longitude": profile.longitude,
        "monthly_ghi": [round(value, 3) for value in profile.monthly_ghi],
        "annual_ghi": profile.annual_ghi,
        "average_daily": profile.average_daily,
        "source": profile.source,
        "region": profile.region.name if profile.region else None,
    }
