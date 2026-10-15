"""Справочник оборудования: панели, инверторы, аккумуляторы."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class SolarPanel(TimestampMixin, Base):
    __tablename__ = "solar_panels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    manufacturer: Mapped[str] = mapped_column(String(120), nullable=False)

    power_w: Mapped[int] = mapped_column(Integer, nullable=False)
    efficiency: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False)  # %
    cell_type: Mapped[str | None] = mapped_column(String(60))  # моно / поли
    width_mm: Mapped[int] = mapped_column(Integer, nullable=False)
    height_mm: Mapped[int] = mapped_column(Integer, nullable=False)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(6, 2))
    voc_v: Mapped[float | None] = mapped_column(Numeric(6, 2))
    vmp_v: Mapped[float | None] = mapped_column(Numeric(6, 2))

    price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    product_url: Mapped[str | None] = mapped_column(String(500))
    #: Ссылка на снимок товара. Пока пусто — интерфейс рисует техническую
    #: заглушку по типу оборудования; подстановка настоящего снимка не требует
    #: изменений в вёрстке.
    image_url: Mapped[str | None] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    @property
    def area_m2(self) -> float:
        return round(self.width_mm * self.height_mm / 1_000_000, 3)

    @property
    def price_per_watt(self) -> float:
        return round(float(self.price) / self.power_w, 2) if self.power_w else 0.0


class Inverter(Base):
    __tablename__ = "inverters"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    manufacturer: Mapped[str] = mapped_column(String(120), nullable=False)

    # hybrid / off_grid / on_grid
    type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    power_w: Mapped[int] = mapped_column(Integer, nullable=False)
    peak_power_w: Mapped[int | None] = mapped_column(Integer)
    battery_voltage: Mapped[int | None] = mapped_column(Integer)  # 12 / 24 / 48
    mppt_count: Mapped[int | None] = mapped_column(Integer)
    max_pv_power_w: Mapped[int | None] = mapped_column(Integer)
    charge_current_a: Mapped[int | None] = mapped_column(Integer)
    efficiency: Mapped[float | None] = mapped_column(Numeric(5, 2))  # %

    price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    product_url: Mapped[str | None] = mapped_column(String(500))
    #: Ссылка на снимок товара. Пока пусто — интерфейс рисует техническую
    #: заглушку по типу оборудования; подстановка настоящего снимка не требует
    #: изменений в вёрстке.
    image_url: Mapped[str | None] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class Battery(Base):
    __tablename__ = "batteries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    manufacturer: Mapped[str] = mapped_column(String(120), nullable=False)

    type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)  # AGM / GEL / LiFePO4
    capacity_ah: Mapped[int] = mapped_column(Integer, nullable=False)
    voltage: Mapped[int] = mapped_column(Integer, nullable=False)
    dod: Mapped[float] = mapped_column(Numeric(4, 2), nullable=False)  # доля, 0..1
    cycles: Mapped[int | None] = mapped_column(Integer)

    price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    product_url: Mapped[str | None] = mapped_column(String(500))
    #: Ссылка на снимок товара. Пока пусто — интерфейс рисует техническую
    #: заглушку по типу оборудования; подстановка настоящего снимка не требует
    #: изменений в вёрстке.
    image_url: Mapped[str | None] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    @property
    def nominal_kwh(self) -> float:
        return round(self.capacity_ah * self.voltage / 1000, 3)

    @property
    def usable_kwh(self) -> float:
        return round(self.nominal_kwh * float(self.dod), 3)
