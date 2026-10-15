'use client';

import { useEffect } from 'react';

import { Ask, Live, ToolHead } from '@/components/calculator/parts';
import { Toggle } from '@/components/ui/Field';
import { Note, Spinner, Tag } from '@/components/ui/Primitives';
import { SYSTEM_PERFORMANCE_RATIO, lossLevel } from '@/lib/calculations';
import { cn } from '@/lib/cn';
import { azimuthLabel, num, percent } from '@/lib/format';
import { useCalculator } from '@/store/calculator';

/**
 * Шаг 03 — солнце.
 *
 * Здесь объясняется, откуда вообще берётся выработка: приход на горизонталь →
 * приход на плоскость ската → энергия с киловатта мощности. Каждое звено —
 * настоящая величина из расчёта переноса радиации, а не иллюстрация.
 *
 * Управление на шаге ровно одно — куда и под каким углом смотрит скат. Это и
 * есть то, что переводит «солнце над участком» в «солнце на панелях».
 */

const AZIMUTH_PRESETS = [
  { value: -90, label: 'Восток' },
  { value: -45, label: 'Юго-восток' },
  { value: 0, label: 'Юг' },
  { value: 45, label: 'Юго-запад' },
  { value: 90, label: 'Запад' },
];

export function StepSun() {
  const state = useCalculator();
  const profile = state.profile();
  const preview = state.preview();
  const tilt = state.tiltData;

  const { azimuth, useOptimalTilt, loadTilt } = state;
  const manualTilt = state.tilt;

  // Перенос радиации считает сервер, поэтому правка угла — сетевой запрос.
  // Задержка гасит поток запросов, пока ползунок ещё движется.
  useEffect(() => {
    const timer = setTimeout(() => void loadTilt(), 340);
    return () => clearTimeout(timer);
  }, [azimuth, useOptimalTilt, manualTilt, loadTilt]);

  const performanceRatio = SYSTEM_PERFORMANCE_RATIO[state.systemType];
  const perKilowatt = tilt ? tilt.poa_annual_kwh_m2 * performanceRatio : null;
  const gain = tilt ? (tilt.poa_annual_kwh_m2 / tilt.annual_ghi - 1) * 100 : null;
  const loss = tilt ? lossLevel(tilt.loss_percent) : null;
  const effectiveTilt = tilt ? tilt.used_tilt : manualTilt;

  return (
    <div className="grid-12 gap-y-10">
      {/* --------------------------------------------------------------- вопрос */}
      <div className="col-span-12 lg:col-span-5 xl:col-span-4">
        <Ask index="03 · Солнце" question="Как скат ловит это солнце?">
          Приход на горизонтальную площадку — это ещё не выработка. Наклон приближает панели к
          лучу и добавляет энергии, отклонение от юга — отнимает.
        </Ask>

        {tilt && perKilowatt !== null && gain !== null && (
          <ol className="mt-9 flex flex-col">
            <Link
              label="Приход на горизонталь"
              value={num(tilt.annual_ghi)}
              unit="кВт·ч/м² в год"
              note={`широта ${num(tilt.latitude, 2)}°`}
            />
            <Link
              label="Приход на плоскость ската"
              value={num(tilt.poa_annual_kwh_m2)}
              unit="кВт·ч/м² в год"
              note={`уклон ${num(effectiveTilt, 0)}°, ${azimuthLabel(tilt.azimuth)} · ${
                gain >= 0 ? '+' : ''
              }${num(gain, 1)} % к горизонтали`}
              tone="cyan"
            />
            <Link
              label="Выработка с киловатта мощности"
              value={num(perKilowatt)}
              unit="кВт·ч в год"
              note={`за вычетом потерь системы, PR ${num(performanceRatio, 2)}`}
              tone="green"
              last
            />
          </ol>
        )}

        {tilt && preview.requiredKw !== null && (
          <p className="type-body mt-7 max-w-[46ch] border-t border-[var(--rule)] pt-5 text-graphite-700">
            Чтобы закрыть {num(profile.annualKwh)} кВт·ч в год, такому скату нужно около{' '}
            <Live
              value={preview.requiredKw}
              digits={2}
              className="numeric font-medium text-graphite-900"
            />{' '}
            кВт панелей.
          </p>
        )}
      </div>

      {/* ----------------------------------------------------------- инструмент */}
      <div className="col-span-12 lg:col-span-7 lg:col-start-6 xl:col-span-8 xl:col-start-5">
        <div className="border border-[var(--rule)] bg-paper-0">
          <ToolHead label="Ориентация ската">
            {state.tiltLoading ? (
              <Spinner className="text-graphite-400" />
            ) : (
              tilt && (
                <Tag
                  tone={
                    loss?.level === 'ok' ? 'green' : loss?.level === 'warn' ? 'amber' : 'critical'
                  }
                >
                  потери {percent(tilt.loss_percent, 1)}
                </Tag>
              )
            )}
          </ToolHead>

          <div className="grid gap-8 px-5 py-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-10">
            <div className="flex flex-col gap-7">
              {/* --------------------------------------------- азимут */}
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <span className="type-index text-graphite-500">Куда смотрит скат</span>
                  <span className="numeric text-[0.875rem] text-graphite-900">
                    {azimuth > 0 ? '+' : ''}
                    {azimuth}° · {azimuthLabel(azimuth)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {AZIMUTH_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => state.setAzimuth(preset.value)}
                      className={cn(
                        'rounded-[var(--radius-sm)] border px-3.5 py-2 text-[0.875rem] transition-colors duration-200',
                        azimuth === preset.value
                          ? 'border-green-600 bg-green-50 text-green-800'
                          : 'border-[var(--rule)] bg-paper-0 text-graphite-600 hover:border-[var(--rule-strong)] hover:text-graphite-900',
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={azimuth}
                  onChange={(event) => state.setAzimuth(Number(event.target.value))}
                  aria-label="Азимут ската"
                  className="mt-5 w-full accent-[var(--color-green-600)]"
                />
                <div className="type-index mt-1.5 flex justify-between text-graphite-400">
                  <span>север</span>
                  <span>восток</span>
                  <span>юг</span>
                  <span>запад</span>
                  <span>север</span>
                </div>
              </div>

              {/* ----------------------------------------------- уклон */}
              <div className="border-t border-[var(--rule)] pt-6">
                <Toggle
                  checked={useOptimalTilt}
                  onChange={state.setUseOptimalTilt}
                  label="Подобрать оптимальный уклон"
                />
                {!useOptimalTilt ? (
                  <div className="mt-5">
                    <div className="flex items-baseline justify-between">
                      <span className="type-index text-graphite-500">Уклон кровли</span>
                      <span className="numeric text-[0.875rem] text-graphite-900">
                        {manualTilt}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={70}
                      step={1}
                      value={manualTilt}
                      onChange={(event) => state.setTilt(Number(event.target.value))}
                      aria-label="Уклон кровли"
                      className="mt-3 w-full accent-[var(--color-green-600)]"
                    />
                    <div className="type-index mt-1.5 flex justify-between text-graphite-400">
                      <span>плоская 0°</span>
                      <span>крутая 70°</span>
                    </div>
                  </div>
                ) : (
                  tilt && (
                    <p className="type-small mt-3 text-graphite-500">
                      Для этой широты — {num(tilt.optimal_year, 1)}°. Если кровля положе,
                      панели ставят на подставки; если знаете свой уклон, снимите переключатель.
                    </p>
                  )
                )}
              </div>
            </div>

            <SunGeometry
              latitude={tilt?.latitude ?? state.latitude ?? 45}
              tilt={effectiveTilt}
              azimuth={azimuth}
            />
          </div>

          {tilt && loss && (
            <div className="border-t border-[var(--rule)] px-5 py-5">
              <p className="type-body text-graphite-700">{loss.text}</p>
              <p className="type-small mt-2 text-graphite-500">
                Эталон — {num(tilt.poa_optimal_kwh_m2)} кВт·ч/м² при уклоне{' '}
                {num(tilt.optimal_year, 0)}° точно на юг; ваш скат даёт{' '}
                {num(tilt.poa_annual_kwh_m2)} кВт·ч/м².
              </p>
            </div>
          )}
        </div>

        {state.error && (
          <Note level="danger" className="mt-5">
            {state.error}
          </Note>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- звено цепи */

function Link({
  label,
  value,
  unit,
  note,
  tone = 'ink',
  last,
}: {
  label: string;
  value: string;
  unit: string;
  note: string;
  tone?: 'ink' | 'cyan' | 'green';
  last?: boolean;
}) {
  const tones = {
    ink: 'text-graphite-900',
    cyan: 'text-cyan-700',
    green: 'text-green-700',
  } as const;

  return (
    <li className="relative pb-6 pl-6 last:pb-0">
      {/* вертикаль связывает звенья: цепочка читается как одно рассуждение */}
      {!last && (
        <span className="absolute top-2 bottom-0 left-[3px] w-px bg-[var(--rule-strong)]" aria-hidden />
      )}
      <span
        className={cn(
          'absolute top-1.5 left-0 h-[7px] w-[7px] rounded-full',
          tone === 'green' ? 'bg-green-600' : tone === 'cyan' ? 'bg-cyan-600' : 'bg-graphite-400',
        )}
        aria-hidden
      />
      <div className="type-index text-graphite-500">{label}</div>
      <div className={cn('mt-1.5 flex items-baseline gap-2', tones[tone])}>
        <span className="numeric text-[1.5rem] leading-none font-medium">{value}</span>
        <span className="type-small text-graphite-500">{unit}</span>
      </div>
      <div className="type-small mt-1 text-graphite-500">{note}</div>
    </li>
  );
}

/* ------------------------------------------------------------- геометрия дня */

/**
 * Полуденное солнце над этим скатом — летом и зимой.
 *
 * Высота солнца в полдень равна 90° − φ ± 23,44°: это то самое, из-за чего
 * зимой энергии в разы меньше и почему угол панелей вообще имеет значение.
 * Рисунок не декоративный — он объясняет обе величины, которыми управляет шаг.
 */
function SunGeometry({
  latitude,
  tilt,
  azimuth,
}: {
  latitude: number;
  tilt: number;
  azimuth: number;
}) {
  const phi = Math.abs(latitude);
  const summer = Math.max(4, 90 - phi + 23.44);
  const winter = Math.max(2, 90 - phi - 23.44);

  const cx = 34;
  const cy = 128;
  const radius = 104;
  const ray = (elevation: number) => {
    const radians = (elevation * Math.PI) / 180;
    return { x: cx + Math.cos(radians) * radius, y: cy - Math.sin(radians) * radius };
  };
  const sun = ray(summer);
  const low = ray(winter);

  // Скат выходит из той же точки, куда приходят лучи: угол между лучом и
  // плоскостью панелей — это и есть угол падения, и он виден прямо на рисунке.
  const roofLength = 58;
  const roofRadians = (tilt * Math.PI) / 180;
  const roofTop = {
    x: cx + Math.cos(roofRadians) * roofLength,
    y: cy - Math.sin(roofRadians) * roofLength,
  };

  return (
    <figure className="mx-auto w-full max-w-[300px] md:mx-0 md:w-[252px]">
      <svg viewBox="0 0 252 152" className="w-full" role="img" aria-label={`Полуденное солнце на широте ${num(phi, 1)}°: летом ${num(summer, 0)}°, зимой ${num(winter, 0)}° над горизонтом; уклон ската ${num(tilt, 0)}°`}>
        {/* земля */}
        <line x1="8" y1={cy} x2="244" y2={cy} stroke="var(--rule-strong)" strokeWidth="1" />

        {/* дуги высот */}
        <path
          d={`M ${cx + 40} ${cy} A 40 40 0 0 0 ${cx + Math.cos((summer * Math.PI) / 180) * 40} ${cy - Math.sin((summer * Math.PI) / 180) * 40}`}
          fill="none"
          stroke="var(--rule)"
          strokeWidth="1"
        />

        {/* лучи */}
        <line
          x1={cx}
          y1={cy}
          x2={sun.x}
          y2={sun.y}
          stroke="var(--color-amber-500)"
          strokeWidth="1.6"
        />
        <line
          x1={cx}
          y1={cy}
          x2={low.x}
          y2={low.y}
          stroke="var(--color-cyan-500)"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
        <circle cx={sun.x} cy={sun.y} r="7" fill="var(--color-amber-500)" />
        <circle cx={low.x} cy={low.y} r="5" fill="var(--color-cyan-500)" />

        {/* Скат рисуется плоскостью, а не линией: иначе при уклоне около 30° он
            неотличим от зимнего луча, идущего почти под тем же углом. */}
        <polygon
          points={[
            [cx, cy],
            [roofTop.x, roofTop.y],
            [roofTop.x + Math.sin(roofRadians) * 6, roofTop.y + Math.cos(roofRadians) * 6],
            [cx + Math.sin(roofRadians) * 6, cy + Math.cos(roofRadians) * 6],
          ]
            .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
            .join(' ')}
          fill="var(--color-graphite-800)"
        />

        <text x={sun.x + 11} y={sun.y + 4} fontSize="10" fill="var(--color-graphite-600)" fontFamily="var(--font-data)">
          {num(summer, 0)}° июнь
        </text>
        <text x={low.x + 11} y={low.y + 4} fontSize="10" fill="var(--color-graphite-600)" fontFamily="var(--font-data)">
          {num(winter, 0)}° декабрь
        </text>
      </svg>
      <figcaption className="type-small mt-2 text-graphite-500">
        Полуденное солнце на широте {num(phi, 1)}° и ваш скат под {num(tilt, 0)}°,{' '}
        {azimuthLabel(azimuth)}.
      </figcaption>
    </figure>
  );
}
