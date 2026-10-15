"""Сохранённые проекты пользователя."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.models.project import Project
from app.schemas.project import ProjectCreate, ProjectOut, ProjectSummary, ProjectUpdate

router = APIRouter(prefix="/projects", tags=["Проекты"])


def _summary(project: Project) -> ProjectSummary:
    result = project.calculation_result or {}
    array = result.get("array") or {}
    battery = result.get("battery") or {}
    generation = result.get("generation") or {}
    budget = result.get("budget") or {}

    return ProjectSummary(
        id=project.id,
        title=project.title,
        created_at=project.created_at,
        updated_at=project.updated_at,
        array_power_kw=array.get("power_kw"),
        battery_nominal_kwh=battery.get("nominal_kwh"),
        annual_generation_kwh=generation.get("annual_kwh"),
        total_budget=budget.get("total"),
    )


def _get_owned(db: DbSession, user: CurrentUser, project_id: uuid.UUID) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Проект не найден")
    return project


@router.get("", response_model=list[ProjectSummary], summary="Список проектов")
def list_projects(db: DbSession, user: CurrentUser) -> list[ProjectSummary]:
    projects = db.scalars(
        select(Project).where(Project.user_id == user.id).order_by(Project.updated_at.desc())
    ).all()
    return [_summary(project) for project in projects]


@router.post(
    "", response_model=ProjectOut, status_code=status.HTTP_201_CREATED, summary="Сохранить проект"
)
def create_project(payload: ProjectCreate, db: DbSession, user: CurrentUser) -> Project:
    project = Project(user_id=user.id, **payload.model_dump())
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@router.get("/{project_id}", response_model=ProjectOut, summary="Проект")
def get_project(project_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Project:
    return _get_owned(db, user, project_id)


@router.patch("/{project_id}", response_model=ProjectOut, summary="Обновить проект")
def update_project(
    project_id: uuid.UUID, payload: ProjectUpdate, db: DbSession, user: CurrentUser
) -> Project:
    project = _get_owned(db, user, project_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    db.commit()
    db.refresh(project)
    return project


@router.post("/{project_id}/duplicate", response_model=ProjectOut, summary="Дублировать проект")
def duplicate_project(project_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Project:
    source = _get_owned(db, user, project_id)
    copy = Project(
        user_id=user.id,
        title=f"{source.title} — копия",
        input_data=source.input_data,
        calculation_result=source.calculation_result,
        equipment_selection=source.equipment_selection,
        roof_layout=source.roof_layout,
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return copy


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Удалить проект",
)
def delete_project(project_id: uuid.UUID, db: DbSession, user: CurrentUser) -> None:
    project = _get_owned(db, user, project_id)
    db.delete(project)
    db.commit()
