from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.base import NotBlank, PartialUpdate, RequestModel

#: Пустое название запрещает и CHECK (title <> '') в базе — DTO проверяет раньше и строже.
Title = Annotated[str, Field(min_length=1, max_length=200), NotBlank]


class ProjectCreate(RequestModel):
    title: Title = "Новый расчёт"
    input_data: dict[str, Any] = Field(default_factory=dict)
    calculation_result: dict[str, Any] | None = None
    equipment_selection: dict[str, Any] | None = None
    roof_layout: dict[str, Any] | None = None


class ProjectReplace(RequestModel):
    """Полная замена проекта (PUT): поля, которых нет в запросе, становятся пустыми."""

    title: Title
    input_data: dict[str, Any]
    calculation_result: dict[str, Any] | None = None
    equipment_selection: dict[str, Any] | None = None
    roof_layout: dict[str, Any] | None = None


class ProjectUpdate(PartialUpdate):
    not_nullable = frozenset({"title", "input_data"})

    title: Title | None = None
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
