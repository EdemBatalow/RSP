from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.base import NotBlank, PartialUpdate, RequestModel
from app.schemas.calculator import CalculationRequest

InverterType = Literal["hybrid", "off_grid", "on_grid"]
#: Тип системы для подбора: как у инверторов плюс резервное питание без панелей.
SelectionSystemType = Literal["hybrid", "off_grid", "on_grid", "backup"]
BatteryType = Literal["AGM", "GEL", "LiFePO4"]

# Правила полей каталога не слабее ограничений таблиц из migrations/000001.
Name = Annotated[str, Field(min_length=1, max_length=200), NotBlank]
Manufacturer = Annotated[str, Field(min_length=1, max_length=120), NotBlank]
Slug = Annotated[str, Field(min_length=1, max_length=160), NotBlank]
Url = Annotated[str, Field(max_length=500)]
#: NUMERIC(12, 2): не больше десяти знаков до запятой.
Price = Annotated[float, Field(ge=0, le=9_999_999_999.99)]


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------------------------------------------
# Панели
# --------------------------------------------------------------------------------------


class SolarPanelBase(RequestModel):
    name: Name
    manufacturer: Manufacturer
    power_w: int = Field(gt=0, le=1500)
    width_mm: int = Field(gt=0, le=3000)
    height_mm: int = Field(gt=0, le=3000)
    cell_type: str | None = Field(default=None, max_length=60)
    weight_kg: float | None = Field(default=None, ge=0, le=200)
    price: Price
    product_url: Url | None = None
    image_url: Url | None = None
    is_active: bool = True


class SolarPanelCreate(SolarPanelBase):
    slug: Slug


class SolarPanelUpdate(PartialUpdate):
    not_nullable = frozenset({"name", "manufacturer", "power_w", "width_mm", "height_mm", "price", "is_active"})

    name: Name | None = None
    manufacturer: Manufacturer | None = None
    power_w: int | None = Field(default=None, gt=0, le=1500)
    width_mm: int | None = Field(default=None, gt=0, le=3000)
    height_mm: int | None = Field(default=None, gt=0, le=3000)
    cell_type: str | None = Field(default=None, max_length=60)
    weight_kg: float | None = Field(default=None, ge=0, le=200)
    price: Price | None = None
    product_url: Url | None = None
    image_url: Url | None = None
    is_active: bool | None = None


class SolarPanelOut(ORMBase):
    id: int
    slug: str
    name: str
    manufacturer: str
    power_w: int
    efficiency: float
    cell_type: str | None
    width_mm: int
    height_mm: int
    weight_kg: float | None
    price: float
    product_url: str | None
    image_url: str | None
    is_active: bool
    area_m2: float
    price_per_watt: float


# --------------------------------------------------------------------------------------
# Инверторы
# --------------------------------------------------------------------------------------


class InverterBase(RequestModel):
    name: Name
    manufacturer: Manufacturer
    type: InverterType
    power_w: int = Field(gt=0, le=100_000)
    peak_power_w: int | None = Field(default=None, ge=0, le=300_000)
    battery_voltage: int | None = Field(default=None, gt=0, le=1000)
    mppt_count: int | None = Field(default=None, ge=0, le=12)
    max_pv_power_w: int | None = Field(default=None, ge=0, le=200_000)
    charge_current_a: int | None = Field(default=None, ge=0, le=1000)
    efficiency: float | None = Field(default=None, ge=0, le=100)
    price: Price
    product_url: Url | None = None
    image_url: Url | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def _peak_not_below_nominal(self) -> "InverterBase":
        # Связь двух полей: пиковая мощность не может быть меньше номинальной.
        if self.peak_power_w is not None and self.peak_power_w < self.power_w:
            raise ValueError("peak_power_w должна быть не меньше power_w")
        return self


class InverterCreate(InverterBase):
    slug: Slug


class InverterUpdate(PartialUpdate):
    not_nullable = frozenset({"name", "manufacturer", "type", "power_w", "price", "is_active"})

    name: Name | None = None
    manufacturer: Manufacturer | None = None
    type: InverterType | None = None
    power_w: int | None = Field(default=None, gt=0, le=100_000)
    peak_power_w: int | None = Field(default=None, ge=0, le=300_000)
    battery_voltage: int | None = Field(default=None, gt=0, le=1000)
    mppt_count: int | None = Field(default=None, ge=0, le=12)
    max_pv_power_w: int | None = Field(default=None, ge=0, le=200_000)
    charge_current_a: int | None = Field(default=None, ge=0, le=1000)
    efficiency: float | None = Field(default=None, ge=0, le=100)
    price: Price | None = None
    product_url: Url | None = None
    image_url: Url | None = None
    is_active: bool | None = None


class InverterOut(ORMBase):
    id: int
    slug: str
    name: str
    manufacturer: str
    type: str
    power_w: int
    peak_power_w: int | None
    battery_voltage: int | None
    mppt_count: int | None
    max_pv_power_w: int | None
    charge_current_a: int | None
    efficiency: float | None
    price: float
    product_url: str | None
    image_url: str | None
    is_active: bool


# --------------------------------------------------------------------------------------
# Аккумуляторы
# --------------------------------------------------------------------------------------


class BatteryBase(RequestModel):
    name: Name
    manufacturer: Manufacturer
    type: BatteryType
    capacity_ah: int = Field(gt=0, le=5000)
    voltage: int = Field(gt=0, le=1000)
    dod: float = Field(gt=0, le=1)
    cycles: int | None = Field(default=None, ge=0, le=20_000)
    price: Price
    product_url: Url | None = None
    image_url: Url | None = None
    is_active: bool = True


