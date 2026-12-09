"""Интерфейсы хранилищ. Реализации — в app/repositories, сервисы знают только эти протоколы.

Методы чтения по идентификатору поднимают NotFoundError, а не возвращают None:
вызывающему коду не нужно помнить о проверке, и ошибка одинакова для всех хранилищ.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from datetime import datetime
from decimal import Decimal
from typing import Any, Protocol

from app.domain.models import Offer, Project, User


class UserRepository(Protocol):
    def create(
        self, *, email: str, hashed_password: str, full_name: str | None, is_admin: bool
    ) -> User: ...

    def get_by_id(self, user_id: uuid.UUID) -> User: ...

    def get_by_email(self, email: str) -> User: ...

    def list(self, limit: int, offset: int) -> list[User]: ...

    def delete(self, user_id: uuid.UUID) -> None: ...

    def count(self) -> int: ...


class ProjectRepository(Protocol):
    def create(self, user_id: uuid.UUID, data: Mapping[str, Any]) -> Project: ...

    def get_by_id(self, project_id: uuid.UUID) -> Project: ...

    def list(self, *, user_id: uuid.UUID | None, limit: int, offset: int) -> list[Project]: ...

    def update(self, project_id: uuid.UUID, changes: Mapping[str, Any]) -> Project: ...

    def delete(self, project_id: uuid.UUID) -> None: ...


class OfferRepository(Protocol):
    def create(
        self, *, project_id: uuid.UUID, configuration_key: str, total_price: Decimal,
        valid_until: datetime,
    ) -> Offer: ...

    def get_by_id(self, offer_id: uuid.UUID) -> Offer: ...

    def list(self, *, project_id: uuid.UUID | None, limit: int, offset: int) -> list[Offer]: ...

    def find_active(self, project_id: uuid.UUID) -> Offer | None: ...

    def change_status(self, offer_id: uuid.UUID, expected: str, status: str) -> Offer: ...

    def delete(self, offer_id: uuid.UUID) -> None: ...
