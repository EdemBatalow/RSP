"""HTTP-адаптер проверки доступности процесса."""

from fastapi import APIRouter, Request

from app.schemas.health import HealthResponse

router = APIRouter(tags=["Сервис"])


@router.get("/health", response_model=HealthResponse, summary="Проверка доступности сервиса")
def health(request: Request) -> HealthResponse:
    return HealthResponse.model_validate(request.app.state.health_service.snapshot())
