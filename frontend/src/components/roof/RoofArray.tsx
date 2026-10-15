'use client';

import { motion, useReducedMotion } from 'framer-motion';

import type { GridCell, Mapper } from '@/components/roof/perspective';
import { timing } from '@/components/motion/Reveal';

/**
 * Массив модулей на скате.
 *
 * Каждый модуль — четырёхугольник, построенный проективным отображением из
 * координат ската, а не прямоугольник поверх картинки. Поэтому дальние ряды
 * сжимаются вместе с кровлей, а рамки модулей остаются параллельны коньку.
 *
 * Компонент общий для редактора и лендинга: раскладка на витрине и раскладка,
 * которую пользователь получит в инструменте, обязаны выглядеть одинаково.
 */

export interface RoofArrayProps {
  map: Mapper;
  cells: GridCell[];
  /** Сколько модулей показать — так анимируется последовательная установка. */
  visible?: number;
  selected?: string | null;
  onSelect?: (key: string) => void;
  /** Ширина обводки в единицах кадра: компенсирует масштаб контейнера. */
  strokeScale?: number;
}

const fmt = (points: { x: number; y: number }[]) =>
  points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

export function RoofArray({
  map,
  cells,
  visible = Number.POSITIVE_INFINITY,
  selected = null,
  onSelect,
  strokeScale = 1,
}: RoofArrayProps) {
  const reduced = useReducedMotion();
  const shown = cells.slice(0, Math.max(0, Math.floor(visible)));

  return (
    <g>
      {shown.map((cell, index) => {
        const a = map(cell.u0, cell.v0);
        const b = map(cell.u1, cell.v0);
        const c = map(cell.u1, cell.v1);
        const d = map(cell.u0, cell.v1);
        const isSelected = selected === cell.key;

        // Деление на элементы — в координатах ската, иначе линии не лягут по перспективе.
        const midTop = map((cell.u0 + cell.u1) / 2, cell.v0);
        const midBottom = map((cell.u0 + cell.u1) / 2, cell.v1);
        const rows = [0.25, 0.5, 0.75].map((t) => {
          const v = cell.v0 + (cell.v1 - cell.v0) * t;
          return { from: map(cell.u0, v), to: map(cell.u1, v) };
        });

        return (
          <motion.g
            key={cell.key}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={timing(reduced, 0.4, Math.min(index, 40) * 0.012)}
            onClick={onSelect ? () => onSelect(cell.key) : undefined}
            className={onSelect ? 'cursor-pointer' : undefined}
            style={onSelect ? { pointerEvents: 'auto' } : { pointerEvents: 'none' }}
          >
            <polygon
              points={fmt([a, b, c, d])}
              fill={isSelected ? '#1d2a33' : '#18222a'}
              stroke={isSelected ? 'var(--color-green-400)' : 'var(--color-cyan-700)'}
              strokeWidth={(isSelected ? 3 : 1) * strokeScale}
              strokeLinejoin="round"
            />
            <line
              x1={midTop.x}
              y1={midTop.y}
              x2={midBottom.x}
              y2={midBottom.y}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={0.9 * strokeScale}
            />
            {rows.map((row, rowIndex) => (
              <line
                key={rowIndex}
                x1={row.from.x}
                y1={row.from.y}
                x2={row.to.x}
                y2={row.to.y}
                stroke="rgba(255,255,255,0.14)"
                strokeWidth={0.9 * strokeScale}
              />
            ))}
            {/* Блик у дальнего края — модуль читается как стекло, а не как заливка. */}
            <polygon
              points={fmt([a, b, map(cell.u1, cell.v0 + (cell.v1 - cell.v0) * 0.16), map(cell.u0, cell.v0 + (cell.v1 - cell.v0) * 0.16)])}
              fill="rgba(255,255,255,0.07)"
            />
          </motion.g>
        );
      })}
    </g>
  );
}

/** Сетка посадочных мест: показывает, куда встанут модули, до их появления. */
export function RoofGrid({
  map,
  cells,
  strokeScale = 1,
}: {
  map: Mapper;
  cells: GridCell[];
  strokeScale?: number;
}) {
  return (
    <g pointerEvents="none">
      {cells.map((cell) => (
        <polygon
          key={cell.key}
          points={fmt([
            map(cell.u0, cell.v0),
            map(cell.u1, cell.v0),
            map(cell.u1, cell.v1),
            map(cell.u0, cell.v1),
          ])}
          fill="var(--color-green-400)"
          fillOpacity="0.1"
          stroke="var(--color-green-300)"
          strokeWidth={1.1 * strokeScale}
          strokeDasharray={`${4 * strokeScale} ${4 * strokeScale}`}
        />
      ))}
    </g>
  );
}

/** Контур рабочей области ската. */
export function RoofZoneOutline({
  quad,
  strokeScale = 1,
  tone = 'green',
}: {
  quad: { x: number; y: number }[];
  strokeScale?: number;
  tone?: 'green' | 'quiet';
}) {
  const stroke = tone === 'green' ? 'var(--color-green-400)' : 'rgba(255,255,255,0.7)';
  return (
    <polygon
      points={fmt(quad)}
      fill="none"
      stroke={stroke}
      strokeWidth={2 * strokeScale}
      strokeLinejoin="round"
      pointerEvents="none"
    />
  );
}
