'use client';

import { motion, useReducedMotion } from 'framer-motion';

import { timing } from '@/components/motion/Reveal';

/**
 * Архитектурная аксонометрия дома — общий чертёж объекта для всего лендинга.
 *
 * Это не «картинка в стиле», а построенная проекция: каждая точка считается
 * изометрией из метров, поэтому скат сходится к стенам так же, как на настоящем
 * доме. Форма — односкатная кровля современного загородного дома: один большой
 * скат, обращённый к зрителю. Выбор не декоративный: именно такая крыша даёт
 * сплошную рабочую плоскость под модули.
 *
 * Наклон плоскости в аксонометрии сам по себе читается плохо — проекция ската
 * и плоской кровли даёт один и тот же параллелограмм. Поэтому по скату идут
 * фальцы: они задают направление уклона и превращают «крышку» в наклонную
 * плоскость.
 *
 * Дом небольшой (9 × 6,5 м) — под расход 7,96 кВт·ч в сутки из примера.
 * Модулей ровно пять, в натуральных пропорциях (1134 × 2278 мм на скате
 * длиной 6,8 м), столько же, сколько названо в выноске.
 *
 * Один и тот же дом используется на всех экранах: в первом экране — в широком
 * кадре с выносками, в главах — в плотном кадре без них. Слои сцены (солнце,
 * массив модулей) включаются пропсами, поэтому глава о процессе может
 * достраивать чертёж по мере прокрутки: сначала дом, потом солнце над ним,
 * потом модули на скате.
 *
 * Компонент отдаёт наружу координаты выносок (LABELS) в долях кадра. Подписи
 * живут в HTML, а не в SVG — так они остаются настоящим текстом, доступным
 * скринридеру, — но приколоты ровно к тем местам, к которым ведут выносные
 * линии. Чертёж рассчитан на замену настоящей съёмкой: достаточно положить
 * фотографию в тот же кадр, привязки останутся на местах.
 */

/* ------------------------------------------------------------- проекция */

const S = 36; // экранных единиц в метре
const COS30 = Math.cos(Math.PI / 6);

type Pt = [number, number];

function iso(x: number, y: number, z: number): Pt {
  return [(x - y) * COS30 * S, ((x + y) * 0.5 - z) * S];
}

const poly = (...points: Pt[]) => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/* ------------------------------------------------------------------ дом */

const HOUSE = { length: 9, depth: 6.5, front: 3.0, back: 5.0, eave: 0.4 };

const SLOPE = (HOUSE.front - HOUSE.back) / HOUSE.depth;
const roofZ = (y: number) => HOUSE.back + SLOPE * y;

// Углы коробки: основание и верх стен.
const W = {
  d: iso(0, HOUSE.depth, 0),
  c: iso(HOUSE.length, HOUSE.depth, 0),
  b: iso(HOUSE.length, 0, 0),
  dTop: iso(0, HOUSE.depth, HOUSE.front),
  cTop: iso(HOUSE.length, HOUSE.depth, HOUSE.front),
  bTop: iso(HOUSE.length, 0, HOUSE.back),
};

// Кровля со свесом — плита, вынесенная за плоскость стен.
const OVER_FRONT = HOUSE.depth + HOUSE.eave;
const OVER_BACK = -HOUSE.eave;
const R = {
  frontLeft: iso(-HOUSE.eave, OVER_FRONT, roofZ(OVER_FRONT)),
  frontRight: iso(HOUSE.length + HOUSE.eave, OVER_FRONT, roofZ(OVER_FRONT)),
  backRight: iso(HOUSE.length + HOUSE.eave, OVER_BACK, roofZ(OVER_BACK)),
  backLeft: iso(-HOUSE.eave, OVER_BACK, roofZ(OVER_BACK)),
};

/* --------------------------------------------- плоскость ската и модули */

/** Собственные оси ската: вдоль карниза и вверх по уклону. */
const ORIGIN = W.dTop;
const ALONG: Pt = [W.cTop[0] - ORIGIN[0], W.cTop[1] - ORIGIN[1]];
const BACK_LEFT_TOP = iso(0, 0, HOUSE.back);
const UPSLOPE: Pt = [BACK_LEFT_TOP[0] - ORIGIN[0], BACK_LEFT_TOP[1] - ORIGIN[1]];

