'use client';

import { useId } from 'react';

import { projector } from '@/components/roof/perspective';
import type { Quad } from '@/components/roof/perspective';

/**
 * Демонстрационный скат — подложка редактора, пока снимка нет.
 *
 * Это не подделка под фотографию: тона намеренно сняты с палитры сайта и
 * приглушены, потому что на месте этого слоя окажется настоящий снимок, и весь
 * интерфейс поверх обязан читаться и на нём. Но ракурс взят настоящий — вид с
 * земли под углом, с сильным сокращением дальнего края. Иначе инструмент нечего
 * показывать: смысл перспективной раскладки виден только тогда, когда
 * перспектива есть.
 *
 * Кровля построена тем же проективным отображением, что и массив модулей,
 * поэтому фальцы сходятся к коньку так же, как сойдутся ряды панелей.
 *
 * Дымоход стоит на скате намеренно: он занимает одно посадочное место и даёт
 * повод показать, зачем в инструменте кнопка «Убрать».
 */

export const DEMO_SURFACE = {
  width: 1600,
  height: 900,
  /** Дальний край вдвое короче ближнего — камера смотрит на скат снизу. */
  roof: [
    { x: 566, y: 250 },
    { x: 1086, y: 244 },
    { x: 1402, y: 662 },
    { x: 248, y: 672 },
  ] as Quad,
  widthM: 9,
  slopeM: 6.8,
};

const SEAMS = 17;

const fmt = (points: { x: number; y: number }[]) =>
  points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

