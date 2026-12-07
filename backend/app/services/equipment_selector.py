"""Подбор конкретного оборудования под результат расчёта."""

from __future__ import annotations

import math
from dataclasses import dataclass
from statistics import median

from app.services.equipment_ports import (
    BatteryRecord as Battery,
    EquipmentRepository,
    InverterRecord as Inverter,
    PanelRecord as SolarPanel,
)
from app.services.calculations import (
    BATTERY_CHEMISTRY,
    FALLBACK_PRICES,
    INVERTER_EFFICIENCY,
    BatteryModule,
    PriceHints,
    battery_module_limit,
    plan_battery_bank,
)

# Панели ниже этой мощности — для дачных и мобильных задач, в домовой массив не идут.
MIN_HOUSE_PANEL_W = 250
# Аккумуляторы малой ёмкости в стационарный блок не собирают.
MIN_HOUSE_BATTERY_AH = 40


@dataclass
class SelectionItem:
    quantity: int
    unit_price: float
    total_price: float
    item: object


def _active_panels(repository: EquipmentRepository) -> list[SolarPanel]:
    return repository.active_panels()


def _active_inverters(repository: EquipmentRepository) -> list[Inverter]:
    return repository.active_inverters()


def _active_batteries(repository: EquipmentRepository) -> list[Battery]:
    return repository.active_batteries()


def get_price_hints(repository: EquipmentRepository) -> PriceHints:
    """Медианные удельные цены по справочнику — основа сметы на шаге результата."""
    panels = [
        float(panel.price) / panel.power_w
        for panel in _active_panels(repository)
        if panel.power_w >= MIN_HOUSE_PANEL_W
    ]
    inverters = [
        float(inverter.price) / (inverter.power_w / 1000.0)
        for inverter in _active_inverters(repository)
        if inverter.power_w >= 1000
    ]
    batteries = [
        float(battery.price) / (battery.capacity_ah * battery.voltage / 1000.0)
        for battery in _active_batteries(repository)
        if battery.capacity_ah >= MIN_HOUSE_BATTERY_AH
    ]

    return PriceHints(
        panel_per_watt=round(median(panels), 2) if panels else FALLBACK_PRICES["panel_per_watt"],
        inverter_per_kw=round(median(inverters)) if inverters else FALLBACK_PRICES["inverter_per_kw"],
        battery_per_kwh=round(median(batteries)) if batteries else FALLBACK_PRICES["battery_per_kwh"],
    )


def get_reference_panel(repository: EquipmentRepository) -> SolarPanel | None:
    """Панель по умолчанию для предварительного расчёта количества и площади.

    Берём самую мощную из выгодных по цене за ватт: меньше модулей — меньше
    креплений, кабеля и работы на крыше.
    """
    candidates = [panel for panel in _active_panels(repository) if panel.power_w >= MIN_HOUSE_PANEL_W]
    if not candidates:
        return None
    best_price = min(float(panel.price) / panel.power_w for panel in candidates)
    affordable = [
        panel
        for panel in candidates
        if float(panel.price) / panel.power_w <= best_price * 1.25
    ]
    return max(affordable, key=lambda panel: panel.power_w)


def _bank_efficiency(battery: Battery) -> float:
    """КПД цепи «АКБ → инвертор → нагрузка» с учётом глубины разряда.

    Именно на эту долю номинальная ёмкость больше полезной. Для AGM это примерно
    0.40, для LiFePO4 — 0.75, то есть один и тот же запас автономности требует
    почти вдвое разного номинала.
    """
    profile = BATTERY_CHEMISTRY.get(battery.type, {"round_trip": 0.85})
    return max(0.05, float(battery.dod) * float(profile["round_trip"]) * INVERTER_EFFICIENCY)


def get_reference_battery(repository: EquipmentRepository, chemistry: str | None) -> Battery | None:
    """Самый выгодный по цене за киловатт-час модуль указанного типа.

    Если аккумуляторов такой химии в справочнике нет, возвращает None: подставлять
    другой тип молча нельзя — у него другая глубина разряда, и блок получится
    другого размера.
    """
    candidates = [
        item
        for item in _active_batteries(repository)
        if item.capacity_ah >= MIN_HOUSE_BATTERY_AH
        and (chemistry is None or item.type.lower() == chemistry.lower())
    ]
    if not candidates:
        return None
    return min(candidates, key=lambda item: float(item.price) / max(item.nominal_kwh, 0.001))


def as_module(battery: Battery) -> BatteryModule:
    return BatteryModule(
        name=battery.name,
        chemistry=battery.type,
        capacity_ah=battery.capacity_ah,
        voltage=battery.voltage,
        dod=float(battery.dod),
        price=float(battery.price),
        id=battery.id,
    )


