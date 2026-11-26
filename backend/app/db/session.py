"""Подключение к базе и сессии SQLAlchemy.

С PostgreSQL приложение работает через пул соединений ограниченного размера:
соединения открываются один раз и переиспользуются между запросами.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable, Generator
from typing import Any

from sqlalchemy import JSON, Engine, create_engine, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import URL
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import Settings, settings

logger = logging.getLogger("solarcalc.database")

#: Сколько раз приложение пробует подключиться к базе при старте.
CONNECT_ATTEMPTS = 10


def database_url(config: Settings) -> URL | str:
    """Строка подключения. URL.create экранирует спецсимволы пароля и скрывает его в логах."""
    if config.uses_postgres:
        return URL.create(
            "postgresql+psycopg",
            username=config.db_user,
            password=config.db_password,
            host=config.db_host,
            port=config.db_port,
            database=config.db_name,
        )
    return config.database_url


def engine_options(config: Settings) -> dict[str, Any]:
    if config.is_sqlite:
        # SQLite по умолчанию запрещает работу соединения из другого потока,
        # а FastAPI обслуживает запросы в пуле потоков.
        return {"connect_args": {"check_same_thread": False}}
    return {
        "pool_size": config.db_max_conns,  # постоянных соединений в пуле
        "max_overflow": 0,                 # сверх пула не открывать: жёсткий предел
        "pool_timeout": 10,                # сколько секунд ждать свободное соединение
        "pool_recycle": 30 * 60,           # пересоздавать соединения старше 30 минут
        "connect_args": {"connect_timeout": 3},
    }


engine = create_engine(
    database_url(settings),
    echo=False,
    pool_pre_ping=True,  # перед выдачей из пула проверить, что соединение живо
    **engine_options(settings),
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

# JSONB на PostgreSQL, обычный JSON на SQLite — модели остаются переносимыми.
JSONType = JSON().with_variant(JSONB, "postgresql")


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def wait_for_database(
    target: Engine = engine,
    attempts: int = CONNECT_ATTEMPTS,
    delay: float = 1.0,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Ждёт готовности базы при старте: СУБД может подниматься дольше приложения.

    Пауза растёт линейно: 1 с, 2 с, 3 с... После последней неудачной попытки
    поднимается RuntimeError, и приложение завершает запуск.
    """
    for attempt in range(1, attempts + 1):
        try:
            with target.connect() as connection:
                connection.execute(text("SELECT 1"))
        except OperationalError as error:
            if attempt == attempts:
                raise RuntimeError(
                    f"База данных недоступна после {attempts} попыток подключения"
                ) from error
            wait = delay * attempt
            reason = str(error.orig).strip().splitlines()[0] if error.orig else error
            logger.warning(
                "[DATABASE] Попытка %d/%d не удалась: %s. Повтор через %.0f с",
                attempt, attempts, reason, wait,
            )
            sleep(wait)
        else:
            url = target.url
            logger.info(
                "[DATABASE] Подключение к %s://%s:%s/%s установлено (попытка %d)",
                url.get_backend_name(), url.host, url.port, url.database, attempt,
            )
            return
