"""Типовые бытовые приборы для быстрого заполнения первого шага калькулятора.

`power_w` — потребляемая мощность в работе, `hours_per_day` — типовое время работы
за сутки. Для приборов с циклическим режимом (холодильник, котёл) указано
эквивалентное время работы компрессора или горелки, а не время «во включённом виде».
`surge_factor` — кратность пускового тока: важна для выбора пиковой мощности инвертора.
"""

from __future__ import annotations

APPLIANCE_PRESETS: list[dict[str, object]] = [
    # --- Кухня ---
    {"slug": "fridge", "name": "Холодильник", "category": "Кухня", "power_w": 150, "hours_per_day": 8, "surge_factor": 3.0},
    {"slug": "freezer", "name": "Морозильная камера", "category": "Кухня", "power_w": 200, "hours_per_day": 8, "surge_factor": 3.0},
    {"slug": "kettle", "name": "Электрочайник", "category": "Кухня", "power_w": 2000, "hours_per_day": 0.5, "surge_factor": 1.0},
    {"slug": "microwave", "name": "Микроволновая печь", "category": "Кухня", "power_w": 1000, "hours_per_day": 0.5, "surge_factor": 1.5},
    {"slug": "electric_stove", "name": "Электроплита", "category": "Кухня", "power_w": 3000, "hours_per_day": 2, "surge_factor": 1.0},
    {"slug": "oven", "name": "Духовой шкаф", "category": "Кухня", "power_w": 2500, "hours_per_day": 1, "surge_factor": 1.0},
    {"slug": "dishwasher", "name": "Посудомоечная машина", "category": "Кухня", "power_w": 1800, "hours_per_day": 1, "surge_factor": 2.0},
    {"slug": "hood", "name": "Кухонная вытяжка", "category": "Кухня", "power_w": 150, "hours_per_day": 2, "surge_factor": 2.0},
    {"slug": "multicooker", "name": "Мультиварка", "category": "Кухня", "power_w": 900, "hours_per_day": 1, "surge_factor": 1.0},
    # --- Освещение ---
    {"slug": "led_lighting", "name": "Освещение LED, весь дом", "category": "Освещение", "power_w": 200, "hours_per_day": 6, "surge_factor": 1.0},
    {"slug": "outdoor_lighting", "name": "Уличное освещение", "category": "Освещение", "power_w": 100, "hours_per_day": 8, "surge_factor": 1.0},
    # --- Климат ---
    {"slug": "ac", "name": "Кондиционер, инверторный", "category": "Климат", "power_w": 1000, "hours_per_day": 6, "surge_factor": 2.0},
    {"slug": "ac_onoff", "name": "Кондиционер, обычный", "category": "Климат", "power_w": 1400, "hours_per_day": 6, "surge_factor": 5.0},
    {"slug": "heat_pump", "name": "Тепловой насос", "category": "Климат", "power_w": 2000, "hours_per_day": 8, "surge_factor": 3.0},
    {"slug": "gas_boiler", "name": "Газовый котёл, автоматика", "category": "Климат", "power_w": 120, "hours_per_day": 24, "surge_factor": 2.0},
    {"slug": "electric_boiler", "name": "Электрокотёл", "category": "Климат", "power_w": 6000, "hours_per_day": 6, "surge_factor": 1.0},
    {"slug": "circulation_pump", "name": "Циркуляционный насос", "category": "Климат", "power_w": 60, "hours_per_day": 12, "surge_factor": 3.0},
    {"slug": "heater", "name": "Обогреватель", "category": "Климат", "power_w": 1500, "hours_per_day": 5, "surge_factor": 1.0},
    {"slug": "warm_floor", "name": "Тёплый пол", "category": "Климат", "power_w": 800, "hours_per_day": 6, "surge_factor": 1.0},
    {"slug": "ventilation", "name": "Приточная вентиляция", "category": "Климат", "power_w": 150, "hours_per_day": 12, "surge_factor": 2.5},
    # --- Вода ---
    {"slug": "well_pump", "name": "Скважинный насос", "category": "Вода", "power_w": 1000, "hours_per_day": 2, "surge_factor": 4.0},
    {"slug": "booster_pump", "name": "Насосная станция", "category": "Вода", "power_w": 750, "hours_per_day": 2, "surge_factor": 3.5},
    {"slug": "water_heater", "name": "Бойлер, накопительный", "category": "Вода", "power_w": 2000, "hours_per_day": 3, "surge_factor": 1.0},
    {"slug": "septic", "name": "Септик, аэратор", "category": "Вода", "power_w": 60, "hours_per_day": 24, "surge_factor": 2.0},
    {"slug": "pool_pump", "name": "Насос фильтрации бассейна", "category": "Вода", "power_w": 750, "hours_per_day": 6, "surge_factor": 3.0},
    # --- Быт ---
    {"slug": "washer", "name": "Стиральная машина", "category": "Быт", "power_w": 2000, "hours_per_day": 1, "surge_factor": 2.0},
    {"slug": "dryer", "name": "Сушильная машина", "category": "Быт", "power_w": 2500, "hours_per_day": 1, "surge_factor": 2.0},
    {"slug": "iron", "name": "Утюг", "category": "Быт", "power_w": 1800, "hours_per_day": 0.5, "surge_factor": 1.0},
    {"slug": "vacuum", "name": "Пылесос", "category": "Быт", "power_w": 1200, "hours_per_day": 0.5, "surge_factor": 2.5},
    {"slug": "hair_dryer", "name": "Фен", "category": "Быт", "power_w": 1600, "hours_per_day": 0.2, "surge_factor": 1.5},
    # --- Электроника ---
    {"slug": "tv", "name": "Телевизор", "category": "Электроника", "power_w": 120, "hours_per_day": 5, "surge_factor": 1.5},
    {"slug": "desktop", "name": "Компьютер", "category": "Электроника", "power_w": 300, "hours_per_day": 6, "surge_factor": 1.5},
    {"slug": "laptop", "name": "Ноутбук", "category": "Электроника", "power_w": 65, "hours_per_day": 6, "surge_factor": 1.2},
    {"slug": "router", "name": "Роутер и сетевое оборудование", "category": "Электроника", "power_w": 15, "hours_per_day": 24, "surge_factor": 1.0},
    {"slug": "cctv", "name": "Видеонаблюдение", "category": "Электроника", "power_w": 40, "hours_per_day": 24, "surge_factor": 1.0},
    # --- Прочее ---
    {"slug": "gate", "name": "Автоматические ворота", "category": "Прочее", "power_w": 300, "hours_per_day": 0.2, "surge_factor": 4.0},
    {"slug": "welder", "name": "Сварочный аппарат", "category": "Прочее", "power_w": 4000, "hours_per_day": 0.5, "surge_factor": 1.5},
    {"slug": "workshop", "name": "Электроинструмент, мастерская", "category": "Прочее", "power_w": 1500, "hours_per_day": 1, "surge_factor": 3.0},
    {"slug": "greenhouse", "name": "Теплица, досветка и обогрев", "category": "Прочее", "power_w": 600, "hours_per_day": 8, "surge_factor": 1.0},
    {"slug": "ev_charger", "name": "Зарядка электромобиля", "category": "Прочее", "power_w": 3500, "hours_per_day": 4, "surge_factor": 1.0},
]

APPLIANCE_CATEGORIES: list[str] = [
    "Кухня",
    "Освещение",
    "Климат",
    "Вода",
    "Быт",
    "Электроника",
    "Прочее",
]
