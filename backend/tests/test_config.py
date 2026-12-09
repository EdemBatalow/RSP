"""Конфигурация приходит из .env и переменных процесса, секрет обязателен."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings, describe_settings_error
from app.db.session import database_url, engine_options

SECRET = "local-test-secret-at-least-32-characters"
DB_VARIABLES = ("DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME", "DB_MAX_CONNS", "DATABASE_URL")


@pytest.fixture
def clean_app_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (
        "APP_NAME", "PROJECT_NAME", "APP_VERSION", "APP_ENV", "HTTP_HOST", "HTTP_PORT", "JWT_SECRET", "SECRET_KEY", "JWT_TTL",
        *DB_VARIABLES,
    ):
        monkeypatch.delenv(name, raising=False)


def test_environment_overrides_env_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "APP_NAME=SolarCalc file settings\n"
        "APP_VERSION=2.3.4\n"
        "APP_ENV=testing\n"
        "HTTP_PORT=8123\n"
        "JWT_SECRET=local-test-secret-at-least-32-characters\n",
        encoding="utf-8",
    )
    from_file = Settings(_env_file=env_file)
    assert from_file.project_name == "SolarCalc file settings"
    assert from_file.app_version == "2.3.4"
    assert from_file.app_env == "testing"
    assert from_file.http_port == 8123

    monkeypatch.setenv("APP_NAME", "SolarCalc process settings")
    monkeypatch.setenv("HTTP_PORT", "8124")
    from_process = Settings(_env_file=env_file)
    assert from_process.project_name == "SolarCalc process settings"
    assert from_process.http_port == 8124
    assert from_process.app_version == "2.3.4"


def test_secret_has_no_source_code_default(clean_app_environment: None) -> None:
    with pytest.raises(ValidationError) as missing:
        Settings(_env_file=None)
    assert any(error["loc"] == ("JWT_SECRET",) for error in missing.value.errors())


def test_missing_secret_is_reported_by_variable_name(clean_app_environment: None) -> None:
    with pytest.raises(ValidationError) as missing:
        Settings(_env_file=None)
    assert "JWT_SECRET: не задана" in describe_settings_error(missing.value)


def test_without_db_host_local_sqlite_is_used(
    monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    monkeypatch.setenv("JWT_SECRET", SECRET)
    config = Settings(_env_file=None)
    assert config.is_sqlite and not config.uses_postgres
    assert engine_options(config) == {"connect_args": {"check_same_thread": False}}


def test_db_host_requires_user_password_and_name(
    monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    monkeypatch.setenv("JWT_SECRET", SECRET)
    monkeypatch.setenv("DB_HOST", "db")
    monkeypatch.setenv("DB_USER", "solarcalc")
    with pytest.raises(ValidationError) as missing:
        Settings(_env_file=None)
    assert "не заданы переменные окружения: DB_PASSWORD, DB_NAME" in describe_settings_error(missing.value)


def test_postgres_connection_uses_bounded_pool_and_escapes_password(
    monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    values = {
        "JWT_SECRET": SECRET, "DB_HOST": "db", "DB_USER": "solarcalc",
        "DB_PASSWORD": "p@ss:word/1", "DB_NAME": "solarcalc", "DB_MAX_CONNS": "7",
    }
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    config = Settings(_env_file=None)

    url = database_url(config)
    assert config.uses_postgres and not config.is_sqlite
    assert (url.drivername, url.host, url.port, url.database) == ("postgresql+psycopg", "db", 5432, "solarcalc")
    assert url.password == "p@ss:word/1"
    assert "p%40ss%3Aword%2F1" in url.render_as_string(hide_password=False)
    assert "p@ss" not in str(url)  # в логах пароль скрыт
    options = engine_options(config)
    assert options["pool_size"] == 7
    assert options["max_overflow"] == 0


def test_pool_size_must_be_positive(
    monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    for name, value in {"JWT_SECRET": SECRET, "DB_MAX_CONNS": "0"}.items():
        monkeypatch.setenv(name, value)
    with pytest.raises(ValidationError) as invalid:
        Settings(_env_file=None)
    assert "DB_MAX_CONNS" in describe_settings_error(invalid.value)


def test_jwt_settings_come_from_environment(
    monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    monkeypatch.setenv("JWT_SECRET", SECRET)
    monkeypatch.setenv("JWT_TTL", "3600")
    config = Settings(_env_file=None)
    assert config.jwt_secret == SECRET and config.jwt_ttl == 3600
    assert SECRET not in repr(config)


def test_legacy_secret_key_name_is_still_accepted(
    monkeypatch: pytest.MonkeyPatch, clean_app_environment: None
) -> None:
    monkeypatch.setenv("SECRET_KEY", SECRET)
    assert Settings(_env_file=None).jwt_secret == SECRET
