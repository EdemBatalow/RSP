from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ProjectCreate(BaseModel):
    title: str = Field(default="Новый расчёт", min_length=1, max_length=200)
    input_data: dict[str, Any] = Field(default_factory=dict)
    calculation_result: dict[str, Any] | None = None
    equipment_selection: dict[str, Any] | None = None
    roof_layout: dict[str, Any] | None = None


class ProjectReplace(BaseModel):
    """Полная замена проекта (PUT): поля, которых нет в запросе, становятся пустыми."""

    title: str = Field(min_length=1, max_length=200)
    input_data: dict[str, Any]
    calculation_result: dict[str, Any] | None = None
    equipment_selection: dict[str, Any] | None = None
    roof_layout: dict[str, Any] | None = None


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    input_data: dict[str, Any] | None = None
    calculation_result: dict[str, Any] | None = None
    equipment_selection: dict[str, Any] | None = None
    roof_layout: dict[str, Any] | None = None


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    input_data: dict[str, Any]
    calculation_result: dict[str, Any] | None
    equipment_selection: dict[str, Any] | None
    roof_layout: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime


class ProjectSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime
    array_power_kw: float | None = None
    battery_nominal_kwh: float | None = None
    annual_generation_kwh: float | None = None
    total_budget: float | None = None
