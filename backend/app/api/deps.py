"""Composition root: provide repositories/services and read HTTP credentials."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.repositories.offers import SqlAlchemyOfferRepository
from app.repositories.projects import SqlAlchemyProjectRepository
from app.repositories.users import SqlAlchemyUserRepository
from app.services.auth import AuthService, UserRecord
from app.services.offers import OfferService
from app.services.projects import ProjectService

bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)]


def get_auth_service(db: DbSession) -> AuthService:
    return AuthService(SqlAlchemyUserRepository(db))


def get_project_service(db: DbSession) -> ProjectService:
    return ProjectService(SqlAlchemyProjectRepository(db))


def get_offer_service(db: DbSession) -> OfferService:
    return OfferService(SqlAlchemyOfferRepository(db), SqlAlchemyProjectRepository(db))


AuthServiceDependency = Annotated[AuthService, Depends(get_auth_service)]
OfferServiceDependency = Annotated[OfferService, Depends(get_offer_service)]
ProjectServiceDependency = Annotated[ProjectService, Depends(get_project_service)]


def get_current_user_optional(
    credentials: Credentials, service: AuthServiceDependency
) -> UserRecord | None:
    return service.current_user(credentials.credentials if credentials is not None else None)


def get_current_user(
    user: Annotated[UserRecord | None, Depends(get_current_user_optional)],
    service: AuthServiceDependency,
) -> UserRecord:
    return service.require_user(user)


def require_admin(
    user: Annotated[UserRecord, Depends(get_current_user)], service: AuthServiceDependency
) -> UserRecord:
    return service.require_admin(user)


CurrentUser = Annotated[UserRecord, Depends(get_current_user)]
OptionalUser = Annotated[UserRecord | None, Depends(get_current_user_optional)]
AdminUser = Annotated[UserRecord, Depends(require_admin)]
