'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { Spinner } from '@/components/ui/Primitives';

// Редактор читает сохранённую раскладку из локального хранилища при первом
// рендере, поэтому серверная разметка ему не нужна.
const RoofEditor = dynamic(
  () => import('@/components/roof/RoofEditor').then((module) => module.RoofEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[420px] items-center justify-center gap-3 text-graphite-500">
        <Spinner /> Готовим редактор…
      </div>
    ),
  },
);

export default function RoofPage() {
  return (
    <div className="pt-24 pb-20 md:pt-28">
      <div className="shell-wide">
        <Link
          href="/calculator"
          className="inline-flex items-center gap-1.5 text-[0.875rem] text-graphite-500 transition-colors hover:text-graphite-800"
        >
          <ArrowLeft size={15} />
          К расчёту
        </Link>

        {/* Шапка намеренно короткая: главное на этой странице — сам инструмент,
            и он должен начинаться высоко, а не после экрана вступления. */}
        <header className="mt-4 mb-6 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-[var(--rule)] pb-5">
          <h1 className="type-title">Раскладка панелей</h1>
          <p className="type-small max-w-xl text-graphite-500">
            Подведите рамку к краям ската, укажите два размера — модули лягут сами, с учётом
            перспективы кровли. Количество вернётся в расчёт станции.
          </p>
        </header>

        <RoofEditor />
      </div>
    </div>
  );
}
