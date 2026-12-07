"""Сценарии каталога и подбора оборудования, независимые от HTTP и ORM."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from typing import Any, cast

from app.core.errors import NotFoundError
from app.data.catalog import panel_efficiency
from app.services.calculations import CalculationInput
from app.services.configurations import build_configurations
from app.services.equipment_ports import (
    BatteryRecord,
    EquipmentKind,
    EquipmentRecord,
    EquipmentRepository,
    InverterRecord,
    PanelRecord,
)
from app.services.equipment_selector import select_equipment

_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o",
    "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "c",
    "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu",
    "я": "ya",
}
_NOT_FOUND = {
    "panels": "Панель не найдена",
    "inverters": "Инвертор не найден",
    "batteries": "Аккумулятор не найден",
}


def slugify(value: str) -> str:
    lowered = unicodedata.normalize("NFKD", value.lower())
    transliterated = "".join(_TRANSLIT.get(char, char) for char in lowered)
    return re.sub(r"[^a-z0-9]+", "-", transliterated).strip("-") or "item"


class CatalogService:
    def __init__(self, repository: EquipmentRepository):
        self.repository = repository

    def list_panels(
        self, *, include_inactive: bool = False, min_power_w: int | None = None
    ) -> list[PanelRecord]:
        return self.repository.list_panels(
            include_inactive=include_inactive, min_power_w=min_power_w
        )

    def list_inverters(
        self, *, include_inactive: bool = False, type: str | None = None,
        battery_voltage: int | None = None,
    ) -> list[InverterRecord]:
        return self.repository.list_inverters(
            include_inactive=include_inactive, type=type, battery_voltage=battery_voltage
        )

    def list_batteries(
        self, *, include_inactive: bool = False, type: str | None = None
    ) -> list[BatteryRecord]:
        return self.repository.list_batteries(include_inactive=include_inactive, type=type)

    def _get(self, kind: EquipmentKind, item_id: int) -> EquipmentRecord:
        item = self.repository.get_item(kind, item_id)
        if item is None:
            raise NotFoundError(_NOT_FOUND[kind])
        return item

    def create(self, kind: EquipmentKind, values: Mapping[str, Any]) -> EquipmentRecord:
        data = dict(values)
        base = slugify(data["slug"] or data["name"])
        slug, index = base, 2
        while self.repository.slug_exists(kind, slug):
            slug = f"{base}-{index}"
            index += 1
        data["slug"] = slug
        if kind == "panels":
            data["efficiency"] = panel_efficiency(data["power_w"], data["width_mm"], data["height_mm"])
        return self.repository.create(kind, data)

    def update(
        self, kind: EquipmentKind, item_id: int, values: Mapping[str, Any]
    ) -> EquipmentRecord:
        item = self._get(kind, item_id)
        data = dict(values)
        if kind == "panels":
            panel = cast(PanelRecord, item)
            data["efficiency"] = panel_efficiency(
                data.get("power_w", panel.power_w),
                data.get("width_mm", panel.width_mm),
                data.get("height_mm", panel.height_mm),
            )
        return self.repository.update(kind, item_id, data)

    def delete(self, kind: EquipmentKind, item_id: int) -> None:
        self._get(kind, item_id)
        self.repository.delete(kind, item_id)

    def stats(self) -> dict[str, int]:
        return self.repository.stats()

    def select(self, values: Mapping[str, Any]) -> dict[str, object]:
        return select_equipment(
            self.repository,
            pv_power_w=values["pv_power_kw"] * 1000.0,
            battery_usable_kwh=values["battery_usable_kwh"],
            inverter_power_w=values["inverter_power_kw"] * 1000.0,
            surge_power_w=values["surge_power_kw"] * 1000.0,
            system_type=values["system_type"],
            system_voltage=values["system_voltage"],
            chemistry=values["chemistry"],
            panel_id=values["panel_id"],
            inverter_id=values["inverter_id"],
            battery_id=values["battery_id"],
            battery_count=values.get("battery_count"),
        )

    def configurations(
        self, base_input: CalculationInput, *, roof_capacity_panels: int | None = None,
        panel_id: int | None = None, inverter_id: int | None = None, battery_id: int | None = None,
    ) -> list[dict[str, object]]:
        return build_configurations(
            self.repository, base_input, roof_capacity_panels=roof_capacity_panels,
            panel_id=panel_id, inverter_id=inverter_id, battery_id=battery_id,
        )
