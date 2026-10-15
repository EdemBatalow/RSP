"""Схема ответа health-check."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    uptime_seconds: float = Field(ge=0)
    database: Literal["sqlite", "postgresql"]
