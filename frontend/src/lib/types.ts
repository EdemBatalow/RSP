/** Типы ответов API. Повторяют схемы Pydantic на бэкенде. */

export type SystemType = 'off_grid' | 'hybrid' | 'on_grid' | 'backup';
/** Как считается накопитель: сутки расхода, часы отключения сети или не нужен. */
export type BatterySizing = 'days' | 'hours' | 'none';
export type Chemistry = 'AGM' | 'GEL' | 'LiFePO4';

export interface DeviceInput {
  id: string;
  name: string;
  power_w: number;
  hours_per_day: number;
  quantity: number;
  surge_factor: number;
  /** Прибор должен работать от аккумуляторов при отключении сети. */
  essential?: boolean;
}

export interface Region {
  slug: string;
  name: string;
  area: string;
  latitude: number;
  longitude: number;
}

export interface AppliancePreset {
  slug: string;
  name: string;
  category: string;
  power_w: number;
  hours_per_day: number;
  surge_factor: number;
}

export interface SystemTypeInfo {
  key: SystemType;
  label: string;
  performance_ratio: number;
  needs_battery: boolean;
  sizing_strategy: string;
}

export interface BatteryTypeInfo {
  key: Chemistry;
  label: string;
  dod: number;
  round_trip: number;
}

/* --- расчёт --- */

export interface CalculationRequest {
  devices?: Array<Omit<DeviceInput, 'id'>> | null;
  manual_daily_kwh?: number | null;
  /** Расход по месяцам, кВт·ч: ровно 12 значений, январь → декабрь. */
  monthly_consumption_kwh?: number[] | null;
  autonomy_days: number;
  backup_hours: number;
  essential_load_w: number;
  /** Модели из каталога, выбранные вручную; null — подобрать автоматически. */
  inverter_id?: number | null;
  battery_id?: number | null;
  battery_count?: number | null;
  system_type: SystemType;
  battery_chemistry: Chemistry;
  region_slug?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  roof: { azimuth: number; tilt: number | null };
  panel_id?: number | null;
  panel_count_override?: number | null;
  use_remote_insolation?: boolean | null;
  tariff_rub_kwh?: number;
}

export interface ConsumptionBreakdown {
  name: string;
  power_w: number;
  hours_per_day: number;
  quantity: number;
  daily_kwh: number;
  share: number;
}

export interface CalculationResult {
  system: {
    type: SystemType;
    label: string;
    performance_ratio: number;
    sizing_strategy: string;
    design_month: number | null;
    design_insolation: number;
  };
  consumption: {
    daily_kwh: number;
    monthly_kwh: number;
    annual_kwh: number;
    peak_load_w: number;
    surge_load_w: number;
    connected_load_w: number;
    breakdown: ConsumptionBreakdown[];
    /** Расход по месяцам, кВт·ч. Для равномерной нагрузки — среднее по дням месяца. */
    monthly_profile_kwh: number[];
    /** Суточный расход самого тяжёлого месяца — по нему считается резерв АКБ. */
    peak_daily_kwh: number;
  };
  location: {
    latitude: number;
    longitude: number;
    name: string | null;
    insolation_source: string;
    monthly_ghi: number[];
    annual_ghi: number;
  };
  tilt: {
    optimal_year: number;
    optimal_winter: number;
    optimal_summer: number;
    used_tilt: number;
    azimuth: number;
    loss_percent: number;
    poa_annual_kwh_m2: number;
    poa_optimal_kwh_m2: number;
    monthly_poa: number[];
  };
  array: {
    required_power_kw: number;
    power_kw: number;
    panel_count: number;
    panel_power_w: number;
    panel_area_m2: number;
    area_m2: number;
  };
  battery: {
    required: boolean;
    chemistry: string;
    usable_kwh: number;
    nominal_kwh: number;
    capacity_ah: number;
    system_voltage: number;
    dod: number;
    round_trip_efficiency: number;
    autonomy_days: number;
    sizing?: BatterySizing;
    backup_hours?: number | null;
    backup_hours_actual?: number | null;
    essential_load_w?: number | null;
    required_usable_kwh?: number;
    capped?: boolean;
    max_modules?: number | null;
    module_count: number | null;
    module_name: string | null;
    module_nominal_kwh: number | null;
    bank_nominal_kwh: number | null;
  };
  inverter: {
    name?: string | null;
    required_power_kw?: number | null;
    power_kw: number;
    peak_power_kw: number;
    type: string;
    battery_voltage: number | null;
  };
  generation: {
    monthly_kwh: number[];
    annual_kwh: number;
    monthly_consumption_kwh: number[];
    coverage_percent: number;
    worst_month: number;
    worst_month_coverage_percent: number;
    specific_yield: number;
  };
  budget: {
    panels: number;
    inverter: number;
    batteries: number;
    mounting: number;
    wiring: number;
    equipment_total: number;
    installation: number;
    total: number;
  };
  economics: {
    tariff_rub_kwh: number;
    /** Выработка, которая реально замещает покупку из сети. */
    self_consumed_kwh: number;
    surplus_kwh: number;
    annual_savings_rub: number;
    payback_years: number | null;
    lifetime_years: number;
    lifetime_savings_rub: number;
    lifetime_profit_rub: number;
    lcoe_rub_kwh: number | null;
  };
  warnings: Array<{ level: 'info' | 'warning' | 'danger'; text: string }>;
}

