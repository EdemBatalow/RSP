"""Справочник населённых пунктов и климатических профилей прозрачности атмосферы.

Помесячная инсоляция считается как H = Kt · H0, где H0 — внеатмосферный приход
для широты точки (чистая астрономия), а Kt — средний индекс ясности климатической
зоны. Такой подход даёт физически согласованные значения для любой точки и
уточняется реальными данными NASA POWER, когда есть сеть.

Значения Kt не оценочные: они получены обратным пересчётом из помесячных сумм
горизонтальной радиации PVGIS v5.2 (JRC, наборы SARAH2/ERA5) для опорного города
каждой климатической зоны. Модель на этих коэффициентах воспроизводит годовую сумму
опорного города точно и даёт разумную интерполяцию для остальных точек зоны.

Опорные города и годовая сумма GHI по PVGIS указаны рядом с каждым профилем.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

# Индекс ясности по месяцам, январь → декабрь.
CLEARNESS_PROFILES: dict[str, list[float]] = {
    # Симферополь (44.95°), PVGIS: 1429 кВт·ч/м² в год
    "crimea_coastal": [0.369, 0.421, 0.463, 0.540, 0.542, 0.560, 0.591, 0.617, 0.577, 0.524, 0.458, 0.393],
    # Краснодар (45.04°), PVGIS: 1382 кВт·ч/м² в год
    "south_steppe": [0.344, 0.419, 0.433, 0.511, 0.519, 0.555, 0.577, 0.608, 0.566, 0.503, 0.430, 0.369],
    # Сочи (43.60°), PVGIS: 1388 кВт·ч/м² в год
    "black_sea_humid": [0.356, 0.409, 0.406, 0.480, 0.501, 0.564, 0.578, 0.594, 0.552, 0.504, 0.464, 0.393],
    # Махачкала (42.98°), PVGIS: 1327 кВт·ч/м² в год
    "caucasus": [0.357, 0.387, 0.424, 0.467, 0.498, 0.526, 0.536, 0.548, 0.528, 0.451, 0.396, 0.363],
    # Москва (55.76°), PVGIS: 999 кВт·ч/м² в год
    "central": [0.315, 0.382, 0.437, 0.470, 0.481, 0.484, 0.474, 0.486, 0.430, 0.338, 0.264, 0.244],
    # Санкт-Петербург (59.94°), PVGIS: 928 кВт·ч/м² в год
    "northwest": [0.255, 0.345, 0.446, 0.475, 0.500, 0.486, 0.478, 0.465, 0.418, 0.331, 0.239, 0.172],
    # Самара (53.20°), PVGIS: 1208 кВт·ч/м² в год
    "volga_ural": [0.412, 0.493, 0.557, 0.539, 0.542, 0.541, 0.550, 0.539, 0.487, 0.418, 0.346, 0.333],
    # Новосибирск (55.03°), PVGIS: 1162 кВт·ч/м² в год
    "siberia": [0.465, 0.522, 0.567, 0.563, 0.533, 0.539, 0.516, 0.513, 0.484, 0.383, 0.370, 0.386],
    # Владивосток (43.12°), PVGIS: 1405 кВт·ч/м² в год
    "far_east": [0.647, 0.653, 0.633, 0.560, 0.480, 0.424, 0.392, 0.424, 0.524, 0.573, 0.569, 0.597],
}

DEFAULT_PROFILE = "central"


@dataclass(frozen=True)
class Region:
    slug: str
    name: str
    area: str
    latitude: float
    longitude: float
    profile: str


REGIONS: tuple[Region, ...] = (
    # --- Крым ---
    Region("simferopol", "Симферополь", "Крым", 44.95, 34.10, "crimea_coastal"),
    Region("sevastopol", "Севастополь", "Крым", 44.62, 33.53, "crimea_coastal"),
    Region("yalta", "Ялта", "Крым", 44.50, 34.17, "crimea_coastal"),
    Region("alushta", "Алушта", "Крым", 44.68, 34.41, "crimea_coastal"),
    Region("evpatoria", "Евпатория", "Крым", 45.19, 33.37, "crimea_coastal"),
    Region("saki", "Саки", "Крым", 45.13, 33.60, "crimea_coastal"),
    Region("kerch", "Керчь", "Крым", 45.36, 36.47, "crimea_coastal"),
    Region("feodosia", "Феодосия", "Крым", 45.03, 35.38, "crimea_coastal"),
    Region("sudak", "Судак", "Крым", 44.85, 34.98, "crimea_coastal"),
    Region("bakhchisaray", "Бахчисарай", "Крым", 44.75, 33.86, "crimea_coastal"),
    Region("dzhankoy", "Джанкой", "Крым", 45.71, 34.39, "south_steppe"),
    Region("krasnoperekopsk", "Красноперекопск", "Крым", 45.95, 33.79, "south_steppe"),
    # --- Юг России ---
    Region("krasnodar", "Краснодар", "Краснодарский край", 45.04, 38.98, "south_steppe"),
    Region("sochi", "Сочи", "Краснодарский край", 43.60, 39.73, "black_sea_humid"),
    Region("anapa", "Анапа", "Краснодарский край", 44.89, 37.32, "south_steppe"),
    Region("novorossiysk", "Новороссийск", "Краснодарский край", 44.72, 37.77, "black_sea_humid"),
    Region("gelendzhik", "Геленджик", "Краснодарский край", 44.56, 38.08, "black_sea_humid"),
    Region("rostov", "Ростов-на-Дону", "Ростовская область", 47.22, 39.72, "south_steppe"),
    Region("taganrog", "Таганрог", "Ростовская область", 47.24, 38.90, "south_steppe"),
    Region("stavropol", "Ставрополь", "Ставропольский край", 45.04, 41.97, "south_steppe"),
    Region("volgograd", "Волгоград", "Волгоградская область", 48.71, 44.51, "south_steppe"),
    Region("astrakhan", "Астрахань", "Астраханская область", 46.35, 48.04, "south_steppe"),
    Region("elista", "Элиста", "Калмыкия", 46.31, 44.26, "south_steppe"),
    Region("makhachkala", "Махачкала", "Дагестан", 42.98, 47.50, "caucasus"),
    Region("grozny", "Грозный", "Чечня", 43.31, 45.69, "caucasus"),
    Region("vladikavkaz", "Владикавказ", "Северная Осетия", 43.02, 44.68, "caucasus"),
    Region("nalchik", "Нальчик", "Кабардино-Балкария", 43.48, 43.62, "caucasus"),
    # --- Центр и Поволжье ---
    Region("moscow", "Москва", "Московская область", 55.76, 37.62, "central"),
    Region("voronezh", "Воронеж", "Воронежская область", 51.67, 39.19, "central"),
    Region("belgorod", "Белгород", "Белгородская область", 50.60, 36.59, "central"),
    Region("lipetsk", "Липецк", "Липецкая область", 52.61, 39.59, "central"),
    Region("tula", "Тула", "Тульская область", 54.19, 37.62, "central"),
    Region("ryazan", "Рязань", "Рязанская область", 54.63, 39.74, "central"),
    Region("nizhny", "Нижний Новгород", "Нижегородская область", 56.33, 44.00, "central"),
    Region("kazan", "Казань", "Татарстан", 55.79, 49.11, "central"),
    Region("penza", "Пенза", "Пензенская область", 53.20, 45.00, "volga_ural"),
    Region("saratov", "Саратов", "Саратовская область", 51.53, 46.03, "volga_ural"),
    Region("samara", "Самара", "Самарская область", 53.20, 50.15, "volga_ural"),
    Region("ufa", "Уфа", "Башкортостан", 54.74, 55.97, "volga_ural"),
    Region("orenburg", "Оренбург", "Оренбургская область", 51.77, 55.10, "volga_ural"),
    # --- Северо-Запад ---
    Region("spb", "Санкт-Петербург", "Ленинградская область", 59.94, 30.31, "northwest"),
    Region("kaliningrad", "Калининград", "Калининградская область", 54.71, 20.51, "northwest"),
    Region("pskov", "Псков", "Псковская область", 57.82, 28.33, "northwest"),
    Region("arkhangelsk", "Архангельск", "Архангельская область", 64.54, 40.54, "northwest"),
    # --- Урал и Сибирь ---
    Region("ekaterinburg", "Екатеринбург", "Свердловская область", 56.84, 60.65, "volga_ural"),
    Region("chelyabinsk", "Челябинск", "Челябинская область", 55.16, 61.40, "volga_ural"),
    Region("tyumen", "Тюмень", "Тюменская область", 57.15, 65.53, "volga_ural"),
    Region("omsk", "Омск", "Омская область", 54.99, 73.37, "siberia"),
    Region("novosibirsk", "Новосибирск", "Новосибирская область", 55.03, 82.92, "siberia"),
    Region("barnaul", "Барнаул", "Алтайский край", 53.35, 83.78, "siberia"),
    Region("krasnoyarsk", "Красноярск", "Красноярский край", 56.01, 92.87, "siberia"),
    Region("irkutsk", "Иркутск", "Иркутская область", 52.29, 104.30, "siberia"),
    Region("ulan_ude", "Улан-Удэ", "Бурятия", 51.83, 107.58, "siberia"),
    Region("chita", "Чита", "Забайкальский край", 52.03, 113.50, "siberia"),
    Region("yakutsk", "Якутск", "Якутия", 62.03, 129.73, "siberia"),
    # --- Дальний Восток ---
    Region("vladivostok", "Владивосток", "Приморский край", 43.12, 131.89, "far_east"),
    Region("khabarovsk", "Хабаровск", "Хабаровский край", 48.48, 135.08, "far_east"),
    Region("blagoveshchensk", "Благовещенск", "Амурская область", 50.29, 127.53, "far_east"),
)

REGIONS_BY_SLUG: dict[str, Region] = {region.slug: region for region in REGIONS}


def nearest_region(latitude: float, longitude: float) -> Region:
    """Ближайший населённый пункт справочника по ортодромическому расстоянию."""

    def distance(region: Region) -> float:
        lat1, lat2 = math.radians(latitude), math.radians(region.latitude)
        d_lat = lat2 - lat1
        d_lon = math.radians(region.longitude - longitude)
        a = (
            math.sin(d_lat / 2) ** 2
            + math.cos(lat1) * math.cos(lat2) * math.sin(d_lon / 2) ** 2
        )
        return 2 * math.asin(min(1.0, math.sqrt(a)))

    return min(REGIONS, key=distance)


def clearness_profile(profile_key: str) -> list[float]:
    return CLEARNESS_PROFILES.get(profile_key, CLEARNESS_PROFILES[DEFAULT_PROFILE])
