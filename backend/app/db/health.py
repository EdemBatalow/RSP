"""Проверка доступности базы данных для health check."""

from __future__ import annotations

import logging

from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

logger = logging.getLogger("solarcalc.database")


class EngineDatabaseProbe:
    """Выполняет `SELECT 1` через пул соединений приложения."""

    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def is_available(self) -> bool:
        try:
            with self.engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError as error:
            reason = str(getattr(error, "orig", None) or error).strip().splitlines()[0]
            logger.warning("[HEALTH] База данных недоступна: %s", reason)
            return False
        return True
