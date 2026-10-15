'use client';

import { ArrowRight, Phone } from 'lucide-react';

import { HouseScene } from '@/components/landing/HouseScene';
import { LineReveal, Parallax, Rise } from '@/components/motion/Reveal';
import { ButtonLink } from '@/components/ui/Button';

/**
 * Финал. Следующий шаг.
 *
 * Финал повествования возвращается к тому же чертежу, с которого всё началось,
 * но теперь он уходит на второй план: главное — действие. Тёмная плашка
 * замыкает ритм, начатый главой о солнце.
 */
export function ChapterOffer() {
  return (
    <section className="relative overflow-hidden bg-paper-0 py-20 md:py-28">
      <div className="shell">
        <div className="ink-section relative overflow-hidden rounded-[var(--radius-lg)]">
          <div className="grid-paper-fine absolute inset-0 opacity-[0.06]" aria-hidden />

          <div className="pointer-events-none absolute -right-24 -bottom-24 hidden w-[520px] opacity-[0.13] lg:block">
            <Parallax amount={22}>
              <HouseScene variant="plain" showSun={false} />
            </Parallax>
          </div>

          <div className="relative px-6 py-14 md:px-14 md:py-20">
            <div className="max-w-2xl">
              <div className="flex items-center gap-3">
                <span className="h-px w-10 bg-amber-500" aria-hidden />
                <span className="type-index text-amber-500">Следующий шаг</span>
              </div>

              <LineReveal
                as="h2"
                className="type-headline mt-7 text-paper-50"
                lines={['Посчитайте', <>свой объект</>]}
              />

              <Rise delay={0.18}>
                <p className="type-lede mt-6 max-w-lg text-graphite-300">
                  Пять минут на ввод данных. На выходе — мощность массива, ёмкость
                  аккумуляторов, модель инвертора, помесячная выработка, смета по каталогу и
                  схема раскладки на вашей крыше.
                </p>
              </Rise>

              <Rise delay={0.26}>
                <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <ButtonLink href="/calculator" size="lg">
                    Начать расчёт
                    <ArrowRight size={16} />
                  </ButtonLink>
                  <a
                    href="tel:+79782470070"
                    className="inline-flex h-13 items-center justify-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--rule-inverse)] px-7 text-[0.9375rem] font-medium text-paper-100 transition-colors duration-200 hover:border-paper-100/40 hover:bg-white/5"
                  >
                    <Phone size={15} />
                    +7 (978) 24-700-70
                  </a>
                </div>
              </Rise>

              <Rise delay={0.34}>
                <p className="type-small mt-8 text-graphite-400">
                  Без регистрации · расчёт хранится в браузере · проекты сохраняются в аккаунте
                </p>
              </Rise>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
