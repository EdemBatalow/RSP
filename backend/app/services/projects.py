"""Project ownership and management use cases without HTTP or storage dependencies."""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol

from app.core.errors import NotFoundError


class ProjectRecord(Protocol):
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    input_data: dict[str, Any]
    calculation_result: dict[str, Any] | None
    equipment_selection: dict[str, Any] | None
    roof_layout: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime


class ProjectRepository(Protocol):
    def get(self, project_id: uuid.UUID) -> ProjectRecord | None: ...

    def list_for_owner(self, user_id: uuid.UUID) -> Sequence[ProjectRecord]: ...

    def create(self, user_id: uuid.UUID, data: Mapping[str, Any]) -> ProjectRecord: ...

    def update(self, project: ProjectRecord, changes: Mapping[str, Any]) -> ProjectRecord: ...

    def delete(self, project: ProjectRecord) -> None: ...


@dataclass(frozen=True)
class ProjectSummaryRecord:
    id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime
    array_power_kw: float | None
    battery_nominal_kwh: float | None
    annual_generation_kwh: float | None
    total_budget: float | None


def summarize_project(project: ProjectRecord) -> ProjectSummaryRecord:
    result = project.calculation_result or {}
    array = result.get("array") or {}
    battery = result.get("battery") or {}
    generation = result.get("generation") or {}
    budget = result.get("budget") or {}
    return ProjectSummaryRecord(
        id=project.id,
        title=project.title,
        created_at=project.created_at,
        updated_at=project.updated_at,
        array_power_kw=array.get("power_kw"),
        battery_nominal_kwh=battery.get("nominal_kwh"),
        annual_generation_kwh=generation.get("annual_kwh"),
        total_budget=budget.get("total"),
    )


class ProjectService:
    def __init__(self, projects: ProjectRepository) -> None:
        self.projects = projects

    def list_for_owner(self, user_id: uuid.UUID) -> list[ProjectSummaryRecord]:
        return [summarize_project(project) for project in self.projects.list_for_owner(user_id)]

    def get_owned(self, user_id: uuid.UUID, project_id: uuid.UUID) -> ProjectRecord:
        project = self.projects.get(project_id)
        if project is None or project.user_id != user_id:
            # Do not disclose that another user's project exists.
            raise NotFoundError("Проект не найден")
        return project

    def create(self, user_id: uuid.UUID, data: Mapping[str, Any]) -> ProjectRecord:
        return self.projects.create(user_id, data)

    def update(
        self, user_id: uuid.UUID, project_id: uuid.UUID, changes: Mapping[str, Any]
    ) -> ProjectRecord:
        project = self.get_owned(user_id, project_id)
        return self.projects.update(project, changes)

    def duplicate(self, user_id: uuid.UUID, project_id: uuid.UUID) -> ProjectRecord:
        source = self.get_owned(user_id, project_id)
        data = deepcopy(
            {
                "title": f"{source.title} — копия",
                "input_data": source.input_data,
                "calculation_result": source.calculation_result,
                "equipment_selection": source.equipment_selection,
                "roof_layout": source.roof_layout,
            }
        )
        return self.projects.create(user_id, data)

    def delete(self, user_id: uuid.UUID, project_id: uuid.UUID) -> None:
        self.projects.delete(self.get_owned(user_id, project_id))
