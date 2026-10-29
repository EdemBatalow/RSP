"""HTTP endpoints for saved projects."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, status

from app.api.deps import CurrentUser, ProjectServiceDependency
from app.schemas.project import ProjectCreate, ProjectOut, ProjectSummary, ProjectUpdate
from app.services.projects import ProjectRecord, ProjectSummaryRecord

router = APIRouter(prefix="/projects", tags=["Проекты"])


@router.get("", response_model=list[ProjectSummary], summary="Список проектов")
def list_projects(service: ProjectServiceDependency, user: CurrentUser) -> list[ProjectSummaryRecord]:
    return service.list_for_owner(user.id)


@router.post(
    "", response_model=ProjectOut, status_code=status.HTTP_201_CREATED, summary="Сохранить проект"
)
def create_project(
    payload: ProjectCreate, service: ProjectServiceDependency, user: CurrentUser
) -> ProjectRecord:
    return service.create(user.id, payload.model_dump())


@router.get("/{project_id}", response_model=ProjectOut, summary="Проект")
def get_project(
    project_id: uuid.UUID, service: ProjectServiceDependency, user: CurrentUser
) -> ProjectRecord:
    return service.get_owned(user.id, project_id)


@router.patch("/{project_id}", response_model=ProjectOut, summary="Обновить проект")
def update_project(
    project_id: uuid.UUID, payload: ProjectUpdate, service: ProjectServiceDependency, user: CurrentUser
) -> ProjectRecord:
    return service.update(user.id, project_id, payload.model_dump(exclude_unset=True))


@router.post("/{project_id}/duplicate", response_model=ProjectOut, summary="Дублировать проект")
def duplicate_project(
    project_id: uuid.UUID, service: ProjectServiceDependency, user: CurrentUser
) -> ProjectRecord:
    return service.duplicate(user.id, project_id)


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Удалить проект",
)
def delete_project(
    project_id: uuid.UUID, service: ProjectServiceDependency, user: CurrentUser
) -> None:
    service.delete(user.id, project_id)
