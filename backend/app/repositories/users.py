"""Хранилище пользователей на SQLAlchemy Core.

Все значения передаются параметрами запроса, столбцы перечислены явно,
сгенерированные базой поля возвращаются через INSERT ... RETURNING.
"""

from __future__ import annotations

import uuid

from sqlalchemy import delete, func, insert, select
from sqlalchemy.orm import Session

from app.domain.errors import NotFoundError
from app.domain.models import User
from app.models.user import User as UserTable
from app.repositories.sql import write

users = UserTable.__table__
COLUMNS = (
    users.c.id, users.c.email, users.c.hashed_password, users.c.full_name,
    users.c.is_active, users.c.is_admin, users.c.created_at,
)


class SqlAlchemyUserRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def create(
        self, *, email: str, hashed_password: str, full_name: str | None, is_admin: bool
    ) -> User:
        statement = (
            insert(users)
            .values(email=email, hashed_password=hashed_password, full_name=full_name,
                    is_admin=is_admin)
            .returning(*COLUMNS)
        )
        return User(**write(self.db, statement).rows[0])

    def get_by_id(self, user_id: uuid.UUID) -> User:
        row = self.db.execute(select(*COLUMNS).where(users.c.id == user_id)).mappings().first()
        if row is None:
            raise NotFoundError("Пользователь не найден")
        return User(**row)

    def get_by_email(self, email: str) -> User:
        statement = select(*COLUMNS).where(func.lower(users.c.email) == email.lower())
        row = self.db.execute(statement).mappings().first()
        if row is None:
            raise NotFoundError("Пользователь не найден")
        return User(**row)

    def list(self, limit: int, offset: int) -> list[User]:
        # Сортировка по уникальному набору столбцов: страницы не пересекаются.
        statement = (
            select(*COLUMNS).order_by(users.c.created_at, users.c.id).limit(limit).offset(offset)
        )
        return [User(**row) for row in self.db.execute(statement).mappings()]

    def delete(self, user_id: uuid.UUID) -> None:
        if write(self.db, delete(users).where(users.c.id == user_id)).rowcount == 0:
            raise NotFoundError("Пользователь не найден")

    def count(self) -> int:
        return int(self.db.scalar(select(func.count()).select_from(users)) or 0)