/** u — доля длины карниза, v — доля длины ската. */
function onRoof(u: number, v: number): Pt {
  return [
    ORIGIN[0] + ALONG[0] * u + UPSLOPE[0] * v,
    ORIGIN[1] + ALONG[1] * u + UPSLOPE[1] * v,
  ];
}

const SLOPE_LENGTH = Math.hypot(HOUSE.depth, HOUSE.back - HOUSE.front);

/** Площадь рабочего ската, м². Единственный источник — геометрия чертежа. */
export const ROOF_AREA_M2 = HOUSE.length * SLOPE_LENGTH;

// Модуль 1134 × 2278 мм в вертикальной ориентации.
const PANEL_U = 1.134 / HOUSE.length;
const PANEL_V = 2.278 / SLOPE_LENGTH;
const PANEL_GAP = 0.02 / HOUSE.length;
const PANEL_COUNT = 5;
const PANEL_U0 = 0.19;
const PANEL_V0 = 0.3;

const PANELS = Array.from({ length: PANEL_COUNT }, (_, index) => {
  const u = PANEL_U0 + index * (PANEL_U + PANEL_GAP);
  return {
    key: index,
    corners: [
      onRoof(u, PANEL_V0),
      onRoof(u + PANEL_U, PANEL_V0),
      onRoof(u + PANEL_U, PANEL_V0 + PANEL_V),
      onRoof(u, PANEL_V0 + PANEL_V),
    ] as [Pt, Pt, Pt, Pt],
  };
});

const ARRAY_SPAN = PANEL_COUNT * (PANEL_U + PANEL_GAP) - PANEL_GAP;
const ARRAY_CENTER = onRoof(PANEL_U0 + ARRAY_SPAN / 2, PANEL_V0 + PANEL_V / 2);

/** Фальцы кровли — они и объясняют, что плоскость наклонная. */
const SEAMS = Array.from({ length: 13 }, (_, index) => {
  const u = (index + 1) / 14;
  return { u, from: onRoof(u, 0), to: onRoof(u, 1) };
});

/* --------------------------------------------------------------- солнце */

const SUN_PATH = { p0: [-330, 40] as Pt, p1: [120, -520] as Pt, p2: [500, 10] as Pt };

function onSunPath(t: number): Pt {
  const k = 1 - t;
  return [
    k * k * SUN_PATH.p0[0] + 2 * k * t * SUN_PATH.p1[0] + t * t * SUN_PATH.p2[0],
    k * k * SUN_PATH.p0[1] + 2 * k * t * SUN_PATH.p1[1] + t * t * SUN_PATH.p2[1],
  ];
}

const SUN = onSunPath(0.62);

/**
 * Тень от кровли на земле. Солнце на сцене нарисовано, поэтому тень —
 * не декорация, а следствие: каждый угол кровли снесён по направлению лучей
 * пропорционально своей высоте. Она же заземляет дом надёжнее, чем плита
 * террасы, которая читалась отдельным серым пятном.
 */
const SUN_GROUND = { dx: -0.35, dy: 0.5 };

function shadowOf(x: number, y: number, z: number): Pt {
  return iso(x + SUN_GROUND.dx * z, y + SUN_GROUND.dy * z, 0);
}

const ROOF_SHADOW = [
  shadowOf(-HOUSE.eave, OVER_FRONT, roofZ(OVER_FRONT)),
  shadowOf(HOUSE.length + HOUSE.eave, OVER_FRONT, roofZ(OVER_FRONT)),
  shadowOf(HOUSE.length + HOUSE.eave, OVER_BACK, roofZ(OVER_BACK)),
  shadowOf(-HOUSE.eave, OVER_BACK, roofZ(OVER_BACK)),
];

/* ------------------------------------------------------ щиток на стене */

// Инвертор на торцевой стене — точка, в которой выработка и измеряется.
const INVERTER: Pt[] = [
  iso(HOUSE.length, HOUSE.depth * 0.44, 1.25),
  iso(HOUSE.length, HOUSE.depth * 0.22, 1.25),
  iso(HOUSE.length, HOUSE.depth * 0.22, 2.1),
  iso(HOUSE.length, HOUSE.depth * 0.44, 2.1),
];

const INVERTER_CENTER: Pt = lerp(INVERTER[0], INVERTER[2], 0.5);

/* --------------------------------------------------------- кадр и точки */

/**
 * Кадр шире дома с обеих сторон: слева тихое поле, на которое заходит
 * заголовок, справа — колонка выносок. Дом занимает примерно от 17 % до 71 %
 * ширины кадра: этого хватает, чтобы он оставался главным объектом.
 */
