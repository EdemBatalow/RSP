"""Сценарии сервиса работают с подменяемым хранилищем без HTTP и SQL."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pytest

from app.domain.errors import NotFoundError, PermissionDeniedError
from app.domain.models import ROLE_ADMIN, ROLE_USER, Actor, Project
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
    owner, stranger = Actor(uuid.uuid4(), ROLE_USER), Actor(uuid.uuid4(), ROLE_USER)
    project = service.create(owner.user_id, {"title": "Мой дом", "input_data": {}})

    with pytest.raises(PermissionDeniedError):
        service.update(stranger, project.id, {"title": "Чужое изменение"})
    with pytest.raises(PermissionDeniedError):
        service.delete(stranger, project.id)
    with pytest.raises(NotFoundError):
        service.get_owned(stranger, uuid.uuid4())

    assert service.get_owned(owner, project.id).title == "Мой дом"
    assert service.list_for_owner(stranger.user_id) == []


def test_admin_may_open_any_project_and_copy_becomes_his() -> None:
    service = ProjectService(MemoryProjects())
    owner, admin = Actor(uuid.uuid4(), ROLE_USER), Actor(uuid.uuid4(), ROLE_ADMIN)
    project = service.create(owner.user_id, {"title": "Дом клиента", "input_data": {}})

    assert service.get_owned(admin, project.id).title == "Дом клиента"
    assert service.duplicate(admin, project.id).user_id == admin.user_id


def test_duplicate_project_has_independent_nested_input_data() -> None:
    service = ProjectService(MemoryProjects())
    owner = Actor(uuid.uuid4(), ROLE_USER)
    source = service.create(
        owner.user_id,
        {"title": "Мой дом", "input_data": {"devices": [{"power_w": 100}]}},
    )

    copy = service.duplicate(owner, source.id)
    copy.input_data["devices"][0]["power_w"] = 200

    assert copy.id != source.id
    assert copy.title == "Мой дом — копия"
    assert source.input_data["devices"][0]["power_w"] == 100
