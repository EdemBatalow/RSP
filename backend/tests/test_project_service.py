"""Сценарии сервиса работают с подменяемым хранилищем без HTTP и SQL."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from app.core.errors import NotFoundError
from app.services.projects import ProjectService


class MemoryProjects:
    def __init__(self) -> None:
        self.records: dict[uuid.UUID, SimpleNamespace] = {}

    def get(self, project_id):
        return self.records.get(project_id)

    def create(self, user_id, data):
        project = SimpleNamespace(
            id=uuid.uuid4(),
            user_id=user_id,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
            calculation_result=None,
            equipment_selection=None,
            roof_layout=None,
        )
        for name, value in data.items():
            setattr(project, name, value)
        self.records[project.id] = project
        return project

    def update(self, project, changes):
        for name, value in changes.items():
            setattr(project, name, value)
        return project

    def delete(self, project):
        del self.records[project.id]

    def list_for_owner(self, user_id):
        return [project for project in self.records.values() if project.user_id == user_id]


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
