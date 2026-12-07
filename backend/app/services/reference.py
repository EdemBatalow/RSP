"""Сценарии чтения справочников, независимые от HTTP."""

from app.data.appliances import APPLIANCE_CATEGORIES, APPLIANCE_PRESETS
from app.data.regions import REGIONS
from app.services.calculations import AZIMUTH_PRESETS, BATTERY_CHEMISTRY, SYSTEM_PROFILES
from app.services.insolation import InsolationService


def regions(search: str | None = None) -> list[dict[str, object]]:
    needle = search.strip().lower() if search else ""
    return [
        {"slug": region.slug, "name": region.name, "area": region.area,
         "latitude": region.latitude, "longitude": region.longitude}
        for region in REGIONS
        if not needle or needle in region.name.lower() or needle in region.area.lower()
    ]


def appliances(category: str | None = None) -> list[dict[str, object]]:
    return [dict(item) for item in APPLIANCE_PRESETS if not category or item["category"] == category]


def appliance_categories() -> list[str]:
    return list(APPLIANCE_CATEGORIES)


def system_types() -> list[dict[str, object]]:
    return [
        {"key": profile.key, "label": profile.label,
         "performance_ratio": profile.performance_ratio, "needs_battery": profile.needs_battery,
         "sizing_strategy": profile.sizing_strategy, "has_array": profile.has_array,
         "battery_sizing": profile.battery_sizing}
        for profile in SYSTEM_PROFILES.values()
    ]


def battery_types() -> list[dict[str, object]]:
    return [
        {"key": key, "label": value["label"], "dod": value["dod"], "round_trip": value["round_trip"]}
        for key, value in BATTERY_CHEMISTRY.items()
    ]


def azimuth_presets() -> dict[str, float]:
    return dict(AZIMUTH_PRESETS)


def insolation(
    service: InsolationService, latitude: float, longitude: float, use_remote: bool | None,
) -> dict[str, object]:
    profile = service.get(latitude, longitude, use_remote)
    return {
        "latitude": profile.latitude, "longitude": profile.longitude,
        "monthly_ghi": [round(value, 3) for value in profile.monthly_ghi],
        "annual_ghi": profile.annual_ghi, "average_daily": profile.average_daily,
        "source": profile.source, "region": profile.region.name if profile.region else None,
    }