export const VIEWBOX = { x: -400, y: -330, w: 1000, h: 700 };

/** Плотный кадр для глав: те же построения, но без пустых полей под выноски. */
export const VIEWBOX_PLAIN = { x: -340, y: -330, w: 700, h: 660 };

/** Точка чертежа → доли кадра, чтобы HTML-подпись встала ровно на неё. */
function frame([x, y]: Pt) {
  return {
    left: `${(((x - VIEWBOX.x) / VIEWBOX.w) * 100).toFixed(3)}%`,
    top: `${(((y - VIEWBOX.y) / VIEWBOX.h) * 100).toFixed(3)}%`,
  };
}

const ANCHORS = { sun: SUN, array: ARRAY_CENTER, output: INVERTER_CENTER };

/**
 * Подписи стоят одной колонкой справа — как легенда на архитектурном листе.
 * Все три правее своих точек привязки: выносная линия тогда идёт в одну
 * сторону и не заворачивается назад.
 */
const LABEL_POINTS: Record<keyof typeof ANCHORS, Pt> = {
  sun: [305, -268],
  array: [318, 38],
  output: [300, 248],
};

export const LABELS = {
  sun: frame(LABEL_POINTS.sun),
  array: frame(LABEL_POINTS.array),
  output: frame(LABEL_POINTS.output),
};

/* ------------------------------------------------------------- отрисовка */

/** Выносная линия: от точки на чертеже к подписи, с горизонтальным хвостом. */
function Leader({
  from,
  to,
  delay,
  reduced,
}: {
  from: Pt;
  to: Pt;
  delay: number;
  reduced: boolean;
}) {
  const elbow: Pt = [to[0] - 30, to[1]];

  return (
    <motion.g
      /* Подписи приколоты к чертежу только на широком экране; на узком они
         уходят в список под ним, и выносить к ним нечего. */
      className="hidden lg:block"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={timing(reduced, 0.6, delay)}
    >
      <motion.path
        d={`M ${from[0].toFixed(1)} ${from[1].toFixed(1)} L ${elbow[0].toFixed(1)} ${elbow[1].toFixed(1)} L ${(to[0] - 8).toFixed(1)} ${to[1].toFixed(1)}`}
        fill="none"
        stroke="var(--color-graphite-400)"
        strokeWidth="1.1"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={timing(reduced, 0.85, delay)}
      />
      <circle cx={from[0]} cy={from[1]} r="3.6" fill="var(--color-graphite-800)" />
      <circle cx={from[0]} cy={from[1]} r="9" fill="var(--color-graphite-800)" opacity="0.12" />
    </motion.g>
  );
}

