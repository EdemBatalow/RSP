"""Точка входа FastAPI.

Локальный запуск:
    uvicorn app.main:app --reload --port 8000

Документация: http://localhost:8000/docs
"""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import api_router
from app.core.config import settings
from app.db.session import Base, engine
from app.models import Battery, InsolationCache, Inverter, Project, SolarPanel, User  # noqa: F401
from app.schemas.health import HealthResponse

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(name)s  %(message)s")
logger = logging.getLogger("solarcalc")
_started_at = time.monotonic()


@asynccontextmanager
async def lifespan(app: FastAPI):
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Читаемая ошибка валидации вместо стандартного массива FastAPI."""
    first = exc.errors()[0] if exc.errors() else {}
    message = first.get("msg", "Некорректные данные")
    message = message.replace("Value error, ", "")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": message, "errors": jsonable_encoder(exc.errors())},
    )


@app.get(
    "/health",
    response_model=HealthResponse,
    tags=["Сервис"],
    summary="Проверка доступности",
)
def health() -> HealthResponse:
    """Возвращает состояние сервиса для мониторинга и проверки контейнера."""
    return HealthResponse(
        status="ok",
        service=settings.project_name,
        version=settings.app_version,
        uptime_seconds=round(time.monotonic() - _started_at, 2),
        database="sqlite" if settings.is_sqlite else "postgresql",
    )


app.include_router(api_router, prefix=settings.api_v1_prefix)
