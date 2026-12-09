from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.base import RequestModel

SystemType = Literal["off_grid", "hybrid", "on_grid", "backup"]
Chemistry = Literal["AGM", "GEL", "LiFePO4"]


class DeviceIn(RequestModel):
    name: str = Field(min_length=1, max_length=120)
    power_w: float = Field(gt=0, le=30_000, description="Потребляемая мощность, Вт")
    hours_per_day: float = Field(gt=0, le=24, description="Часов работы в сутки")
    quantity: int = Field(default=1, ge=1, le=100)
    surge_factor: float = Field(default=1.0, ge=1.0, le=10.0, description="Кратность пускового тока")


class RoofIn(RequestModel):
    azimuth: float = Field(
        default=0.0, ge=-180, le=180, description="0 — юг, отрицательные — восток, положительные — запад"
    )
    tilt: float | None = Field(default=None, ge=0, le=90, description="null — использовать оптимальный")


class CalculationRequest(RequestModel):
    devices: list[DeviceIn] | None = None
    manual_daily_kwh: float | None = Field(default=None, gt=0, le=1000)
    monthly_consumption_kwh: list[float] | None = Field(
        default=None,
        description="Расход по месяцам из квитанций, кВт·ч: ровно 12 значений, январь → декабрь",
    )

    autonomy_days: float = Field(
        default=2.0, ge=0.5, le=7, description="Запас автономного дома без сети, сутки расхода"
    )
    backup_hours: float = Field(
        default=6.0, ge=1, le=72,
        description="Гибридная система и резервное питание: сколько часов важные приборы "
        "работают от аккумуляторов при отключении сети",
    )
    essential_load_w: float = Field(
        default=500.0, ge=50, le=20_000,
        description="Средняя мощность важных приборов на время отключения сети, Вт",
    )
    system_type: SystemType = "hybrid"
    battery_chemistry: Chemistry = "AGM"

    region_slug: str | None = Field(default=None, min_length=1, max_length=80, pattern=r"^[a-z0-9_-]+$")
    latitude: float | None = Field(default=None, ge=-85, le=85)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    roof: RoofIn = Field(default_factory=RoofIn)

    panel_id: int | None = Field(default=None, ge=1, description="Модель панели из справочника")
    inverter_id: int | None = Field(
        default=None, ge=1, description="Модель инвертора из справочника; null — подобрать автоматически"
    )
    battery_id: int | None = Field(
        default=None, ge=1, description="Модель аккумулятора из справочника; null — подобрать автоматически"
    )
    battery_count: int | None = Field(
        default=None, ge=1, le=4,
        description="Число аккумуляторов в блоке резерва; null — подобрать автоматически. "
        "Округляется до целых цепочек под напряжение шины",
    )
    panel_count_override: int | None = Field(
        default=None, ge=1, le=2000, description="Количество панелей из редактора крыши"
    )
    use_remote_insolation: bool | None = Field(
        default=None, description="null — как настроено на сервере"
    )
    tariff_rub_kwh: float = Field(
        default=6.0, gt=0, le=100, description="Тариф на электроэнергию, ₽ за кВт·ч"
    )

    @model_validator(mode="after")
    def _validate(self) -> "CalculationRequest":
        if self.monthly_consumption_kwh is not None:
            if len(self.monthly_consumption_kwh) != 12:
                raise ValueError("Помесячный расход задаётся ровно двенадцатью значениями")
            if any(value < 0 or value > 30_000 for value in self.monthly_consumption_kwh):
                raise ValueError("Месячный расход должен быть в пределах 0…30 000 кВт·ч")
            if sum(self.monthly_consumption_kwh) <= 0:
                raise ValueError("Годовой расход не может быть нулевым")
        elif not self.devices and self.manual_daily_kwh is None:
            raise ValueError("Укажите хотя бы один прибор или суточное потребление")
        if self.region_slug is None and (self.latitude is None or self.longitude is None):
            raise ValueError("Укажите регион или координаты объекта")
        return self


class TiltRequest(RequestModel):
    latitude: float | None = Field(default=None, ge=-85, le=85)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    region_slug: str | None = Field(default=None, min_length=1, max_length=80, pattern=r"^[a-z0-9_-]+$")
    tilt: float | None = Field(default=None, ge=0, le=90)
    azimuth: float = Field(default=0.0, ge=-180, le=180)
    use_remote_insolation: bool | None = None

    @model_validator(mode="after")
    def _validate(self) -> "TiltRequest":
        if self.region_slug is None and (self.latitude is None or self.longitude is None):
            raise ValueError("Укажите регион или координаты объекта")
        return self


