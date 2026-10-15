/**
 * Демонстрационный расчёт для лендинга.
 *
 * Значения не подобраны для красоты: это фактический вывод расчётного ядра для
 * дома под Симферополем — холодильник, скважинный насос, освещение, стиральная
 * машина, телевизор и автоматика котла. Суточное потребление 7,96 кВт·ч, запас
 * автономности сутки, скат на юго-восток с уклоном 30°.
 *
 * Один и тот же дом показан в двух конфигурациях, потому что честный ответ
 * на вопрос «когда окупится» зависит именно от неё: свинцовый батарейный блок
 * съедает две трети бюджета и растягивает окупаемость почти вчетверо.
 *
 * Воспроизводится запросом POST /api/v1/calculate с телом из
 * scratchpad/example_req.json (и тем же телом с "system_type": "on_grid").
 * При изменении формул числа здесь нужно обновить тем же запросом.
 */

export const SITE = {
  location: 'Симферополь',
  latitude: 44.95,
  dailyKwh: 7.96,
  annualConsumption: 2905,
  azimuthLabel: 'юго-восток',
  usedTilt: 30,
  optimalTilt: 32,
  tiltLossPercent: 4.1,
  annualGhi: 1429,
  annualPoa: 1521,
  tariff: 6,
} as const;

export const HYBRID = {
  label: 'Гибридная',
  arrayKw: 2.75,
  panelCount: 5,
  panelPowerW: 550,
  areaM2: 12.9,
  batteryKwh: 20.14,
  batteryModules: 20,
  batteryModuleName: 'Delta DT 12100',
  inverterKw: 3.14,
  annualKwh: 3012,
  coveragePercent: 103.7,
  budgetTotal: 681_293,
  annualSavings: 17_432,
  paybackYears: 39.1,
  lcoe: 9.6,
  monthly: [88, 132, 217, 312, 359, 373, 399, 390, 301, 221, 132, 88],
} as const;

export const ON_GRID = {
  label: 'Сетевая',
  arrayKw: 2.75,
  panelCount: 5,
  panelPowerW: 550,
  areaM2: 12.9,
  batteryKwh: 0,
  inverterKw: 3.14,
  annualKwh: 3263,
  coveragePercent: 112.3,
  budgetTotal: 196_036,
  annualSavings: 17_432,
  paybackYears: 11.2,
  lcoe: 2.55,
  monthly: [96, 143, 235, 338, 389, 404, 432, 423, 326, 239, 143, 96],
} as const;

/** Помесячный приход на плоскость панелей, кВт·ч/м² в сутки. */
export const MONTHLY_POA = [
  2.02, 2.94, 3.87, 4.94, 5.92, 6.56, 6.82, 6.51, 5.36, 3.77, 1.97, 1.52,
] as const;

export const EQUIPMENT = {
  panel: {
    name: 'JA Solar JAM72S30 550 Вт',
    spec: '550 Вт · КПД 21,3 % · 2278 × 1134 мм',
    quantity: 5,
    price: 76_000,
    url: 'https://xn--82-jlctemcfhbdu0az3i.xn--p1ai/products/ja-jam72s30-550',
  },
  inverter: {
    name: 'Must PV18-5248',
    spec: '5,2 кВт · гибридный · шина 48 В',
    quantity: 1,
    price: 62_000,
    url: 'https://xn--82-jlctemcfhbdu0az3i.xn--p1ai/products/must-pv18-5248',
  },
  battery: {
    name: 'Delta DT 12100',
    spec: 'AGM · 100 А·ч · 12 В · 4 посл × 5 парал',
    quantity: 20,
    price: 338_000,
    url: 'https://xn--82-jlctemcfhbdu0az3i.xn--p1ai/products/delta-dt-12100',
  },
} as const;

/** Приборы дома — основа главы о потреблении. */
export const LOAD_PROFILE = [
  { name: 'Скважинный насос', watts: 1000, hours: 2, kwh: 2.0 },
  { name: 'Стиральная машина', watts: 2000, hours: 1, kwh: 2.0 },
  { name: 'Освещение LED', watts: 200, hours: 6, kwh: 1.2 },
  { name: 'Холодильник', watts: 150, hours: 8, kwh: 1.2 },
  { name: 'Автоматика котла', watts: 120, hours: 8, kwh: 0.96 },
  { name: 'Телевизор', watts: 120, hours: 5, kwh: 0.6 },
] as const;
