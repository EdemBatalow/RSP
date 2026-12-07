'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight } from 'lucide-react';

import { Live } from '@/components/calculator/parts';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Primitives';
import { cn } from '@/lib/cn';
import {
  STEP_EQUIPMENT,
  STEP_LOAD,
  STEP_PROJECT,
  STEP_RESULT,
  STEP_ROOF,
  STEP_SUN,
  STEP_SYSTEM,
  useCalculator,
} from '@/store/calculator';

/**
 * Линейка проекта — нижняя закреплённая полоса.
 *
 * Она заменяет и боковую панель со сводкой, и кнопки под формой: то, что уже
 * известно о станции, всегда на виду и меняется на глазах, а основное действие
 * всегда под рукой — и на большом экране, и на телефоне.
 *
 * Показываются только величины, которые уже посчитаны. Место под будущие числа
 * не резервируется: пустые прочерки создают ощущение недозаполненной анкеты.
 */

const NEXT_LABEL: Record<number, string> = {
  1: 'Дом',
  2: 'Солнце',
  3: 'Крыша',
  4: 'Система',
};

export function ProjectDock({
  onNext,
  onBack,
  onOffer,
  busy,
}: {
  onNext: () => void;
  onBack: () => void;
  /** Действие последнего шага: полоса на нём ведёт не дальше, а к предложению. */
  onOffer: () => void;
  busy: boolean;
}) {
  const reduced = useReducedMotion();
  const state = useCalculator();
  const profile = state.profile();
  const preview = state.preview();

  const canContinue =
    state.step === STEP_LOAD
      ? profile.annualKwh > 0
      : state.step === STEP_RESULT
        ? Boolean(state.result)
        : state.step === STEP_EQUIPMENT || state.step === STEP_PROJECT
          ? Boolean(state.activeConfiguration())
          : state.hasPlace();

  const figures: Array<{
    key: string;
    label: string;
    value: number;
    digits: number;
    unit: string;
    /** Значение предварительное — показываем это знаком, а не длинной подписью. */
    approx?: boolean;
  }> = [
      {
        key: 'load',
        label: 'Потребление',
        value: profile.dailyKwh,
        digits: 1,
        unit: 'кВт·ч/сут',
      },
    ];

  const hasArray = state.hasArray();

  if (state.tiltData && hasArray) {
    figures.push({
      key: 'sun',
      label: 'Солнце',
      value: state.tiltData.poa_annual_kwh_m2 / 365,
      digits: 2,
      unit: 'кВт·ч/м² в сутки',
    });
  }

  const configuration = state.activeConfiguration();

  if (!hasArray) {
    // Резервное питание: главная величина — сколько часов продержатся важные приборы.
    const hours = configuration
      ? configuration.metrics.backup_hours
      : state.result?.battery.backup_hours_actual;
    if (hours != null) {
      figures.push({ key: 'power', label: 'Резерв', value: hours, digits: 1, unit: 'ч' });
    }
    if (configuration) {
      figures.push({
        key: 'price',
        label: 'Комплект',
        value: configuration.metrics.total_price,
        digits: 0,
        unit: '₽ под ключ',
      });
    }
  } else if (configuration) {
    figures.push({
      key: 'power',
      label: 'Система',
      value: configuration.metrics.array_power_kw,
      digits: 2,
      unit: 'кВт',
    });
    figures.push({
      key: 'price',
      label: 'Комплект',
      value: configuration.metrics.total_price,
      digits: 0,
      unit: '₽ под ключ',
    });
  } else if (state.result) {
    figures.push({
      key: 'power',
      label: 'Станция',
      value: state.result.array.power_kw,
      digits: 2,
      unit: 'кВт',
    });
  } else if (preview.requiredKw !== null) {
    figures.push({
      key: 'power',
      label: 'Станция',
      value: preview.requiredKw,
      digits: 2,
      unit: 'кВт',
      approx: true,
    });
  }

  if (state.roofLayout && state.step >= STEP_ROOF) {
    figures.push({
      key: 'panels',
      label: 'На скате',
      value: state.roofLayout.panelCount,
      digits: 0,
      unit: 'модулей',
    });
  }

  // На узком экране полоса не должна превращаться в таблицу: остаётся одна
  // величина. До того, как известен солнечный ресурс, это потребление; дальше —
  // мощность станции: именно она и есть предмет всего сценария.
  const powerIndex = figures.findIndex((figure) => figure.key === 'power');
  const leadIndex = state.step >= STEP_SUN && powerIndex >= 0 ? powerIndex : 0;

  /*
   * Две подписи, а не одна усечённая: длинная на телефоне съедает всю полосу,
   * и от живой величины слева остаётся «СИС 4,». Короткая форма называет то же
   * действие, просто без разгона.
   */
  const [primaryShort, primaryLabel] =
    state.step === STEP_SYSTEM
      ? ['Рассчитать', 'Рассчитать систему']
      : state.step === STEP_RESULT
        ? ['Оборудование', 'Подобрать оборудование']
        : state.step === STEP_EQUIPMENT
          ? ['Проект', 'Смотреть готовый проект']
          : state.step === STEP_PROJECT
            ? ['Предложение', 'Получить коммерческое предложение']
            : // На шагах перехода короткая форма — просто «Далее»: название
            // следующего шага и так стоит в полосе прогресса, а одно
            // существительное на кнопке действием не читается.
            [
              'Далее',
              `Далее · ${!hasArray && state.step === 2 ? 'Система' : (NEXT_LABEL[state.step] ?? '')}`,
            ];

  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[var(--rule-strong)] bg-paper-0/96 backdrop-blur-[6px]">
      <div className="shell-wide flex items-center gap-4 py-3 md:gap-8 md:py-3.5">
        <button
          type="button"
          onClick={onBack}
          disabled={state.step === STEP_LOAD}
          aria-label="Вернуться на шаг назад"
          className={cn(
            'flex h-11 shrink-0 items-center gap-2 rounded-[var(--radius-md)] px-2 text-[0.875rem] transition-colors md:px-3',
            state.step === STEP_LOAD
              ? 'pointer-events-none text-graphite-300'
              : 'text-graphite-600 hover:bg-paper-200 hover:text-graphite-900',
          )}
        >
          <ArrowLeft size={16} />
          <span className="hidden sm:inline">Назад</span>
        </button>

        <dl className="flex min-w-0 flex-1 items-baseline gap-8 overflow-hidden">
          <AnimatePresence initial={false}>
            {figures.map((figure, index) => (
              <motion.div
                key={figure.key}
                layout={!reduced}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduced ? { duration: 0 } : { duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                className={cn(
                  'min-w-0',
                  index === leadIndex ? 'block' : 'hidden lg:block',
                )}
              >
                <dt className="type-index text-graphite-500">{figure.label}</dt>
                <dd className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap">
                  {figure.approx && (
                    <span className="numeric text-[1.125rem] leading-none text-graphite-400">≈</span>
                  )}
                  <Live
                    value={figure.value}
                    digits={figure.digits}
                    className="numeric text-[1.125rem] leading-none font-medium text-graphite-900"
                  />
                  <span className="type-small text-graphite-500">{figure.unit}</span>
                </dd>
              </motion.div>
            ))}
          </AnimatePresence>
        </dl>

        <Button
          size="lg"
          onClick={state.step === STEP_PROJECT ? onOffer : onNext}
          disabled={busy || !canContinue}
          className="shrink-0"
        >
            {busy ? (
              <>
                <Spinner />
                <span className="hidden sm:inline">Считаем…</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">{primaryShort}</span>
                <span className="hidden sm:inline">{primaryLabel}</span>
                <ArrowRight size={16} className="hidden shrink-0 sm:block" />
              </>
            )}
        </Button>
      </div>
    </div>
  );
}

/** Отступ под закреплённую полосу, чтобы она не накрывала последний блок. */
export function DockSpacer() {
  return <div className="h-24 md:h-28" aria-hidden />;
}
