"""Хеширование паролей и выпуск JWT."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt

from app.core.config import settings

# bcrypt принимает не более 72 байт пароля; всё, что длиннее, молча отбрасывается.
_BCRYPT_MAX_BYTES = 72


def _normalize(password: str) -> bytes:
    return password.encode("utf-8")[:_BCRYPT_MAX_BYTES]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_normalize(password), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(_normalize(password), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def access_token_ttl() -> int:
    """Время жизни токена, секунды (JWT_TTL)."""
    return settings.jwt_ttl


def create_access_token(user_id: uuid.UUID, role: str, ttl_seconds: int | None = None) -> str:
    """Подписанный токен: кто (sub/userId), с какой ролью и до какого времени.

    Полезная нагрузка JWT не шифруется, поэтому секретов в ней нет.
    """
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "userId": str(user_id),
        "role": role,
        "iat": now,
        "exp": now + timedelta(seconds=ttl_seconds or access_token_ttl()),
        "type": "access",
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any] | None:
    """Проверяет подпись, срок действия и обязательные поля; при любой ошибке — None."""
    try:
        payload = jwt.decode(
            token, settings.jwt_secret, algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.PyJWTError:
        return None
    return payload if payload.get("type") == "access" else None
