'use client';

import dynamic from 'next/dynamic';
import { Check } from 'lucide-react';

import { Ask } from '@/components/calculator/parts';
import { Note, Spinner, Tag } from '@/components/ui/Primitives';
import { num, panelsWord } from '@/lib/format';
import { STEP_SYSTEM, useCalculator } from '@/store/calculator';

/**
 * Шаг 04 — крыша.
 *
 * Редактор раскладки встроен в сценарий как есть: он уже умеет и снимок, и
 * перспективную раскладку. Здесь добавляется только связь с расчётом — сколько
 * модулей нужно, и что делать с итогом, когда они расставлены.
 *
 * Шаг необязательный: станцию можно посчитать и без раскладки. Поэтому вместо
 * запрета на переход дальше — честная строка о том, что даёт этот шаг.
 */

const RoofEditor = dynamic(
  () => import('@/components/roof/RoofEditor').then((module) => module.RoofEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[420px] items-center justify-center gap-3 border border-[var(--rule)] bg-paper-0 text-graphite-500">
        <Spinner /> Готовим редактор…
      </div>
    ),
  },
);

export function StepRoof() {
  const state = useCalculator();
  const preview = state.preview();
  const recommended = state.result?.array.panel_count ?? preview.panelCount;
  const layout = state.roofLayout;

  const handleApply = (panelCount: number) => {
    // Раскладка задаёт число модулей только тогда, когда человек сознательно
    // взял не то количество, которое насчитала станция: иначе правка расхода
    // на первом шаге осталась бы заблокированной устаревшей крышей.
    state.setPanelCountOverride(recommended && panelCount === recommended ? null : panelCount);
    state.goTo(STEP_SYSTEM);
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="grid-12 items-end gap-y-6">
        <div className="col-span-12 lg:col-span-6 xl:col-span-5">
          <Ask index="04 · Крыша" question="Куда встанут модули?">
            Загрузите фотографию дома или разложите модули на демонстрационном скате. Инструмент
            учитывает перспективу кровли и считает, сколько посадочных мест на ней есть.
          </Ask>
        </div>

        <div className="col-span-12 lg:col-span-6 lg:col-start-7 xl:col-span-6 xl:col-start-7">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 border-t border-[var(--rule)] pt-5">
            <div>
              <div className="type-index text-graphite-500">Расчёту нужно</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="numeric text-[1.75rem] leading-none text-graphite-900">
                  {recommended ?? '—'}
                </span>
                <span className="type-small text-graphite-500">
                  {recommended ? panelsWord(recommended) : 'модулей'}
                  {preview.panelPowerW ? ` по ${preview.panelPowerW} Вт` : ''}
                </span>
              </div>
            </div>

            {layout ? (
              <Tag tone="green">
                <Check size={12} />
                разложено {layout.panelCount} {panelsWord(layout.panelCount)}
                {layout.areaM2 ? ` · ${num(layout.areaM2, 1)} м²` : ''}
              </Tag>
            ) : (
              <span className="type-small max-w-[36ch] text-graphite-500">
                Шаг можно пропустить — тогда станция считается по потреблению, без проверки, что
                модули помещаются.
              </span>
            )}
          </div>
        </div>
      </div>

      <RoofEditor embedded recommendedCount={recommended} onApply={handleApply} />

      {state.panelCountOverride !== null && (
        <Note level="info">
          Расчёт будет выполнен на {state.panelCountOverride}{' '}
          {panelsWord(state.panelCountOverride)} — столько вы разместили на скате, вместо{' '}
          {recommended} по потреблению.
        </Note>
      )}
    </div>
  );
}
