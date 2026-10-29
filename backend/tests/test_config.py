"""Конфигурация приходит из .env и переменных процесса, секрет обязателен."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings


@pytest.fixture
def clean_app_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (
        "APP_NAME", "PROJECT_NAME", "APP_VERSION", "APP_ENV", "HTTP_HOST", "HTTP_PORT", "SECRET_KEY"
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
        "SECRET_KEY=local-test-secret-at-least-32-characters\n",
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
    assert any(error["loc"] == ("secret_key",) for error in missing.value.errors())