export function RoofSurface() {
  const { width, height, roof } = DEMO_SURFACE;
  const map = projector(roof);
  /*
   * Идентификаторы градиентов уникальны на экземпляр. Подложка выводится дважды
   * — на итоговом экране и в документе предложения, — а при печати первая копия
   * скрыта. Ссылка `url(#…)` на градиент внутри скрытого поддерева не
   * разрешается, и небо с травой печатались чёрными.
   */
  const uid = useId().replace(/:/g, '');
  const ref = (name: string) => `rs-${name}-${uid}`;

  const eaveLeft = roof[3];
  const eaveRight = roof[2];
  const ridgeLeft = roof[0];
  const ridgeRight = roof[1];

  // Фасад под карнизом и торец слева — объём дома, без него скат читается плитой.
  const wallDrop = 132;
  const gableDrop = 96;

  return (
    <g>
      <defs>
        <linearGradient id={ref('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c3d2dc" />
          <stop offset="100%" stopColor="#e6ecee" />
        </linearGradient>
        <linearGradient id={ref('roof')} x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#8f9aa1" />
          <stop offset="45%" stopColor="#75818a" />
          <stop offset="100%" stopColor="#5a656d" />
        </linearGradient>
        <linearGradient id={ref('lawn')} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#83906c" />
          <stop offset="100%" stopColor="#667353" />
        </linearGradient>
        <linearGradient id={ref('wall')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9c948a" />
          <stop offset="18%" stopColor="#cdc5b8" />
          <stop offset="100%" stopColor="#b6ad9f" />
        </linearGradient>
        <radialGradient id={ref('vignette')} cx="0.5" cy="0.45" r="0.75">
          <stop offset="55%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#0d1310" stopOpacity="0.16" />
        </radialGradient>
      </defs>

      {/* небо и дальний план */}
      <rect width={width} height={height} fill={`url(#${ref('sky')})`} />
      <path
        d={`M0,206 C 180,156 320,190 470,172 C 640,152 760,186 900,168 C 1080,148 1280,188 ${width},162 L${width},280 L0,292 Z`}
        fill="#6d7a62"
        opacity="0.85"
      />
      <path
        d={`M0,238 C 240,208 420,234 640,220 C 900,206 1180,238 ${width},214 L${width},360 L0,370 Z`}
        fill="#5c684f"
      />

      {/* участок */}
      <path d={`M0,330 L${width},310 L${width},${height} L0,${height} Z`} fill={`url(#${ref('lawn')})`} />
      {/* тень дома на траве */}
      <polygon
        points={fmt([
          { x: eaveLeft.x - 120, y: eaveLeft.y + wallDrop + 34 },
          { x: eaveRight.x - 40, y: eaveRight.y + wallDrop + 24 },
          { x: eaveRight.x - 150, y: eaveRight.y + wallDrop + 96 },
          { x: eaveLeft.x - 236, y: eaveLeft.y + wallDrop + 108 },
        ])}
        fill="#3f4a37"
        opacity="0.32"
      />

      {/* фасад под карнизом */}
      <polygon
        points={fmt([
          eaveLeft,
          eaveRight,
          { x: eaveRight.x - 26, y: eaveRight.y + wallDrop },
          { x: eaveLeft.x + 18, y: eaveLeft.y + wallDrop },
        ])}
        fill={`url(#${ref('wall')})`}
      />
      {/* окна фасада */}
      {[0.18, 0.42, 0.66].map((t) => {
        const x0 = eaveLeft.x + (eaveRight.x - eaveLeft.x) * t;
        const y0 = eaveLeft.y + (eaveRight.y - eaveLeft.y) * t;
        const x1 = eaveLeft.x + (eaveRight.x - eaveLeft.x) * (t + 0.13);
        const y1 = eaveLeft.y + (eaveRight.y - eaveLeft.y) * (t + 0.13);
        return (
          <polygon
            key={t}
            points={fmt([
              { x: x0, y: y0 + 46 },
              { x: x1, y: y1 + 44 },
              { x: x1 - 4, y: y1 + 118 },
              { x: x0 - 4, y: y0 + 120 },
            ])}
            fill="#77828a"
            opacity="0.9"
          />
        );
      })}

      {/* торец слева — дом получает объём */}
      <polygon
        points={fmt([
          ridgeLeft,
          eaveLeft,
          { x: eaveLeft.x - 76, y: eaveLeft.y + gableDrop },
          { x: ridgeLeft.x - 58, y: ridgeLeft.y + gableDrop - 18 },
        ])}
        fill="#9e968b"
      />

      {/* скат */}
      <polygon points={fmt(roof)} fill={`url(#${ref('roof')})`} />

      {/* фальцы — тем же отображением, что и раскладка */}
      {Array.from({ length: SEAMS }, (_, index) => {
        const u = (index + 1) / (SEAMS + 1);
        const a = map(u, 0);
        const b = map(u, 1);
        return (
          <line key={u} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#3f4950" strokeWidth="2.2" opacity="0.34" />
        );
      })}
      {[0.38, 0.72].map((v) => {
        const a = map(0, v);
        const b = map(1, v);
        return <line key={v} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#3f4950" strokeWidth="1.8" opacity="0.22" />;
      })}

      {/* конёк и водосток */}
      <line x1={ridgeLeft.x} y1={ridgeLeft.y} x2={ridgeRight.x} y2={ridgeRight.y} stroke="#4b555c" strokeWidth="10" strokeLinecap="round" />
      <line x1={eaveLeft.x} y1={eaveLeft.y} x2={eaveRight.x} y2={eaveRight.y} stroke="#98a0a6" strokeWidth="8" strokeLinecap="round" />

      {/* деревья на участке — силуэты с кроной и стволом */}
      {[
        { x: 118, y: 470, r: 96 },
        { x: 1498, y: 430, r: 78 },
      ].map((tree) => (
        <g key={tree.x}>
          <rect x={tree.x - 8} y={tree.y} width="16" height={tree.r * 0.8} fill="#4c4234" />
          <ellipse cx={tree.x} cy={tree.y - tree.r * 0.3} rx={tree.r} ry={tree.r * 0.92} fill="#59684a" />
          <ellipse cx={tree.x - tree.r * 0.28} cy={tree.y - tree.r * 0.52} rx={tree.r * 0.6} ry={tree.r * 0.55} fill="#657449" opacity="0.75" />
        </g>
      ))}

    </g>
  );
}

/**
 * Верхний слой подложки: то, что физически стоит НА кровле и должно перекрывать
 * модули. Рисуется после массива — иначе дымоход оказывается под панелями,
 * и сцена сразу читается как аппликация.
 */
export function RoofSurfaceTop() {
  const map = projector(DEMO_SURFACE.roof);
  const chimneyBase = map(0.74, 0.34);
  const chimneyW = 62;
  const chimneyH = 118;

  return (
    <g pointerEvents="none">
      <polygon
        points={fmt([
          { x: chimneyBase.x - chimneyW / 2, y: chimneyBase.y },
          { x: chimneyBase.x + chimneyW / 2, y: chimneyBase.y + 6 },
          { x: chimneyBase.x + chimneyW / 2 + 96, y: chimneyBase.y + 40 },
          { x: chimneyBase.x - chimneyW / 2 + 84, y: chimneyBase.y + 34 },
        ])}
        fill="#3f4950"
        opacity="0.3"
      />
      <polygon
        points={fmt([
          { x: chimneyBase.x - chimneyW / 2, y: chimneyBase.y },
          { x: chimneyBase.x + chimneyW / 2, y: chimneyBase.y + 6 },
          { x: chimneyBase.x + chimneyW / 2, y: chimneyBase.y + 6 - chimneyH },
          { x: chimneyBase.x - chimneyW / 2, y: chimneyBase.y - chimneyH },
        ])}
        fill="#b3a89a"
        stroke="#8d8375"
        strokeWidth="2"
      />
      <polygon
        points={fmt([
          { x: chimneyBase.x - chimneyW / 2 - 8, y: chimneyBase.y - chimneyH },
          { x: chimneyBase.x + chimneyW / 2 + 8, y: chimneyBase.y + 6 - chimneyH },
          { x: chimneyBase.x + chimneyW / 2 + 8, y: chimneyBase.y - 8 - chimneyH },
          { x: chimneyBase.x - chimneyW / 2 - 8, y: chimneyBase.y - 14 - chimneyH },
        ])}
        fill="#9a9084"
      />

    </g>
  );
}
