"""Солнечная геометрия и пересчёт радиации на наклонную плоскость.

Модель классическая (Duffie & Beckman, «Solar Engineering of Thermal Processes»):

1. Склонение Солнца — формула Купера.
2. Внеатмосферный приход H0 — интегрирование по часовому углу.
3. Разделение суточной суммарной радиации на прямую и рассеянную — корреляция
   Эрбса по индексу ясности Kt = H / H0.
4. Разложение суток на часы — Collares-Pereira & Rabl: суммарная радиация
   распределяется по часам множителем r_t, рассеянная — множителем r_d.
5. Перенос каждого часа на наклонную плоскость — анизотропная модель HDKR
   (Hay — Davies — Klucher — Reindl).

Почему почасово, а не по суткам целиком. Суточное усреднение коэффициента R_b
неявно считает, что прямая радиация распределена по светлому времени пропорционально
косинусу зенитного угла. Это заметно занижает вклад полудня, когда наклонная плоскость
работает лучше всего, и утренних часов, когда она почти не работает. В результате
летний приход недооценивается, а оптимальный уклон получается на 8–12° меньше
реального. Почасовое разложение снимает эту ошибку и при этом считается быстрее:
геометрия суток кэшируется и не пересчитывается при переборе уклонов.

Соглашение по азимуту: 0° — юг, отрицательные значения — восток, положительные —
запад. Север — ±180°.
"""

from __future__ import annotations

import math
from functools import lru_cache

SOLAR_CONSTANT = 1367.0  # Вт/м², солнечная постоянная
J_TO_KWH = 3.6e6

# Характерные дни месяцев по Клейну — день, чей приход близок к среднему за месяц.
REPRESENTATIVE_DAY = (17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344)
DAYS_IN_MONTH = (31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)

WINTER_MONTHS = (11, 12, 1, 2)
SUMMER_MONTHS = (5, 6, 7, 8)

_HOUR_STEP_DEG = 15.0  # часовой шаг разложения суток
_MIN_COS_ZENITH = 0.02  # ниже — Солнце у горизонта, вклад пренебрежим
_DEFAULT_ALBEDO = 0.2


def declination(day_of_year: int) -> float:
    """Склонение Солнца в градусах (формула Купера)."""
    return 23.45 * math.sin(math.radians(360.0 * (284 + day_of_year) / 365.0))


def sunset_hour_angle(latitude: float, day_of_year: int) -> float:
    """Часовой угол захода Солнца в градусах для горизонтальной поверхности."""
    phi = math.radians(latitude)
    delta = math.radians(declination(day_of_year))
    cos_ws = max(-1.0, min(1.0, -math.tan(phi) * math.tan(delta)))
    return math.degrees(math.acos(cos_ws))


def daylight_hours(latitude: float, day_of_year: int) -> float:
    return 2.0 / 15.0 * sunset_hour_angle(latitude, day_of_year)


def extraterrestrial_daily(latitude: float, day_of_year: int) -> float:
    """Суточный внеатмосферный приход на горизонтальную площадку, кВт·ч/м²."""
    phi = math.radians(latitude)
    delta = math.radians(declination(day_of_year))
    ws = math.radians(sunset_hour_angle(latitude, day_of_year))
    eccentricity = 1.0 + 0.033 * math.cos(math.radians(360.0 * day_of_year / 365.0))

    joules = (
        (24 * 3600 / math.pi)
        * SOLAR_CONSTANT
        * eccentricity
        * (math.cos(phi) * math.cos(delta) * math.sin(ws) + ws * math.sin(phi) * math.sin(delta))
    )
    return max(0.0, joules / J_TO_KWH)


def monthly_extraterrestrial(latitude: float) -> list[float]:
    """Внеатмосферный приход по месяцам, кВт·ч/м² в сутки."""
    return [extraterrestrial_daily(latitude, day) for day in REPRESENTATIVE_DAY]


def diffuse_fraction(clearness_index: float, sunset_angle: float) -> float:
    """Доля рассеянной радиации в суточной суммарной — корреляция Эрбса.

    Используется именно суточная форма корреляции (не часовая): она разбита на два
    диапазона по часовому углу захода, то есть по длине дня. Часовая формула на
    суточных данных завышает рассеянную составляющую и занижает оптимальный уклон.
    """
    kt = max(0.0, min(1.0, clearness_index))

    if sunset_angle <= 81.4:
        if kt >= 0.715:
            return 0.143
        fraction = (
            1.0
            - 0.2727 * kt
            + 2.4495 * kt**2
            - 11.9514 * kt**3
            + 9.3879 * kt**4
        )
    else:
        if kt >= 0.722:
            return 0.175
        fraction = 1.0 + 0.2832 * kt - 2.5557 * kt**2 + 0.8448 * kt**3

    return max(0.10, min(1.0, fraction))


