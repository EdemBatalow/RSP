from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base, JSONType

if TYPE_CHECKING:
    from app.models.user import User


class Project(Base):
    """Сохранённый расчёт.

    Хранит ввод пользователя, результат расчёта и раскладку панелей единым JSON —
    структура расчёта эволюционирует чаще, чем стоит менять схему таблицы.
    """

    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="Новый расчёт")

    input_data: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    calculation_result: Mapped[dict[str, Any] | None] = mapped_column(JSONType)
    equipment_selection: Mapped[dict[str, Any] | None] = mapped_column(JSONType)
    roof_layout: Mapped[dict[str, Any] | None] = mapped_column(JSONType)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    user: Mapped["User"] = relationship(back_populates="projects")
