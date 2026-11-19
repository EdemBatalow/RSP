"""Точка входа FastAPI.

Локальный запуск:
    uvicorn app.main:app --reload --port 8000

Документация: http://localhost:8000/docs
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import api_router
from app.core.config import settings
from app.core.errors import (
    ApplicationError, AuthenticationError, ConflictError, InputValidationError,
    NotFoundError, PermissionDeniedError,
)
from app.db.session import Base, engine
from app.models import Battery, InsolationCache, Inverter, Project, SolarPanel, User  # noqa: F401
from app.services.health import HealthService

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(name)s  %(message)s")
logger = logging.getLogger("solarcalc")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.health_service = HealthService(settings.project_name, settings.app_version, settings.app_env)
    # На локальной SQLite создаём схему на старте; для PostgreSQL миграции ведёт Alembic.
    if settings.is_sqlite:
        Base.metadata.create_all(bind=engine)
        logger.info("Схема SQLite готова: %s", settings.database_url)
    yield


app = FastAPI(
    title=settings.project_name,
    version=settings.app_version,
    description=(
        "Расчёт и проектирование солнечных электростанций. "
        "Все инженерные формулы выполняются на сервере."
    ),
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)
app.state.health_service = HealthService(settings.project_name, settings.app_version, settings.app_env)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ApplicationError)
async def application_error_handler(request: Request, exc: ApplicationError) -> JSONResponse:
    codes = {
        AuthenticationError: status.HTTP_401_UNAUTHORIZED,
        PermissionDeniedError: status.HTTP_403_FORBIDDEN,
        NotFoundError: status.HTTP_404_NOT_FOUND,
        ConflictError: status.HTTP_409_CONFLICT,
        InputValidationError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    }
    return JSONResponse(
        status_code=codes.get(type(exc), status.HTTP_500_INTERNAL_SERVER_ERROR),
        content={"detail": exc.detail},
        headers={"WWW-Authenticate": "Bearer"} if isinstance(exc, AuthenticationError) else None,
    )


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Читаемая ошибка валидации вместо стандартного массива FastAPI."""
    first = exc.errors()[0] if exc.errors() else {}
    message = first.get("msg", "Некорректные данные")
    message = message.replace("Value error, ", "")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": message, "errors": jsonable_encoder(exc.errors())},
    )


@app.get("/health", tags=["Сервис"], summary="Проверка доступности")
def health(request: Request) -> dict[str, object]:
    return {
        **request.app.state.health_service.snapshot(),
        "status": "ok", "database": "sqlite" if settings.is_sqlite else "postgresql",
    }


app.include_router(api_router, prefix=settings.api_v1_prefix)