export interface TiltResponse {
  latitude: number;
  longitude: number;
  location_name: string | null;
  insolation_source: string;
  optimal_year: number;
  optimal_winter: number;
  optimal_summer: number;
  used_tilt: number;
  azimuth: number;
  loss_percent: number;
  poa_annual_kwh_m2: number;
  poa_optimal_kwh_m2: number;
  monthly_poa: number[];
  monthly_ghi: number[];
  annual_ghi: number;
}

/* --- оборудование --- */

export interface SolarPanel {
  id: number;
  slug: string;
  name: string;
  manufacturer: string;
  power_w: number;
  efficiency: number;
  cell_type: string | null;
  width_mm: number;
  height_mm: number;
  weight_kg: number | null;
  price: number;
  product_url: string | null;
  image_url: string | null;
  is_active: boolean;
  area_m2: number;
  price_per_watt: number;
}

export interface Inverter {
  id: number;
  slug: string;
  name: string;
  manufacturer: string;
  type: string;
  power_w: number;
  peak_power_w: number | null;
  battery_voltage: number | null;
  mppt_count: number | null;
  max_pv_power_w: number | null;
  charge_current_a: number | null;
  efficiency: number | null;
  price: number;
  product_url: string | null;
  image_url: string | null;
  is_active: boolean;
}

export interface Battery {
  id: number;
  slug: string;
  name: string;
  manufacturer: string;
  type: string;
  capacity_ah: number;
  voltage: number;
  dod: number;
  cycles: number | null;
  price: number;
  product_url: string | null;
  image_url: string | null;
  is_active: boolean;
  nominal_kwh: number;
  usable_kwh: number;
}

