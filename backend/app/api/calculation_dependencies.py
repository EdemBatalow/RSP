"""Сборка адаптеров данных и сценариев расчёта средствами FastAPI Depends."""

from typing import Annotated

from fastapi import Depends

from app.api.deps import DbSession
from app.core.config import settings
from app.integrations.nasa_power import NasaPowerProvider
from app.repositories.equipment import SqlAlchemyEquipmentRepository
from app.repositories.insolation import SqlAlchemyInsolationCacheRepository
from app.services.calculation_context import CalculationService
from app.services.insolation import InsolationService


def get_insolation_service(db: DbSession) -> InsolationService:
    return InsolationService(
        SqlAlchemyInsolationCacheRepository(db),
        NasaPowerProvider(settings.nasa_power_url, settings.nasa_power_timeout),
        remote_enabled=settings.nasa_power_enabled,
    )


InsolationServiceDependency = Annotated[InsolationService, Depends(get_insolation_service)]


def get_calculation_service(db: DbSession, insolation: InsolationServiceDependency) -> CalculationService:
    return CalculationService(SqlAlchemyEquipmentRepository(db), insolation)


CalculationServiceDependency = Annotated[CalculationService, Depends(get_calculation_service)]
