'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/cn';
import { num, panelsWord, piecesWord } from '@/lib/format';
import type { Configuration } from '@/lib/types';

/**
 * Схема системы — центральная композиция экрана.
 *
 * Это не иллюстрация «панели, коробка и батарейка», а однолинейная схема:
 * массив, инвертор, накопитель и дом соединены так, как они соединяются на
 * объекте, и на каждой связи написано, что по ней идёт. Постоянный ток — голубым,
 * переменный — графитом, солнце — янтарём: те же роли цвета, что и во всём
 * продукте.
 *
 * Схема собирается на глазах: массив → линия к инвертору → инвертор → накопитель
 * на шине → дом. Смена конфигурации проигрывает сборку заново, потому что
 * меняется сама система, а не подпись под ней.
 */

const DC = 'var(--color-cyan-600)';
const AC = 'var(--color-graphite-700)';
const SUN = 'var(--color-amber-500)';
const INK = 'var(--color-graphite-800)';
const RULE = 'var(--rule-strong)';
const FAINTER = 'var(--color-graphite-300)';

/** Порядок появления узлов: сначала источник, последним — потребитель. */
const STEP_MS = 300;

export function SystemDiagram({
  configuration,
  className,
}: {
  configuration: Configuration;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const { selection, metrics } = configuration;
  const hasBattery = Boolean(selection.batteries);
  // Резервное питание: панелей нет, источник заряда — сеть.
  const hasArray = metrics.panel_count > 0;

  /*
   * Схема описывает систему, которую человек покупает, а не расчётную
   * потребность. Инвертор и блок берутся из подбора: аппарат крупнее требуемой
   * мощности, а батарей ставится целое число цепочек, поэтому «нужно 87,3» и
   * «стоит 91,2» — разные величины, и на схеме место у второй.
   */
  const inverterKw = selection.inverter
    ? selection.inverter.total_power_kw
    : metrics.inverter_power_kw;
  const batteryKwh = selection.batteries
    ? selection.batteries.total_nominal_kwh
    : metrics.battery_nominal_kwh;
  const annualConsumption = metrics.monthly_consumption_kwh.reduce(
    (sum, value) => sum + value,
    0,
  );

  // Ключ конфигурации перезапускает сборку: система другая — и собирается заново.
  const [stage, setStage] = useState(reduced ? 5 : 0);

  useEffect(() => {
    if (reduced) {
      setStage(5);
      return;
    }
    setStage(0);
    const timers = [1, 2, 3, 4, 5].map((step) =>
      setTimeout(() => setStage(step), step * STEP_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, [configuration.key, reduced]);

  const shown = (from: number) => stage >= from;
  const ease = [0.16, 1, 0.3, 1] as const;
  const appear = (from: number) => ({
    initial: { opacity: 0, y: 8 },
    animate: shown(from) ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 },
    transition: reduced ? { duration: 0 } : { duration: 0.45, ease },
  });
  const draw = (from: number) => ({
    initial: { pathLength: 0 },
    animate: shown(from) ? { pathLength: 1 } : { pathLength: 0 },
    transition: reduced ? { duration: 0 } : { duration: 0.4, ease },
  });

  return (
    <figure className={cn('w-full', className)}>
      <svg
        viewBox="0 0 720 300"
        className="w-full"
        role="img"
        aria-label={
          (hasArray
            ? `Схема системы: массив ${num(metrics.array_power_kw, 2)} кВт, `
            : 'Схема резервного питания: сеть, ') +
          `инвертор ${num(inverterKw, 2)} кВт` +
          (hasBattery ? `, накопитель ${num(batteryKwh, 1)} кВт·ч` : ', без накопителя')
        }
      >
        {hasArray ? (
        <>
        {/* ------------------------------------------------------- солнце */}
        <motion.g {...appear(1)}>
          <circle cx="96" cy="42" r="13" fill={SUN} />
          {[0, 45, 90, 135].map((angle) => {
            const rad = (angle * Math.PI) / 180;
            return (
              <line
                key={angle}
                x1={96 - Math.cos(rad) * 22}
                y1={42 - Math.sin(rad) * 22}
                x2={96 + Math.cos(rad) * 22}
                y2={42 + Math.sin(rad) * 22}
                stroke={SUN}
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.55"
              />
            );
          })}
        </motion.g>

        {/* ------------------------------------------------------- массив */}
        <motion.g {...appear(1)}>
          <PanelStack count={metrics.panel_count} />
          <Caption x={96} y={196} title="Массив" value={`${num(metrics.array_power_kw, 2)} кВт`} />
          <Caption
            x={96}
            y={214}
            title=""
            value={`${metrics.panel_count} ${panelsWord(metrics.panel_count)} × ${metrics.panel_power_w} Вт`}
            muted
          />
        </motion.g>
        </>
        ) : (
          /* -------------------------------------------- сеть вместо панелей */
          <motion.g {...appear(1)}>
            <path
              d="M96 44 L74 160 M96 44 L118 160 M80 84 H112 M84 116 H108 M70 84 H122"
              fill="none"
              stroke={INK}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <Caption x={96} y={196} title="Сеть" value="~ 230 В" />
            <Caption x={96} y={214} title="" value="заряжает аккумуляторы" muted />
          </motion.g>
        )}

        {/* --------------------------------------- линия постоянного тока */}
        <motion.line
          x1="176"
          y1="120"
          x2="292"
          y2="120"
          stroke={hasArray ? DC : AC}
          strokeWidth="2"
          {...draw(2)}
        />
        <motion.text
          x="234"
          y="110"
          textAnchor="middle"
          fontSize="11"
          fill={hasArray ? DC : AC}
          fontFamily="var(--font-data)"
          {...appear(2)}
        >
          {hasArray ? '= постоянный' : '~ сеть'}
        </motion.text>

        {/* ----------------------------------------------------- инвертор */}
        <motion.g {...appear(3)}>
          <rect x="292" y="80" width="108" height="80" rx="3" fill="var(--color-paper-0)" stroke={INK} strokeWidth="1.6" />
          <path d="M312 132 h20 v-28 h20" fill="none" stroke={DC} strokeWidth="1.6" />
          <path
            d="M356 118 c 6 -14 12 14 18 0 c 6 -14 12 14 18 0"
            fill="none"
            stroke={AC}
            strokeWidth="1.6"
          />
          <Caption
            x={346}
            y={196}
            title="Инвертор"
            value={`${num(inverterKw, 2)} кВт`}
          />
          {selection.inverter && (
            <Caption
              x={346}
              y={214}
              title=""
              value={
                selection.inverter.quantity > 1
                  ? `${selection.inverter.quantity} ${piecesWord(selection.inverter.quantity)} параллельно`
                  : selection.inverter.name
              }
              muted
            />
          )}
        </motion.g>

        {/* ---------------------------------------------------- накопитель */}
        {hasBattery && (
          <>
            <motion.path
              d="M346 160 V232"
              fill="none"
              stroke={DC}
              strokeWidth="2"
              {...draw(4)}
            />
            <motion.g {...appear(4)}>
              <rect x="296" y="232" width="100" height="42" rx="3" fill="var(--color-paper-0)" stroke={INK} strokeWidth="1.4" />
              {[314, 336, 358].map((x) => (
                <g key={x}>
                  <line x1={x} y1="242" x2={x} y2="264" stroke={INK} strokeWidth="2" />
                  <line x1={x + 8} y1="246" x2={x + 8} y2="260" stroke={FAINTER} strokeWidth="2" />
                </g>
              ))}
              <text
                x="404"
                y="250"
                fontSize="12"
                fill={INK}
                fontFamily="var(--font-data)"
              >
                {num(batteryKwh, 1)} кВт·ч
              </text>
              <text
                x="404"
                y="266"
                fontSize="11"
                fill="var(--color-graphite-500)"
                fontFamily="var(--font-data)"
              >
                {selection.batteries?.quantity} × {selection.batteries?.capacity_ah} А·ч ·{' '}
                {selection.system_voltage} В
              </text>
            </motion.g>
          </>
        )}

        {/* -------------------------------------- линия переменного тока */}
        <motion.line
          x1="400"
          y1="120"
          x2="536"
          y2="120"
          stroke={AC}
          strokeWidth="2"
          {...draw(4)}
        />
        <motion.text
          x="468"
          y="110"
          textAnchor="middle"
          fontSize="11"
          fill={AC}
          fontFamily="var(--font-data)"
          {...appear(4)}
        >
          ~ 230 В
        </motion.text>

        {/* ---------------------------------------------------------- дом */}
        <motion.g {...appear(5)}>
          <path
            d="M536 148 V104 L586 74 L636 104 V148 Z"
            fill="var(--color-paper-0)"
            stroke={INK}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <rect x="572" y="118" width="28" height="30" fill="var(--color-paper-200)" />
          <Caption
            x={586}
            y={196}
            title="Дом"
            value={
              hasArray
                ? `${num(metrics.annual_generation_kwh)} кВт·ч/год`
                : `резерв ${num(metrics.backup_hours ?? 0, 1)} ч`
            }
          />
          {/* Расход, а не «покрытие»: отношение годовых сумм бывает больше ста
              процентов и спорит с энергетическим балансом на том же экране, где
              доля закрытого расхода считается по месяцам. */}
          <Caption
            x={586}
            y={214}
            title=""
            value={`расход ${num(annualConsumption)} кВт·ч`}
            muted
          />
        </motion.g>

        {/* нижняя линейка — заземление схемы, а не украшение */}
        <line x1="40" y1="286" x2="680" y2="286" stroke={RULE} strokeWidth="1" />
      </svg>
    </figure>
  );
}

/**
 * Стопка модулей. Больше восьми штук в ряд не помещается, поэтому дальше ряд не
 * растёт — точное количество стоит подписью под ним и повторять его на рисунке
 * нечем: цифра под графикой всегда точнее, чем попытка её нарисовать.
 */
function PanelStack({ count }: { count: number }) {
  const shown = Math.min(count, 8);
  const width = 15;
  const gap = 4;
  const totalWidth = shown * width + (shown - 1) * gap;
  const x0 = 96 - totalWidth / 2;

  return (
    <g>
      {Array.from({ length: shown }, (_, index) => {
        const x = x0 + index * (width + gap);
        return (
          <g key={index}>
            <rect x={x} y="94" width={width} height="52" fill="#1b252d" stroke={INK} strokeWidth="0.9" />
            <line x1={x} y1="107" x2={x + width} y2="107" stroke="rgba(255,255,255,0.18)" strokeWidth="0.7" />
            <line x1={x} y1="120" x2={x + width} y2="120" stroke="rgba(255,255,255,0.14)" strokeWidth="0.7" />
            <line x1={x} y1="133" x2={x + width} y2="133" stroke="rgba(255,255,255,0.14)" strokeWidth="0.7" />
            <rect x={x} y="94" width={width} height="6" fill="rgba(255,255,255,0.09)" />
          </g>
        );
      })}
      <line x1={x0 - 8} y1="152" x2={x0 + totalWidth + 8} y2="152" stroke={FAINTER} strokeWidth="1.2" />
    </g>
  );
}

function Caption({
  x,
  y,
  title,
  value,
  muted,
}: {
  x: number;
  y: number;
  title: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <g>
      {title && (
        <text
          x={x}
          y={y - 16}
          textAnchor="middle"
          fontSize="10"
          letterSpacing="1.6"
          fill="var(--color-graphite-500)"
          fontFamily="var(--font-data)"
        >
          {title.toUpperCase()}
        </text>
      )}
      <text
        x={x}
        y={y}
        textAnchor="middle"
        fontSize={muted ? 11 : 14}
        fill={muted ? 'var(--color-graphite-500)' : INK}
        fontFamily="var(--font-data)"
      >
        {value}
      </text>
    </g>
  );
}
