'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { MONTHS_FULL, MONTHS_SHORT, num } from '@/lib/format';

/**
 * Энергия за год: выработка, потребление и баланс между ними.
 *
 * Две диаграммы, читаемые как одна: сверху столбцы выработки и линия расхода,
 * снизу — разница, разложенная относительно нуля. Излишек и нехватку видно
 * сразу, и не нужно вычитать одно из другого глазами.
 *
 * Обе используют одинаковые поля и одну ширину оси, поэтому колонки месяцев
 * стоят точно друг под другом.
 */

const MARGIN = { top: 6, right: 4, bottom: 0, left: 0 };
const AXIS_WIDTH = 52;

interface Row {
  month: string;
  index: number;
  generation: number;
  consumption: number;
  balance: number;
}

export function EnergyYear({
  generation,
  consumption,
  worstMonth = null,
  height = 268,
}: {
  generation: number[];
  consumption: number[];
  /** Месяц, где выработка хуже всего закрывает расход. */
  worstMonth?: number | null;
  height?: number;
}) {
  const data: Row[] = generation.map((value, index) => ({
    month: MONTHS_SHORT[index],
    index,
    generation: Math.round(value),
    consumption: Math.round(consumption[index] ?? 0),
    balance: Math.round(value - (consumption[index] ?? 0)),
  }));

  return (
    <div>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={MARGIN}>
            <defs>
              <linearGradient id="ey-gen" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7fbec9" />
                <stop offset="100%" stopColor="#3d818f" />
              </linearGradient>
              <linearGradient id="ey-worst" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f4b942" />
                <stop offset="100%" stopColor="#d99a21" />
              </linearGradient>
            </defs>

            <CartesianGrid stroke="rgba(23,32,28,0.08)" vertical={false} />
            <XAxis dataKey="month" tick={false} axisLine={false} tickLine={false} height={6} />
            <YAxis
              tickLine={false}
              axisLine={false}
              tick={{ fill: '#5c6a63', fontSize: 11 }}
              width={AXIS_WIDTH}
            />
            <Tooltip content={<YearTooltip />} cursor={{ fill: 'rgba(23,32,28,0.045)' }} />

            <Bar dataKey="generation" radius={[1, 1, 0, 0]} maxBarSize={46} isAnimationActive={false}>
              {data.map((row) => (
                <Cell
                  key={row.index}
                  fill={worstMonth === row.index + 1 ? 'url(#ey-worst)' : 'url(#ey-gen)'}
                />
              ))}
            </Bar>
            <Line
              type="monotone"
              dataKey="consumption"
              stroke="#3b4741"
              strokeWidth={1.6}
              strokeDasharray="4 4"
              dot={false}
              activeDot={{ r: 3, fill: '#17201c' }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* небольшой разрыв: баланс — отдельный регистр, а не продолжение столбцов */}
      <div className="mt-2 h-[88px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={MARGIN} barCategoryGap="18%">
            <XAxis
              dataKey="month"
              tickLine={false}
              axisLine={false}
              tick={{ fill: '#5c6a63', fontSize: 11 }}
              dy={4}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tick={false}
              width={AXIS_WIDTH}
              // Ноль обязан попадать в шкалу: иначе полоса излишка «висит»
              // над невидимой нулевой линией и читается как обычный график.
              domain={[
                (min: number) => Math.min(0, min * 1.15),
                (max: number) => Math.max(0, max * 1.15),
              ]}
            />
            <ReferenceLine y={0} stroke="var(--rule-strong)" />
            <Tooltip content={<BalanceTooltip />} cursor={{ fill: 'rgba(23,32,28,0.045)' }} />
            <Bar dataKey="balance" maxBarSize={46} isAnimationActive={false}>
              {data.map((row) => (
                <Cell key={row.index} fill={row.balance >= 0 ? '#4f8f63' : '#b4453c'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--rule)] pt-3">
        <Legend swatch="bg-cyan-600" label="Выработка" />
        <Legend swatch="border-t border-dashed border-graphite-600 bg-transparent" label="Потребление" />
        <Legend swatch="bg-green-600" label="Излишек" />
        <Legend swatch="bg-critical" label="Нехватка" />
      </div>
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="type-small flex items-center gap-2 text-graphite-600">
      <span className={`h-2.5 w-4 rounded-[1px] ${swatch}`} aria-hidden />
      {label}
    </span>
  );
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload: Row }>;
}

function YearTooltip({ active, payload }: TooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  return (
    <Card month={row.index}>
      <Line2 value={`${num(row.generation)} кВт·ч`} label="выработка" tone="text-cyan-800" />
      <Line2 value={`${num(row.consumption)} кВт·ч`} label="потребление" />
    </Card>
  );
}

function BalanceTooltip({ active, payload }: TooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  return (
    <Card month={row.index}>
      <Line2
        value={`${row.balance >= 0 ? '+' : '−'}${num(Math.abs(row.balance))} кВт·ч`}
        label={row.balance >= 0 ? 'излишек' : 'нехватка'}
        tone={row.balance >= 0 ? 'text-green-700' : 'text-critical'}
      />
    </Card>
  );
}

function Card({ month, children }: { month: number; children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-sm)] border border-[var(--rule-strong)] bg-paper-0 px-3.5 py-2.5 shadow-[var(--lift-sm)]">
      <div className="type-index text-graphite-500">{MONTHS_FULL[month]}</div>
      {children}
    </div>
  );
}

function Line2({
  value,
  label,
  tone = 'text-graphite-800',
}: {
  value: string;
  label: string;
  tone?: string;
}) {
  return (
    <div className={`numeric mt-1.5 text-[0.9375rem] ${tone}`}>
      {value} <span className="type-small text-graphite-500">{label}</span>
    </div>
  );
}
