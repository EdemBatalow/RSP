"""Инженерные расчёты солнечной электростанции.

Модуль не знает ни про HTTP, ни про базу — только формулы. Всё, что нужно для
расчёта, передаётся аргументами; всё, что возвращается, — обычные dataclass'ы.

Основные соотношения:

    Суточное потребление      E = Σ (P_i · t_i · n_i) / 1000
    Ёмкость АКБ               C = E · D / (DoD · η_акб · η_инв)
    Мощность массива          P = E / (H_поа · PR)
    Оптимальный угол          β ≈ φ ± сезонная поправка, уточняется численно
    Потери от ориентации      L = 1 − H_поа(β, γ) / H_поа(β_opt, 0)
    Выработка за месяц        W = P · H_поа · PR · дней
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from app.services.solar_geometry import (
    DAYS_IN_MONTH,
    annual_plane_of_array,
    find_optimal_tilt,
    monthly_plane_of_array,
)

# --------------------------------------------------------------------------------------
# Константы и профили
# --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class SystemProfile:
    """Характеристики типа системы.

    performance_ratio — интегральный коэффициент потерь массива: нагрев панелей,
    загрязнение, рассогласование модулей, потери в проводке и преобразовании.
    В автономной системе вся энергия дополнительно проходит через контроллер
    заряда и аккумуляторы, поэтому PR заметно ниже.
    """

    key: str
    label: str
    performance_ratio: float
    needs_battery: bool
    sizing_strategy: str  # worst_month | annual_average
    inverter_type: str
    #: Есть ли в системе солнечные панели. Резервное питание — только инвертор и АКБ.
    has_array: bool = True
    #: Как считается накопитель:
    #:   days  — сутки расхода дома: автономный дом без сети живёт только на АКБ;
    #:   hours — часы работы важных приборов при отключении сети, блок до 4 АКБ;
    #:   none  — накопителя нет.
    battery_sizing: str = "none"


SYSTEM_PROFILES: dict[str, SystemProfile] = {
    "off_grid": SystemProfile(
        key="off_grid",
        label="Автономная",
        performance_ratio=0.62,
        needs_battery=True,
        sizing_strategy="worst_month",
        inverter_type="off_grid",
        battery_sizing="days",
    ),
    "hybrid": SystemProfile(
        key="hybrid",
        label="Гибридная",
        performance_ratio=0.72,
        needs_battery=True,
        sizing_strategy="annual_average",
        inverter_type="hybrid",
        battery_sizing="hours",
    ),
    "on_grid": SystemProfile(
        key="on_grid",
        label="Сетевая",
        performance_ratio=0.78,
        needs_battery=False,
        sizing_strategy="annual_average",
        inverter_type="on_grid",
        battery_sizing="none",
    ),
    "backup": SystemProfile(
        key="backup",
        label="Резервное питание",
        performance_ratio=0.0,
        needs_battery=True,
        sizing_strategy="annual_average",
        # Инвертор-ИБП: заряжает аккумуляторы от сети и переключает дом на них
        # при отключении. Гибридный аппарат тоже подходит, но дороже.
        inverter_type="off_grid",
        has_array=False,
        battery_sizing="hours",
    ),
}

BATTERY_CHEMISTRY: dict[str, dict[str, float | str]] = {
    "AGM": {"label": "AGM", "dod": 0.50, "round_trip": 0.85},
    "GEL": {"label": "GEL", "dod": 0.55, "round_trip": 0.85},
    "LiFePO4": {"label": "LiFePO4", "dod": 0.85, "round_trip": 0.95},
}

INVERTER_EFFICIENCY = 0.93
INVERTER_POWER_RESERVE = 1.25  # запас по длительной мощности
MIN_PANEL_COUNT = 1

# --- резерв на время отключения сети ---
#: В дом ставят 1 большой аккумулятор на 12 В, 2 на 24 В или 4 на 48 В. Больше
#: четырёх штук в блок на резерв почти не берут: это уже цена всей станции.
MAX_BACKUP_BATTERY_MODULES = 4
#: Сколько часов важные приборы работают от аккумуляторов, если не задано.
DEFAULT_BACKUP_HOURS = 6.0
#: Средняя мощность важных приборов: холодильник, свет, роутер, насос отопления.
DEFAULT_ESSENTIAL_LOAD_W = 500.0
#: Самый маленький инвертор-ИБП в каталоге — 1 кВт.
MIN_BACKUP_INVERTER_W = 1000.0

# Ориентация ската: 0° — юг, отрицательные — восток, положительные — запад.
AZIMUTH_PRESETS: dict[str, float] = {
    "south": 0.0,
    "south_east": -45.0,
    "south_west": 45.0,
    "east": -90.0,
    "west": 90.0,
    "north": 180.0,
}

# Референсная панель, если конкретная модель ещё не выбрана.
REFERENCE_PANEL_W = 550
REFERENCE_PANEL_AREA_M2 = 2.58

# --- экономика ---
# Средний бытовой тариф по России на 2026 год. Значение задаётся в запросе:
# в регионах разброс от 4 до 8 рублей, а у юрлиц тариф свой.
DEFAULT_TARIFF_RUB_KWH = 6.0
# Срок службы модулей, по которому считается совокупная выгода.
SYSTEM_LIFETIME_YEARS = 25
# Ежегодная деградация кремниевых модулей.
ANNUAL_DEGRADATION = 0.005

# Запасные цены на случай пустого справочника, рубли.
FALLBACK_PRICES = {
    "panel_per_watt": 34.0,
    "inverter_per_kw": 15_000.0,
    "battery_per_kwh": 20_000.0,
}


# --------------------------------------------------------------------------------------
# Входные структуры
# --------------------------------------------------------------------------------------


@dataclass
class Device:
    name: str
    power_w: float
    hours_per_day: float
    quantity: int = 1
    surge_factor: float = 1.0

    @property
    def daily_kwh(self) -> float:
        return self.power_w * self.hours_per_day * self.quantity / 1000.0


@dataclass
class BatteryModule:
    """Модуль аккумулятора из справочника — чтобы показать количество ещё на шаге
    результата, как это уже сделано для панелей."""

    name: str
    chemistry: str
    capacity_ah: int
    voltage: int
    dod: float
    price: float = 0.0
    #: Позиция справочника, из которой взят модуль.
    id: int | None = None

    @property
    def nominal_kwh(self) -> float:
        return self.capacity_ah * self.voltage / 1000.0

    @property
    def efficiency(self) -> float:
        """Доля номинала, которая доходит до нагрузки: глубина разряда и КПД цепи."""
        round_trip = float(BATTERY_CHEMISTRY.get(self.chemistry, {"round_trip": 0.85})["round_trip"])
        return max(0.05, self.dod * round_trip * INVERTER_EFFICIENCY)


@dataclass(frozen=True)
class BankPlan:
    """Батарейный блок из одинаковых модулей: цепочки до напряжения шины, параллельно."""

    module: BatteryModule
    series: int
    strings: int
    #: Блок меньше нужного: упёрлись в предельное число модулей.
    capped: bool

    @property
    def count(self) -> int:
        return self.series * self.strings

    @property
    def nominal_kwh(self) -> float:
        return round(self.count * self.module.nominal_kwh, 2)

    @property
    def usable_kwh(self) -> float:
        return round(self.count * self.module.nominal_kwh * self.module.efficiency, 2)

    @property
    def price(self) -> float:
        return self.count * self.module.price


def plan_battery_bank(
    required_usable_kwh: float,
    system_voltage: int,
    modules: list[BatteryModule],
    max_modules: int | None = None,
    count: int | None = None,
) -> BankPlan | None:
    """Самый дешёвый блок, который отдаёт нагрузке нужную энергию.

    max_modules ограничивает число аккумуляторов. Если ни один модуль не набирает
    нужную энергию в этих пределах, берётся самый ёмкий блок из допустимых, и план
    помечается как урезанный: человек должен увидеть, на сколько часов его хватит.

    count — число аккумуляторов, выбранное человеком. Оно округляется до целых
    цепочек: на шине 48 В из батарей по 12 В меньше четырёх не собрать.
    """
    plans: list[BankPlan] = []
    for module in modules:
        if module.voltage <= 0 or module.nominal_kwh <= 0 or system_voltage % module.voltage:
            continue
        series = max(1, system_voltage // module.voltage)
        if max_modules is not None and series > max_modules:
            continue
        string_usable = series * module.nominal_kwh * module.efficiency
        needed = max(1, math.ceil(required_usable_kwh / string_usable - 1e-9))
        strings = needed if count is None else max(1, count // series)
        if max_modules is not None:
            strings = min(strings, max(1, max_modules // series))
        plans.append(BankPlan(module, series, strings, capped=strings < needed))

    if not plans:
        return None
    sufficient = [plan for plan in plans if not plan.capped]
    if sufficient:
        # При равной цене меньше аккумуляторов: блок проще собрать и обслуживать.
        return min(sufficient, key=lambda plan: (plan.price, plan.count, -plan.usable_kwh))
    return max(plans, key=lambda plan: (plan.usable_kwh, -plan.price))


def battery_module_limit(system_type: str) -> int | None:
    """Предельное число аккумуляторов в блоке для типа системы."""
    profile = SYSTEM_PROFILES.get(system_type)
    if profile is not None and profile.battery_sizing == "hours":
        return MAX_BACKUP_BATTERY_MODULES
    return None


@dataclass(frozen=True)
class InverterChoice:
    """Модель инвертора, выбранная человеком: она задаёт мощность и напряжение шины."""

    name: str
    power_w: float
    peak_power_w: float | None = None
    battery_voltage: int | None = None


@dataclass
class PriceHints:
    panel_per_watt: float = FALLBACK_PRICES["panel_per_watt"]
    inverter_per_kw: float = FALLBACK_PRICES["inverter_per_kw"]
    battery_per_kwh: float = FALLBACK_PRICES["battery_per_kwh"]


# --------------------------------------------------------------------------------------
# Результаты
# --------------------------------------------------------------------------------------


@dataclass
class ConsumptionResult:
    daily_kwh: float
    monthly_kwh: float
    annual_kwh: float
    peak_load_w: float
    surge_load_w: float
    connected_load_w: float
    breakdown: list[dict[str, float | str]] = field(default_factory=list)
    #: Расход по месяцам, кВт·ч. Для равномерной нагрузки — среднее, разложенное
    #: по длине месяцев; для введённого профиля — сами значения пользователя.
    monthly_profile_kwh: list[float] = field(default_factory=list)
    #: Суточный расход самого тяжёлого месяца. Именно он определяет резерв АКБ:
    #: запас автономности должен вытянуть худший месяц, а не средний по году.
    peak_daily_kwh: float = 0.0


@dataclass
class BatteryResult:
    required: bool
    usable_kwh: float
    nominal_kwh: float
    capacity_ah: float
    system_voltage: int
    dod: float
    round_trip_efficiency: float
    chemistry: str


@dataclass
class TiltResult:
    optimal_year: float
    optimal_winter: float
    optimal_summer: float
    used_tilt: float
    azimuth: float
    loss_ratio: float  # доля потерь относительно оптимальной установки
    poa_annual_kwh_m2: float
    poa_optimal_kwh_m2: float


# --------------------------------------------------------------------------------------
# 1. Потребление
# --------------------------------------------------------------------------------------


def calculate_daily_consumption(devices: list[Device]) -> float:
    """Суточное потребление, кВт·ч."""
    return round(sum(device.daily_kwh for device in devices), 3)


def _simultaneity_factor(device_count: int) -> float:
    """Коэффициент одновременности: одновременно всё включённым не бывает."""
    if device_count <= 2:
        return 1.0
    if device_count <= 5:
        return 0.8
    if device_count <= 10:
        return 0.7
    return 0.6


def calculate_peak_load(devices: list[Device]) -> tuple[float, float, float]:
    """Возвращает (длительная пиковая мощность, пусковая мощность, присоединённая).

    Пусковая мощность считается как «самый тяжёлый пуск поверх остальной нагрузки»:
    одновременный запуск всех двигателей в быту не встречается.
    """
    if not devices:
        return 0.0, 0.0, 0.0

    connected = sum(device.power_w * device.quantity for device in devices)
    largest = max(device.power_w for device in devices)
    peak = max(largest, connected * _simultaneity_factor(len(devices)))

    worst_surge = max(
        device.power_w * max(device.surge_factor, 1.0) - device.power_w for device in devices
    )
    surge = peak + worst_surge

    return round(peak, 1), round(surge, 1), round(connected, 1)


def estimate_load_from_energy(daily_kwh: float) -> tuple[float, float]:
    """Оценка пиковой и пусковой мощности, когда пользователь ввёл только кВт·ч.

    Опирается на типовой коэффициент заполнения графика нагрузки частного дома:
    средняя мощность за сутки примерно в пять раз ниже вечернего пика.
    """
    average_w = daily_kwh * 1000.0 / 24.0
    peak = max(2000.0, average_w * 5.0)
    return round(peak, 1), round(peak * 2.0, 1)


def build_consumption(
    devices: list[Device] | None,
    manual_daily_kwh: float | None,
    monthly_profile_kwh: list[float] | None = None,
) -> ConsumptionResult:
    """Потребление объекта из любого доступного источника данных.

    Приоритет у помесячного профиля: если пользователь принёс двенадцать цифр из
    квитанций, они точнее и списка приборов, и одного усреднённого числа — по ним
    видно и сезонность, а от неё зависит и худший месяц, и резерв аккумуляторов.
    """
    if monthly_profile_kwh:
        annual = sum(monthly_profile_kwh)
        daily = round(annual / 365.0, 3)
        peak_daily = max(
            value / DAYS_IN_MONTH[index] for index, value in enumerate(monthly_profile_kwh)
        )
        peak, surge = estimate_load_from_energy(peak_daily)
        return ConsumptionResult(
            daily_kwh=daily,
            monthly_kwh=round(annual / 12.0, 1),
            annual_kwh=round(annual, 1),
            peak_load_w=peak,
            surge_load_w=surge,
            connected_load_w=peak,
            breakdown=[],
            monthly_profile_kwh=[round(value, 1) for value in monthly_profile_kwh],
            peak_daily_kwh=round(peak_daily, 3),
        )

    if devices:
        daily = calculate_daily_consumption(devices)
        peak, surge, connected = calculate_peak_load(devices)
        breakdown = [
            {
                "name": device.name,
                "power_w": device.power_w,
                "hours_per_day": device.hours_per_day,
                "quantity": device.quantity,
                "daily_kwh": round(device.daily_kwh, 3),
                "share": round(device.daily_kwh / daily, 4) if daily else 0.0,
            }
            for device in sorted(devices, key=lambda item: item.daily_kwh, reverse=True)
        ]
    else:
        daily = round(float(manual_daily_kwh or 0.0), 3)
        peak, surge = estimate_load_from_energy(daily)
        connected = peak
        breakdown = []

    return ConsumptionResult(
        daily_kwh=daily,
        monthly_kwh=round(daily * 30.4, 1),
        annual_kwh=round(daily * 365, 1),
        peak_load_w=peak,
        surge_load_w=surge,
        connected_load_w=connected,
        breakdown=breakdown,
        monthly_profile_kwh=[round(daily * days, 1) for days in DAYS_IN_MONTH],
        peak_daily_kwh=daily,
    )


# --------------------------------------------------------------------------------------
# 2. Аккумуляторы
# --------------------------------------------------------------------------------------


def choose_system_voltage(inverter_power_w: float, pv_power_w: float) -> int:
    """Рабочее напряжение батарейной шины.

    Чем выше мощность, тем выше напряжение: при 12 В и 5 кВт ток превышает 400 А,
    что требует непрактичного сечения кабеля. Ориентируемся на требуемую мощность
    инвертора, а не на сырой пик нагрузки, — именно инвертор задаёт шину.
    """
    reference = max(inverter_power_w, pv_power_w)
    if reference <= 1200:
        return 12
    if reference <= 3000:
        return 24
    return 48


def calculate_battery_capacity(
    daily_kwh: float,
    autonomy_days: float,
    dod: float,
    round_trip_efficiency: float,
    inverter_efficiency: float = INVERTER_EFFICIENCY,
    system_voltage: int = 48,
) -> BatteryResult:
    """Ёмкость батарейного блока.

    Полезная энергия — то, что реально отдаётся нагрузке. Номинальная ёмкость больше
    на глубину разряда и КПД цепи «АКБ → инвертор → нагрузка».
    """
    usable = daily_kwh * autonomy_days
    denominator = max(0.05, dod * round_trip_efficiency * inverter_efficiency)
    nominal = usable / denominator
    capacity_ah = nominal * 1000.0 / system_voltage

    return BatteryResult(
        required=True,
        usable_kwh=round(usable, 2),
        nominal_kwh=round(nominal, 2),
        capacity_ah=round(capacity_ah, 1),
        system_voltage=system_voltage,
        dod=dod,
        round_trip_efficiency=round_trip_efficiency,
        chemistry="",
    )


# --------------------------------------------------------------------------------------
# 3. Мощность массива
# --------------------------------------------------------------------------------------


def calculate_pv_power(
    daily_kwh: float,
    insolation_kwh_m2_day: float,
    performance_ratio: float,
) -> float:
    """Пиковая мощность массива, кВт.

    insolation — суточный приход на плоскость панелей за расчётный период.
    """
    effective = max(0.1, insolation_kwh_m2_day * performance_ratio)
    return round(daily_kwh / effective, 3)


def design_point(
    monthly_poa: list[float],
    monthly_consumption_kwh: list[float],
    strategy: str,
) -> tuple[float, float, int | None]:
    """Расчётная точка: (инсоляция, суточный расход, номер определяющего месяца).

    worst_month — для автономных систем: массив должен вытянуть худший месяц.
    Худший месяц определяется не по одному лишь минимуму прихода, а по отношению
    расхода к приходу: при зимнем пике потребления определяющим может оказаться
    не самый тёмный месяц, а соседний, где расход выше. При равномерной нагрузке
    правило вырождается в прежнее — минимум инсоляции.

    annual_average — для гибридных и сетевых: нехватку компенсирует сеть, поэтому
    массив считается по средневзвешенному приходу и среднему суточному расходу.
    """
    daily_consumption = [
        monthly_consumption_kwh[index] / DAYS_IN_MONTH[index] for index in range(12)
    ]

    if strategy == "worst_month":
        worst_index = max(
            range(12), key=lambda index: daily_consumption[index] / max(0.05, monthly_poa[index])
        )
        return monthly_poa[worst_index], daily_consumption[worst_index], worst_index + 1

    weighted = sum(monthly_poa[index] * DAYS_IN_MONTH[index] for index in range(12)) / 365.0
    annual = sum(monthly_consumption_kwh)
    return weighted, annual / 365.0, None


# --------------------------------------------------------------------------------------
# 4. Угол наклона и потери
# --------------------------------------------------------------------------------------


def calculate_optimal_tilt(latitude: float, season: str = "year") -> float:
    """Аналитическая оценка оптимального угла, градусы.

    Классическое приближение: β ≈ φ с сезонной поправкой ±15°. Для годового режима
    используется уточнённая эмпирическая зависимость 0.76·φ + 3.1, которая лучше
    описывает вклад рассеянной радиации в средних широтах.

    Точное значение считает `solar_geometry.find_optimal_tilt` численно по
    фактическому приходу радиации; эта функция нужна для мгновенных оценок.
    """
    phi = abs(latitude)
    if season == "winter":
        tilt = phi + 15.0
    elif season == "summer":
        tilt = phi - 15.0
    else:
        tilt = 0.76 * phi + 3.1
    return round(max(0.0, min(75.0, tilt)), 1)


# Коэффициенты быстрой оценки потерь. Подобраны методом наименьших квадратов по
# самой модели переноса радиации: 660 комбинаций «уклон × азимут» для шести городов
# от Сочи до Санкт-Петербурга. Среднеквадратичное расхождение — 2.5 п.п., на
# типовых ориентациях (юг, юго-восток, восток, пологая кровля) — в пределах 1 п.п.
#
# Первоначально здесь стояла зависимость из испанского норматива CTE-HE5. Она
# откалибрована для широты ~41° и завышала потери восточного ската почти вдвое
# (28 % против фактических 15 %), поэтому заменена собственной аппроксимацией.
_LOSS_TILT_COEFF = 9.01e-5
_LOSS_AZIMUTH_COEFF = 0.330
_LOSS_AZIMUTH_BASE = 0.100


def estimate_tilt_losses_analytic(
    optimal_tilt: float, actual_tilt: float, azimuth: float
) -> float:
    """Быстрая оценка потерь от отклонения угла и азимута, доля 0..1.

    Нужна там, где нет данных по инсоляции точки: мгновенная подсказка в интерфейсе,
    пока не ответил сервер. Итоговый расчёт всегда использует `calculate_tilt_losses`
    по фактической модели прихода радиации.

    Составляющие перемножаются, а не складываются: потери от уклона и от азимута
    действуют на один и тот же поток, поэтому при большом отклонении сумма
    переоценивала бы итог.
    """
    tilt_term = min(_LOSS_TILT_COEFF * (actual_tilt - optimal_tilt) ** 2, 0.9)

    deviation = math.radians(abs(azimuth))
    azimuth_term = min(
        _LOSS_AZIMUTH_COEFF
        * (1.0 - math.cos(deviation))
        * (_LOSS_AZIMUTH_BASE + actual_tilt / 90.0),
        0.9,
    )

    combined = 1.0 - (1.0 - tilt_term) * (1.0 - azimuth_term)
    return round(max(0.0, min(0.85, combined)), 4)


def calculate_tilt_losses(
    monthly_ghi: list[float],
    latitude: float,
    actual_tilt: float,
    azimuth: float,
    optimal_tilt: float | None = None,
) -> TiltResult:
    """Потери от ориентации по модели переноса радиации на наклонную плоскость.

    Считается отношение годового прихода на реальную плоскость к приходу на
    оптимально ориентированную (юг, оптимальный угол). Учитывает и уклон, и азимут
    одновременно, поэтому отдельная поправка на ориентацию не нужна.
    """
    optimal_year = optimal_tilt if optimal_tilt is not None else find_optimal_tilt(
        monthly_ghi, latitude, azimuth=0.0, season="year"
    )

    poa_actual = annual_plane_of_array(monthly_ghi, latitude, actual_tilt, azimuth)
    poa_optimal = annual_plane_of_array(monthly_ghi, latitude, optimal_year, 0.0)

    loss = 0.0 if poa_optimal <= 0 else max(0.0, 1.0 - poa_actual / poa_optimal)

    return TiltResult(
        optimal_year=optimal_year,
        optimal_winter=find_optimal_tilt(monthly_ghi, latitude, 0.0, "winter"),
        optimal_summer=find_optimal_tilt(monthly_ghi, latitude, 0.0, "summer"),
        used_tilt=round(actual_tilt, 1),
        azimuth=round(azimuth, 1),
        loss_ratio=round(loss, 4),
        poa_annual_kwh_m2=round(poa_actual, 1),
        poa_optimal_kwh_m2=round(poa_optimal, 1),
    )


# --------------------------------------------------------------------------------------
# 5. Выработка
# --------------------------------------------------------------------------------------


def calculate_monthly_generation(
    pv_power_kw: float,
    monthly_poa: list[float],
    performance_ratio: float,
) -> list[float]:
    """Выработка по месяцам, кВт·ч."""
    return [
        round(pv_power_kw * poa * performance_ratio * DAYS_IN_MONTH[index], 1)
        for index, poa in enumerate(monthly_poa)
    ]


# --------------------------------------------------------------------------------------
# 6. Бюджет
# --------------------------------------------------------------------------------------


def estimate_budget(
    pv_power_kw: float,
    battery_nominal_kwh: float,
    inverter_power_kw: float,
    prices: PriceHints,
) -> dict[str, float]:
    """Ориентировочная смета, рубли.

    Крепления, кабель и защита оцениваются долей от стоимости основного
    оборудования — на этапе расчёта точные метражи неизвестны.
    """
    panels = pv_power_kw * 1000.0 * prices.panel_per_watt
    inverter = inverter_power_kw * prices.inverter_per_kw
    batteries = battery_nominal_kwh * prices.battery_per_kwh

    mounting = panels * 0.12
    wiring = (panels + inverter + batteries) * 0.07
    equipment = panels + inverter + batteries + mounting + wiring
    installation = equipment * 0.18

    return {
        "panels": round(panels),
        "inverter": round(inverter),
        "batteries": round(batteries),
        "mounting": round(mounting),
        "wiring": round(wiring),
        "equipment_total": round(equipment),
        "installation": round(installation),
        "total": round(equipment + installation),
    }


# --------------------------------------------------------------------------------------
# 7. Экономика
# --------------------------------------------------------------------------------------


def calculate_economics(
    monthly_generation_kwh: list[float],
    monthly_consumption_kwh: list[float],
    total_budget_rub: float,
    tariff_rub_kwh: float = DEFAULT_TARIFF_RUB_KWH,
    lifetime_years: int = SYSTEM_LIFETIME_YEARS,
) -> dict[str, float | None]:
    """Экономика проекта: экономия, окупаемость, выгода за срок службы.

    Деньги приносит только та энергия, которая заместила покупку из сети.
    Излишки в России сетевая компания у частного лица, как правило, не выкупает.

    Замещение считается по месяцам, а не сравнением годовых сумм: станция на
    113 % годового расхода не экономит 113 % счёта — летом она отдаёт больше,
    чем дом успевает потребить, а зимой недобирает, и излишек одного месяца не
    покрывает нехватку другого. Годовое сравнение завышало экономию примерно на
    десятую часть.

    Внутри суток совпадение тоже неполное, поэтому даже помесячная оценка
    остаётся оптимистичной для системы без накопителя.

    Деградация модулей учитывается: каждый год выработка падает на полпроцента,
    поэтому совокупная экономия меньше простого умножения на срок службы.
    """
    annual_generation_kwh = sum(monthly_generation_kwh)
    self_consumed = sum(
        min(max(0.0, monthly_generation_kwh[index]), max(0.0, monthly_consumption_kwh[index]))
        for index in range(len(monthly_generation_kwh))
    )
    annual_savings = self_consumed * tariff_rub_kwh

    payback_years: float | None = None
    if annual_savings > 0 and total_budget_rub > 0:
        payback_years = round(total_budget_rub / annual_savings, 1)

    lifetime_savings = 0.0
    lifetime_generation = 0.0
    for year in range(lifetime_years):
        factor = (1.0 - ANNUAL_DEGRADATION) ** year
        lifetime_savings += annual_savings * factor
        lifetime_generation += annual_generation_kwh * factor

    # Приведённая стоимость киловатт-часа: во что обходится собственная энергия.
    lcoe = (
        round(total_budget_rub / lifetime_generation, 2) if lifetime_generation > 0 else None
    )

    return {
        "tariff_rub_kwh": round(tariff_rub_kwh, 2),
        "self_consumed_kwh": round(self_consumed, 1),
        "surplus_kwh": round(max(0.0, annual_generation_kwh - self_consumed), 1),
        "annual_savings_rub": round(annual_savings),
        "payback_years": payback_years,
        "lifetime_years": lifetime_years,
        "lifetime_savings_rub": round(lifetime_savings),
        "lifetime_profit_rub": round(lifetime_savings - total_budget_rub),
        "lcoe_rub_kwh": lcoe,
    }


# --------------------------------------------------------------------------------------
# 8. Полный расчёт
# --------------------------------------------------------------------------------------


@dataclass
class CalculationInput:
    devices: list[Device] | None
    manual_daily_kwh: float | None
    autonomy_days: float
    system_type: str
    battery_chemistry: str
    latitude: float
    longitude: float
    azimuth: float
    tilt: float | None  # None → использовать оптимальный
    monthly_ghi: list[float]
    location_name: str | None = None
    insolation_source: str = "model"
    panel_power_w: int = REFERENCE_PANEL_W
    panel_area_m2: float = REFERENCE_PANEL_AREA_M2
    prices: PriceHints = field(default_factory=PriceHints)
    panel_count_override: int | None = None
    battery_module: BatteryModule | None = None
    tariff_rub_kwh: float = DEFAULT_TARIFF_RUB_KWH
    #: Расход по месяцам из квитанций, кВт·ч. Задан — считается по нему.
    monthly_consumption_kwh: list[float] | None = None
    #: Сколько часов важные приборы работают от аккумуляторов при отключении сети.
    backup_hours: float = DEFAULT_BACKUP_HOURS
    #: Средняя мощность важных приборов на время отключения, Вт.
    essential_load_w: float = DEFAULT_ESSENTIAL_LOAD_W
    #: Аккумуляторы выбранного типа из справочника: из них собирается блок резерва.
    battery_modules: list[BatteryModule] = field(default_factory=list)
    #: Число аккумуляторов, выбранное человеком (резерв на часы отключения).
    battery_count: int | None = None
    #: Инвертор, выбранный человеком вместо автоматического подбора.
    inverter: InverterChoice | None = None


def run_calculation(data: CalculationInput) -> dict[str, object]:
    profile = SYSTEM_PROFILES.get(data.system_type, SYSTEM_PROFILES["hybrid"])
    chemistry_key = data.battery_chemistry if data.battery_chemistry in BATTERY_CHEMISTRY else "AGM"
    chemistry = BATTERY_CHEMISTRY[chemistry_key]

    consumption = build_consumption(
        data.devices, data.manual_daily_kwh, data.monthly_consumption_kwh
    )
    monthly_consumption = consumption.monthly_profile_kwh

    # --- солнечный ресурс ---
    optimal_year = find_optimal_tilt(data.monthly_ghi, data.latitude, 0.0, "year")
    used_tilt = optimal_year if data.tilt is None else float(data.tilt)
    tilt = calculate_tilt_losses(
        data.monthly_ghi, data.latitude, used_tilt, data.azimuth, optimal_year
    )
    monthly_poa = [
        round(value, 3)
        for value in monthly_plane_of_array(
            data.monthly_ghi, data.latitude, used_tilt, data.azimuth
        )
    ]
    design_poa, design_daily_kwh, design_month = design_point(
        monthly_poa, monthly_consumption, profile.sizing_strategy
    )

    # --- массив ---
    if profile.has_array:
        pv_power_kw = calculate_pv_power(
            design_daily_kwh, design_poa, profile.performance_ratio
        )
        panel_count = max(
            MIN_PANEL_COUNT, math.ceil(pv_power_kw * 1000.0 / max(1, data.panel_power_w))
        )
        if data.panel_count_override:
            panel_count = max(MIN_PANEL_COUNT, int(data.panel_count_override))
    else:
        # Резервное питание: панелей нет, аккумуляторы заряжаются от сети.
        pv_power_kw = 0.0
        panel_count = 0
    array_power_kw = round(panel_count * data.panel_power_w / 1000.0, 3)
    array_area_m2 = round(panel_count * data.panel_area_m2, 1)

    # --- инвертор ---
    essential_kw = max(0.0, data.essential_load_w) / 1000.0
    if not profile.has_array:
        # Инвертор-ИБП питает только важные приборы, а не весь дом.
        inverter_power_w = max(MIN_BACKUP_INVERTER_W, data.essential_load_w * INVERTER_POWER_RESERVE)
        surge_w = inverter_power_w * 2
    else:
        inverter_power_w = consumption.peak_load_w * INVERTER_POWER_RESERVE
        if profile.key == "on_grid":
            inverter_power_w = max(inverter_power_w, array_power_kw * 1000.0 * 0.9)
        else:
            inverter_power_w = max(inverter_power_w, array_power_kw * 1000.0 * 0.6)
        surge_w = max(consumption.surge_load_w, inverter_power_w * 2)
    required_inverter_w = inverter_power_w
    system_voltage = choose_system_voltage(inverter_power_w, array_power_kw * 1000.0)
    if data.inverter is not None:
        # Выбранный аппарат задаёт и мощность, и напряжение батарейной шины.
        inverter_power_w = float(data.inverter.power_w)
        surge_w = float(data.inverter.peak_power_w or data.inverter.power_w * 2)
        if data.inverter.battery_voltage:
            system_voltage = int(data.inverter.battery_voltage)
    inverter_power_kw = round(inverter_power_w / 1000.0, 2)
    inverter_peak_kw = round(surge_w / 1000.0, 2)

    # --- аккумуляторы ---
    required_usable_kwh = 0.0
    if profile.battery_sizing == "days":
        battery = calculate_battery_capacity(
            # Резерв считается по самому тяжёлому месяцу: блок, рассчитанный на
            # средний день, в январе не вытянет заявленных суток автономии.
            daily_kwh=consumption.peak_daily_kwh,
            autonomy_days=data.autonomy_days,
            dod=float(chemistry["dod"]),
            round_trip_efficiency=float(chemistry["round_trip"]),
            system_voltage=system_voltage,
        )
        battery.chemistry = chemistry_key
        required_usable_kwh = battery.usable_kwh
    elif profile.battery_sizing == "hours":
        # Сеть в доме есть, аккумуляторы нужны на время отключений: держат важные
        # приборы заданное число часов, а не весь расход дома за сутки.
        required_usable_kwh = essential_kw * max(0.0, data.backup_hours)
        battery = calculate_battery_capacity(
            daily_kwh=required_usable_kwh,
            autonomy_days=1.0,
            dod=float(chemistry["dod"]),
            round_trip_efficiency=float(chemistry["round_trip"]),
            system_voltage=system_voltage,
        )
        battery.chemistry = chemistry_key
    else:
        battery = BatteryResult(
            required=False,
            usable_kwh=0.0,
            nominal_kwh=0.0,
            capacity_ah=0.0,
            system_voltage=system_voltage,
            dod=float(chemistry["dod"]),
            round_trip_efficiency=float(chemistry["round_trip"]),
            chemistry=chemistry_key,
        )

    # --- количество модулей АКБ ---
    # Считаем только для модулей выбранной химии: у другого типа своя глубина
    # разряда, и количество вышло бы несопоставимым с показанной ёмкостью блока.
    module = data.battery_module
    module_count: int | None = None
    bank_nominal_kwh: float | None = None
    bank_capped = False
    bank_plan = (
        plan_battery_bank(
            required_usable_kwh, battery.system_voltage, data.battery_modules,
            MAX_BACKUP_BATTERY_MODULES, count=data.battery_count,
        )
        if battery.required and profile.battery_sizing == "hours" and required_usable_kwh > 0
        else None
    )
    if bank_plan is not None:
        # Блок резерва собирается из реальных модулей: показываем то, что поставят,
        # а не голую потребность. Если в 4 АКБ не уложились — честно меньше часов.
        module = bank_plan.module
        module_count = bank_plan.count
        bank_nominal_kwh = bank_plan.nominal_kwh
        bank_capped = bank_plan.capped
        battery.nominal_kwh = bank_plan.nominal_kwh
        battery.usable_kwh = bank_plan.usable_kwh
        battery.capacity_ah = round(bank_plan.nominal_kwh * 1000.0 / battery.system_voltage, 1)
        battery.dod = module.dod
    elif battery.required and module is not None and module.nominal_kwh > 0:
        series = max(1, battery.system_voltage // module.voltage)
        string_kwh = series * module.nominal_kwh
        strings = max(1, math.ceil(battery.nominal_kwh / string_kwh))
        module_count = series * strings
        bank_nominal_kwh = round(module_count * module.nominal_kwh, 2)

    backup_hours_actual: float | None = None
    if battery.required and profile.battery_sizing == "hours" and essential_kw > 0:
        backup_hours_actual = round(battery.usable_kwh / essential_kw, 1)

    # --- выработка ---
    monthly_generation = calculate_monthly_generation(
        array_power_kw, monthly_poa, profile.performance_ratio
    )
    annual_generation = round(sum(monthly_generation), 1)

    # Худший месяц — тот, где выработка меньше всего закрывает расход, а не тот,
    # где она просто минимальна: при летнем пике потребления это разные месяцы.
    worst_index = min(
        range(12),
        key=lambda index: monthly_generation[index] / max(0.1, monthly_consumption[index]),
    )
    worst_coverage = (
        monthly_generation[worst_index] / monthly_consumption[worst_index]
        if monthly_consumption[worst_index]
        else 0.0
    )
    coverage = (
        annual_generation / consumption.annual_kwh if consumption.annual_kwh else 0.0
    )

    budget = estimate_budget(
        array_power_kw, battery.nominal_kwh, inverter_power_kw, data.prices
    )

    economics = calculate_economics(
        monthly_generation_kwh=monthly_generation,
        monthly_consumption_kwh=monthly_consumption,
        total_budget_rub=float(budget["total"]),
        tariff_rub_kwh=data.tariff_rub_kwh,
    )

    warnings = _build_warnings(
        profile=profile,
        chemistry_key=chemistry_key,
        battery=battery,
        tilt=tilt,
        array_area_m2=array_area_m2,
        worst_coverage=worst_coverage,
        worst_month=worst_index + 1,
        consumption=consumption,
        module_available=module is not None,
        system_key=profile.key,
        surplus_kwh=float(economics["surplus_kwh"] or 0),
        bank=bank_plan,
        backup_hours=data.backup_hours,
        backup_hours_actual=backup_hours_actual,
        essential_load_w=data.essential_load_w,
        autonomy_days=data.autonomy_days,
        battery_count=data.battery_count,
        inverter=data.inverter,
        required_inverter_w=required_inverter_w,
        battery_budget_share=(
            float(budget["batteries"]) / float(budget["total"]) if budget["total"] else 0.0
        ),
    )

    return {
        "system": {
            "type": profile.key,
            "label": profile.label,
            "performance_ratio": profile.performance_ratio,
            "sizing_strategy": profile.sizing_strategy,
            "design_month": design_month,
            "design_insolation": round(design_poa, 3),
        },
        "consumption": {
            "daily_kwh": consumption.daily_kwh,
            "monthly_kwh": consumption.monthly_kwh,
            "annual_kwh": consumption.annual_kwh,
            "peak_load_w": consumption.peak_load_w,
            "surge_load_w": consumption.surge_load_w,
            "connected_load_w": consumption.connected_load_w,
            "breakdown": consumption.breakdown,
            "monthly_profile_kwh": consumption.monthly_profile_kwh,
            "peak_daily_kwh": consumption.peak_daily_kwh,
        },
        "location": {
            "latitude": round(data.latitude, 4),
            "longitude": round(data.longitude, 4),
            "name": data.location_name,
            "insolation_source": data.insolation_source,
            "monthly_ghi": [round(value, 3) for value in data.monthly_ghi],
            "annual_ghi": round(
                sum(value * DAYS_IN_MONTH[index] for index, value in enumerate(data.monthly_ghi)), 1
            ),
        },
        "tilt": {
            "optimal_year": tilt.optimal_year,
            "optimal_winter": tilt.optimal_winter,
            "optimal_summer": tilt.optimal_summer,
            "used_tilt": tilt.used_tilt,
            "azimuth": tilt.azimuth,
            "loss_percent": round(tilt.loss_ratio * 100, 1),
            "poa_annual_kwh_m2": tilt.poa_annual_kwh_m2,
            "poa_optimal_kwh_m2": tilt.poa_optimal_kwh_m2,
            "monthly_poa": monthly_poa,
        },
        "array": {
            "required_power_kw": pv_power_kw,
            "power_kw": array_power_kw,
            "panel_count": panel_count,
            "panel_power_w": data.panel_power_w,
            "panel_area_m2": data.panel_area_m2,
            "area_m2": array_area_m2,
        },
        "battery": {
            "required": battery.required,
            "chemistry": battery.chemistry,
            "usable_kwh": battery.usable_kwh,
            "nominal_kwh": battery.nominal_kwh,
            "capacity_ah": battery.capacity_ah,
            "system_voltage": battery.system_voltage,
            "dod": battery.dod,
            "round_trip_efficiency": battery.round_trip_efficiency,
            "autonomy_days": data.autonomy_days,
            "sizing": profile.battery_sizing,
            "backup_hours": data.backup_hours,
            "backup_hours_actual": backup_hours_actual,
            "essential_load_w": round(data.essential_load_w),
            "required_usable_kwh": round(required_usable_kwh, 2),
            "capped": bank_capped,
            "max_modules": battery_module_limit(profile.key),
            "module_count": module_count,
            "module_name": module.name if module else None,
            "module_nominal_kwh": round(module.nominal_kwh, 2) if module else None,
            "bank_nominal_kwh": bank_nominal_kwh,
        },
        "inverter": {
            "name": data.inverter.name if data.inverter else None,
            "required_power_kw": round(required_inverter_w / 1000.0, 2),
            "power_kw": inverter_power_kw,
            "peak_power_kw": inverter_peak_kw,
            "type": profile.inverter_type,
            "battery_voltage": battery.system_voltage if profile.needs_battery else None,
        },
        "generation": {
            "monthly_kwh": monthly_generation,
            "annual_kwh": annual_generation,
            "monthly_consumption_kwh": monthly_consumption,
            "coverage_percent": round(min(coverage, 9.99) * 100, 1),
            "worst_month": worst_index + 1,
            "worst_month_coverage_percent": round(min(worst_coverage, 9.99) * 100, 1),
            "specific_yield": round(annual_generation / array_power_kw, 1)
            if array_power_kw
            else 0.0,
        },
        "budget": budget,
        "economics": economics,
        "warnings": warnings,
    }


def _kw(watts: float) -> str:
    return f"{watts / 1000:.1f}".replace(".", ",")


def _build_warnings(
    *,
    profile: SystemProfile,
    chemistry_key: str,
    battery: BatteryResult,
    tilt: TiltResult,
    array_area_m2: float,
    worst_coverage: float,
    worst_month: int,
    consumption: ConsumptionResult,
    module_available: bool = True,
    system_key: str = "hybrid",
    surplus_kwh: float = 0.0,
    bank: BankPlan | None = None,
    backup_hours: float = DEFAULT_BACKUP_HOURS,
    backup_hours_actual: float | None = None,
    essential_load_w: float = DEFAULT_ESSENTIAL_LOAD_W,
    autonomy_days: float = 1.0,
    battery_count: int | None = None,
    inverter: InverterChoice | None = None,
    required_inverter_w: float = 0.0,
    battery_budget_share: float = 0.0,
) -> list[dict[str, str]]:
    month_names = (
        "январе", "феврале", "марте", "апреле", "мае", "июне",
        "июле", "августе", "сентябре", "октябре", "ноябре", "декабре",
    )
    warnings: list[dict[str, str]] = []

    if tilt.loss_ratio > 0.15:
        warnings.append(
            {
                "level": "danger",
                "text": f"Ориентация ската снижает выработку на {tilt.loss_ratio * 100:.0f} %. "
                "Рассмотрите другой скат, подставки под панели или наземную установку.",
            }
        )
    elif tilt.loss_ratio > 0.05:
        warnings.append(
            {
                "level": "warning",
                "text": f"Потери от отклонения угла и азимута — {tilt.loss_ratio * 100:.0f} %. "
                "Подставки под панели окупятся на дистанции.",
            }
        )

    if bank is not None and bank.capped and backup_hours_actual is not None:
        hours = f"{backup_hours_actual:.1f}".replace(".", ",").removesuffix(",0")
        energy = f"{bank.usable_kwh:.1f}".replace(".", ",")
        warnings.append(
            {
                "level": "warning",
                "text": f"Блок из {bank.count} АКБ по {bank.module.capacity_ah} А·ч отдаёт "
                f"{energy} кВт·ч — при нагрузке {essential_load_w:.0f} Вт этого хватит на "
                f"{hours} ч вместо {backup_hours:.0f} ч. "
                + (
                    "Добавьте аккумуляторы или выберите более ёмкую модель."
                    if battery_count is not None and bank.count < MAX_BACKUP_BATTERY_MODULES
                    else "Больше четырёх аккумуляторов на резерв обычно не ставят: оставьте "
                    "при отключении только самое нужное или выберите более ёмкую модель."
                ),
            }
        )

    if not profile.has_array:
        warnings.append(
            {
                "level": "info",
                "text": "Резервное питание не снижает счёт за электричество: аккумуляторы "
                "заряжаются от сети, а при отключении инвертор за доли секунды переводит "
                "важные приборы на них. Солнечные панели можно добавить позже.",
            }
        )

    if system_key == "off_grid" and battery.required and battery_budget_share > 0.4:
        warnings.append(
            {
                "level": "warning",
                "text": f"Аккумуляторы — {battery_budget_share * 100:.0f} % стоимости станции: "
                f"дому без сети нужен запас на {autonomy_days:.0f} сут. расхода. Если сеть "
                "рядом есть, гибридная система с резервом на несколько часов обойдётся "
                "в разы дешевле.",
            }
        )

    if profile.has_array and profile.key != "on_grid" and worst_coverage < 0.8:
        warnings.append(
            {
                "level": "warning",
                "text": f"В {month_names[worst_month - 1]} выработка покрывает "
                f"{worst_coverage * 100:.0f} % потребления. Для круглогодичной автономности "
                "увеличьте массив или предусмотрите резервный генератор.",
            }
        )

    if inverter is not None and inverter.power_w < required_inverter_w * 0.95:
        warnings.append(
            {
                "level": "warning",
                "text": f"Инвертор {inverter.name} — {_kw(inverter.power_w)} кВт, а расчётная "
                f"нагрузка — {_kw(required_inverter_w)} кВт. Все приборы сразу он не потянет: "
                "выберите модель мощнее или оставьте автоматический подбор.",
            }
        )

    if battery.required and battery.nominal_kwh > 30 and chemistry_key in {"AGM", "GEL"}:
        warnings.append(
            {
                "level": "info",
                "text": f"Батарейный блок {battery.nominal_kwh:.0f} кВт·ч на {chemistry_key} — "
                f"это {battery.capacity_ah:.0f} А·ч при {battery.system_voltage} В. "
                "LiFePO4 при той же полезной ёмкости будет вдвое компактнее и долговечнее.",
            }
        )

    if array_area_m2 > 40:
        warnings.append(
            {
                "level": "info",
                "text": f"Массив займёт около {array_area_m2:.0f} м². Проверьте раскладку "
                "на фото крыши — площадь ската часто ограничивает мощность сильнее бюджета.",
            }
        )

    if system_key == "off_grid":
        warnings.append(
            {
                "level": "info",
                "text": "Окупаемость автономной станции считается относительно тарифа сети, "
                "хотя сети на объекте нет. Реальная альтернатива — дизельный генератор, "
                "и на его фоне срок окупаемости обычно заметно короче.",
            }
        )

    if surplus_kwh > consumption.annual_kwh * 0.15:
        warnings.append(
            {
                "level": "info",
                "text": f"Излишек выработки — около {surplus_kwh:.0f} кВт·ч в год. "
                "В экономию он не заходит: сетевая компания у частного лица энергию "
                "обычно не выкупает. Эту часть имеет смысл направить на бойлер, "
                "кондиционер или зарядку автомобиля.",
            }
        )

    if consumption.daily_kwh <= 0:
        warnings.append(
            {"level": "danger", "text": "Потребление не задано — расчёт не имеет смысла."}
        )

    return warnings
