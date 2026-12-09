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
NAME = re.compile(r"^(\d{6})_([a-z0-9_]+)\.(up|down)\.sql$")


def read(path: Path) -> str:
    return re.sub(r"--[^\n]*", "", path.read_text(encoding="utf-8"))


def versions() -> list[str]:
    return sorted({NAME.match(path.name).group(1) for path in MIGRATIONS.glob("*.sql")})  # type: ignore[union-attr]


def migration(version: str, direction: str) -> str:
    (path,) = MIGRATIONS.glob(f"{version}_*.{direction}.sql")
    return read(path)


def created_tables(sql: str) -> dict[str, dict[str, str]]:
    """Таблица -> {столбец: строка определения} из CREATE TABLE."""
    tables = {}
    for match in re.finditer(r"CREATE TABLE (\w+) \((.*?)\n\);", sql, re.S):
        columns = {}
        for line in match.group(2).splitlines():
            line = line.strip()
            if line and not line.startswith("CONSTRAINT"):
                columns[line.split()[0]] = line
        tables[match.group(1)] = columns
    return tables


def all_up() -> str:
    return "\n".join(migration(version, "up") for version in versions())


def test_migration_files_follow_golang_migrate_naming() -> None:
    names = sorted(path.name for path in MIGRATIONS.iterdir())
    assert all(NAME.match(name) for name in names), names
    for version in versions():
        assert len(list(MIGRATIONS.glob(f"{version}_*.up.sql"))) == 1
        assert len(list(MIGRATIONS.glob(f"{version}_*.down.sql"))) == 1
    assert versions() == [f"{number:06d}" for number in range(1, len(versions()) + 1)]


def test_up_migrations_match_orm_tables_columns_and_nullability() -> None:
    tables = created_tables(all_up())
    assert set(tables) == set(Base.metadata.tables)
    for name, table in Base.metadata.tables.items():
        assert set(tables[name]) == {column.name for column in table.columns}, name
        for column in table.columns:
            definition = tables[name][column.name]
            required = "NOT NULL" in definition or "PRIMARY KEY" in definition
            assert required == (not column.nullable), f"{name}.{column.name}"


def test_every_foreign_key_column_is_indexed() -> None:
    sql = all_up()
    for table in Base.metadata.tables.values():
        for key in table.foreign_keys:
            column = key.parent.name
            assert re.search(rf"CREATE (UNIQUE )?INDEX \w+ ON {table.name} \({column}\b", sql), (
                f"нет индекса на {table.name}.{column}"
            )


def test_each_down_migration_drops_its_tables_in_reverse_order() -> None:
    for version in versions():
        dropped = re.findall(r"DROP TABLE IF EXISTS (\w+);", migration(version, "down"))
        assert dropped == list(reversed(list(created_tables(migration(version, "up"))))), version
