"""HTTP endpoints for saved projects."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import CurrentActor, ProjectServiceDependency
from app.api.openapi import CONFLICT
from app.core.config import settings
from app.schemas.project import ProjectCreate, ProjectOut, ProjectReplace, ProjectSummary, ProjectUpdate
from app.services.projects import DEFAULT_LIMIT, MAX_LIMIT, ProjectRecord, ProjectSummaryRecord

router = APIRouter(prefix="/projects", tags=["Проекты"])

Limit = Annotated[int, Query(ge=1, le=MAX_LIMIT, description="Размер страницы, 1–100")]
Offset = Annotated[int, Query(ge=0, description="Сколько записей пропустить")]


@router.get("", response_model=list[ProjectSummary], summary="Список проектов")
def list_projects(
    service: ProjectServiceDependency, actor: CurrentActor,
    limit: Limit = DEFAULT_LIMIT, offset: Offset = 0,
) -> list[ProjectSummaryRecord]:
    return service.list_for_owner(actor.user_id, limit, offset)


@router.post(
    "", response_model=ProjectOut, status_code=status.HTTP_201_CREATED, summary="Сохранить проект"
)
def create_project(
    payload: ProjectCreate, response: Response, service: ProjectServiceDependency, actor: CurrentActor
) -> ProjectRecord:
    project = service.create(actor.user_id, payload.model_dump())
    response.headers["Location"] = f"{settings.api_v1_prefix}/projects/{project.id}"
    return project


@router.get("/{project_id}", response_model=ProjectOut, summary="Проект")
def get_project(
    project_id: uuid.UUID, service: ProjectServiceDependency, actor: CurrentActor
) -> ProjectRecord:
    return service.get_owned(actor, project_id)


@router.put("/{project_id}", response_model=ProjectOut, summary="Заменить проект целиком")
def replace_project(
    project_id: uuid.UUID, payload: ProjectReplace, service: ProjectServiceDependency, actor: CurrentActor
) -> ProjectRecord:
    return service.update(actor, project_id, payload.model_dump())


@router.patch("/{project_id}", response_model=ProjectOut, summary="Обновить проект")
def update_project(
    project_id: uuid.UUID, payload: ProjectUpdate, service: ProjectServiceDependency, actor: CurrentActor
) -> ProjectRecord:
    return service.update(actor, project_id, payload.model_dump(exclude_unset=True))


@router.post("/{project_id}/duplicate", response_model=ProjectOut, summary="Дублировать проект")
def duplicate_project(
    project_id: uuid.UUID, service: ProjectServiceDependency, actor: CurrentActor
) -> ProjectRecord:
    return service.duplicate(actor, project_id)


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Удалить проект",
    responses=CONFLICT,
)
def delete_project(
    project_id: uuid.UUID, service: ProjectServiceDependency, actor: CurrentActor
) -> None:
    service.delete(actor, project_id)
