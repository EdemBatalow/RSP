"""HTTP-адаптер проверки состояния: 200, если база доступна, иначе 503."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status

from app.schemas.health import HealthResponse
from app.services.health import HealthService

router = APIRouter(tags=["Сервис"])


def get_health_service(request: Request) -> HealthService:
    return request.app.state.health_service


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Проверка состояния сервиса и базы данных",
    responses={
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "model": HealthResponse,
            "description": "База данных недоступна: status и db — DOWN",
        }
    },
)
def health(
    response: Response, service: Annotated[HealthService, Depends(get_health_service)]
) -> HealthResponse:
    report = HealthResponse.model_validate(service.snapshot())
    if report.status != "UP":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return report
