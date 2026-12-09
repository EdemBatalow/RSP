"""Конфигурация приложения.

Все настройки читаются из переменных окружения или файла `.env` в корне backend.
Переменные процесса имеют приоритет над `.env`. JWT_SECRET обязателен (прежнее имя
SECRET_KEY тоже принимается): scripts/init_env.py создаёт .env со случайным ключом,
не попадающим в Git.

База данных выбирается так:
- задан DB_HOST — PostgreSQL, параметры берутся из DB_HOST, DB_PORT, DB_USER,
  DB_PASSWORD, DB_NAME, DB_MAX_CONNS; без DB_USER, DB_PASSWORD или DB_NAME
  приложение не запускается;
- DB_HOST не задан — строка DATABASE_URL, по умолчанию локальный файл SQLite.
"""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import AliasChoices, Field, ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- приложение ---
    project_name: str = Field(
        default="SolarCalc Pro API", validation_alias=AliasChoices("APP_NAME", "PROJECT_NAME")
    )
    app_version: str = "1.0.0"
    app_env: Literal["development", "testing", "production"] = "development"
    http_host: str = "127.0.0.1"
    http_port: int = Field(default=8000, ge=1, le=65535)
    api_v1_prefix: str = "/api/v1"
    debug: bool = True

    # --- PostgreSQL ---
    db_host: str | None = None
    db_port: int = Field(default=5432, ge=1, le=65535)
    db_user: str | None = None
    db_password: str | None = Field(default=None, repr=False)
    db_name: str | None = None
    # Предельный размер пула соединений: больше приложение не откроет.
    db_max_conns: int = Field(default=10, ge=1, le=100)

    # --- база без DB_HOST ---
    # SQLite:      sqlite:///./solarcalc.db
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'solarcalc.db').as_posix()}"

    # --- безопасность ---
    # Ключ подписи JWT: только из окружения, в коде значения по умолчанию нет.
    jwt_secret: str = Field(
        min_length=32, repr=False, validation_alias=AliasChoices("JWT_SECRET", "SECRET_KEY")
    )
    # Время жизни токена, секунды; по умолчанию две недели.
    jwt_ttl: int = Field(
        default=14 * 24 * 3600, ge=60, le=90 * 24 * 3600, validation_alias=AliasChoices("JWT_TTL")
    )
    jwt_algorithm: str = "HS256"

    # --- CORS ---
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
    )

    # --- внешние источники инсоляции ---
    nasa_power_enabled: bool = True
    nasa_power_url: str = "https://power.larc.nasa.gov/api/temporal/climatology/point"
    nasa_power_timeout: float = 12.0

    # --- каталог оборудования ---
    shop_base_url: str = "https://xn--82-jlctemcfhbdu0az3i.xn--p1ai"
    shop_display_name: str = "комфортныйдом82.рф"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        """Позволяет задавать CORS_ORIGINS строкой через запятую."""
        if isinstance(value, str):
            if value.lstrip().startswith("["):
                return json.loads(value)
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @model_validator(mode="after")
    def _require_postgres_settings(self) -> Settings:
        if not self.db_host:
            return self
        required = {"DB_USER": self.db_user, "DB_PASSWORD": self.db_password, "DB_NAME": self.db_name}
        missing = [name for name, value in required.items() if not value]
        if missing:
            raise ValueError(
                "для подключения к PostgreSQL (задан DB_HOST) не заданы переменные окружения: "
                + ", ".join(missing)
            )
        return self

    @property
    def uses_postgres(self) -> bool:
        return bool(self.db_host)

    @property
    def is_sqlite(self) -> bool:
        return not self.uses_postgres and self.database_url.startswith("sqlite")


def describe_settings_error(error: ValidationError) -> str:
    """Короткое сообщение об ошибке настроек: имя переменной и что с ней не так."""
    lines = ["[CONFIG] Приложение не запущено: проверьте переменные окружения."]
    for item in error.errors():
        name = str(item["loc"][0]).upper() if item["loc"] else ""
        message = "не задана" if item["type"] == "missing" else item["msg"].removeprefix("Value error, ")
        lines.append(f"  - {name}: {message}" if name else f"  - {message}")
    return "\n".join(lines)


@lru_cache
def get_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as error:
        raise SystemExit(describe_settings_error(error)) from None


settings = get_settings()
