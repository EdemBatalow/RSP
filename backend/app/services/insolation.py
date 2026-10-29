"""Источники данных по приходу солнечной радиации.

Порядок получения помесячной инсоляции для точки:

1. Кэш в базе (`insolation_cache`) — 12 строк на округлённые координаты.
2. NASA POWER (климатология ALLSKY_SFC_SW_DWN) — если включена и доступна сеть.
3. Собственная модель `Kt · H0` по климатическому профилю региона.

Результат любого из путей записывается в кэш, поэтому медленная попытка обращения
к внешнему API происходит для точки один раз.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from app.data.regions import Region, clearness_profile, nearest_region
from app.services.solar_geometry import DAYS_IN_MONTH, monthly_extraterrestrial

CACHE_PRECISION = 0.25  # округление координат сетки кэша, градусы


class InsolationCachePort(Protocol):
    def read(self, latitude: float, longitude: float) -> list[float] | None: ...

    def write(self, latitude: float, longitude: float, values: list[float], source: str) -> None: ...


class RadiationProvider(Protocol):
    def fetch(self, latitude: float, longitude: float) -> list[float] | None: ...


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


class InsolationService:
    def __init__(
        self, cache: InsolationCachePort | None = None,
        provider: RadiationProvider | None = None, *, remote_enabled: bool = False,
    ) -> None:
        self.cache = cache
        self.provider = provider
        self.remote_enabled = remote_enabled

    def get(
        self, latitude: float, longitude: float, allow_remote: bool | None = None,
    ) -> InsolationProfile:
        region = nearest_region(latitude, longitude)
        grid_lat, grid_lon = snap(latitude), snap(longitude)
        if self.cache is not None:
            cached = self.cache.read(grid_lat, grid_lon)
            if cached is not None:
                return InsolationProfile(latitude, longitude, cached, "cache", region)

        use_remote = self.remote_enabled if allow_remote is None else allow_remote
        values = None
        source = "model"
        if use_remote and self.provider is not None:
            values = self.provider.fetch(grid_lat, grid_lon)
            if values is not None:
                source = "nasa"
        if values is None:
            values = model_monthly_ghi(latitude, region.profile)
        if self.cache is not None:
            self.cache.write(grid_lat, grid_lon, values, source)
        return InsolationProfile(latitude, longitude, values, source, region)