@lru_cache(maxsize=4096)
def _hourly_profile(
    latitude: float, day_of_year: int, ghi_daily: float
) -> tuple[tuple[float, float, float, float, float, float], ...]:
    """Почасовое разложение суток.

    Возвращает кортеж записей (ω, cos θz, I, I_d, I_b, A_i) для светлых часов:
    часовой угол в радианах, косинус зенитного угла, суммарная, рассеянная и прямая
    радиация за час (кВт·ч/м²) и индекс анизотропии для модели HDKR.

    Суммы I и I_d нормируются так, чтобы точно воспроизводить суточные значения —
    почасовое разложение только перераспределяет энергию внутри суток.
    """
    if ghi_daily <= 0:
        return ()

    h0_daily = extraterrestrial_daily(latitude, day_of_year)
    if h0_daily <= 0:
        return ()

    ws_deg = sunset_hour_angle(latitude, day_of_year)
    ws = math.radians(ws_deg)
    denominator = math.sin(ws) - ws * math.cos(ws)
    if denominator <= 1e-6:
        return ()

    kt = ghi_daily / h0_daily
    diffuse_daily = ghi_daily * diffuse_fraction(kt, ws_deg)

    phi = math.radians(latitude)
    delta = math.radians(declination(day_of_year))
    sin_phi, cos_phi = math.sin(phi), math.cos(phi)
    sin_delta, cos_delta = math.sin(delta), math.cos(delta)

    # Коэффициенты Collares-Pereira & Rabl для суммарной радиации.
    a = 0.409 + 0.5016 * math.sin(ws - math.pi / 3.0)
    b = 0.6609 - 0.4767 * math.sin(ws - math.pi / 3.0)

    eccentricity = 1.0 + 0.033 * math.cos(math.radians(360.0 * day_of_year / 365.0))
    half_step = math.radians(_HOUR_STEP_DEG) / 2.0

    raw: list[tuple[float, float, float, float, float]] = []
    steps = int(360.0 / _HOUR_STEP_DEG)
    for index in range(steps):
        omega = math.radians(-180.0 + (index + 0.5) * _HOUR_STEP_DEG)
        cos_zenith = sin_phi * sin_delta + cos_phi * cos_delta * math.cos(omega)
        if cos_zenith < _MIN_COS_ZENITH:
            continue

        shape = (math.cos(omega) - math.cos(ws)) / denominator
        if shape <= 0:
            continue

        r_total = (math.pi / 24.0) * (a + b * math.cos(omega)) * shape
        r_diffuse = (math.pi / 24.0) * shape

        # Внеатмосферный приход за этот час — база для индекса анизотропии.
        omega_1, omega_2 = omega - half_step, omega + half_step
        h0_hour = max(
            0.0,
            (12 * 3600 / math.pi)
            * SOLAR_CONSTANT
            * eccentricity
            * (
                cos_phi * cos_delta * (math.sin(omega_2) - math.sin(omega_1))
                + (omega_2 - omega_1) * sin_phi * sin_delta
            )
            / J_TO_KWH,
        )

        raw.append((omega, cos_zenith, max(0.0, r_total), max(0.0, r_diffuse), h0_hour))

    if not raw:
        return ()

    total_weight = sum(item[2] for item in raw)
    diffuse_weight = sum(item[3] for item in raw)
    if total_weight <= 0 or diffuse_weight <= 0:
        return ()

    profile: list[tuple[float, float, float, float, float, float]] = []
    for omega, cos_zenith, r_total, r_diffuse, h0_hour in raw:
        total = ghi_daily * r_total / total_weight
        diffuse = min(total, diffuse_daily * r_diffuse / diffuse_weight)
        beam = max(0.0, total - diffuse)
        anisotropy = min(1.0, beam / h0_hour) if h0_hour > 0 else 0.0
        profile.append((omega, cos_zenith, total, diffuse, beam, anisotropy))

    return tuple(profile)


def cos_incidence(
    latitude: float, day_of_year: int, omega: float, tilt: float, azimuth: float
) -> float:
    """Косинус угла падения на наклонную плоскость (Duffie & Beckman, 1.6.2)."""
    phi = math.radians(latitude)
    delta = math.radians(declination(day_of_year))
    beta = math.radians(tilt)
    gamma = math.radians(azimuth)

    return (
        math.sin(delta) * math.sin(phi) * math.cos(beta)
        - math.sin(delta) * math.cos(phi) * math.sin(beta) * math.cos(gamma)
        + math.cos(delta) * math.cos(phi) * math.cos(beta) * math.cos(omega)
        + math.cos(delta) * math.sin(phi) * math.sin(beta) * math.cos(gamma) * math.cos(omega)
        + math.cos(delta) * math.sin(beta) * math.sin(gamma) * math.sin(omega)
    )


