"""SQLAlchemy-реализация доступа к каталогу оборудования."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.equipment import Battery, Inverter, SolarPanel
from app.models.project import Project
from app.models.user import User
from app.services.equipment_ports import EquipmentKind

_MODELS = {"panels": SolarPanel, "inverters": Inverter, "batteries": Battery}


class SqlAlchemyEquipmentRepository:
    def __init__(self, session: Session):
        self.session = session

    def active_panels(self) -> list[SolarPanel]:
        return list(self.session.scalars(select(SolarPanel).where(SolarPanel.is_active.is_(True))).all())

    def active_inverters(self) -> list[Inverter]:
        return list(self.session.scalars(select(Inverter).where(Inverter.is_active.is_(True))).all())

    def active_batteries(self) -> list[Battery]:
        return list(self.session.scalars(select(Battery).where(Battery.is_active.is_(True))).all())

    def list_panels(
        self, *, include_inactive: bool = False, min_power_w: int | None = None
    ) -> list[SolarPanel]:
        query = select(SolarPanel)
        if not include_inactive:
            query = query.where(SolarPanel.is_active.is_(True))
        if min_power_w is not None:
            query = query.where(SolarPanel.power_w >= min_power_w)
        return list(self.session.scalars(query.order_by(SolarPanel.power_w.desc(), SolarPanel.price)).all())

    def list_inverters(
        self, *, include_inactive: bool = False, type: str | None = None,
        battery_voltage: int | None = None,
    ) -> list[Inverter]:
        query = select(Inverter)
        if not include_inactive:
            query = query.where(Inverter.is_active.is_(True))
        if type:
            query = query.where(Inverter.type == type)
        if battery_voltage:
            query = query.where(Inverter.battery_voltage == battery_voltage)
        return list(self.session.scalars(query.order_by(Inverter.power_w, Inverter.price)).all())

    def list_batteries(
        self, *, include_inactive: bool = False, type: str | None = None
    ) -> list[Battery]:
        query = select(Battery)
        if not include_inactive:
            query = query.where(Battery.is_active.is_(True))
        if type:
            query = query.where(Battery.type == type)
        return list(self.session.scalars(query.order_by(Battery.capacity_ah.desc(), Battery.price)).all())

    def get_item(self, kind: EquipmentKind, item_id: int) -> SolarPanel | Inverter | Battery | None:
        return self.session.get(_MODELS[kind], item_id)

    def slug_exists(self, kind: EquipmentKind, slug: str) -> bool:
        model = _MODELS[kind]
        return self.session.scalar(select(model.id).where(model.slug == slug)) is not None

    def create(self, kind: EquipmentKind, values: Mapping[str, Any]) -> SolarPanel | Inverter | Battery:
        item = _MODELS[kind](**values)
        self.session.add(item)
        self.session.commit()
        self.session.refresh(item)
        return item

    def update(
        self, kind: EquipmentKind, item_id: int, values: Mapping[str, Any]
    ) -> SolarPanel | Inverter | Battery:
        item = self.get_item(kind, item_id)
        if item is None:
            raise LookupError(item_id)
        for key, value in values.items():
            setattr(item, key, value)
        self.session.commit()
        self.session.refresh(item)
        return item

    def delete(self, kind: EquipmentKind, item_id: int) -> None:
        item = self.get_item(kind, item_id)
        if item is None:
            raise LookupError(item_id)
        self.session.delete(item)
        self.session.commit()

    def stats(self) -> dict[str, int]:
        models = {**_MODELS, "projects": Project, "users": User}
        return {
            key: int(self.session.scalar(select(func.count()).select_from(model)) or 0)
            for key, model in models.items()
        }
