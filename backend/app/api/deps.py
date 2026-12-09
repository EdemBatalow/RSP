"""Composition root: provide repositories/services and read HTTP credentials."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.domain.models import Actor
from app.repositories.offers import SqlAlchemyOfferRepository
from app.repositories.projects import SqlAlchemyProjectRepository
from app.repositories.users import SqlAlchemyUserRepository
from app.services.auth import AuthService, UserRecord
from app.services.offers import OfferService
from app.services.projects import ProjectService

#: Схема bearerAuth в OpenAPI. auto_error=False: отсутствие токена превращается в 401
#: единого формата в AuthService, а не в стандартный ответ FastAPI.
bearer_scheme = HTTPBearer(
    auto_error=False, scheme_name="bearerAuth", bearerFormat="JWT",
    description="JWT из POST /api/v1/auth/login: Authorization: Bearer <token>",
)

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


def get_current_user(
    request: Request, credentials: Credentials, service: AuthServiceDependency
) -> UserRecord:
    """Проверяет Bearer-токен (подпись, срок) и кладёт userId и role в контекст запроса."""
    user = service.authenticate(credentials.credentials if credentials is not None else None)
    request.state.user_id = str(user.id)
    request.state.role = user.role
    return user


def get_current_actor(user: Annotated[UserRecord, Depends(get_current_user)]) -> Actor:
    return AuthService.actor(user)


def require_admin(actor: Annotated[Actor, Depends(get_current_actor)]) -> Actor:
    """RBAC: администрирование каталога — только роль admin, иначе 403."""
    return AuthService.require_admin(actor)


CurrentUser = Annotated[UserRecord, Depends(get_current_user)]
CurrentActor = Annotated[Actor, Depends(get_current_actor)]
AdminUser = Annotated[Actor, Depends(require_admin)]
