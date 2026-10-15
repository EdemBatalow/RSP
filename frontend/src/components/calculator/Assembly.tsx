'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';

import { StepIndex } from '@/components/calculator/parts';
import { cn } from '@/lib/cn';
import { MONTHS_FULL, azimuthLabel, num, panelsWord } from '@/lib/format';
import { useCalculator } from '@/store/calculator';

/**
 * Сборка станции.
 *
 * Это не экран загрузки: этапы идут по той же цепочке, по которой считается
 * станция, и каждый показывает уже известную величину. Ждать ради эффекта
 * незачем — сборка занимает секунду с небольшим и заканчивается ровно тогда,
 * когда пришёл ответ сервера, а не по таймеру.
 *
 * При отключённом движении этапы не проигрываются вовсе: результат открывается
 * сразу, как только он готов.
 */

/** Пять этапов по этому шагу дают около полутора секунд — процесс виден, ожидания нет. */
const STAGE_MS = 240;

export function Assembly({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const reduced = useReducedMotion();
  const state = useCalculator();
  const profile = state.profile();
  const preview = state.preview();
  const tilt = state.tiltData;

  const stages: Array<{ key: string; label: string; value: string }> = [
    {
      key: 'load',
      label: 'Потребление',
      value: `${num(profile.dailyKwh, 1)} кВт·ч в сутки`,
    },
    {
      key: 'sun',
      label: 'Солнечный ресурс',
      value: tilt ? `${num(tilt.poa_annual_kwh_m2)} кВт·ч/м² в год` : 'приход на плоскость ската',
    },
    {
      key: 'roof',
      label: 'Крыша',
      value: tilt
        ? `${num(tilt.used_tilt, 0)}°, ${azimuthLabel(tilt.azimuth)}${
            state.roofLayout ? ` · ${state.roofLayout.panelCount} мест занято` : ''
          }`
        : 'ориентация ската',
    },
    {
      key: 'power',
      label: 'Подбор мощности',
      value:
        preview.requiredKw !== null
          ? `${num(preview.requiredKw, 2)} кВт${
              preview.panelCount ? ` · ${preview.panelCount} ${panelsWord(preview.panelCount)}` : ''
            }`
          : 'мощность массива',
    },
    {
      key: 'system',
      label: 'Формирование системы',
      value:
        preview.designMonth !== null
          ? `по ${MONTHS_FULL[preview.designMonth - 1]}ю — худшему месяцу`
          : 'накопитель, инвертор, смета',
    },
  ];

  const [done, setDone] = useState(0);

  // Графики результата загружаются отдельным модулем — прогреваем его сейчас,
  // пока идёт сборка, чтобы результат открылся сразу отрисованным.
  useEffect(() => {
    void import('@/components/charts/EnergyYear');
  }, []);

  useEffect(() => {
    if (reduced) {
      setDone(stages.length);
      return;
    }
    if (done >= stages.length) return;
    // Последний этап держится до ответа сервера: он и есть «формирование».
    if (done === stages.length - 1 && !ready) return;
    const timer = setTimeout(() => setDone((value) => value + 1), STAGE_MS);
    return () => clearTimeout(timer);
  }, [done, ready, reduced, stages.length]);

  useEffect(() => {
    if (!ready) return;
    if (reduced) {
      onDone();
      return;
    }
    if (done < stages.length) return;
    const timer = setTimeout(onDone, 260);
    return () => clearTimeout(timer);
  }, [ready, done, stages.length, reduced, onDone]);

  return (
    <div className="grid-12 min-h-[52vh] items-start gap-y-10">
      <div className="col-span-12 lg:col-span-5 xl:col-span-4">
        <StepIndex>06 · Результат</StepIndex>
        <h2 className="type-chapter md:mt-3 text-graphite-900">Собираем станцию</h2>
        <p className="type-body mt-4 max-w-[44ch] text-graphite-600">
          Расчёт идёт на сервере по инсоляции вашей широты: часовое разложение прихода, перенос
          на плоскость ската, выработка по месяцам.
        </p>
      </div>

      <ol className="col-span-12 lg:col-span-7 lg:col-start-6 xl:col-span-8 xl:col-start-5">
        {stages.map((stage, index) => {
          const passed = index < done;
          const current = index === done;

          return (
            <li
              key={stage.key}
              className="relative flex items-baseline justify-between gap-6 border-b border-[var(--rule)] py-4 last:border-0"
            >
              {/* линия прочерчивается под завершённым этапом */}
              <motion.span
                className="absolute right-0 bottom-[-1px] left-0 h-px origin-left bg-green-600"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: passed ? 1 : 0 }}
                transition={reduced ? { duration: 0 } : { duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                aria-hidden
              />
              <span
                className={cn(
                  'type-body transition-colors duration-300',
                  passed ? 'text-graphite-900' : current ? 'text-graphite-700' : 'text-graphite-400',
                )}
              >
                {stage.label}
              </span>
              <motion.span
                className="numeric text-right text-[0.875rem] text-graphite-600"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: passed ? 1 : 0, y: passed ? 0 : 4 }}
                transition={reduced ? { duration: 0 } : { duration: 0.3 }}
              >
                {stage.value}
              </motion.span>
            </li>
          );
        })}
      </ol>

      <p className="sr-only" role="status">
        {ready ? 'Расчёт готов' : 'Идёт расчёт станции'}
      </p>
    </div>
  );
}
