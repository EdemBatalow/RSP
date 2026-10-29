"""HTTP-адаптер административных операций каталога."""

from __future__ import annotations

from fastapi import APIRouter, status

from app.api.catalog_dependencies import CatalogServiceDependency
from app.api.deps import AdminUser
from app.schemas.equipment import (
    BatteryCreate, BatteryOut, BatteryUpdate,
    InverterCreate, InverterOut, InverterUpdate,
    SolarPanelCreate, SolarPanelOut, SolarPanelUpdate,
)

router = APIRouter(prefix="/admin", tags=["Админка"])


@router.post("/panels", response_model=SolarPanelOut, status_code=status.HTTP_201_CREATED, summary="Добавить панель")
def create_panel(payload: SolarPanelCreate, service: CatalogServiceDependency, _: AdminUser):
    return service.create("panels", payload.model_dump())


@router.patch("/panels/{panel_id}", response_model=SolarPanelOut, summary="Изменить панель")
def update_panel(panel_id: int, payload: SolarPanelUpdate, service: CatalogServiceDependency, _: AdminUser):
    return service.update("panels", panel_id, payload.model_dump(exclude_unset=True))


@router.delete("/panels/{panel_id}", status_code=status.HTTP_204_NO_CONTENT, response_model=None, summary="Удалить панель")
def delete_panel(panel_id: int, service: CatalogServiceDependency, _: AdminUser) -> None:
    service.delete("panels", panel_id)


@router.post("/inverters", response_model=InverterOut, status_code=status.HTTP_201_CREATED, summary="Добавить инвертор")
def create_inverter(payload: InverterCreate, service: CatalogServiceDependency, _: AdminUser):
    return service.create("inverters", payload.model_dump())


@router.patch("/inverters/{inverter_id}", response_model=InverterOut, summary="Изменить инвертор")
def update_inverter(inverter_id: int, payload: InverterUpdate, service: CatalogServiceDependency, _: AdminUser):
    return service.update("inverters", inverter_id, payload.model_dump(exclude_unset=True))


@router.delete("/inverters/{inverter_id}", status_code=status.HTTP_204_NO_CONTENT, response_model=None, summary="Удалить инвертор")
def delete_inverter(inverter_id: int, service: CatalogServiceDependency, _: AdminUser) -> None:
    service.delete("inverters", inverter_id)


@router.post("/batteries", response_model=BatteryOut, status_code=status.HTTP_201_CREATED, summary="Добавить аккумулятор")
def create_battery(payload: BatteryCreate, service: CatalogServiceDependency, _: AdminUser):
    return service.create("batteries", payload.model_dump())


@router.patch("/batteries/{battery_id}", response_model=BatteryOut, summary="Изменить аккумулятор")
def update_battery(battery_id: int, payload: BatteryUpdate, service: CatalogServiceDependency, _: AdminUser):
    return service.update("batteries", battery_id, payload.model_dump(exclude_unset=True))


@router.delete("/batteries/{battery_id}", status_code=status.HTTP_204_NO_CONTENT, response_model=None, summary="Удалить аккумулятор")
def delete_battery(battery_id: int, service: CatalogServiceDependency, _: AdminUser) -> None:
    service.delete("batteries", battery_id)


@router.get("/stats", summary="Сводка по справочнику и проектам")
def stats(service: CatalogServiceDependency, _: AdminUser) -> dict[str, int]:
    return service.stats()
