'use client';

import { cn } from '@/lib/cn';

/**
 * Снимок товара или его схематическая замена.
 *
 * Настоящих фотографий оборудования в проекте пока нет: поле `image_url` есть
 * во всех трёх справочниках и приходит в подборе, но заполнять его нечем.
 * Поэтому здесь честная заглушка — не подделка под фотографию, а чертёж:
 * силуэт модуля, инвертора или батареи в той же графике, что и остальной
 * интерфейс. Появится ссылка на снимок — компонент отрисует его на том же
 * месте и в тех же пропорциях, вёрстку менять не придётся.
 */

export type ProductKind = 'panels' | 'inverter' | 'batteries';

export function ProductImage({
  kind,
  src,
  alt,
  className,
}: {
  kind: ProductKind;
  src?: string | null;
  alt: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden border border-[var(--rule)] bg-paper-50',
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="h-full w-full object-contain" loading="lazy" />
      ) : (
        <>
          <Schematic kind={kind} />
          <span className="type-index absolute right-2 bottom-2 text-graphite-300">схема</span>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ чертежи */

function Schematic({ kind }: { kind: ProductKind }) {
  return (
    <svg viewBox="0 0 160 120" className="h-full w-full" role="img" aria-hidden>
      <rect width="160" height="120" fill="var(--color-paper-50)" />
      {kind === 'panels' && <PanelDrawing />}
      {kind === 'inverter' && <InverterDrawing />}
      {kind === 'batteries' && <BatteryDrawing />}
    </svg>
  );
}

const INK = 'var(--color-graphite-600)';
const FAINT = 'var(--color-graphite-300)';

/** Модуль в перспективе — те же пропорции 1134 × 2278, что и на крыше. */
function PanelDrawing() {
  const cols = 6;
  const rows = 10;
  const x0 = 44;
  const y0 = 12;
  const width = 72;
  const height = 96;

  return (
    <g>
      <rect x={x0} y={y0} width={width} height={height} fill="#1b252d" stroke={INK} strokeWidth="1.2" />
      {Array.from({ length: cols - 1 }, (_, index) => (
        <line
          key={`c${index}`}
          x1={x0 + ((index + 1) * width) / cols}
          y1={y0}
          x2={x0 + ((index + 1) * width) / cols}
          y2={y0 + height}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="0.7"
        />
      ))}
      {Array.from({ length: rows - 1 }, (_, index) => (
        <line
          key={`r${index}`}
          x1={x0}
          y1={y0 + ((index + 1) * height) / rows}
          x2={x0 + width}
          y2={y0 + ((index + 1) * height) / rows}
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="0.7"
        />
      ))}
      {/* блик по верхней кромке — стекло, а не заливка */}
      <rect x={x0} y={y0} width={width} height="12" fill="rgba(255,255,255,0.08)" />
      <line x1={x0 - 14} y1={y0 + height + 6} x2={x0 + width + 14} y2={y0 + height + 6} stroke={FAINT} strokeWidth="1" />
    </g>
  );
}

/** Настенный гибридный инвертор: корпус, дисплей, рёбра охлаждения, клеммы. */
function InverterDrawing() {
  return (
    <g>
      <rect x="46" y="16" width="68" height="88" rx="3" fill="var(--color-paper-0)" stroke={INK} strokeWidth="1.2" />
      <rect x="56" y="26" width="48" height="20" rx="2" fill="#1b252d" />
      {[0, 1, 2].map((index) => (
        <line
          key={index}
          x1={62}
          y1={32 + index * 5}
          x2={62 + [26, 18, 22][index]}
          y2={32 + index * 5}
          stroke="var(--color-cyan-400)"
          strokeWidth="1.4"
        />
      ))}
      {Array.from({ length: 7 }, (_, index) => (
        <line
          key={`v${index}`}
          x1="56"
          y1={56 + index * 5}
          x2="104"
          y2={56 + index * 5}
          stroke={FAINT}
          strokeWidth="1"
        />
      ))}
      {[64, 80, 96].map((x) => (
        <circle key={x} cx={x} cy="98" r="2.4" fill={INK} />
      ))}
    </g>
  );
}

/** Батарея: корпус с клеммами и наклейкой. */
function BatteryDrawing() {
  return (
    <g>
      <rect x="34" y="34" width="92" height="60" rx="2" fill="var(--color-paper-0)" stroke={INK} strokeWidth="1.2" />
      <rect x="44" y="28" width="14" height="6" rx="1" fill={INK} />
      <rect x="102" y="28" width="14" height="6" rx="1" fill={INK} />
      <rect x="44" y="48" width="46" height="18" rx="1" fill="var(--color-paper-200)" />
      <line x1="48" y1="55" x2="82" y2="55" stroke={FAINT} strokeWidth="1.4" />
      <line x1="48" y1="61" x2="70" y2="61" stroke={FAINT} strokeWidth="1.4" />
      <text x="104" y="60" fontSize="11" fill={INK} fontFamily="var(--font-data)">
        +
      </text>
      <text x="104" y="78" fontSize="11" fill={FAINT} fontFamily="var(--font-data)">
        −
      </text>
      <line x1="34" y1="80" x2="126" y2="80" stroke={FAINT} strokeWidth="1" />
    </g>
  );
}
