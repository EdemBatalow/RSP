"""SQLAlchemy-адаптер кэша солнечной радиации."""

import logging

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.insolation import InsolationCache

logger = logging.getLogger(__name__)


class SqlAlchemyInsolationCacheRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def read(self, latitude: float, longitude: float) -> list[float] | None:
        try:
            rows = self.session.scalars(
                select(InsolationCache)
                .where(InsolationCache.latitude == latitude, InsolationCache.longitude == longitude)
                .order_by(InsolationCache.month)
            ).all()
            if [row.month for row in rows] != list(range(1, 13)):
                return None
            return [float(row.avg_kwh_per_m2) for row in rows]
        except SQLAlchemyError:
            self.session.rollback()
            logger.warning("Не удалось прочитать кэш инсоляции", exc_info=True)
            return None

    def write(self, latitude: float, longitude: float, values: list[float], source: str) -> None:
        try:
            existing = {
                row.month: row for row in self.session.scalars(
                    select(InsolationCache).where(
                        InsolationCache.latitude == latitude, InsolationCache.longitude == longitude,
                    )
                ).all()
            }
            for month, value in enumerate(values, start=1):
                row = existing.get(month)
                if row is None:
                    self.session.add(InsolationCache(
                        latitude=latitude, longitude=longitude, month=month,
                        avg_kwh_per_m2=round(value, 3), source=source,
                    ))
                else:
                    row.avg_kwh_per_m2 = round(value, 3)
                    row.source = source
            self.session.commit()
        except SQLAlchemyError:
            self.session.rollback()
            logger.warning("Не удалось записать кэш инсоляции", exc_info=True)
