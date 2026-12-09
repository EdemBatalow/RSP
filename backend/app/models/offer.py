from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class Offer(Base):
    """Коммерческое предложение по проекту. Схему в PostgreSQL создаёт миграция 000002."""

    __tablename__ = "offers"
    __table_args__ = (
        CheckConstraint("total_price > 0", name="chk_offers_price"),
        CheckConstraint(
            "status IN ('active', 'cancelled', 'expired')", name="chk_offers_status"
        ),
        CheckConstraint("valid_until > created_at", name="chk_offers_validity"),
        Index("idx_offers_project_created", "project_id", "created_at"),
        # Одно действующее предложение на проект: защита от гонки «проверка — действие».
        Index(
            "uq_offers_active_project", "project_id", unique=True,
            sqlite_where=text("status = 'active'"), postgresql_where=text("status = 'active'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("projects.id", ondelete="RESTRICT"), nullable=False
    )
    configuration_key: Mapped[str] = mapped_column(String(40), nullable=False, default="recommended")
    total_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
