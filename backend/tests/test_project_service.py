"""Сценарии сервиса работают с подменяемым хранилищем без HTTP и SQL."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pytest

from app.domain.errors import NotFoundError
from app.domain.models import Project
from app.services.projects import ProjectService


class MemoryProjects:
    """Хранилище в памяти с тем же интерфейсом, что у SQL-репозитория."""

    def __init__(self) -> None:
        self.records: dict[uuid.UUID, Project] = {}

    def get_by_id(self, project_id):
        if project_id not in self.records:
            raise NotFoundError("Проект не найден")
        return self.records[project_id]

    def create(self, user_id, data):
        now = datetime.now(timezone.utc)
        project = Project(
            id=uuid.uuid4(), user_id=user_id, title=data.get("title", "Новый расчёт"),
            input_data=data.get("input_data", {}), calculation_result=data.get("calculation_result"),
            equipment_selection=data.get("equipment_selection"), roof_layout=data.get("roof_layout"),
            created_at=now, updated_at=now,
        )
        self.records[project.id] = project
        return project

    def update(self, project_id, changes):
        project = self.get_by_id(project_id)
        for name, value in changes.items():
            setattr(project, name, value)
        return project

    def delete(self, project_id):
        self.get_by_id(project_id)
        del self.records[project_id]

    def list(self, *, user_id, limit, offset):
        owned = [p for p in self.records.values() if user_id is None or p.user_id == user_id]
        return owned[offset:offset + limit]


def test_service_prevents_changes_to_another_owners_project() -> None:
    repository = MemoryProjects()
    service = ProjectService(repository)
    owner_id, stranger_id = uuid.uuid4(), uuid.uuid4()
    project = service.create(owner_id, {"title": "Мой дом", "input_data": {}})

    with pytest.raises(NotFoundError):
        service.update(stranger_id, project.id, {"title": "Чужое изменение"})
    with pytest.raises(NotFoundError):
        service.delete(stranger_id, project.id)

    assert service.get_owned(owner_id, project.id).title == "Мой дом"
    assert service.list_for_owner(stranger_id) == []


def test_duplicate_project_has_independent_nested_input_data() -> None:
    service = ProjectService(MemoryProjects())
    owner_id = uuid.uuid4()
    source = service.create(
        owner_id,
        {"title": "Мой дом", "input_data": {"devices": [{"power_w": 100}]}},
    )

    copy = service.duplicate(owner_id, source.id)
    copy.input_data["devices"][0]["power_w"] = 200

    assert copy.id != source.id
    assert copy.title == "Мой дом — копия"
    assert source.input_data["devices"][0]["power_w"] == 100
