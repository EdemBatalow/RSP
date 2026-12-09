"""Точка входа FastAPI.

Локальный запуск:
    uvicorn app.main:app --reload --port 8000

Документация: http://localhost:8000/docs
"""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.errors import register_error_handlers
from app.api.middleware import REQUEST_ID_HEADER, AccessLogMiddleware, RequestContextMiddleware
from app.api.openapi import install_openapi
from app.api.v1 import api_router
from app.api.v1 import health as health_api
from app.core.config import settings
from app.core.request_context import configure_logging
from app.db.health import EngineDatabaseProbe
from app.db.session import Base, engine, wait_for_database
from app.models import Battery, InsolationCache, Inverter, Project, SolarPanel, User  # noqa: F401
from app.services.health import HealthService

configure_logging()
logger = logging.getLogger("solarcalc")


def build_health_service() -> HealthService:
    return HealthService(
        settings.project_name, settings.app_version, settings.app_env,
        database=EngineDatabaseProbe(engine),
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.health_service = build_health_service()
    if settings.is_sqlite:
        # Локальная SQLite создаёт схему сама; схему PostgreSQL ведут миграции в migrations/.
        Base.metadata.create_all(bind=engine)
        logger.info("Схема SQLite готова: %s", settings.database_url)
    else:
        logger.info("[CONFIG] Переменные окружения загружены, пул до %d соединений", settings.db_max_conns)
        await asyncio.to_thread(wait_for_database)
    yield
    engine.dispose()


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
app.state.health_service = build_health_service()

# Порядок: последний добавленный — внешний. CORS снаружи, чтобы заголовки получил и ответ 500,
# который формирует RequestContextMiddleware; журнал запросов — сразу после идентификатора.
app.add_middleware(AccessLogMiddleware)
app.add_middleware(RequestContextMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[REQUEST_ID_HEADER, "Location"],
)
register_error_handlers(app)
install_openapi(app)


# /health без префикса отвечает так же, как /api/v1/health.
app.include_router(health_api.router)
app.include_router(api_router, prefix=settings.api_v1_prefix)
