"""Authentication use cases, independent of HTTP and database storage."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from app.core.security import (
    access_token_ttl, create_access_token, decode_access_token, hash_password, verify_password,
)
from app.domain.errors import (
    AlreadyExistsError,
    AuthenticationError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
)
from app.domain.models import ROLE_ADMIN, Actor, User
from app.domain.repositories import UserRepository

#: Пользователь, с которым работают сервисы и API.
UserRecord = User


@dataclass(frozen=True)
class AuthResult:
    access_token: str
    user: UserRecord
    expires_in: int


INVALID_CREDENTIALS = "Неверная почта или пароль"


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
        return self._issue(user)

    def login(self, email: str, password: str) -> AuthResult:
        try:
            user: User | None = self.users.get_by_email(email.lower())
        except NotFoundError:
            user = None
        # Одно сообщение и для неизвестной почты, и для неверного пароля: по ответу нельзя
        # узнать, зарегистрирован ли адрес.
        if user is None or not verify_password(password, user.hashed_password):
            raise AuthenticationError(INVALID_CREDENTIALS)
        if not user.is_active:
            raise PermissionDeniedError("Аккаунт отключён")
        return self._issue(user)

    def authenticate(self, access_token: str | None) -> UserRecord:
        """Пользователь по токену; нет токена, подпись или срок неверны, аккаунта нет — 401."""
        if not access_token:
            raise AuthenticationError("Требуется авторизация: передайте заголовок Authorization: Bearer <token>")
        payload = decode_access_token(access_token)
        if payload is None:
            raise AuthenticationError("Недействительный или просроченный токен")
        try:
            user = self.users.get_by_id(uuid.UUID(str(payload["sub"])))
        except (ValueError, NotFoundError):
            raise AuthenticationError("Недействительный или просроченный токен") from None
        if not user.is_active:
            raise AuthenticationError("Аккаунт отключён")
        return user

    @staticmethod
    def actor(user: UserRecord) -> Actor:
        # Роль берётся из базы, а не только из токена: снятие прав действует сразу.
        return Actor(user_id=user.id, role=user.role)

    @staticmethod
    def require_admin(actor: Actor) -> Actor:
        if actor.role != ROLE_ADMIN:
            raise PermissionDeniedError("Операция доступна только администратору")
        return actor

    @staticmethod
    def _issue(user: UserRecord) -> AuthResult:
        return AuthResult(create_access_token(user.id, user.role), user, access_token_ttl())
