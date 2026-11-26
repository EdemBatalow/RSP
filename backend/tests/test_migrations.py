"""SQL-миграции совпадают с моделями SQLAlchemy, которыми пользуется приложение.

Схему PostgreSQL создают только миграции, поэтому расхождение с моделями
проявилось бы ошибкой уже на работающем сервере. Тест ловит его раньше.
"""

from __future__ import annotations

import re
from pathlib import Path

from app import models  # noqa: F401  — регистрация таблиц в метаданных
from app.db.session import Base

MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations"


def read(name: str) -> str:
    sql = (MIGRATIONS / name).read_text(encoding="utf-8")
    return re.sub(r"--[^\n]*", "", sql)


UP = read("000001_init_schema.up.sql")
DOWN = read("000001_init_schema.down.sql")


def created_tables() -> dict[str, dict[str, str]]:
    """Таблица -> {столбец: строка определения} из CREATE TABLE в up-миграции."""
    tables = {}
    for match in re.finditer(r"CREATE TABLE (\w+) \((.*?)\n\);", UP, re.S):
        columns = {}
        for line in match.group(2).splitlines():
            line = line.strip()
            if line and not line.startswith("CONSTRAINT"):
                columns[line.split()[0]] = line
        tables[match.group(1)] = columns
    return tables


def test_migration_files_follow_golang_migrate_naming() -> None:
    names = sorted(path.name for path in MIGRATIONS.iterdir())
    assert names == ["000001_init_schema.down.sql", "000001_init_schema.up.sql"]


def test_up_migration_matches_orm_tables_columns_and_nullability() -> None:
    tables = created_tables()
    assert set(tables) == set(Base.metadata.tables)
    for name, table in Base.metadata.tables.items():
        assert set(tables[name]) == {column.name for column in table.columns}, name
        for column in table.columns:
            definition = tables[name][column.name]
            required = "NOT NULL" in definition or "PRIMARY KEY" in definition
            assert required == (not column.nullable), f"{name}.{column.name}"


def test_every_foreign_key_column_is_indexed() -> None:
    for table in Base.metadata.tables.values():
        for key in table.foreign_keys:
            column = key.parent.name
            assert re.search(rf"CREATE INDEX \w+ ON {table.name} \({column}\b", UP), (
                f"нет индекса на {table.name}.{column}"
            )


def test_down_migration_drops_tables_in_reverse_order() -> None:
    dropped = re.findall(r"DROP TABLE IF EXISTS (\w+);", DOWN)
    assert dropped == list(reversed(list(created_tables())))
