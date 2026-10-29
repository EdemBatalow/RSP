"""Сборка зависимостей каталога на границе приложения."""

from typing import Annotated

from fastapi import Depends

from app.api.deps import DbSession
from app.repositories.equipment import SqlAlchemyEquipmentRepository
from app.services.catalog import CatalogService


def get_catalog_service(db: DbSession) -> CatalogService:
    return CatalogService(SqlAlchemyEquipmentRepository(db))


CatalogServiceDependency = Annotated[CatalogService, Depends(get_catalog_service)]
