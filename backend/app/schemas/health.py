"""Контракт проверки доступности процесса."""

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["pass"] = "pass"
    app_name: str
    version: str
    environment: str
    uptime_seconds: float = Field(ge=0)
