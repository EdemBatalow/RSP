"""Эндпоинты расчёта станции."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import DbSession
from app.schemas.calculator import (
    CalculationRequest,
    CalculationResponse,
    TiltRequest,
    TiltResponse,
)
from app.services.calculation_context import build_calculation_input, resolve_point
from app.services.calculations import calculate_tilt_losses, run_calculation
from app.services.insolation import get_insolation

router = APIRouter(prefix="/calculate", tags=["Расчёт"])


@router.post("", response_model=CalculationResponse, summary="Основной расчёт системы")
def calculate(payload: CalculationRequest, db: DbSession) -> CalculationResponse:
    result = run_calculation(build_calculation_input(db, payload))
    return CalculationResponse.model_validate(result)


@router.post("/tilt", response_model=TiltResponse, summary="Оптимальный угол и потери")
def calculate_tilt(payload: TiltRequest, db: DbSession) -> TiltResponse:
    latitude, longitude, name = resolve_point(
        payload.region_slug, payload.latitude, payload.longitude
    )
    insolation = get_insolation(db, latitude, longitude, payload.use_remote_insolation)

    from app.services.solar_geometry import find_optimal_tilt, monthly_plane_of_array

    optimal = find_optimal_tilt(insolation.monthly_ghi, latitude, 0.0, "year")
    used_tilt = payload.tilt if payload.tilt is not None else optimal

    tilt = calculate_tilt_losses(
        insolation.monthly_ghi, latitude, used_tilt, payload.azimuth, optimal
    )
    monthly_poa = [
        round(value, 3)
        for value in monthly_plane_of_array(
            insolation.monthly_ghi, latitude, used_tilt, payload.azimuth
        )
    ]

    return TiltResponse(
        latitude=round(latitude, 4),
        longitude=round(longitude, 4),
        location_name=name or (insolation.region.name if insolation.region else None),
        insolation_source=insolation.source,
        optimal_year=tilt.optimal_year,
        optimal_winter=tilt.optimal_winter,
        optimal_summer=tilt.optimal_summer,
        used_tilt=tilt.used_tilt,
        azimuth=tilt.azimuth,
        loss_percent=round(tilt.loss_ratio * 100, 1),
        poa_annual_kwh_m2=tilt.poa_annual_kwh_m2,
        poa_optimal_kwh_m2=tilt.poa_optimal_kwh_m2,
        monthly_poa=monthly_poa,
        monthly_ghi=[round(value, 3) for value in insolation.monthly_ghi],
        annual_ghi=insolation.annual_ghi,
    )
