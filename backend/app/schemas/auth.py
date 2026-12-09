from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.base import RequestModel


class UserCreate(RequestModel):
    email: EmailStr = Field(max_length=320)
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=200)


class UserLogin(RequestModel):
    email: EmailStr = Field(max_length=320)
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    """Данные пользователя без пароля и его хеша."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str | None
    role: Literal["user", "admin"]
    is_admin: bool
    created_at: datetime


class Token(BaseModel):
    """Ответ регистрации и входа: JWT (claims sub/userId, role, iat, exp) и данные пользователя."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Время жизни токена, секунды (JWT_TTL)")
    user: UserOut
