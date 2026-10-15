"""Источники данных по приходу солнечной радиации.

Порядок получения помесячной инсоляции для точки:

1. Кэш в базе (`insolation_cache`) — 12 строк на округлённые координаты.
2. NASA POWER (климатология ALLSKY_SFC_SW_DWN) — если включена и доступна сеть.
3. Собственная модель `Kt · H0` по климатическому профилю региона.

Результат любого из путей записывается в кэш, поэтому медленная попытка обращения
к внешнему API происходит для точки один раз.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

import httpx
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.data.regions import Region, clearness_profile, nearest_region
from app.models.insolation import InsolationCache
from app.services.solar_geometry import DAYS_IN_MONTH, monthly_extraterrestrial

logger = logging.getLogger(__name__)

CACHE_PRECISION = 0.25  # округление координат сетки кэша, градусы
MONTH_KEYS = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")


@dataclass
class InsolationProfile:
    latitude: float
    longitude: float
    monthly_ghi: list[float]  # кВт·ч/м² в сутки, горизонтальная площадка
    source: str  # nasa | model | cache
    region: Region | None = field(default=None)

    @property
    def annual_ghi(self) -> float:
        """Годовая сумма прихода на горизонталь, кВт·ч/м²."""
        return round(
            sum(value * DAYS_IN_MONTH[index] for index, value in enumerate(self.monthly_ghi)), 1
        )

    @property
    def average_daily(self) -> float:
        return round(self.annual_ghi / 365.0, 2)


def snap(value: float) -> float:
    return round(round(value / CACHE_PRECISION) * CACHE_PRECISION, 2)


def model_monthly_ghi(latitude: float, profile_key: str) -> list[float]:
    """Модельная инсоляция: внеатмосферный приход, умноженный на индекс ясности."""
    extraterrestrial = monthly_extraterrestrial(latitude)
    clearness = clearness_profile(profile_key)
    return [round(h0 * kt, 3) for h0, kt in zip(extraterrestrial, clearness)]


def _read_cache(db: Session, latitude: float, longitude: float) -> list[float] | None:
    rows = db.scalars(
        select(InsolationCache)
        .where(InsolationCache.latitude == latitude, InsolationCache.longitude == longitude)
        .order_by(InsolationCache.month)
    ).all()
    if len(rows) != 12:
        return None
    return [float(row.avg_kwh_per_m2) for row in rows]


def _write_cache(
    db: Session, latitude: float, longitude: float, values: list[float], source: str
) -> None:
    try:
        existing = {
            row.month: row
            for row in db.scalars(
                select(InsolationCache).where(
                    InsolationCache.latitude == latitude,
                    InsolationCache.longitude == longitude,
                )
            ).all()
        }
        for index, value in enumerate(values, start=1):
            row = existing.get(index)
            if row is None:
                db.add(
                    InsolationCache(
                        latitude=latitude,
                        longitude=longitude,
                        month=index,
                        avg_kwh_per_m2=round(value, 3),
                        source=source,
                    )
                )
            else:
                row.avg_kwh_per_m2 = round(value, 3)
                row.source = source
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.warning("Не удалось записать кэш инсоляции", exc_info=True)


def _fetch_nasa_power(latitude: float, longitude: float) -> list[float] | None:
    """Климатология NASA POWER: среднемноголетний суточный приход по месяцам."""
    params = {
        "parameters": "ALLSKY_SFC_SW_DWN",
        "community": "RE",
        "latitude": f"{latitude}",
        "longitude": f"{longitude}",
        "format": "JSON",
    }
    try:
        response = httpx.get(
            settings.nasa_power_url, params=params, timeout=settings.nasa_power_timeout
        )
        response.raise_for_status()
        payload = response.json()
        parameter = payload["properties"]["parameter"]["ALLSKY_SFC_SW_DWN"]
        values = [float(parameter[key]) for key in MONTH_KEYS]
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        logger.info("NASA POWER недоступен, используется модельная инсоляция", exc_info=False)
        return None

    if any(value <= 0 or value > 12 for value in values):
        return None
    return values


def get_insolation(
    db: Session | None,
    latitude: float,
    longitude: float,
    allow_remote: bool | None = None,
) -> InsolationProfile:
    """Помесячная инсоляция для точки с кэшированием."""
    region = nearest_region(latitude, longitude)
    grid_lat, grid_lon = snap(latitude), snap(longitude)

    if db is not None:
        cached = _read_cache(db, grid_lat, grid_lon)
        if cached is not None:
            return InsolationProfile(latitude, longitude, cached, "cache", region)

    use_remote = settings.nasa_power_enabled if allow_remote is None else allow_remote
    values: list[float] | None = None
    source = "model"

    if use_remote:
        values = _fetch_nasa_power(grid_lat, grid_lon)
        if values is not None:
            source = "nasa"

    if values is None:
        values = model_monthly_ghi(latitude, region.profile)

    if db is not None:
        _write_cache(db, grid_lat, grid_lon, values, source)

    return InsolationProfile(latitude, longitude, values, source, region)