def get_battery_modules(repository: EquipmentRepository, chemistry: str | None) -> list[BatteryModule]:
    """Аккумуляторы выбранного типа, из которых можно собрать домашний блок."""
    return [
        as_module(item)
        for item in _active_batteries(repository)
        if item.capacity_ah >= MIN_HOUSE_BATTERY_AH
        and (chemistry is None or item.type.lower() == chemistry.lower())
    ]


def select_panels(
    repository: EquipmentRepository, required_power_w: float, panel_id: int | None = None
) -> SelectionItem | None:
    if required_power_w <= 0:
        # Резервное питание: панелей в комплекте нет.
        return None
    panels = _active_panels(repository)
    if not panels:
        return None

    chosen: SolarPanel | None = None
    if panel_id is not None:
        chosen = next((panel for panel in panels if panel.id == panel_id), None)
    if chosen is None:
        chosen = get_reference_panel(repository)
    if chosen is None:
        return None

    quantity = max(1, math.ceil(required_power_w / chosen.power_w))
    unit_price = float(chosen.price)
    return SelectionItem(quantity, unit_price, round(unit_price * quantity, 2), chosen)


def _inverter_quantity(item: Inverter, required_power_w: float, pv_power_w: float) -> int:
    """Сколько аппаратов нужно: по мощности нагрузки и по входу солнечного массива.

    Вход PV — не менее жёсткое ограничение, чем выходная мощность: массив на
    7,7 кВт физически не подключить к аппарату, принимающему 6 кВт, сколько бы
    киловатт он ни отдавал в нагрузку.
    """
    by_load = math.ceil(required_power_w / item.power_w) if item.power_w else 1
    by_pv = math.ceil(pv_power_w / item.max_pv_power_w) if item.max_pv_power_w and pv_power_w else 1
    return max(1, by_load, by_pv)


def select_inverter(
    repository: EquipmentRepository,
    required_power_w: float,
    surge_power_w: float,
    system_type: str,
    battery_voltage: int | None,
    inverter_id: int | None = None,
    pv_power_w: float = 0.0,
) -> SelectionItem | None:
    inverters = _active_inverters(repository)
    if not inverters:
        return None

    if inverter_id is not None:
        chosen = next((item for item in inverters if item.id == inverter_id), None)
        if chosen is not None:
            quantity = _inverter_quantity(chosen, required_power_w, pv_power_w)
            unit_price = float(chosen.price)
            return SelectionItem(quantity, unit_price, round(unit_price * quantity, 2), chosen)

    # Гибридный инвертор закрывает и автономный сценарий, обратное неверно.
    accepted_types = {
        "off_grid": {"off_grid", "hybrid"},
        "hybrid": {"hybrid"},
        "on_grid": {"on_grid", "hybrid"},
        # Резервному питанию нужен инвертор с зарядом от сети: автономный ИБП или гибрид.
        "backup": {"off_grid", "hybrid"},
    }.get(system_type, {"hybrid"})

    candidates = [item for item in inverters if item.type in accepted_types] or inverters

    def voltage_matches(item: Inverter) -> bool:
        return (
            battery_voltage is None
            or item.battery_voltage is None
            or item.battery_voltage == battery_voltage
        )

    def fits_array(item: Inverter) -> bool:
        return not pv_power_w or not item.max_pv_power_w or item.max_pv_power_w >= pv_power_w

    sufficient = [
        item
        for item in candidates
        if item.power_w >= required_power_w
        and (item.peak_power_w or item.power_w * 2) >= surge_power_w
        and fits_array(item)
    ]

    if sufficient:
        # Один достаточный аппарат всегда лучше параллельной сборки: проще монтаж,
        # меньше точек отказа. Напряжение шины подстраивается под выбранный инвертор,
        # поэтому предпочтение по нему мягкое, а не отсекающее.
        preferred = [item for item in sufficient if voltage_matches(item)] or sufficient
        chosen = min(preferred, key=lambda item: (float(item.price), item.power_w))
        quantity = 1
    else:
        # Ничего не тянет в одиночку — параллелим самый мощный по обоим пределам.
        pool = [item for item in candidates if voltage_matches(item)] or candidates
        chosen = max(pool, key=lambda item: (item.max_pv_power_w or 0, item.power_w))
        quantity = _inverter_quantity(chosen, required_power_w, pv_power_w)

    unit_price = float(chosen.price)
    return SelectionItem(quantity, unit_price, round(unit_price * quantity, 2), chosen)


