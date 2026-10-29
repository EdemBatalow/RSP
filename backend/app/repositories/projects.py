"""SQLAlchemy implementation of project storage."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.project import Project
from app.services.projects import ProjectRecord


class SqlAlchemyProjectRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get(self, project_id: uuid.UUID) -> Project | None:
        return self.db.get(Project, project_id)

    def list_for_owner(self, user_id: uuid.UUID) -> list[Project]:
        query = select(Project).where(Project.user_id == user_id).order_by(Project.updated_at.desc())
        return list(self.db.scalars(query).all())

    def create(self, user_id: uuid.UUID, data: Mapping[str, Any]) -> Project:
        project = Project(user_id=user_id, **data)
        self.db.add(project)
        self.db.commit()
        self.db.refresh(project)
        return project

    def update(self, project: ProjectRecord, changes: Mapping[str, Any]) -> ProjectRecord:
        for key, value in changes.items():
            setattr(project, key, value)
        self.db.commit()
        self.db.refresh(project)
        return project

    def delete(self, project: ProjectRecord) -> None:
        self.db.delete(project)
        self.db.commit()
