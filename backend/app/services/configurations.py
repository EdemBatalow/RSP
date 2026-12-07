"""Варианты комплектации станции.

Экран подбора оборудования показывает не каталог, а несколько готовых систем под
один и тот же дом. Каждый вариант — это полноценный прогон расчётного ядра с
изменённым одним параметром и подбор оборудования под его результат. Поэтому
цифры вариантов сопоставимы между собой и совпадают с тем, что человек уже видел
на шаге результата: они посчитаны тем же кодом, а не пересчитаны приблизительно.

Варианты не выдумываются «для красоты»: каждый отвечает на вопрос, который у
владельца дома действительно возникает.

    Расчётная        — то, что насчитала станция.
    Зимний запас     — массив по худшему месяцу, а не по среднему за год.
    Вся крыша        — столько модулей, сколько поместилось в редакторе.
    Больше автономии — на сутки дольше без солнца.
    Без накопителя   — сетевая схема: свинцовый блок стоит дороже всего остального.

Вариант попадает в выдачу только если он отличается от расчётного по существу:
предлагать «зимний запас», совпадающий с базовым, — обман.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

from app.services.equipment_ports import EquipmentRepository

from app.services.calculations import (
    SYSTEM_PROFILES,
    CalculationInput,
    calculate_pv_power,
    design_point,
    run_calculation,
)
from app.services.equipment_selector import select_equipment

#: Больше четырёх систем рядом человек уже не сравнивает — он выбирает наугад.
MAX_CONFIGURATIONS = 4

#: Максимальный запас автономности, который вообще имеет смысл предлагать.
MAX_AUTONOMY_DAYS = 5.0

#: Ступени резерва на время отключения сети, часы.
BACKUP_HOUR_STEPS = (3.0, 6.0, 12.0, 24.0)


def _hours(value: float) -> str:
    return f"{value:.1f}".replace(".", ",").removesuffix(",0")


@dataclass(frozen=True)
class Variant:
    key: str
    title: str
    summary: str
    calculation: dict[str, object]


# --------------------------------------------------------------------------------------
# Формирование вариантов
# --------------------------------------------------------------------------------------


def _panel_count_for_worst_month(base: dict[str, object], panel_power_w: int) -> int:
    """Сколько модулей нужно, чтобы вытянуть самый тяжёлый месяц.

    Это то же правило, по которому считаются автономные станции, применённое к
    гибридной или сетевой: массив покрывает не средний год, а декабрь.
    """
    tilt = base["tilt"]  # type: ignore[index]
    consumption = base["consumption"]  # type: ignore[index]
    system = base["system"]  # type: ignore[index]

    poa, daily, _month = design_point(
        list(tilt["monthly_poa"]),  # type: ignore[index]
        list(consumption["monthly_profile_kwh"]),  # type: ignore[index]
        "worst_month",
    )
    required_kw = calculate_pv_power(daily, poa, float(system["performance_ratio"]))  # type: ignore[index]
    return max(1, math.ceil(required_kw * 1000.0 / max(1, panel_power_w)))


def _signature(calculation: dict[str, object]) -> tuple[int, float, str]:
    """Чем вариант отличается от других по существу.

    Размер массива, размер накопителя и схема работы — всё, что видит человек в
    сравнении. Совпали все три — вариант ничего не добавляет и показывать его
    нельзя: два одинаковых предложения рядом читаются как ошибка расчёта.
    """
    return (
        int(calculation["array"]["panel_count"]),  # type: ignore[index]
        round(float(calculation["battery"]["nominal_kwh"]), 2),  # type: ignore[index]
        str(calculation["system"]["type"]),  # type: ignore[index]
    )


def build_variants(
    base_input: CalculationInput,
    roof_capacity_panels: int | None = None,
) -> list[Variant]:
    base = run_calculation(base_input)
    base_count = int(base["array"]["panel_count"])  # type: ignore[index]
    needs_battery = bool(base["battery"]["required"])  # type: ignore[index]
    strategy = str(base["system"]["sizing_strategy"])  # type: ignore[index]
    profile = SYSTEM_PROFILES.get(base_input.system_type, SYSTEM_PROFILES["hybrid"])
    has_array = profile.has_array

    summary = (
        "Система из расчёта: закрывает годовое потребление без запаса и без излишка."
        if has_array
        else (
            f"Инвертор и аккумуляторы держат важные приборы {_hours(base_input.backup_hours)} ч "
            "при отключении сети. Панелей нет, заряд — от сети."
        )
    )
    variants: list[Variant] = [
        Variant(key="recommended", title="Расчётная", summary=summary, calculation=base)
    ]

    # Инвертор и число АКБ, выбранные вручную, относятся к расчётной системе.
    # Альтернативы подбираются автоматически — иначе сравнивать было бы нечего.
    auto_input = replace(base_input, inverter=None, battery_count=None)

    # Порядок — по ценности сравнения, а не по сложности вычисления. Первым идёт
    # отказ от накопителя: свинцовый блок стоит дороже всей остальной станции,
    # и это самая крупная развилка, которая вообще есть у владельца дома.
    candidates: list[Variant] = []

    if needs_battery and has_array:
        candidates.append(
            Variant(
                key="no_battery",
                title="Без накопителя",
                summary=(
                    "Сетевая схема: аккумуляторов нет, зато и цена другая. "
                    "Подходит там, где отключения редки."
                ),
                calculation=run_calculation(replace(auto_input, system_type="on_grid")),
            )
        )

    if has_array and roof_capacity_panels and roof_capacity_panels > base_count:
        candidates.append(
            Variant(
                key="roof_max",
                title="Вся крыша",
                summary=(
                    f"Все {roof_capacity_panels} посадочных мест на скате заняты — "
                    "максимум, который физически помещается."
                ),
                calculation=run_calculation(
                    replace(auto_input, panel_count_override=roof_capacity_panels)
                ),
            )
        )

    if has_array and strategy != "worst_month":
        winter_count = _panel_count_for_worst_month(base, base_input.panel_power_w)
        if roof_capacity_panels:
            winter_count = min(winter_count, roof_capacity_panels)
        if winter_count > base_count:
            candidates.append(
                Variant(
                    key="winter",
                    title="Зимний запас",
                    summary=(
                        "Массив рассчитан по самому тяжёлому месяцу, а не по среднему "
                        "за год: зимой станция тянет дом почти целиком."
                    ),
                    calculation=run_calculation(
                        replace(auto_input, panel_count_override=winter_count)
                    ),
                )
            )

    longer_hours = next(
        (step for step in BACKUP_HOUR_STEPS if step > base_input.backup_hours), None
    )
    if needs_battery and profile.battery_sizing == "hours" and longer_hours is not None:
        candidates.append(
            Variant(
                key="autonomy",
                title="Дольше резерв",
                summary=(
                    f"Аккумуляторы на {_hours(longer_hours)} ч отключения вместо "
                    f"{_hours(base_input.backup_hours)} ч — по-прежнему не больше четырёх штук. "
                    + ("Массив тот же, крупнее накопитель." if has_array else "Инвертор тот же.")
                ),
                calculation=run_calculation(replace(auto_input, backup_hours=longer_hours)),
            )
        )

    if (
        needs_battery
        and profile.battery_sizing == "days"
        and base_input.autonomy_days < MAX_AUTONOMY_DAYS
    ):
        candidates.append(
            Variant(
                key="autonomy",
                title="Больше автономности",
                summary=(
                    f"Запас на {base_input.autonomy_days + 1:.0f} суток без солнца "
                    "вместо расчётного. Массив тот же, крупнее накопитель."
                ),
                calculation=run_calculation(
                    replace(auto_input, autonomy_days=base_input.autonomy_days + 1)
                ),
            )
        )

    seen = {_signature(base)}
    for candidate in candidates:
        if len(variants) >= MAX_CONFIGURATIONS:
            break
        signature = _signature(candidate.calculation)
        if signature in seen:
            continue
        seen.add(signature)
        variants.append(candidate)

    return variants


# --------------------------------------------------------------------------------------
# Совместимость и обоснование
# --------------------------------------------------------------------------------------


#: Больше четырёх параллельных цепочек в свинцовом блоке — уже вопрос к монтажу:
#: батареи стареют неравномерно, и между цепочками ходят уравнительные токи.
MAX_COMFORTABLE_STRINGS = 4


def _check(key: str, label: str, level: str, detail: str) -> dict[str, object]:
    """Состояние проверки.

    Три уровня, а не «да/нет»: между «собирается» и «не собирается» есть
    середина — конфигурация рабочая, но у неё есть особенность, о которой лучше
    знать до монтажа. Красный крест на рекомендованной системе там, где нужна
    сноска, обесценивает саму индикацию.
    """
    return {"key": key, "label": label, "level": level, "ok": level != "fail", "detail": detail}


def _pass(condition: bool) -> str:
    return "ok" if condition else "fail"


def compatibility_checks(
    calculation: dict[str, object],
    selection: dict[str, object],
    roof_capacity_panels: int | None,
) -> list[dict[str, object]]:
    """Проверки, что подобранные позиции соединяются в рабочую систему.

    Каждая опирается на паспортные характеристики выбранных моделей, а не на
    общие слова: если инвертор не тянет пусковой ток насоса, это видно здесь, а
    не на объекте.
    """
    checks: list[dict[str, object]] = []

    panels = selection.get("panels")
    inverter = selection.get("inverter")
    batteries = selection.get("batteries")

    array = calculation["array"]  # type: ignore[index]
    consumption = calculation["consumption"]  # type: ignore[index]
    battery = calculation["battery"]  # type: ignore[index]

    # --- массив против расчёта ---
    if panels:
        wanted = int(array["panel_count"])  # type: ignore[index]
        got = int(panels["quantity"])  # type: ignore[index]
        checks.append(
            _check(
                "array",
                "Массив соответствует расчёту",
                _pass(got >= wanted),
                f"{got} модулей по {panels['power_w']} Вт — "  # type: ignore[index]
                f"{panels['total_power_kw']:.2f} кВт".replace(".", ","),  # type: ignore[index]
            )
        )

    # --- инвертор против массива и нагрузки ---
    if inverter and panels:
        array_w = float(panels["total_power_kw"]) * 1000.0  # type: ignore[index]
        max_pv = inverter.get("max_pv_power_w")  # type: ignore[union-attr]
        if max_pv:
            total_pv_input = float(max_pv) * int(inverter["quantity"])  # type: ignore[index]
            checks.append(
                _check(
                    "pv_input",
                    "Вход инвертора принимает массив",
                    _pass(total_pv_input >= array_w),
                    f"до {total_pv_input / 1000:.1f} кВт PV при массиве "
                    f"{array_w / 1000:.2f} кВт".replace(".", ","),
                )
            )

        surge_w = float(consumption["surge_load_w"])  # type: ignore[index]
        peak_w = float(inverter.get("peak_power_w") or float(inverter["power_w"]) * 2)  # type: ignore[index]
        peak_total = peak_w * int(inverter["quantity"])  # type: ignore[index]
        checks.append(
            _check(
                "surge",
                "Инвертор выдерживает пусковые токи",
                _pass(peak_total >= surge_w),
                f"пик {peak_total / 1000:.1f} кВт при пуске нагрузки "
                f"{surge_w / 1000:.1f} кВт".replace(".", ","),
            )
        )

    # --- накопитель ---
    if batteries:
        required = float(selection["battery_usable_required_kwh"])  # type: ignore[index]
        delivered = float(batteries["energy_to_load_kwh"])  # type: ignore[index]
        if battery.get("sizing") != "hours":  # type: ignore[union-attr]
            # Для резерва на часы ту же мысль точнее выражает проверка часов ниже:
            # блок ограничен четырьмя АКБ, и недобор — не ошибка сборки.
            checks.append(
                _check(
                    "battery_energy",
                    "Накопитель отдаёт заявленный запас",
                    _pass(delivered >= required * 0.98),
                    f"{delivered:.1f} кВт·ч до нагрузки при потребности "
                    f"{required:.1f} кВт·ч".replace(".", ","),
                )
            )

        essential_w = float(battery.get("essential_load_w") or 0)  # type: ignore[union-attr]
        if battery.get("sizing") == "hours" and essential_w > 0:  # type: ignore[union-attr]
            hours = delivered / (essential_w / 1000.0)
            wanted = float(battery["backup_hours"])  # type: ignore[index]
            enough = hours >= wanted * 0.98
            checks.append(
                _check(
                    "backup_hours",
                    "Резерв на время отключения",
                    "ok" if enough else "warn",
                    f"{_hours(round(hours, 1))} ч при нагрузке {essential_w:.0f} Вт"
                    + (
                        ""
                        if enough
                        else f" вместо {_hours(wanted)} ч: блок ограничен "
                        f"{batteries['quantity']} АКБ"  # type: ignore[index]
                    ),
                )
            )

        voltage_ok = (
            inverter is None
            or inverter.get("battery_voltage") is None  # type: ignore[union-attr]
            or int(inverter["battery_voltage"]) == int(selection["system_voltage"])  # type: ignore[index]
        )
        checks.append(
            _check(
                "voltage",
                "Напряжение шины согласовано",
                _pass(voltage_ok),
                f"инвертор и блок работают на {selection['system_voltage']} В",  # type: ignore[index]
            )
        )

        strings = int(batteries["strings"])  # type: ignore[index]
        checks.append(
            _check(
                "strings",
                "Топология батарейного блока",
                "ok" if strings <= MAX_COMFORTABLE_STRINGS else "warn",
                f"{batteries['quantity']} батарей: "  # type: ignore[index]
                f"{batteries['series']} последовательно × {strings} параллельно"  # type: ignore[index]
                + (
                    ""
                    if strings <= MAX_COMFORTABLE_STRINGS
                    else " — потребуются уравнительные шины и одинаковые по длине кабели"
                ),
            )
        )

        requested = selection.get("chemistry_requested")
        delivered_type = selection.get("chemistry_delivered")
        if requested:
            checks.append(
                _check(
                    "chemistry",
                    "Тип аккумуляторов как выбран",
                    "ok" if requested == delivered_type else "warn",
                    f"{delivered_type} в наличии"
                    if requested == delivered_type
                    else f"выбран {requested}, в справочнике есть {delivered_type}",
                )
            )
    elif bool(battery["required"]):  # type: ignore[index]
        checks.append(
            _check(
                "battery_energy", "Накопитель подобран", "fail", "в справочнике нет подходящих"
            )
        )

    # --- крыша ---
    if roof_capacity_panels and panels:
        got = int(panels["quantity"])  # type: ignore[index]
        checks.append(
            _check(
                "roof",
                "Модули помещаются на скате",
                _pass(got <= roof_capacity_panels),
                f"{got} из {roof_capacity_panels} посадочных мест",
            )
        )

    return checks


def configuration_reasons(
    calculation: dict[str, object],
    selection: dict[str, object],
    baseline_total: float | None,
) -> list[str]:
    """Почему эта система подходит — только то, что подтверждается расчётом."""
    array = calculation["array"]  # type: ignore[index]
    generation = calculation["generation"]  # type: ignore[index]
    battery = calculation["battery"]  # type: ignore[index]
    economics = calculation["economics"]  # type: ignore[index]
    consumption = calculation["consumption"]  # type: ignore[index]

    # Доля расхода, которую закрывает собственная выработка, — та же величина,
    # что показывает энергетический баланс на итоговом экране. Годовое отношение
    # выработки к расходу бывает больше ста процентов и на вопрос «сколько я
    # закрою» не отвечает: излишек июля не покрывает нехватку января.
    covered_percent = (
        float(economics["self_consumed_kwh"]) / float(consumption["annual_kwh"]) * 100  # type: ignore[index]
        if float(consumption["annual_kwh"]) > 0  # type: ignore[index]
        else 0.0
    )

    has_array = int(array["panel_count"]) > 0  # type: ignore[index]
    reasons: list[str] = []
    if has_array:
        reasons.append(f"Закрывает {covered_percent:.0f} % годового расхода".replace(".", ","))
        reasons.append(
            f"{array['panel_count']} модулей на {array['area_m2']:.1f} м² кровли".replace(  # type: ignore[index]
                ".", ","
            )
        )
        worst = float(generation["worst_month_coverage_percent"])  # type: ignore[index]
        reasons.append(f"В худший месяц закрывает {worst:.0f} % расхода".replace(".", ","))

    if bool(battery["required"]) and selection.get("batteries"):
        bank = selection["batteries"]
        energy = float(bank["energy_to_load_kwh"])  # type: ignore[index]
        essential_kw = float(battery.get("essential_load_w") or 0) / 1000.0  # type: ignore[union-attr]
        if battery.get("sizing") == "hours" and essential_kw > 0:  # type: ignore[union-attr]
            energy_text = f"{energy:.1f}".replace(".", ",")
            reasons.append(
                f"{bank['quantity']} АКБ, {energy_text} кВт·ч до нагрузки — "  # type: ignore[index]
                f"{_hours(round(energy / essential_kw, 1))} ч для приборов на "
                f"{essential_kw * 1000:.0f} Вт"
            )
        else:
            days = float(battery["autonomy_days"])  # type: ignore[index]
            reasons.append(
                f"{energy:.1f} кВт·ч до нагрузки — {days:.0f} суток без солнца".replace(".", ",")
            )
    elif not bool(battery["required"]):
        reasons.append("Без аккумуляторов: нечему изнашиваться и нечего менять через пять лет")

    if not has_array:
        reasons.append("Без панелей: аккумуляторы заряжаются от сети, крыша не нужна")

    payback = economics["payback_years"]  # type: ignore[index]
    if payback is not None:
        reasons.append(f"Окупаемость {float(payback):.1f} года".replace(".", ","))

    if baseline_total is not None:
        total = float(selection["totals"]["total"])  # type: ignore[index]
        delta = total - baseline_total
        if abs(delta) / max(baseline_total, 1) >= 0.03:
            word = "дороже" if delta > 0 else "дешевле"
            reasons.append(f"На {abs(delta) / 1000:.0f} тыс ₽ {word} расчётной".replace(".", ","))

    return reasons


# --------------------------------------------------------------------------------------
# Сборка ответа
# --------------------------------------------------------------------------------------


def _backup_hours(battery: dict[str, object], selection: dict[str, object]) -> float | None:
    """Сколько часов подобранный блок держит важные приборы при отключении сети."""
    essential_w = float(battery.get("essential_load_w") or 0)
    if battery.get("sizing") != "hours" or essential_w <= 0:
        return None
    bank = selection.get("batteries")
    if bank:
        return round(float(bank["energy_to_load_kwh"]) / (essential_w / 1000.0), 1)  # type: ignore[index]
    actual = battery.get("backup_hours_actual")
    return float(actual) if actual is not None else None  # type: ignore[arg-type]


def build_configurations(
    repository: EquipmentRepository,
    base_input: CalculationInput,
    *,
    roof_capacity_panels: int | None = None,
    panel_id: int | None = None,
    inverter_id: int | None = None,
    battery_id: int | None = None,
) -> list[dict[str, object]]:
    """Готовые системы под один и тот же дом.

    Явно выбранные модели применяются только к расчётному варианту: у остальных
    другой размер массива и другой накопитель, и навязанная им модель инвертора
    или батареи сделала бы сравнение бессмысленным.
    """
    variants = build_variants(base_input, roof_capacity_panels)

    configurations: list[dict[str, object]] = []
    baseline_total: float | None = None

    for index, variant in enumerate(variants):
        calculation = variant.calculation
        array = calculation["array"]  # type: ignore[index]
        battery = calculation["battery"]  # type: ignore[index]
        inverter = calculation["inverter"]  # type: ignore[index]
        consumption = calculation["consumption"]  # type: ignore[index]
        generation = calculation["generation"]  # type: ignore[index]
        economics = calculation["economics"]  # type: ignore[index]
        recommended = variant.key == "recommended"

        selection = select_equipment(
            repository,
            pv_power_w=float(array["power_kw"]) * 1000.0,  # type: ignore[index]
            # Потребность, а не энергия уже собранного блока: она округлена вверх, и
            # подбор по ней решил бы, что того же блока не хватает, и взял другой.
            battery_usable_kwh=float(
                battery["required_usable_kwh"]  # type: ignore[index]
                if battery["sizing"] == "hours"  # type: ignore[index]
                else battery["usable_kwh"]  # type: ignore[index]
            ),
            inverter_power_w=float(inverter["power_kw"]) * 1000.0,  # type: ignore[index]
            surge_power_w=float(consumption["surge_load_w"]),  # type: ignore[index]
            system_type=str(calculation["system"]["type"]),  # type: ignore[index]
            system_voltage=int(battery["system_voltage"]),  # type: ignore[index]
            chemistry=base_input.battery_chemistry if battery["required"] else None,  # type: ignore[index]
            panel_id=panel_id,
            inverter_id=inverter_id if recommended else None,
            # Модель аккумулятора общая для всех вариантов: расчёт каждого варианта
            # уже собран из неё, и подбор должен поставить тот же блок.
            battery_id=battery_id,
            battery_count=base_input.battery_count if recommended else None,
        )

        total = float(selection["totals"]["total"])  # type: ignore[index]
        if index == 0:
            baseline_total = total

        configurations.append(
            {
                "key": variant.key,
                "title": variant.title,
                "summary": variant.summary,
                "recommended": recommended,
                "metrics": {
                    "array_power_kw": array["power_kw"],
                    "panel_count": array["panel_count"],
                    "panel_power_w": array["panel_power_w"],
                    "area_m2": array["area_m2"],
                    "annual_generation_kwh": generation["annual_kwh"],
                    "coverage_percent": generation["coverage_percent"],
                    "worst_month": generation["worst_month"],
                    "worst_month_coverage_percent": generation["worst_month_coverage_percent"],
                    "battery_nominal_kwh": battery["nominal_kwh"],
                    "autonomy_days": battery["autonomy_days"] if battery["required"] else 0.0,
                    "battery_sizing": battery["sizing"],
                    "backup_hours": _backup_hours(battery, selection),
                    "module_count": (
                        selection["batteries"]["quantity"]  # type: ignore[index]
                        if selection.get("batteries")
                        else battery["module_count"]
                    ),
                    "inverter_power_kw": inverter["power_kw"],
                    "system_type": calculation["system"]["type"],  # type: ignore[index]
                    "system_label": calculation["system"]["label"],  # type: ignore[index]
                    "total_price": total,
                    "payback_years": economics["payback_years"],
                    "annual_savings_rub": economics["annual_savings_rub"],
                    "monthly_generation_kwh": generation["monthly_kwh"],
                    "monthly_consumption_kwh": generation["monthly_consumption_kwh"],
                },
                "selection": selection,
                "reasons": configuration_reasons(
                    calculation, selection, None if recommended else baseline_total
                ),
                "compatibility": compatibility_checks(
                    calculation, selection, roof_capacity_panels
                ),
                "warnings": calculation["warnings"],
            }
        )

    return configurations