def select_batteries(
    repository: EquipmentRepository,
    required_usable_kwh: float,
    system_voltage: int,
    chemistry: str | None = None,
    battery_id: int | None = None,
    max_modules: int | None = None,
    count: int | None = None,
) -> tuple[SelectionItem, dict[str, int]] | None:
    """Подбор батарейного блока под требуемую полезную энергию.

    Размер блока считается именно от полезной энергии, а не от номинальной ёмкости
    из расчёта. Номинал зависит от глубины разряда конкретной модели: если в
    справочнике нет выбранного типа и приходится ставить другой, блок при том же
    номинале отдаст нагрузке меньше. Раньше подбор опирался на номинал и в такой
    ситуации выдавал блок в полтора раза слабее обещанного.

    Возвращает выбранную позицию и топологию блока: сколько батарей в цепочке,
    чтобы набрать напряжение шины, и сколько таких цепочек параллельно.
    """
    if required_usable_kwh <= 0:
        return None

    batteries = _active_batteries(repository)
    if not batteries:
        return None

    chosen: Battery | None = None
    if battery_id is not None:
        chosen = next((item for item in batteries if item.id == battery_id), None)

    if chosen is None:
        candidates = [
            item
            for item in batteries
            if item.capacity_ah >= MIN_HOUSE_BATTERY_AH
            and system_voltage % item.voltage == 0
        ]
        if chemistry:
            typed = [item for item in candidates if item.type.lower() == chemistry.lower()]
            candidates = typed or candidates
        if not candidates:
            candidates = [item for item in batteries if system_voltage % item.voltage == 0]
        if not candidates:
            return None

        if max_modules is not None:
            # Блок резерва — не больше max_modules аккумуляторов: из допустимых
            # блоков берём самый дешёвый, которого хватает, иначе самый ёмкий.
            plan = plan_battery_bank(
                required_usable_kwh, system_voltage, [as_module(item) for item in candidates],
                max_modules, count=count,
            )
            planned = (
                next((item for item in candidates if item.id == plan.module.id), None)
                if plan is not None
                else None
            )
            if plan is not None and planned is not None:
                unit_price = float(planned.price)
                topology = {"series": plan.series, "strings": plan.strings, "total": plan.count}
                return (
                    SelectionItem(plan.count, unit_price, round(unit_price * plan.count, 2), planned),
                    topology,
                )

        def price_per_usable_kwh(item: Battery) -> float:
            # Сравниваем по цене полезного киловатт-часа: дешёвый AGM с глубиной
            # разряда 50 % на деле дороже литиевого модуля вдвое.
            usable = item.nominal_kwh * float(item.dod)
            return float(item.price) / usable if usable else float("inf")

        # Среди одинаково выгодных берём самый ёмкий модуль — по той же причине,
        # по которой в массив идут мощные панели: блок из шести батарей на 200 А·ч
        # собирается и обслуживается несравнимо проще, чем из двадцати на 60 А·ч,
        # а каждая лишняя параллельная цепочка — это ещё один путь для уравнительных
        # токов между батареями.
        best_price = min(price_per_usable_kwh(item) for item in candidates)
        affordable = [
            item for item in candidates if price_per_usable_kwh(item) <= best_price * 1.15
        ]
        chosen = max(affordable, key=lambda item: (item.nominal_kwh, -float(item.price)))

    # Пересчёт полезной энергии в номинальную по характеристикам выбранной модели.
    required_nominal_kwh = required_usable_kwh / _bank_efficiency(chosen)

    series = max(1, system_voltage // chosen.voltage)
    string_kwh = series * chosen.capacity_ah * chosen.voltage / 1000.0
    strings = max(1, math.ceil(required_nominal_kwh / string_kwh)) if string_kwh else 1
    if count is not None:
        strings = max(1, count // series)
    if max_modules is not None:
        strings = min(strings, max(1, max_modules // series))
    quantity = series * strings

    unit_price = float(chosen.price)
    topology = {"series": series, "strings": strings, "total": quantity}
    return SelectionItem(quantity, unit_price, round(unit_price * quantity, 2), chosen), topology


def _panel_payload(selection: SelectionItem) -> dict[str, object]:
    panel: SolarPanel = selection.item  # type: ignore[assignment]
    return {
        "id": panel.id,
        "name": panel.name,
        "manufacturer": panel.manufacturer,
        "power_w": panel.power_w,
        "efficiency": float(panel.efficiency),
        "width_mm": panel.width_mm,
        "height_mm": panel.height_mm,
        "area_m2": panel.area_m2,
        "price": float(panel.price),
        "price_per_watt": panel.price_per_watt,
        "product_url": panel.product_url,
        "image_url": panel.image_url,
        "quantity": selection.quantity,
        "total_price": selection.total_price,
        "total_power_kw": round(selection.quantity * panel.power_w / 1000.0, 3),
        "total_area_m2": round(selection.quantity * panel.area_m2, 2),
    }


def _inverter_payload(selection: SelectionItem) -> dict[str, object]:
    inverter: Inverter = selection.item  # type: ignore[assignment]
    return {
        "id": inverter.id,
        "name": inverter.name,
        "manufacturer": inverter.manufacturer,
        "type": inverter.type,
        "power_w": inverter.power_w,
        "peak_power_w": inverter.peak_power_w,
        "battery_voltage": inverter.battery_voltage,
        "mppt_count": inverter.mppt_count,
        "max_pv_power_w": inverter.max_pv_power_w,
        "price": float(inverter.price),
        "product_url": inverter.product_url,
        "image_url": inverter.image_url,
        "quantity": selection.quantity,
        "total_price": selection.total_price,
        "total_power_kw": round(selection.quantity * inverter.power_w / 1000.0, 2),
    }


def _battery_payload(selection: SelectionItem, topology: dict[str, int]) -> dict[str, object]:
    battery: Battery = selection.item  # type: ignore[assignment]
    return {
        "id": battery.id,
        "name": battery.name,
        "manufacturer": battery.manufacturer,
        "type": battery.type,
        "capacity_ah": battery.capacity_ah,
        "voltage": battery.voltage,
        "dod": float(battery.dod),
        "nominal_kwh": battery.nominal_kwh,
        "usable_kwh": battery.usable_kwh,
        "price": float(battery.price),
        "product_url": battery.product_url,
        "image_url": battery.image_url,
        "quantity": selection.quantity,
        "total_price": selection.total_price,
        "series": topology["series"],
        "strings": topology["strings"],
        "total_nominal_kwh": round(selection.quantity * battery.nominal_kwh, 2),
        "total_usable_kwh": round(selection.quantity * battery.usable_kwh, 2),
        # Энергия, доходящая до нагрузки: полезная ёмкость минус потери цикла и
        # преобразования. Именно её сравнивают с запасом автономности.
        "energy_to_load_kwh": round(
            selection.quantity * battery.nominal_kwh * _bank_efficiency(battery), 2
        ),
    }


def select_equipment(
    repository: EquipmentRepository,
    *,
    pv_power_w: float,
    battery_usable_kwh: float,
    inverter_power_w: float,
    surge_power_w: float = 0.0,
    system_type: str = "hybrid",
    system_voltage: int = 48,
    chemistry: str | None = None,
    panel_id: int | None = None,
    inverter_id: int | None = None,
    battery_id: int | None = None,
    battery_count: int | None = None,
) -> dict[str, object]:
    """Комплект оборудования под рассчитанные параметры станции."""
    panels = select_panels(repository, pv_power_w, panel_id)
    inverter = select_inverter(
        repository,
        inverter_power_w,
        surge_power_w or inverter_power_w * 2,
        system_type,
        system_voltage if battery_usable_kwh > 0 else None,
        inverter_id,
        pv_power_w=pv_power_w,
    )
    # Шину задаёт выбранный инвертор: если он на другое напряжение, батарейный блок
    # собирается под него, иначе комплект просто не соединить.
    if inverter is not None:
        actual_voltage = getattr(inverter.item, "battery_voltage", None)
        if actual_voltage:
            system_voltage = int(actual_voltage)

    batteries = select_batteries(
        repository, battery_usable_kwh, system_voltage, chemistry, battery_id,
        max_modules=battery_module_limit(system_type),
        count=battery_count if battery_module_limit(system_type) else None,
    )

    panels_payload = _panel_payload(panels) if panels else None
    inverter_payload = _inverter_payload(inverter) if inverter else None
    battery_payload = _battery_payload(*batteries) if batteries else None

    equipment_total = sum(
        payload["total_price"]  # type: ignore[index]
        for payload in (panels_payload, inverter_payload, battery_payload)
        if payload
    )

    mounting = round(float(panels_payload["total_price"]) * 0.12) if panels_payload else 0
    wiring = round(equipment_total * 0.07)
    installation = round((equipment_total + mounting + wiring) * 0.18)

    missing: list[str] = []
    if panels_payload is None and pv_power_w > 0:
        missing.append("panels")
    if inverter_payload is None:
        missing.append("inverter")
    if battery_payload is None and battery_usable_kwh > 0:
        missing.append("batteries")

    return {
        "panels": panels_payload,
        "inverter": inverter_payload,
        "batteries": battery_payload,
        "missing": missing,
        "system_voltage": system_voltage,
        # Если выбранного типа аккумуляторов в справочнике нет, честно сообщаем,
        # что поставлено на замену: у другой химии другая глубина разряда, и блок
        # получается заметно другого размера и цены.
        "chemistry_requested": chemistry,
        "chemistry_delivered": battery_payload["type"] if battery_payload else None,
        "battery_usable_required_kwh": round(battery_usable_kwh, 2),
        "totals": {
            "equipment": round(equipment_total),
            "mounting": mounting,
            "wiring": wiring,
            "installation": installation,
            "total": round(equipment_total + mounting + wiring + installation),
        },
    }
