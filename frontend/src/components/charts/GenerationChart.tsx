'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { MONTHS_SHORT, num } from '@/lib/format';

interface Props {
  generation: number[];
  consumption?: number[];
  height?: number;
  /** Подсветить определяющий месяц — тот, по которому считался массив. */
  highlightMonth?: number | null;
}

interface Row {
  month: string;
  generation: number;
  consumption?: number;
  index: number;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey: string; value: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;

  const generation = payload.find((item) => item.dataKey === 'generation')?.value;
  const consumption = payload.find((item) => item.dataKey === 'consumption')?.value;

  return (
    <div className="rounded-[var(--radius-sm)] border border-[var(--rule-strong)] bg-paper-0 px-3.5 py-2.5 shadow-[var(--lift-sm)]">
      <div className="text-[0.75rem] text-graphite-500">{label}</div>
      {generation !== undefined && (
        <div className="numeric mt-1.5 text-[0.9375rem] font-semibold text-cyan-800">
          {num(generation)} <span className="text-[0.75rem] text-graphite-500">кВт·ч выработка</span>
        </div>
      )}
      {consumption !== undefined && (
        <div className="numeric mt-1 text-[0.9375rem] text-graphite-700">
          {num(consumption)} <span className="text-[0.75rem] text-graphite-500">кВт·ч потребление</span>
        </div>
      )}
    </div>
  );
}

export function GenerationChart({
  generation,
  consumption,
  height = 280,
  highlightMonth = null,
}: Props) {
  const data: Row[] = generation.map((value, index) => ({
    month: MONTHS_SHORT[index],
    generation: Math.round(value),
    consumption: consumption ? Math.round(consumption[index]) : undefined,
    index,
  }));

  const Chart = consumption ? ComposedChart : BarChart;

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <Chart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="barSolar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7fbec9" stopOpacity={1} />
              <stop offset="100%" stopColor="#3d818f" stopOpacity={1} />
            </linearGradient>
            <linearGradient id="barMuted" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f4b942" stopOpacity={1} />
              <stop offset="100%" stopColor="#d99a21" stopOpacity={1} />
            </linearGradient>
          </defs>

          <CartesianGrid
            stroke="rgba(23,32,28,0.08)"
            strokeDasharray="0"
            vertical={false}
          />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={{ fill: '#808c85', fontSize: 11 }}
            dy={6}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: '#808c85', fontSize: 11 }}
            width={54}
          />
          <Tooltip
            content={<ChartTooltip />}
            cursor={{ fill: 'rgba(23,32,28,0.045)' }}
          />

          <Bar dataKey="generation" radius={[1, 1, 0, 0]} maxBarSize={44}>
            {data.map((row) => (
              <Cell
                key={row.index}
                fill={
                  highlightMonth && row.index + 1 === highlightMonth
                    ? 'url(#barMuted)'
                    : 'url(#barSolar)'
                }
              />
            ))}
          </Bar>

          {consumption && (
            <Line
              type="monotone"
              dataKey="consumption"
              stroke="#5c6a63"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              activeDot={{ r: 3, fill: '#17201c' }}
            />
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  );
}