class BatteryCreate(BatteryBase):
    slug: Slug


class BatteryUpdate(PartialUpdate):
    not_nullable = frozenset({"name", "manufacturer", "type", "capacity_ah", "voltage", "dod", "price", "is_active"})

    name: Name | None = None
    manufacturer: Manufacturer | None = None
    type: BatteryType | None = None
    capacity_ah: int | None = Field(default=None, gt=0, le=5000)
    voltage: int | None = Field(default=None, gt=0, le=1000)
    dod: float | None = Field(default=None, gt=0, le=1)
    cycles: int | None = Field(default=None, ge=0, le=20_000)
    price: Price | None = None
    product_url: Url | None = None
    image_url: Url | None = None
    is_active: bool | None = None


class BatteryOut(ORMBase):
    id: int
    slug: str
    name: str
    manufacturer: str
    type: str
    capacity_ah: int
    voltage: int
    dod: float
    cycles: int | None
    price: float
    product_url: str | None
    image_url: str | None
    is_active: bool
    nominal_kwh: float
    usable_kwh: float


# --------------------------------------------------------------------------------------
# Подбор
# --------------------------------------------------------------------------------------


class EquipmentSelectRequest(RequestModel):
    pv_power_kw: float = Field(ge=0, le=1000, description="0 — комплект без панелей")
    battery_usable_kwh: float = Field(
        default=0.0, ge=0, le=5000, description="Полезная энергия, которую блок отдаёт нагрузке"
    )
    inverter_power_kw: float = Field(gt=0, le=500)
    surge_power_kw: float = Field(default=0.0, ge=0, le=1000)
    system_type: SelectionSystemType = "hybrid"
    system_voltage: int = Field(default=48, ge=12, le=800)
    chemistry: BatteryType | None = None

    panel_id: int | None = None
    inverter_id: int | None = None
    battery_id: int | None = None
    battery_count: int | None = Field(default=None, ge=1, le=4)


class SelectedPanelOut(BaseModel):
    id: int
    name: str
    manufacturer: str
    power_w: int
    efficiency: float
    width_mm: int
    height_mm: int
    area_m2: float
    price: float
    price_per_watt: float
    product_url: str | None
    image_url: str | None
    quantity: int
    total_price: float
    total_power_kw: float
    total_area_m2: float


class SelectedInverterOut(BaseModel):
    id: int
    name: str
    manufacturer: str
    type: str
    power_w: int
    peak_power_w: int | None
    battery_voltage: int | None
    mppt_count: int | None
    max_pv_power_w: int | None
    price: float
    product_url: str | None
    image_url: str | None
    quantity: int
    total_price: float
    total_power_kw: float


class SelectedBatteryOut(BaseModel):
    id: int
    name: str
    manufacturer: str
    type: str
    capacity_ah: int
    voltage: int
    dod: float
    nominal_kwh: float
    usable_kwh: float
    price: float
    product_url: str | None
    image_url: str | None
    quantity: int
    total_price: float
    series: int
    strings: int
    total_nominal_kwh: float
    total_usable_kwh: float
    energy_to_load_kwh: float


class SelectionTotalsOut(BaseModel):
    equipment: float
    mounting: float
    wiring: float
    installation: float
    total: float


class EquipmentSelectResponse(BaseModel):
    panels: SelectedPanelOut | None
    inverter: SelectedInverterOut | None
    batteries: SelectedBatteryOut | None
    missing: list[str]
    system_voltage: int
    chemistry_requested: str | None
    chemistry_delivered: str | None
    battery_usable_required_kwh: float
    totals: SelectionTotalsOut


# --------------------------------------------------------------------------------------
# Варианты комплектации
# --------------------------------------------------------------------------------------


class ConfigurationMetricsOut(BaseModel):
    array_power_kw: float
    panel_count: int
    panel_power_w: int
    area_m2: float
    annual_generation_kwh: float
    coverage_percent: float
    worst_month: int
    worst_month_coverage_percent: float
    battery_nominal_kwh: float
    autonomy_days: float
    battery_sizing: str = "none"
    backup_hours: float | None = None
    module_count: int | None = None
    inverter_power_kw: float
    system_type: str
    system_label: str
    total_price: float
    payback_years: float | None
    annual_savings_rub: float
    monthly_generation_kwh: list[float]
    monthly_consumption_kwh: list[float]


class CompatibilityCheckOut(BaseModel):
    key: str
    label: str
    #: ok — сходится, warn — работает, но есть особенность, fail — так не собрать.
    level: Literal["ok", "warn", "fail"]
    ok: bool
    detail: str


class ConfigurationOut(BaseModel):
    key: str
    title: str
    summary: str
    recommended: bool
    metrics: ConfigurationMetricsOut
    selection: EquipmentSelectResponse
    reasons: list[str]
    compatibility: list[CompatibilityCheckOut]
    warnings: list[dict[str, str]]


class ConfigurationsRequest(RequestModel):
    """Исходные данные расчёта и ограничения размещения оборудования."""

    calculation: CalculationRequest
    roof_capacity_panels: int | None = Field(
        default=None, ge=1, le=2000,
        description="Сколько посадочных мест на скате нашёл редактор раскладки",
    )
    panel_id: int | None = None
    inverter_id: int | None = None
    battery_id: int | None = None
