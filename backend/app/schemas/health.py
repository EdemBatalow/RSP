"""Контракт проверки состояния сервиса."""

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["pass", "fail"] = Field(
        description="pass — сервис готов к работе, fail — база данных недоступна"
    )
    app_name: str
    version: str
    environment: str
    database: Literal["up", "down"] = Field(description="Результат запроса SELECT 1 к базе данных")
    uptime_seconds: float = Field(ge=0)
