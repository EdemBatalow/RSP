"""Контракты каталога: бизнес-логика не зависит от ORM и способа хранения."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Literal, Protocol

EquipmentKind = Literal["panels", "inverters", "batteries"]


class EquipmentRecord(Protocol):
    id: int
    slug: str
    name: str
    manufacturer: str
    price: float
    product_url: str | None
    image_url: str | None
    is_active: bool


class PanelRecord(EquipmentRecord, Protocol):
    power_w: int
    efficiency: float
    cell_type: str | None
    width_mm: int
    height_mm: int
    weight_kg: float | None

    @property
    def area_m2(self) -> float: ...

    @property
    def price_per_watt(self) -> float: ...


class InverterRecord(EquipmentRecord, Protocol):
    type: str
    power_w: int
    peak_power_w: int | None
    battery_voltage: int | None
    mppt_count: int | None
    max_pv_power_w: int | None
    charge_current_a: int | None
    efficiency: float | None


class BatteryRecord(EquipmentRecord, Protocol):
    type: str
    capacity_ah: int
    voltage: int
    dod: float
    cycles: int | None

    @property
    def nominal_kwh(self) -> float: ...

    @property
    def usable_kwh(self) -> float: ...


class EquipmentRepository(Protocol):
    def active_panels(self) -> list[PanelRecord]: ...
    def active_inverters(self) -> list[InverterRecord]: ...
    def active_batteries(self) -> list[BatteryRecord]: ...

    def list_panels(
        self, *, include_inactive: bool = False, min_power_w: int | None = None
    ) -> list[PanelRecord]: ...

    def list_inverters(
        self, *, include_inactive: bool = False, type: str | None = None,
        battery_voltage: int | None = None,
    ) -> list[InverterRecord]: ...

    def list_batteries(
        self, *, include_inactive: bool = False, type: str | None = None
    ) -> list[BatteryRecord]: ...

    def get_item(self, kind: EquipmentKind, item_id: int) -> EquipmentRecord | None: ...
    def slug_exists(self, kind: EquipmentKind, slug: str) -> bool: ...
    def create(self, kind: EquipmentKind, values: Mapping[str, Any]) -> EquipmentRecord: ...
    def update(
        self, kind: EquipmentKind, item_id: int, values: Mapping[str, Any]
    ) -> EquipmentRecord: ...
    def delete(self, kind: EquipmentKind, item_id: int) -> None: ...
    def stats(self) -> dict[str, int]: ...
