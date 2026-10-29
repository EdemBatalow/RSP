"""Authentication use cases, independent of HTTP and database storage."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from app.core.errors import AuthenticationError, ConflictError, PermissionDeniedError
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password


class UserRecord(Protocol):
    id: uuid.UUID
    email: str
    hashed_password: str
    full_name: str | None
    is_active: bool
    is_admin: bool
    created_at: datetime


class UserRepository(Protocol):
    def get(self, user_id: uuid.UUID) -> UserRecord | None: ...

    def find_by_email(self, email: str) -> UserRecord | None: ...

    def count(self) -> int: ...

    def create(
        self, *, email: str, hashed_password: str, full_name: str | None, is_admin: bool
    ) -> UserRecord: ...


@dataclass(frozen=True)
class AuthResult:
    access_token: str
    user: UserRecord


class AuthService:
    def __init__(self, users: UserRepository) -> None:
        self.users = users

    def register(self, email: str, password: str, full_name: str | None = None) -> AuthResult:
        email = email.lower()
        if self.users.find_by_email(email) is not None:
            raise ConflictError("Аккаунт с такой почтой уже существует")

        # The first account manages the catalog; subsequent accounts are regular users.
        is_first = self.users.count() == 0
        user = self.users.create(
            email=email,
            hashed_password=hash_password(password),
            full_name=full_name,
            is_admin=is_first,
        )
        return AuthResult(create_access_token(user.id), user)

    def login(self, email: str, password: str) -> AuthResult:
        user = self.users.find_by_email(email.lower())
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
        user = self.users.get(user_id)
        return user if user is not None and user.is_active else None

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
