"""Хранилище проектов на SQLAlchemy Core."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from typing import Any

from sqlalchemy import delete, insert, select, update
from sqlalchemy.orm import Session

from app.domain.errors import ConflictError, NotFoundError
from app.domain.models import Project
from app.models.project import Project as ProjectTable
from app.repositories.sql import write

projects = ProjectTable.__table__
COLUMNS = (
    projects.c.id, projects.c.user_id, projects.c.title, projects.c.input_data,
    projects.c.calculation_result, projects.c.equipment_selection, projects.c.roof_layout,
    projects.c.created_at, projects.c.updated_at,
)
#: Поля, которые можно менять: идентификатор, владелец и даты — нельзя.
EDITABLE = {"title", "input_data", "calculation_result", "equipment_selection", "roof_layout"}


class SqlAlchemyProjectRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, user_id: uuid.UUID, data: Mapping[str, Any]) -> Project:
        values = {key: value for key, value in data.items() if key in EDITABLE}
        statement = insert(projects).values(user_id=user_id, **values).returning(*COLUMNS)
        return Project(**write(self.db, statement).rows[0])

    def get_by_id(self, project_id: uuid.UUID) -> Project:
        statement = select(*COLUMNS).where(projects.c.id == project_id)
        row = self.db.execute(statement).mappings().first()
        if row is None:
            raise NotFoundError("Проект не найден")
        return Project(**row)

    def list(self, *, user_id: uuid.UUID | None, limit: int, offset: int) -> list[Project]:
        statement = select(*COLUMNS)
        if user_id is not None:
            statement = statement.where(projects.c.user_id == user_id)
        statement = (
            statement.order_by(projects.c.updated_at.desc(), projects.c.id)
            .limit(limit).offset(offset)
        )
        return [Project(**row) for row in self.db.execute(statement).mappings()]

    def update(self, project_id: uuid.UUID, changes: Mapping[str, Any]) -> Project:
        values = {key: value for key, value in changes.items() if key in EDITABLE}
        if not values:
            return self.get_by_id(project_id)
        statement = (
            update(projects).where(projects.c.id == project_id).values(**values)
            .returning(*COLUMNS)
        )
        rows = write(self.db, statement).rows
        if not rows:
            raise NotFoundError("Проект не найден")
        return Project(**rows[0])

    def delete(self, project_id: uuid.UUID) -> None:
        try:
            result = write(self.db, delete(projects).where(projects.c.id == project_id))
        except ConflictError as error:
            raise ConflictError(
                "По проекту выданы коммерческие предложения — удалить его нельзя"
            ) from error
        if result.rowcount == 0:
            raise NotFoundError("Проект не найден")