def beam_tilt_factor(
    latitude: float, day_of_year: int, tilt: float, azimuth: float, ghi_daily: float
) -> float:
    """R_b — отношение суточной прямой радиации на наклонную плоскость к горизонтальной."""
    profile = _hourly_profile(latitude, day_of_year, ghi_daily)
    if not profile:
        return 0.0

    numerator = denominator = 0.0
    for omega, cos_zenith, _total, _diffuse, beam, _anisotropy in profile:
        if beam <= 0:
            continue
        incidence = cos_incidence(latitude, day_of_year, omega, tilt, azimuth)
        denominator += beam
        if incidence > 0:
            numerator += beam * incidence / cos_zenith

    return numerator / denominator if denominator > 0 else 0.0


def plane_of_array_daily(
    ghi_daily: float,
    latitude: float,
    day_of_year: int,
    tilt: float,
    azimuth: float,
    albedo: float = _DEFAULT_ALBEDO,
) -> float:
    """Суточный приход на наклонную плоскость, кВт·ч/м².

    ghi_daily — суммарная радиация на горизонтальную площадку, кВт·ч/м² в сутки.
    """
    profile = _hourly_profile(latitude, day_of_year, ghi_daily)
    if not profile:
        return 0.0

    beta = math.radians(tilt)
    sky_view = (1.0 + math.cos(beta)) / 2.0
    ground_view = (1.0 - math.cos(beta)) / 2.0
    horizon_brightening = math.sin(beta / 2.0) ** 3

    result = 0.0
    for omega, cos_zenith, total, diffuse, beam, anisotropy in profile:
        incidence = cos_incidence(latitude, day_of_year, omega, tilt, azimuth)
        r_b = max(0.0, incidence) / cos_zenith

        # HDKR: околосолнечная часть рассеянной радиации ведёт себя как прямая,
        # у горизонта небо ярче — за это отвечает модулирующий множитель f.
        f = math.sqrt(beam / total) if total > 0 else 0.0
        circumsolar = (beam + diffuse * anisotropy) * r_b
        isotropic = diffuse * (1.0 - anisotropy) * sky_view * (1.0 + f * horizon_brightening)
        reflected = total * albedo * ground_view

        result += circumsolar + isotropic + reflected

    return max(0.0, result)


def monthly_plane_of_array(
    monthly_ghi: list[float],
    latitude: float,
    tilt: float,
    azimuth: float,
    albedo: float = _DEFAULT_ALBEDO,
) -> list[float]:
    """Помесячный приход на наклонную плоскость, кВт·ч/м² в сутки."""
    return [
        plane_of_array_daily(ghi, latitude, REPRESENTATIVE_DAY[index], tilt, azimuth, albedo)
        for index, ghi in enumerate(monthly_ghi)
    ]


def annual_plane_of_array(
    monthly_ghi: list[float],
    latitude: float,
    tilt: float,
    azimuth: float,
    months: tuple[int, ...] | None = None,
    albedo: float = _DEFAULT_ALBEDO,
) -> float:
    """Приход на наклонную плоскость за период, кВт·ч/м².

    months — номера месяцев 1..12; None означает весь год.
    """
    selected = range(1, 13) if months is None else months
    return sum(
        plane_of_array_daily(
            monthly_ghi[month - 1],
            latitude,
            REPRESENTATIVE_DAY[month - 1],
            tilt,
            azimuth,
            albedo,
        )
        * DAYS_IN_MONTH[month - 1]
        for month in selected
    )


def find_optimal_tilt(
    monthly_ghi: list[float],
    latitude: float,
    azimuth: float = 0.0,
    season: str = "year",
    albedo: float = _DEFAULT_ALBEDO,
) -> float:
    """Численный поиск уклона, максимизирующего приход за выбранный период.

    Перебор с шагом 1° в диапазоне 0…75°, затем уточнение с шагом 0.25°.
    """
    months: tuple[int, ...] | None
    if season == "winter":
        months = WINTER_MONTHS
    elif season == "summer":
        months = SUMMER_MONTHS
    else:
        months = None

    def yield_at(tilt: float) -> float:
        return annual_plane_of_array(monthly_ghi, latitude, tilt, azimuth, months, albedo)

    coarse = max(range(0, 76), key=lambda tilt: yield_at(float(tilt)))
    low = max(0.0, coarse - 1.0)
    high = min(75.0, coarse + 1.0)

    best_tilt, best_value = float(coarse), yield_at(float(coarse))
    steps = int((high - low) / 0.25)
    for index in range(steps + 1):
        tilt = low + index * 0.25
        value = yield_at(tilt)
        if value > best_value:
            best_tilt, best_value = tilt, value

    return round(best_tilt, 1)
