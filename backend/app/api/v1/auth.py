"""HTTP endpoints for registration and authentication."""

from __future__ import annotations

from fastapi import APIRouter, status

from app.api.deps import AuthServiceDependency, CurrentUser
from app.api.openapi import CONFLICT
from app.schemas.auth import Token, UserCreate, UserLogin, UserOut
from app.services.auth import UserRecord

router = APIRouter(prefix="/auth", tags=["Авторизация"])


@router.post(
    "/register",
    response_model=Token,
    status_code=status.HTTP_201_CREATED,
    summary="Регистрация",
    responses=CONFLICT,
)
def register(payload: UserCreate, service: AuthServiceDependency) -> Token:
    result = service.register(str(payload.email), payload.password, payload.full_name)
    return Token(access_token=result.access_token, user=UserOut.model_validate(result.user))


@router.post("/login", response_model=Token, summary="Вход")
def login(payload: UserLogin, service: AuthServiceDependency) -> Token:
    result = service.login(str(payload.email), payload.password)
    return Token(access_token=result.access_token, user=UserOut.model_validate(result.user))


@router.get("/me", response_model=UserOut, summary="Текущий пользователь")
def me(user: CurrentUser) -> UserRecord:
    return user
