"""Админ-панель: управление справочником оборудования.

Права администратора получает первый зарегистрированный пользователь.
"""

from __future__ import annotations

import re
import unicodedata

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import AdminUser, DbSession
from app.data.catalog import panel_efficiency
from app.models.equipment import Battery, Inverter, SolarPanel
from app.models.project import Project
from app.models.user import User
from app.schemas.equipment import (
    BatteryCreate,
    BatteryOut,
    BatteryUpdate,
    InverterCreate,
    InverterOut,
    InverterUpdate,
    SolarPanelCreate,
    SolarPanelOut,
    SolarPanelUpdate,
)

router = APIRouter(prefix="/admin", tags=["Админка"])

_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o",
    "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "c",
    "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu",
    "я": "ya",
}


def slugify(value: str) -> str:
    lowered = unicodedata.normalize("NFKD", value.lower())
    transliterated = "".join(_TRANSLIT.get(char, char) for char in lowered)
    cleaned = re.sub(r"[^a-z0-9]+", "-", transliterated).strip("-")
    return cleaned or "item"


def _unique_slug(db: DbSession, model: type, base: str) -> str:
    slug, index = base, 2
    while db.scalar(select(model).where(model.slug == slug)) is not None:
        slug = f"{base}-{index}"
        index += 1
    return slug


# --------------------------------------------------------------------------------------
# Панели
# --------------------------------------------------------------------------------------


@router.post(
    "/panels",
    response_model=SolarPanelOut,
    status_code=status.HTTP_201_CREATED,
    summary="Добавить панель",
)
def create_panel(payload: SolarPanelCreate, db: DbSession, _: AdminUser) -> SolarPanel:
    data = payload.model_dump()
    data["slug"] = _unique_slug(db, SolarPanel, slugify(data["slug"] or data["name"]))
    data["efficiency"] = panel_efficiency(data["power_w"], data["width_mm"], data["height_mm"])
    panel = SolarPanel(**data)
    db.add(panel)
    db.commit()
    db.refresh(panel)
    return panel


@router.patch("/panels/{panel_id}", response_model=SolarPanelOut, summary="Изменить панель")
def update_panel(
    panel_id: int, payload: SolarPanelUpdate, db: DbSession, _: AdminUser
) -> SolarPanel:
    panel = db.get(SolarPanel, panel_id)
    if panel is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Панель не найдена")

    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(panel, key, value)
    panel.efficiency = panel_efficiency(panel.power_w, panel.width_mm, panel.height_mm)

    db.commit()
    db.refresh(panel)
    return panel


@router.delete(
    "/panels/{panel_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Удалить панель",
)
def delete_panel(panel_id: int, db: DbSession, _: AdminUser) -> None:
    panel = db.get(SolarPanel, panel_id)
    if panel is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Панель не найдена")
    db.delete(panel)
    db.commit()


# --------------------------------------------------------------------------------------
# Инверторы
# --------------------------------------------------------------------------------------


@router.post(
    "/inverters",
    response_model=InverterOut,
    status_code=status.HTTP_201_CREATED,
    summary="Добавить инвертор",
)
def create_inverter(payload: InverterCreate, db: DbSession, _: AdminUser) -> Inverter:
    data = payload.model_dump()
    data["slug"] = _unique_slug(db, Inverter, slugify(data["slug"] or data["name"]))
    inverter = Inverter(**data)
    db.add(inverter)
    db.commit()
    db.refresh(inverter)
    return inverter


@router.patch("/inverters/{inverter_id}", response_model=InverterOut, summary="Изменить инвертор")
def update_inverter(
    inverter_id: int, payload: InverterUpdate, db: DbSession, _: AdminUser
) -> Inverter:
    inverter = db.get(Inverter, inverter_id)
    if inverter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Инвертор не найден")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(inverter, key, value)
    db.commit()
    db.refresh(inverter)
    return inverter


@router.delete(
    "/inverters/{inverter_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Удалить инвертор",
)
def delete_inverter(inverter_id: int, db: DbSession, _: AdminUser) -> None:
    inverter = db.get(Inverter, inverter_id)
    if inverter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Инвертор не найден")
    db.delete(inverter)
    db.commit()


# --------------------------------------------------------------------------------------
# Аккумуляторы
# --------------------------------------------------------------------------------------


@router.post(
    "/batteries",
    response_model=BatteryOut,
    status_code=status.HTTP_201_CREATED,
    summary="Добавить аккумулятор",
)
def create_battery(payload: BatteryCreate, db: DbSession, _: AdminUser) -> Battery:
    data = payload.model_dump()
    data["slug"] = _unique_slug(db, Battery, slugify(data["slug"] or data["name"]))
    battery = Battery(**data)
    db.add(battery)
    db.commit()
    db.refresh(battery)
    return battery


@router.patch(
    "/batteries/{battery_id}", response_model=BatteryOut, summary="Изменить аккумулятор"
)
def update_battery(
    battery_id: int, payload: BatteryUpdate, db: DbSession, _: AdminUser
) -> Battery:
    battery = db.get(Battery, battery_id)
    if battery is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Аккумулятор не найден")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(battery, key, value)
    db.commit()
    db.refresh(battery)
    return battery


@router.delete(
    "/batteries/{battery_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Удалить аккумулятор",
)
def delete_battery(battery_id: int, db: DbSession, _: AdminUser) -> None:
    battery = db.get(Battery, battery_id)
    if battery is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Аккумулятор не найден")
    db.delete(battery)
    db.commit()


# --------------------------------------------------------------------------------------
# Сводка
# --------------------------------------------------------------------------------------


@router.get("/stats", summary="Сводка по справочнику и проектам")
def stats(db: DbSession, _: AdminUser) -> dict[str, int]:
    def count(model: type) -> int:
        return int(db.scalar(select(func.count()).select_from(model)) or 0)

    return {
        "panels": count(SolarPanel),
        "inverters": count(Inverter),
        "batteries": count(Battery),
        "projects": count(Project),
        "users": count(User),
    }
