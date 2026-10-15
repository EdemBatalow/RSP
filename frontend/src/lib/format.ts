/** Форматирование чисел и единиц. Разделитель разрядов — узкий неразрывный пробел. */

const NBSP = ' ';

export const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

export const MONTHS_FULL = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

export function num(value: number, digits = 0): string {
  return value
    .toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .replace(/\s/g, NBSP);
}

/** Автоматически подбирает разрядность: крупные числа без дробей, мелкие — с одной. */
export function smart(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return num(value, 0);
  if (abs >= 100) return num(value, 0);
  if (abs >= 10) return num(value, 1);
  return num(value, 2);
}

export function money(value: number): string {
  return `${num(Math.round(value))}${NBSP}₽`;
}

/** Компактная сумма для карточек: 1.17 млн ₽ вместо 1 166 550 ₽. */
export function moneyShort(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${num(value / 1_000_000, 2)}${NBSP}млн${NBSP}₽`;
  if (Math.abs(value) >= 10_000) return `${num(value / 1000, 0)}${NBSP}тыс${NBSP}₽`;
  return money(value);
}

export function percent(value: number, digits = 0): string {
  return `${num(value, digits)}${NBSP}%`;
}

/** Склонение существительного по числу: 1 панель, 2 панели, 5 панелей. */
export function plural(count: number, forms: [string, string, string]): string {
  const mod100 = Math.abs(count) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return forms[2];
  if (mod10 > 1 && mod10 < 5) return forms[1];
  if (mod10 === 1) return forms[0];
  return forms[2];
}

export function panelsWord(count: number): string {
  return plural(count, ['панель', 'панели', 'панелей']);
}

export function daysWord(count: number): string {
  return plural(count, ['сутки', 'суток', 'суток']);
}

export function piecesWord(count: number): string {
  return plural(count, ['штука', 'штуки', 'штук']);
}

/** Азимут в человеческое название стороны света. */
export function azimuthLabel(azimuth: number): string {
  const table: Array<[number, string]> = [
    [-180, 'север'],
    [-135, 'северо-восток'],
    [-90, 'восток'],
    [-45, 'юго-восток'],
    [0, 'юг'],
    [45, 'юго-запад'],
    [90, 'запад'],
    [135, 'северо-запад'],
    [180, 'север'],
  ];
  let best = table[0];
  for (const entry of table) {
    if (Math.abs(entry[0] - azimuth) < Math.abs(best[0] - azimuth)) best = entry;
  }
  return best[1];
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  })}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}
