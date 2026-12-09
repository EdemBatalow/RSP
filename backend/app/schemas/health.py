"""Контракт проверки состояния сервиса."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["UP", "DOWN"] = Field(
        description="UP — сервис готов обслуживать запросы, DOWN — база данных недоступна"
    )
    db: Literal["UP", "DOWN"] = Field(description="Результат запроса SELECT 1 к базе данных")
    app_name: str
    version: str
    environment: str
    uptime_seconds: float = Field(ge=0)
    timestamp: datetime = Field(description="Время проверки, UTC")
