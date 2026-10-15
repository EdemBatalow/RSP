"""Конфигурация приложения.

Все настройки читаются из переменных окружения или файла `.env` в корне backend.
Значения по умолчанию рассчитаны на локальный запуск без внешних зависимостей:
база — SQLite-файл рядом с проектом, никаких секретов задавать не требуется.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- приложение ---
    project_name: str = "SolarCalc Pro API"
    app_version: str = "1.0.0"
    api_v1_prefix: str = "/api/v1"
    debug: bool = True

    # --- база данных ---
    # PostgreSQL:  postgresql+psycopg://user:pass@localhost:5432/solarcalc
    # SQLite:      sqlite:///./solarcalc.db
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'solarcalc.db').as_posix()}"

    # --- безопасность ---
    secret_key: str = "dev-secret-change-me-in-production"
    access_token_expire_minutes: int = 60 * 24 * 14  # две недели
    jwt_algorithm: str = "HS256"

    # --- CORS ---
    cors_origins: list[str] = Field(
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
        if isinstance(value, str) and not value.startswith("["):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
