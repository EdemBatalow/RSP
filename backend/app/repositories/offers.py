"""Хранилище коммерческих предложений на SQLAlchemy Core."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import delete, insert, select, update
from sqlalchemy.orm import Session

from app.domain.errors import AlreadyExistsError, ConflictError, NotFoundError
from app.domain.models import OFFER_ACTIVE, Offer
from app.models.offer import Offer as OfferTable
from app.repositories.sql import write

offers = OfferTable.__table__
COLUMNS = (
    offers.c.id, offers.c.project_id, offers.c.configuration_key, offers.c.total_price,
    offers.c.status, offers.c.valid_until, offers.c.created_at, offers.c.updated_at,
)


class SqlAlchemyOfferRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def create(
        self, *, project_id: uuid.UUID, configuration_key: str, total_price: Decimal,
        valid_until: datetime,
    ) -> Offer:
        statement = (
            insert(offers)
            .values(project_id=project_id, configuration_key=configuration_key,
                    total_price=total_price, valid_until=valid_until)
            .returning(*COLUMNS)
        )
        try:
            return Offer(**write(self.db, statement).rows[0])
        except AlreadyExistsError as error:
            # Сработал частичный уникальный индекс: второе действующее предложение.
            raise ConflictError("У проекта уже есть действующее предложение") from error

    def get_by_id(self, offer_id: uuid.UUID) -> Offer:
        row = self.db.execute(select(*COLUMNS).where(offers.c.id == offer_id)).mappings().first()
        if row is None:
            raise NotFoundError("Предложение не найдено")
        return Offer(**row)

    def list(self, *, project_id: uuid.UUID | None, limit: int, offset: int) -> list[Offer]:
        statement = select(*COLUMNS)
        if project_id is not None:
            statement = statement.where(offers.c.project_id == project_id)
        statement = (
            statement.order_by(offers.c.created_at.desc(), offers.c.id).limit(limit).offset(offset)
        )
        return [Offer(**row) for row in self.db.execute(statement).mappings()]

    def find_active(self, project_id: uuid.UUID) -> Offer | None:
        statement = select(*COLUMNS).where(
            offers.c.project_id == project_id, offers.c.status == OFFER_ACTIVE
        )
        row = self.db.execute(statement).mappings().first()
        return Offer(**row) if row is not None else None

    def change_status(self, offer_id: uuid.UUID, expected: str, status: str) -> Offer:
        """Меняет статус, только если он всё ещё равен expected (атомарно, без гонки)."""
        statement = (
            update(offers)
            .where(offers.c.id == offer_id, offers.c.status == expected)
            .values(status=status)
            .returning(*COLUMNS)
        )
        rows = write(self.db, statement).rows
        if rows:
            return Offer(**rows[0])
        current = self.get_by_id(offer_id)  # NotFoundError, если записи нет
        raise ConflictError(f"Предложение уже в статусе «{current.status}»")

    def delete(self, offer_id: uuid.UUID) -> None:
        if write(self.db, delete(offers).where(offers.c.id == offer_id)).rowcount == 0:
            raise NotFoundError("Предложение не найдено")