export function HouseScene({
  delay = 0,
  variant = 'hero',
  showSun = true,
  showPanels = true,
  panelDelay,
}: {
  delay?: number;
  /** hero — широкий кадр с выносками, plain — плотный кадр для глав. */
  variant?: 'hero' | 'plain';
  showSun?: boolean;
  showPanels?: boolean;
  /** Задержка выхода массива; в главах он появляется сразу по своему шагу. */
  panelDelay?: number;
}) {
  const reduced = useReducedMotion();
  const panelStep = reduced ? 0 : 0.07;
  const isHero = variant === 'hero';
  const box = isHero ? VIEWBOX : VIEWBOX_PLAIN;
  const panelStart = panelDelay ?? (isHero ? 0.75 : 0.1);

  /** Полоса остекления на фасаде между долями длины и высотами. */
  const glazing = (u0: number, u1: number, z0: number, z1: number) =>
    poly(
      iso(HOUSE.length * u0, HOUSE.depth, z0),
      iso(HOUSE.length * u1, HOUSE.depth, z0),
      iso(HOUSE.length * u1, HOUSE.depth, z1),
      iso(HOUSE.length * u0, HOUSE.depth, z1),
    );

  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      /* В первом экране — slice: контейнер меняет пропорции по брейкпойнтам, и
         кадр подрезается по краям, чтобы дом оставался крупным без второго
         чертежа. В главах — meet: фигура вписывается целиком. */
      preserveAspectRatio={isHero ? 'xMidYMid slice' : 'xMidYMid meet'}
      className="h-full w-full"
      role="img"
      aria-label={
        showPanels
          ? 'Аксонометрический чертёж дома с односкатной кровлей и массивом из пяти солнечных модулей'
          : 'Аксонометрический чертёж дома с односкатной кровлей'
      }
    >
      <defs>
        <linearGradient id="hs-panel" x1="0" y1="0" x2="0.55" y2="1">
          <stop offset="0%" stopColor="#33424d" />
          <stop offset="50%" stopColor="#1d2830" />
          <stop offset="100%" stopColor="#141c22" />
        </linearGradient>
        <linearGradient id="hs-roof" x1="0.15" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#f4f2eb" />
          <stop offset="100%" stopColor="#dedbcf" />
        </linearGradient>
        <linearGradient id="hs-glass" x1="0" y1="0" x2="0.7" y2="1">
          <stop offset="0%" stopColor="#e6f0f1" />
          <stop offset="100%" stopColor="#bcd6db" />
        </linearGradient>
        <radialGradient id="hs-ground" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#4f8f63" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#4f8f63" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hs-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#f4b942" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#f4b942" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#f4b942" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ---------- земля ---------- */}
      <ellipse cx="30" cy="215" rx="360" ry="108" fill="url(#hs-ground)" />

      {/* ---------- ход солнца ---------- */}
      <motion.g
        initial={{ opacity: 0 }}
        animate={{ opacity: showSun ? 1 : 0 }}
        transition={timing(reduced, 1.1, showSun ? delay + 0.15 : 0)}
      >
        <path
          d={`M ${SUN_PATH.p0[0]} ${SUN_PATH.p0[1]} Q ${SUN_PATH.p1[0]} ${SUN_PATH.p1[1]} ${SUN_PATH.p2[0]} ${SUN_PATH.p2[1]}`}
          fill="none"
          stroke="var(--color-amber-600)"
          strokeWidth="1.2"
          strokeDasharray="2 8"
          opacity="0.75"
        />
        <circle cx={SUN[0]} cy={SUN[1]} r="72" fill="url(#hs-sun)" />
        <circle cx={SUN[0]} cy={SUN[1]} r="16" fill="var(--color-amber-500)" />

        {/* лучи на скат */}
        {[0.3, 0.52, 0.74].map((u, index) => {
          const target = onRoof(u, 0.78);
          return (
            <motion.line
              key={u}
              x1={SUN[0]}
              y1={SUN[1]}
              x2={target[0]}
              y2={target[1]}
              stroke="var(--color-amber-600)"
              strokeWidth="1"
              strokeDasharray="2 7"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              transition={timing(reduced, 0.8, delay + 0.5 + index * 0.1)}
            />
          );
        })}
      </motion.g>

      {/* ---------- тень кровли ---------- */}
      <motion.polygon
        points={poly(...ROOF_SHADOW)}
        fill="var(--color-graphite-800)"
        opacity="0.07"
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.07 }}
        transition={timing(reduced, 1.1, delay + 0.35)}
      />

      {/* ---------- объём дома ---------- */}
      <g strokeLinejoin="round">
        {/* торцевая стена x = L */}
        <polygon
          points={poly(W.c, W.b, W.bTop, W.cTop)}
          fill="#ffffff"
          stroke="var(--color-graphite-800)"
          strokeWidth="1.3"
        />
        {/* фасад y = D */}
        <polygon
          points={poly(W.d, W.c, W.cTop, W.dTop)}
          fill="#fbfaf6"
          stroke="var(--color-graphite-800)"
          strokeWidth="1.3"
        />
      </g>

      {/* ---------- остекление ---------- */}
      <g>
        <polygon
          points={glazing(0.08, 0.5, 0.7, 2.42)}
          fill="url(#hs-glass)"
          stroke="var(--color-graphite-800)"
          strokeWidth="1.1"
        />
        {/* входная группа во всю высоту */}
        <polygon
          points={glazing(0.56, 0.73, 0, 2.42)}
          fill="url(#hs-glass)"
          stroke="var(--color-graphite-800)"
          strokeWidth="1.1"
        />
        <polygon
          points={glazing(0.79, 0.93, 1.15, 2.42)}
          fill="url(#hs-glass)"
          stroke="var(--color-graphite-800)"
          strokeWidth="1.1"
        />
        {/* импост в широкой ленте */}
        <line
          x1={iso(HOUSE.length * 0.29, HOUSE.depth, 0.7)[0]}
          y1={iso(HOUSE.length * 0.29, HOUSE.depth, 0.7)[1]}
          x2={iso(HOUSE.length * 0.29, HOUSE.depth, 2.42)[0]}
          y2={iso(HOUSE.length * 0.29, HOUSE.depth, 2.42)[1]}
          stroke="var(--color-graphite-800)"
          strokeWidth="0.9"
          opacity="0.5"
        />
        {/* окно на торце — отнесено от щитка, иначе они сливаются в пятно */}
        <polygon
          points={poly(
            iso(HOUSE.length, HOUSE.depth * 0.8, 1.4),
            iso(HOUSE.length, HOUSE.depth * 0.62, 1.4),
            iso(HOUSE.length, HOUSE.depth * 0.62, 3.05),
            iso(HOUSE.length, HOUSE.depth * 0.8, 3.05),
          )}
          fill="url(#hs-glass)"
          stroke="var(--color-graphite-800)"
          strokeWidth="1"
        />
      </g>

      {/* ---------- кровля ---------- */}
      <g>
        <polygon
          points={poly(R.frontLeft, R.frontRight, R.backRight, R.backLeft)}
          fill="url(#hs-roof)"
          stroke="var(--color-graphite-800)"
          strokeWidth="1.3"
        />
        {/* фальцы: направление уклона */}
        {SEAMS.map((seam) => (
          <line
            key={seam.u}
            x1={seam.from[0]}
            y1={seam.from[1]}
            x2={seam.to[0]}
            y2={seam.to[1]}
            stroke="var(--color-graphite-800)"
            strokeWidth="0.6"
            opacity="0.18"
          />
        ))}
      </g>

      {/* ---------- модули ---------- */}
      <g>
        {PANELS.map((panel, index) => {
          const [p0, p1, p2, p3] = panel.corners;
          return (
            <motion.g
              key={panel.key}
              initial={{ opacity: 0, y: -18 }}
              animate={
                showPanels ? { opacity: 1, y: 0 } : { opacity: 0, y: -18 }
              }
              transition={timing(reduced, 0.62, showPanels ? delay + panelStart + index * panelStep : 0)}
            >
              <polygon
                points={poly(p0, p1, p2, p3)}
                fill="url(#hs-panel)"
                stroke="var(--color-cyan-500)"
                strokeWidth="0.7"
                opacity="0.98"
              />
              {/* деление на ячейки в собственных осях модуля */}
              <line
                x1={lerp(p0, p1, 0.5)[0]}
                y1={lerp(p0, p1, 0.5)[1]}
                x2={lerp(p3, p2, 0.5)[0]}
                y2={lerp(p3, p2, 0.5)[1]}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="0.7"
              />
              {[0.25, 0.5, 0.75].map((t) => (
                <line
                  key={t}
                  x1={lerp(p0, p3, t)[0]}
                  y1={lerp(p0, p3, t)[1]}
                  x2={lerp(p1, p2, t)[0]}
                  y2={lerp(p1, p2, t)[1]}
                  stroke="rgba(255,255,255,0.15)"
                  strokeWidth="0.7"
                />
              ))}
            </motion.g>
          );
        })}
      </g>

      {/* ---------- щиток инвертора ---------- */}
      <motion.g
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={timing(reduced, 0.5, delay + 0.95)}
      >
        <polygon
          points={poly(...INVERTER)}
          fill="var(--color-paper-300)"
          stroke="var(--color-graphite-700)"
          strokeWidth="1"
        />
        <line
          x1={lerp(INVERTER[0], INVERTER[3], 0.72)[0]}
          y1={lerp(INVERTER[0], INVERTER[3], 0.72)[1]}
          x2={lerp(INVERTER[1], INVERTER[2], 0.72)[0]}
          y2={lerp(INVERTER[1], INVERTER[2], 0.72)[1]}
          stroke="var(--color-green-600)"
          strokeWidth="1.6"
        />
      </motion.g>

      {/* ---------- выносные линии (только первый экран) ---------- */}
      {isHero && (
        <>
          <Leader from={ANCHORS.sun} to={LABEL_POINTS.sun} delay={delay + 1.0} reduced={!!reduced} />
          <Leader
            from={ANCHORS.array}
            to={LABEL_POINTS.array}
            delay={delay + 1.12}
            reduced={!!reduced}
          />
          <Leader
            from={ANCHORS.output}
            to={LABEL_POINTS.output}
            delay={delay + 1.24}
            reduced={!!reduced}
          />
        </>
      )}
    </svg>
  );
}
