/**
 * Перспектива ската и раскладка модулей по нему.
 *
 * Скат на фотографии — четырёхугольник, а не прямоугольник: камера смотрит под
 * углом, дальний край короче ближнего. Поэтому раскладка считается не сеткой
 * прямоугольников поверх снимка, а в собственных координатах ската: модули
 * расставляются в метрах по плоскости, а на экран переносятся проективным
 * преобразованием. Ряды у дальнего края сжимаются ровно так же, как сжимается
 * сама крыша, и массив выглядит лежащим на кровле, а не наклеенным на картинку.
 */

export interface Pt {
  x: number;
  y: number;
}

/**
 * Углы рабочей области ската в пикселях исходного снимка.
 * Порядок: 0 — дальний левый (конёк), 1 — дальний правый,
 * 2 — ближний правый (карниз), 3 — ближний левый.
 */
export type Quad = [Pt, Pt, Pt, Pt];

/** Точка плоскости ската: u — вдоль конька, v — от конька (0) к карнизу (1). */
export type Mapper = (u: number, v: number) => Pt;

/**
 * Проективное отображение единичного квадрата в четырёхугольник
 * (вывод по Хекберту, «Projective Mappings for Image Warping»).
 *
 * Билинейной интерполяции здесь недостаточно: она распределяет ряды по экрану
 * равномерно, тогда как настоящая перспектива сгущает их к дальнему краю.
 * Разница видна сразу — при билинейном переносе верхние ряды выглядят слишком
 * крупными и массив «отклеивается» от крыши.
 */
export function projector(quad: Quad): Mapper {
  const [p0, p1, p2, p3] = quad;

  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;

  // Вырожденный случай — грань параллелограмма: преобразование аффинное.
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    const a = p1.x - p0.x;
    const b = p3.x - p0.x;
    const d = p1.y - p0.y;
    const e = p3.y - p0.y;
    return (u, v) => ({ x: a * u + b * v + p0.x, y: d * u + e * v + p0.y });
  }

  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;

  const den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) < 1e-9) {
    // Три точки на одной прямой — отображать нечего.
    return () => ({ x: p0.x, y: p0.y });
  }

  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;

  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;

  return (u, v) => {
    const w = g * u + h * v + 1;
    // Знаменатель обращается в ноль на линии горизонта — за пределами ската.
    const safe = Math.abs(w) < 1e-6 ? 1e-6 : w;
    return { x: (a * u + b * v + c) / safe, y: (d * u + e * v + f) / safe };
  };
}

/* ------------------------------------------------------------- раскладка */

export type Orientation = 'portrait' | 'landscape';

export interface GridSpec {
  /** Ширина ската вдоль конька, м. */
  widthM: number;
  /** Длина ската по уклону, м. */
  slopeM: number;
  /** Габарит модуля, мм. */
  panelWidthMm: number;
  panelHeightMm: number;
  orientation: Orientation;
  /** Зазор между модулями и отступ от края ската, м. */
  gapM?: number;
  marginM?: number;
}

export interface GridCell {
  key: string;
  /** Ряд считается от карниза: нулевой ставят первым. */
  row: number;
  column: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export interface Grid {
  cells: GridCell[];
  columns: number;
  rows: number;
  /** Площадь одного модуля, м². */
  panelAreaM2: number;
}

/** Больше двухсот модулей на частном доме не бывает — защита от вырожденных вводов. */
const MAX_CELLS = 200;

export function panelGrid(spec: GridSpec): Grid {
  const {
    widthM,
    slopeM,
    panelWidthMm,
    panelHeightMm,
    orientation,
    gapM = 0.02,
    marginM = 0.4,
  } = spec;

  const portrait = orientation === 'portrait';
  // Вдоль конька — короткая сторона модуля при вертикальной установке.
  const alongM = (portrait ? panelWidthMm : panelHeightMm) / 1000;
  const upM = (portrait ? panelHeightMm : panelWidthMm) / 1000;
  const panelAreaM2 = (panelWidthMm / 1000) * (panelHeightMm / 1000);

  const usableWidth = widthM - 2 * marginM;
  const usableSlope = slopeM - 2 * marginM;

  const columns =
    usableWidth > 0 ? Math.floor((usableWidth + gapM) / (alongM + gapM)) : 0;
  const rows = usableSlope > 0 ? Math.floor((usableSlope + gapM) / (upM + gapM)) : 0;

  if (columns <= 0 || rows <= 0) {
    return { cells: [], columns: 0, rows: 0, panelAreaM2 };
  }

  // Массив центрируется по ширине ската и прижимается к карнизу — так его и монтируют.
  const arrayWidth = columns * alongM + (columns - 1) * gapM;
  const uStartM = (widthM - arrayWidth) / 2;

  const cells: GridCell[] = [];
  for (let row = 0; row < rows && cells.length < MAX_CELLS; row += 1) {
    // Ряд 0 — у карниза, то есть у v = 1.
    const nearM = slopeM - marginM - row * (upM + gapM);
    const farM = nearM - upM;
    for (let column = 0; column < columns && cells.length < MAX_CELLS; column += 1) {
      const leftM = uStartM + column * (alongM + gapM);
      cells.push({
        key: `${row}:${column}`,
        row,
        column,
        u0: leftM / widthM,
        u1: (leftM + alongM) / widthM,
        v0: farM / slopeM,
        v1: nearM / slopeM,
      });
    }
  }

  return { cells, columns, rows, panelAreaM2 };
}

/**
 * Порядок появления модулей: снизу вверх, слева направо — так их и ставят на
 * настоящей крыше, начиная от карниза. Анимация раскладки повторяет монтаж,
 * а не просто перебирает элементы массива.
 */
export function installOrder(cells: GridCell[]): GridCell[] {
  return [...cells].sort((a, b) => (a.row === b.row ? a.column - b.column : a.row - b.row));
}

/** Площадь четырёхугольника по формуле шнурования — для контроля вырожденных областей. */
export function quadArea(quad: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Область по умолчанию: трапеция в центре кадра, похожая на скат под углом. */
export function defaultZone(width: number, height: number): Quad {
  return [
    { x: width * 0.28, y: height * 0.3 },
    { x: width * 0.74, y: height * 0.3 },
    { x: width * 0.86, y: height * 0.72 },
    { x: width * 0.16, y: height * 0.72 },
  ];
}
