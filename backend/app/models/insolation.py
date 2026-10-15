from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, Index, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class InsolationCache(Base):
    """Кэш помесячной инсоляции, чтобы не ходить во внешние API на каждый расчёт.

    Координаты округляются до 0.25° — этого достаточно: приход солнечной радиации
    на таком масштабе меняется в пределах погрешности модели.
    """

    __tablename__ = "insolation_cache"
    __table_args__ = (
        Index("ix_insolation_point", "latitude", "longitude", "month", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    latitude: Mapped[float] = mapped_column(Numeric(6, 2), nullable=False)
    longitude: Mapped[float] = mapped_column(Numeric(6, 2), nullable=False)
    month: Mapped[int] = mapped_column(Integer, nullable=False)  # 1..12
    avg_kwh_per_m2: Mapped[float] = mapped_column(Numeric(6, 3), nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="model")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
