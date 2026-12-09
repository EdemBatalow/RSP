"""HTTP endpoints for registration and authentication."""

from __future__ import annotations

from fastapi import APIRouter, status

from app.api.deps import AuthServiceDependency, CurrentUser
from app.api.openapi import CONFLICT
from app.schemas.auth import Token, UserCreate, UserLogin, UserOut
from app.services.auth import AuthResult, UserRecord

router = APIRouter(prefix="/auth", tags=["Авторизация"])


def token_response(result: AuthResult) -> Token:
    return Token(
        access_token=result.access_token, expires_in=result.expires_in,
        user=UserOut.model_validate(result.user),
    )


@router.post(
    "/register",
    response_model=Token,
    status_code=status.HTTP_201_CREATED,
    summary="Регистрация",
    responses=CONFLICT,
)
def register(payload: UserCreate, service: AuthServiceDependency) -> Token:
    """Новый аккаунт получает роль user (первый в пустой базе — admin) и сразу токен."""
    return token_response(service.register(str(payload.email), payload.password, payload.full_name))


@router.post("/login", response_model=Token, summary="Вход", responses={401: {"description": "Неверная почта или пароль: UNAUTHORIZED"}})
def login(payload: UserLogin, service: AuthServiceDependency) -> Token:
    return token_response(service.login(str(payload.email), payload.password))


@router.get("/me", response_model=UserOut, summary="Текущий пользователь")
def me(user: CurrentUser) -> UserRecord:
    return user
