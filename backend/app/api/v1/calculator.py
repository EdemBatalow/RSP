"""Эндпоинты расчёта станции."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.calculation_dependencies import CalculationServiceDependency
from app.api.openapi import NOT_FOUND
from app.schemas.calculator import (
    CalculationRequest,
    CalculationResponse,
    TiltRequest,
    TiltResponse,
)

router = APIRouter(prefix="/calculate", tags=["Расчёт"])


@router.post("", response_model=CalculationResponse, summary="Основной расчёт системы", responses=NOT_FOUND)
def calculate(payload: CalculationRequest, service: CalculationServiceDependency) -> CalculationResponse:
    result = service.calculate(payload)
    return CalculationResponse.model_validate(result)


@router.post("/tilt", response_model=TiltResponse, summary="Оптимальный угол и потери", responses=NOT_FOUND)
def calculate_tilt(payload: TiltRequest, service: CalculationServiceDependency) -> TiltResponse:
    return TiltResponse.model_validate(service.tilt(payload))
