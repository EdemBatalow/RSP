"""Эндпоинты расчёта станции."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.calculation_dependencies import CalculationServiceDependency
from app.schemas.calculator import (
    CalculationRequest,
    CalculationResponse,
    TiltRequest,
    TiltResponse,
)

router = APIRouter(prefix="/calculate", tags=["Расчёт"])


@router.post("", response_model=CalculationResponse, summary="Основной расчёт системы")
def calculate(payload: CalculationRequest, service: CalculationServiceDependency) -> CalculationResponse:
    result = service.calculate(payload)
    return CalculationResponse.model_validate(result)


@router.post("/tilt", response_model=TiltResponse, summary="Оптимальный угол и потери")
def calculate_tilt(payload: TiltRequest, service: CalculationServiceDependency) -> TiltResponse:
    return TiltResponse.model_validate(service.tilt(payload))
