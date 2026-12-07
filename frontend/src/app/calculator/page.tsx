'use client';

import { RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Assembly } from '@/components/calculator/Assembly';
import { DockSpacer, ProjectDock } from '@/components/calculator/ProjectDock';
import { StepEquipment } from '@/components/calculator/StepEquipment';
import { StepLoad } from '@/components/calculator/StepLoad';
import { StepProject } from '@/components/calculator/StepProject';
import { StepPlace } from '@/components/calculator/StepPlace';
import { StepRail } from '@/components/calculator/StepRail';
import { StepResult } from '@/components/calculator/StepResult';
import { StepRoof } from '@/components/calculator/StepRoof';
import { StepSun } from '@/components/calculator/StepSun';
import { StepSystem } from '@/components/calculator/StepSystem';
import { StepShell } from '@/components/calculator/parts';
import { Button } from '@/components/ui/Button';
import { Note, Spinner } from '@/components/ui/Primitives';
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
 * Сценарий расчёта.
 *
 * Страница ничего не считает — она ведёт: держит порядок шагов, запускает
 * расчёт и решает, что показать. Вся арифметика живёт в расчётном слое,
 * состояние — в хранилище, содержимое — в компонентах шагов.
 *
 * Композиция одна на весь сценарий: оглавление сверху, рабочая область,
 * закреплённая линейка проекта снизу. Ни боковой панели, ни россыпи карточек.
 */

/** Шаги, где инструмент шире колонки текста. */
const WIDE_STEPS = new Set([STEP_ROOF, STEP_RESULT, STEP_EQUIPMENT, STEP_PROJECT]);

export default function CalculatorPage() {
  const state = useCalculator();
  const [hydrated, setHydrated] = useState(false);
  const [direction, setDirection] = useState(1);
  const [assembling, setAssembling] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [ready, setReady] = useState(false);

  // Zustand persist восстанавливает состояние после монтирования: до этого
  // рисовать нечего, иначе первый кадр расходится с восстановленным прогрессом.
  useEffect(() => setHydrated(true), []);

  const { goTo, runCalculation, loadConfigurations, step } = state;

  const navigate = useCallback(
    (next: number) => {
      setDirection(next > step ? 1 : -1);
      goTo(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [goTo, step],
  );

  const calculate = useCallback(async () => {
    setAssembling(true);
    setReady(false);
    setDirection(1);
    goTo(STEP_RESULT);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const result = await runCalculation();
    if (!result) {
      // Ошибка расчёта возвращает туда, где её можно исправить.
      setAssembling(false);
      setDirection(-1);
      goTo(STEP_SYSTEM);
      return;
    }
    setReady(true);
    // Комплекты собираются фоном: к седьмому шагу они уже готовы.
    void loadConfigurations(true);
  }, [goTo, runCalculation, loadConfigurations]);

  // У резервного питания нет панелей: шаги «Солнце» и «Крыша» пропускаются.
  const hasArray = state.hasArray();
  const skipped = useMemo(() => (hasArray ? [] : [STEP_SUN, STEP_ROOF]), [hasArray]);

  const handleNext = useCallback(() => {
    if (step === STEP_SYSTEM) {
      void calculate();
      return;
    }
    let next = Math.min(STEP_PROJECT, step + 1);
    while (skipped.includes(next)) next += 1;
    navigate(next);
  }, [step, calculate, navigate, skipped]);

  const handleBack = useCallback(() => {
    let previous = Math.max(STEP_LOAD, step - 1);
    while (skipped.includes(previous)) previous -= 1;
    navigate(previous);
  }, [step, navigate, skipped]);

  // Система без панелей, а открыт шаг про солнце или крышу — например, после
  // восстановления сохранённого сеанса. Переводим на шаг «Система».
  useEffect(() => {
    if (skipped.includes(step)) goTo(STEP_SYSTEM);
  }, [skipped, step, goTo]);

  if (!hydrated) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Spinner className="h-6 w-6 text-graphite-400" />
      </div>
    );
  }

  const shell = WIDE_STEPS.has(step) ? 'shell-wide' : 'shell';
  const stale = state.isStale();

  return (
    <div className="pt-24 pb-4 md:pt-28">
      <div className={shell}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-t border-graphite-800 pt-5">
          <h1 className="type-index text-graphite-600">Расчёт станции под ваш дом</h1>
          <button
            type="button"
            onClick={() => {
              state.reset();
              setDirection(-1);
              setAssembling(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="type-small flex items-center gap-1.5 text-graphite-500 transition-colors hover:text-graphite-900"
          >
            <RotateCcw size={13} />
            Начать заново
          </button>
        </div>

        <div className="mt-7 pb-12">
          <StepRail
            current={step}
            maxStep={state.maxStep}
            hasResult={Boolean(state.result)}
            onSelect={navigate}
            skipped={skipped}
          />
        </div>

        {stale && step >= STEP_RESULT && !assembling && (
          <Note level="warning" className="mb-8">
            Исходные данные изменились после расчёта — показана прежняя станция.{' '}
            <button
              type="button"
              onClick={() => void calculate()}
              className="font-medium text-green-800 underline underline-offset-4"
            >
              Пересчитать
            </button>
          </Note>
        )}

        <StepShell step={assembling ? 0 : step} direction={direction}>
          {assembling ? (
            <Assembly ready={ready} onDone={() => setAssembling(false)} />
          ) : (
            <>
              {step === STEP_LOAD && <StepLoad />}
              {step === 2 && <StepPlace />}
              {step === 3 && <StepSun />}
              {step === STEP_ROOF && <StepRoof />}
              {step === STEP_SYSTEM && <StepSystem />}
              {step === STEP_RESULT &&
                (state.result ? (
                  <StepResult result={state.result} />
                ) : (
                  <div className="flex flex-col items-start gap-5 py-10">
                    <p className="type-body text-graphite-600">
                      Расчёт ещё не выполнен.
                    </p>
                    <Button size="md" onClick={() => void calculate()}>
                      Рассчитать систему
                    </Button>
                  </div>
                ))}
              {step === STEP_EQUIPMENT && <StepEquipment />}
              {step === STEP_PROJECT && (
                <StepProject offerOpen={offerOpen} onOfferOpenChange={setOfferOpen} />
              )}
            </>
          )}
        </StepShell>

        {state.error && step <= STEP_SYSTEM && !assembling && (
          <Note level="danger" className="mt-8">
            {state.error}
          </Note>
        )}

        <DockSpacer />
      </div>

      {!assembling && (
        <ProjectDock
          onNext={handleNext}
          onBack={handleBack}
          onOffer={() => setOfferOpen(true)}
          busy={state.loading}
        />
      )}
    </div>
  );
}
