"""Project ownership and management use cases without HTTP or storage dependencies."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from copy import deepcopy
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.domain.errors import PermissionDeniedError
from app.domain.models import Actor, Project
from app.domain.repositories import ProjectRepository

#: Совместимость: проект, с которым работают сервисы и API.
ProjectRecord = Project

#: Размер страницы списка по умолчанию и предел.
DEFAULT_LIMIT = 50
MAX_LIMIT = 100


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


def summarize_project(project: Project) -> ProjectSummaryRecord:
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

    def list_for_owner(
        self, user_id: uuid.UUID, limit: int = DEFAULT_LIMIT, offset: int = 0
    ) -> list[ProjectSummaryRecord]:
        found = self.projects.list(user_id=user_id, limit=limit, offset=offset)
        return [summarize_project(project) for project in found]

    def get_owned(self, actor: Actor, project_id: uuid.UUID) -> Project:
        """Проект владельца; администратору доступен любой. Чужой проект — 403."""
        project = self.projects.get_by_id(project_id)
        if not actor.can_access(project.user_id):
            raise PermissionDeniedError("Нет доступа к чужому проекту")
        return project

    def create(self, user_id: uuid.UUID, data: Mapping[str, Any]) -> Project:
        return self.projects.create(user_id, data)

    def update(self, actor: Actor, project_id: uuid.UUID, changes: Mapping[str, Any]) -> Project:
        self.get_owned(actor, project_id)
        return self.projects.update(project_id, changes)

    def duplicate(self, actor: Actor, project_id: uuid.UUID) -> Project:
        """Копия всегда принадлежит тому, кто её сделал."""
        source = self.get_owned(actor, project_id)
        data = deepcopy(
            {
                "title": f"{source.title} — копия",
                "input_data": source.input_data,
                "calculation_result": source.calculation_result,
                "equipment_selection": source.equipment_selection,
                "roof_layout": source.roof_layout,
            }
        )
        return self.projects.create(actor.user_id, data)

    def delete(self, actor: Actor, project_id: uuid.UUID) -> None:
        self.get_owned(actor, project_id)
        self.projects.delete(project_id)
