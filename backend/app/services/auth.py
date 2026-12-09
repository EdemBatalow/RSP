"""Authentication use cases, independent of HTTP and database storage."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.domain.errors import (
    AlreadyExistsError,
    AuthenticationError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
)
from app.domain.models import User
from app.domain.repositories import UserRepository

#: Пользователь, с которым работают сервисы и API.
UserRecord = User


@dataclass(frozen=True)
class AuthResult:
    access_token: str
    user: UserRecord


class AuthService:
    def __init__(self, users: UserRepository) -> None:
        self.users = users

    def register(self, email: str, password: str, full_name: str | None = None) -> AuthResult:
        email = email.lower()
        # The first account manages the catalog; subsequent accounts are regular users.
        is_first = self.users.count() == 0
        try:
            user = self.users.create(
                email=email,
                hashed_password=hash_password(password),
                full_name=full_name,
                is_admin=is_first,
            )
        except AlreadyExistsError as error:
            raise ConflictError("Аккаунт с такой почтой уже существует") from error
        return AuthResult(create_access_token(user.id), user)

    def login(self, email: str, password: str) -> AuthResult:
        try:
            user: User | None = self.users.get_by_email(email.lower())
        except NotFoundError:
            user = None
        if user is None or not verify_password(password, user.hashed_password):
            raise AuthenticationError("Неверная почта или пароль")
        if not user.is_active:
            raise PermissionDeniedError("Аккаунт отключён")
        return AuthResult(create_access_token(user.id), user)

    def current_user(self, access_token: str | None) -> UserRecord | None:
        if access_token is None:
            return None
        payload = decode_access_token(access_token)
        if payload is None:
            return None
        try:
            user_id = uuid.UUID(str(payload.get("sub")))
        except (ValueError, TypeError):
            return None
        try:
            user = self.users.get_by_id(user_id)
        except NotFoundError:
            return None
        return user if user.is_active else None

    @staticmethod
    def require_user(user: UserRecord | None) -> UserRecord:
        if user is None:
            raise AuthenticationError("Требуется авторизация")
        return user

    @staticmethod
    def require_admin(user: UserRecord) -> UserRecord:
        if not user.is_admin:
            raise PermissionDeniedError("Недостаточно прав")
        return user