export interface EquipmentSelection {
  panels: {
    id: number;
    name: string;
    manufacturer: string;
    power_w: number;
    efficiency: number;
    width_mm: number;
    height_mm: number;
    area_m2: number;
    price: number;
    price_per_watt: number;
    product_url: string | null;
    image_url: string | null;
    quantity: number;
    total_price: number;
    total_power_kw: number;
    total_area_m2: number;
  } | null;
  inverter: {
    id: number;
    name: string;
    manufacturer: string;
    type: string;
    power_w: number;
    peak_power_w: number | null;
    battery_voltage: number | null;
    mppt_count: number | null;
    max_pv_power_w: number | null;
    price: number;
    product_url: string | null;
    image_url: string | null;
    quantity: number;
    total_price: number;
    total_power_kw: number;
  } | null;
  batteries: {
    id: number;
    name: string;
    manufacturer: string;
    type: string;
    capacity_ah: number;
    voltage: number;
    dod: number;
    nominal_kwh: number;
    usable_kwh: number;
    price: number;
    product_url: string | null;
    image_url: string | null;
    quantity: number;
    total_price: number;
    series: number;
    strings: number;
    total_nominal_kwh: number;
    total_usable_kwh: number;
    energy_to_load_kwh: number;
  } | null;
  missing: string[];
  system_voltage: number;
  chemistry_requested: string | null;
  chemistry_delivered: string | null;
  battery_usable_required_kwh: number;
  totals: {
    equipment: number;
    mounting: number;
    wiring: number;
    installation: number;
    total: number;
  };
}

/* --- пользователь и проекты --- */

export interface User {
  id: string;
  email: string;
  full_name: string | null;
  role: 'user' | 'admin';
  is_admin: boolean;
  created_at: string;
}

export interface AuthToken {
  access_token: string;
  token_type: string;
  /** Время жизни токена, секунды. */
  expires_in: number;
  user: User;
}

export interface RoofPanel {
  id: string;
  left: number;
  top: number;
  angle: number;
  orientation: 'portrait' | 'landscape';
}

export interface RoofLayout {
  image: string | null;
  scale: number | null; // пикселей в метре; в новом редакторе масштаб задаётся размерами ската
  panelCount: number;
  areaM2: number;
  panels: RoofPanel[];
  panelWidthMm: number;
  panelHeightMm: number;
  /** Рабочая область ската в пикселях снимка: дальний левый → по часовой стрелке. */
  zone?: { x: number; y: number }[];
  /** Сколько модулей вообще помещается на скате — не только размещённых. */
  capacity?: number;
  /** Реальные размеры ската, м: вдоль конька и по уклону. */
  roofWidthM?: number;
  roofSlopeM?: number;
  orientation?: 'portrait' | 'landscape';
}

export interface ProjectSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  array_power_kw: number | null;
  battery_nominal_kwh: number | null;
  annual_generation_kwh: number | null;
  total_budget: number | null;
}

export interface Project {
  id: string;
  title: string;
  input_data: Record<string, unknown>;
  calculation_result: CalculationResult | null;
  equipment_selection: EquipmentSelection | null;
  roof_layout: RoofLayout | null;
  created_at: string;
  updated_at: string;
}

/* --- варианты комплектации --- */

export interface CompatibilityCheck {
  key: string;
  label: string;
  /** ok — сходится, warn — работает, но с оговоркой, fail — так не собрать. */
  level: 'ok' | 'warn' | 'fail';
  ok: boolean;
  detail: string;
}

export interface ConfigurationMetrics {
  array_power_kw: number;
  panel_count: number;
  panel_power_w: number;
  area_m2: number;
  annual_generation_kwh: number;
  coverage_percent: number;
  worst_month: number;
  worst_month_coverage_percent: number;
  battery_nominal_kwh: number;
  autonomy_days: number;
  battery_sizing?: BatterySizing;
  backup_hours?: number | null;
  module_count?: number | null;
  inverter_power_kw: number;
  system_type: SystemType;
  system_label: string;
  total_price: number;
  payback_years: number | null;
  annual_savings_rub: number;
  monthly_generation_kwh: number[];
  monthly_consumption_kwh: number[];
}

/**
 * Готовая система под тот же дом. Каждый вариант посчитан расчётным ядром
 * целиком, поэтому его цифры сопоставимы с остальными и с шагом результата.
 */
export interface Configuration {
  key: string;
  title: string;
  summary: string;
  recommended: boolean;
  metrics: ConfigurationMetrics;
  selection: EquipmentSelection;
  reasons: string[];
  compatibility: CompatibilityCheck[];
  warnings: Array<{ level: 'info' | 'warning' | 'danger'; text: string }>;
}
