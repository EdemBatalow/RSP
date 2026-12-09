"""Наполнение справочника оборудования стартовыми данными.

Запуск:  python -m app.db.seed
         docker compose exec app python -m app.db.seed   (PostgreSQL в Docker Compose)
Повторный запуск безопасен: позиции сопоставляются по slug и обновляются, а не
дублируются. Флаг --reset очищает справочник перед наполнением, флаг --if-empty
наполняет только пустой справочник (так контейнер app делает при каждом старте:
чистая база получает каталог, а правки администратора не перезаписываются).

На локальной SQLite команда сама создаёт таблицы. Схему PostgreSQL создают
только SQL-миграции из каталога migrations/.
"""

from __future__ import annotations

import argparse
import sys

from sqlalchemy import delete, inspect, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.data.catalog import BATTERIES, INVERTERS, PANELS, panel_efficiency
from app.db.session import Base, SessionLocal, engine
from app.models import Battery, Inverter, SolarPanel  # noqa: F401  — регистрация моделей
from app.models import InsolationCache, Project, User  # noqa: F401


def create_tables() -> None:
    if settings.is_sqlite:
        Base.metadata.create_all(bind=engine)
        return
    missing = [table for table in Base.metadata.tables if not inspect(engine).has_table(table)]
    if missing:
        raise SystemExit(
            "Схема базы не создана: нет таблиц " + ", ".join(missing)
            + ". Сначала примените миграции: docker compose up migrate"
        )


def ensure_columns() -> None:
    """Добавляет колонки, появившиеся в моделях после создания локальной базы.

    `create_all` создаёт недостающие таблицы, но не меняет существующие: на уже
    заполненном файле SQLite новое поле молча отсутствует, и любой запрос к
    справочнику падает. Схему PostgreSQL ведут миграции, а локальную SQLite
    подтягивает та же команда, что и данные: `python -m app.db.seed`.
    """
    if not settings.is_sqlite:
        return

    expected = {
        "solar_panels": {"image_url": "VARCHAR(500)"},
        "inverters": {"image_url": "VARCHAR(500)"},
        "batteries": {"image_url": "VARCHAR(500)"},
    }

    with engine.begin() as connection:
        for table, columns in expected.items():
            existing = {
                row[1] for row in connection.exec_driver_sql(f"PRAGMA table_info({table})")
            }
            for column, ddl in columns.items():
                if column not in existing:
                    connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
                    print(f"Схема: в {table} добавлена колонка {column}")


def seed_panels(db: Session) -> tuple[int, int]:
    created = updated = 0
    for record in PANELS:
        payload = dict(record)
        payload["efficiency"] = panel_efficiency(
            int(payload["power_w"]), int(payload["width_mm"]), int(payload["height_mm"])
        )
        existing = db.scalar(select(SolarPanel).where(SolarPanel.slug == payload["slug"]))
        if existing is None:
            db.add(SolarPanel(**payload))
            created += 1
        else:
            for key, value in payload.items():
                setattr(existing, key, value)
            updated += 1
    return created, updated


def seed_inverters(db: Session) -> tuple[int, int]:
    created = updated = 0
    for record in INVERTERS:
        existing = db.scalar(select(Inverter).where(Inverter.slug == record["slug"]))
        if existing is None:
            db.add(Inverter(**record))
            created += 1
        else:
            for key, value in record.items():
                setattr(existing, key, value)
            updated += 1
    return created, updated


def seed_batteries(db: Session) -> tuple[int, int]:
    created = updated = 0
    for record in BATTERIES:
        existing = db.scalar(select(Battery).where(Battery.slug == record["slug"]))
        if existing is None:
            db.add(Battery(**record))
            created += 1
        else:
            for key, value in record.items():
                setattr(existing, key, value)
            updated += 1
    return created, updated


def reset_catalog(db: Session) -> None:
    db.execute(delete(SolarPanel))
    db.execute(delete(Inverter))
    db.execute(delete(Battery))
    db.commit()


def catalog_is_empty(db: Session) -> bool:
    return all(db.scalar(select(model.id).limit(1)) is None for model in (SolarPanel, Inverter, Battery))


def run(reset: bool = False, if_empty: bool = False) -> None:
    create_tables()
    ensure_columns()
    with SessionLocal() as db:
        if if_empty and not catalog_is_empty(db):
            print("Каталог уже заполнен — наполнение пропущено")
            return
        if reset:
            reset_catalog(db)

        panels = seed_panels(db)
        inverters = seed_inverters(db)
        batteries = seed_batteries(db)
        db.commit()

    print(f"Панели:       создано {panels[0]}, обновлено {panels[1]}")
    print(f"Инверторы:    создано {inverters[0]}, обновлено {inverters[1]}")
    print(f"Аккумуляторы: создано {batteries[0]}, обновлено {batteries[1]}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Наполнение справочника оборудования")
    parser.add_argument("--reset", action="store_true", help="очистить справочник перед наполнением")
    parser.add_argument("--if-empty", action="store_true", help="наполнить, только если справочник пуст")
    args = parser.parse_args()
    run(reset=args.reset, if_empty=args.if_empty)
    sys.exit(0)
