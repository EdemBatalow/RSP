"""Тестовая база для интеграционных тестов.

TEST_DATABASE_URL задан — PostgreSQL: база создаётся при необходимости, схема
пересоздаётся настоящими SQL-миграциями из каталога migrations/. Не задан —
SQLite в памяти со схемой из моделей и включёнными внешними ключами.
"""

from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.pool import StaticPool

from app import models  # noqa: F401  — регистрация таблиц
from app.db.session import Base

MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations"
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


def postgres_engine(url: str) -> Engine:
    target = make_url(url)
    admin = create_engine(target.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        exists = connection.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :name"), {"name": target.database}
        ).scalar()
        if not exists:
            # Имя базы берётся из конфигурации теста, а не из пользовательского ввода.
            connection.exec_driver_sql(f'CREATE DATABASE "{target.database}"')
    admin.dispose()

    engine = create_engine(target)
    raw = engine.raw_connection()
    try:
        connection = raw.driver_connection
        connection.autocommit = True
        connection.execute("DROP SCHEMA public CASCADE")
        connection.execute("CREATE SCHEMA public")
        for path in sorted(MIGRATIONS.glob("*.up.sql")):
            connection.execute(path.read_text(encoding="utf-8"))
    finally:
        raw.close()
    return engine


def sqlite_engine() -> Engine:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )

    @event.listens_for(engine, "connect")
    def _foreign_keys(connection, _record) -> None:  # noqa: ANN001
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    return engine


def make_engine() -> Engine:
    return postgres_engine(TEST_DATABASE_URL) if TEST_DATABASE_URL else sqlite_engine()


def clear(engine: Engine) -> None:
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())