# --------------------------------------------------------------------------------------
# Ответы
# --------------------------------------------------------------------------------------


class SystemOut(BaseModel):
    type: str
    label: str
    performance_ratio: float
    sizing_strategy: str
    design_month: int | None
    design_insolation: float


class ConsumptionBreakdownOut(BaseModel):
    name: str
    power_w: float
    hours_per_day: float
    quantity: int
    daily_kwh: float
    share: float


class ConsumptionOut(BaseModel):
    daily_kwh: float
    monthly_kwh: float
    annual_kwh: float
    peak_load_w: float
    surge_load_w: float
    connected_load_w: float
    breakdown: list[ConsumptionBreakdownOut]
    monthly_profile_kwh: list[float]
    peak_daily_kwh: float


class LocationOut(BaseModel):
    latitude: float
    longitude: float
    name: str | None
    insolation_source: str
    monthly_ghi: list[float]
    annual_ghi: float


class TiltOut(BaseModel):
    optimal_year: float
    optimal_winter: float
    optimal_summer: float
    used_tilt: float
    azimuth: float
    loss_percent: float
    poa_annual_kwh_m2: float
    poa_optimal_kwh_m2: float
    monthly_poa: list[float]


class ArrayOut(BaseModel):
    required_power_kw: float
    power_kw: float
    panel_count: int
    panel_power_w: int
    panel_area_m2: float
    area_m2: float


class BatteryOut(BaseModel):
    required: bool
    chemistry: str
    usable_kwh: float
    nominal_kwh: float
    capacity_ah: float
    system_voltage: int
    dod: float
    round_trip_efficiency: float
    autonomy_days: float
    sizing: Literal["days", "hours", "none"] = "none"
    backup_hours: float | None = None
    backup_hours_actual: float | None = None
    essential_load_w: float | None = None
    required_usable_kwh: float = 0.0
    capped: bool = False
    max_modules: int | None = None
    module_count: int | None = None
    module_name: str | None = None
    module_nominal_kwh: float | None = None
    bank_nominal_kwh: float | None = None


class InverterOut(BaseModel):
    name: str | None = None
    required_power_kw: float | None = None
    power_kw: float
    peak_power_kw: float
    type: str
    battery_voltage: int | None


class GenerationOut(BaseModel):
    monthly_kwh: list[float]
    annual_kwh: float
    monthly_consumption_kwh: list[float]
    coverage_percent: float
    worst_month: int
    worst_month_coverage_percent: float
    specific_yield: float


class BudgetOut(BaseModel):
    panels: float
    inverter: float
    batteries: float
    mounting: float
    wiring: float
    equipment_total: float
    installation: float
    total: float


class EconomicsOut(BaseModel):
    tariff_rub_kwh: float
    self_consumed_kwh: float
    surplus_kwh: float
    annual_savings_rub: float
    payback_years: float | None
    lifetime_years: int
    lifetime_savings_rub: float
    lifetime_profit_rub: float
    lcoe_rub_kwh: float | None


class WarningOut(BaseModel):
    level: str
    text: str


class CalculationResponse(BaseModel):
    system: SystemOut
    consumption: ConsumptionOut
    location: LocationOut
    tilt: TiltOut
    array: ArrayOut
    battery: BatteryOut
    inverter: InverterOut
    generation: GenerationOut
    budget: BudgetOut
    economics: EconomicsOut
    warnings: list[WarningOut]


class TiltResponse(BaseModel):
    latitude: float
    longitude: float
    location_name: str | None
    insolation_source: str
    optimal_year: float
    optimal_winter: float
    optimal_summer: float
    used_tilt: float
    azimuth: float
    loss_percent: float
    poa_annual_kwh_m2: float
    poa_optimal_kwh_m2: float
    monthly_poa: list[float]
    monthly_ghi: list[float]
    annual_ghi: float


class RegionOut(BaseModel):
    slug: str
    name: str
    area: str
    latitude: float
    longitude: float


class AppliancePresetOut(BaseModel):
    slug: str
    name: str
    category: str
    power_w: int
    hours_per_day: float
    surge_factor: float
