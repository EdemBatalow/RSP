'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Check, Link2, Mail, Printer, Save, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { OfferDocument } from '@/components/offer/OfferDocument';
import { Button } from '@/components/ui/Button';
import { Note, Spinner } from '@/components/ui/Primitives';
import { cn } from '@/lib/cn';
import { deliveryChannels } from '@/lib/delivery';
import type { DeliveryKey } from '@/lib/delivery';
import type { CalculationResult, Configuration, RoofLayout } from '@/lib/types';

/**
 * Предпросмотр коммерческого предложения.
 *
 * Человек видит документ ровно таким, каким его получит заказчик, и только
 * потом решает, что с ним делать. Поэтому слой открывается поверх проекта, а не
 * уводит на отдельную страницу: это ещё не уход со сценария.
 *
 * Слой выносится порталом в body — иначе при печати пришлось бы прятать всех
 * его предков поимённо. С порталом правило печати короткое: скрыть всё, кроме
 * этого узла (см. globals.css).
 *
 * Каналы доставки берутся из `lib/delivery`: два работают, два честно помечены
 * как неподключённые. Кнопка, изображающая отправку письма, хуже отсутствующей.
 */

export function OfferPreview({
  configuration,
  result,
  roofLayout,
  place,
  date,
  authorized,
  saving,
  onSave,
  onClose,
}: {
  configuration: Configuration;
  result: CalculationResult;
  roofLayout: RoofLayout | null;
  place: string;
  date: string;
  authorized: boolean;
  saving: 'idle' | 'saving' | 'saved';
  onSave: () => void;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [pending, setPending] = useState<DeliveryKey | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setMounted(true), []);

  // Фокус уходит в слой, страница под ним не прокручивается, Esc закрывает.
  useEffect(() => {
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  if (!mounted) return null;

  const channels = deliveryChannels(authorized);
  const icons = { pdf: Printer, save: Save, email: Mail, link: Link2 } as const;

  const run = (key: DeliveryKey) => {
    if (key === 'pdf') {
      // Печать идёт синхронно; отдаём кадр, чтобы диалог не открылся поверх
      // ещё не отрисованного документа.
      setPending('pdf');
      requestAnimationFrame(() => {
        window.print();
        setPending(null);
      });
      return;
    }
    if (key === 'save') onSave();
  };

  return createPortal(
    <div className="offer-preview fixed inset-0 z-70 flex flex-col bg-graphite-900/55">
      {/* ------------------------------------------------------------ панель */}
      <div className="no-print shrink-0 border-b border-[var(--rule-strong)] bg-paper-0">
        <div className="shell-wide flex flex-wrap items-center gap-x-6 gap-y-3 py-3">
          <div className="min-w-0 flex-1">
            <div className="type-index text-green-700">Коммерческое предложение</div>
            <p className="type-small mt-0.5 truncate text-graphite-600">
              Так документ увидит заказчик
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {channels.map((channel) => {
              const Icon = icons[channel.key];
              const done = channel.key === 'save' && saving === 'saved';
              const busy =
                pending === channel.key || (channel.key === 'save' && saving === 'saving');

              return (
                <Button
                  key={channel.key}
                  variant={channel.key === 'pdf' ? 'solid' : 'quiet'}
                  size="md"
                  disabled={!channel.ready || busy}
                  title={channel.ready ? channel.hint : channel.blocker}
                  onClick={() => run(channel.key)}
                >
                  {busy ? <Spinner /> : done ? <Check size={16} /> : <Icon size={16} />}
                  <span className={cn(channel.key === 'pdf' ? '' : 'hidden sm:inline')}>
                    {done ? 'Сохранено' : channel.title}
                  </span>
                </Button>
              );
            })}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Закрыть предпросмотр"
              className="grid h-11 w-11 place-items-center rounded-[var(--radius-md)] text-graphite-500 transition-colors hover:bg-paper-200 hover:text-graphite-900"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Неподключённые каналы названы прямо, а не спрятаны в подсказку. */}
        {channels.some((channel) => !channel.ready) && (
          <div className="shell-wide pb-3">
            <p className="type-small text-graphite-500">
              {channels
                .filter((channel) => !channel.ready)
                .map((channel) => channel.blocker)
                .join(' ')}{' '}
              Пока предложение отдаётся файлом PDF.
            </p>
          </div>
        )}
      </div>

      {/* --------------------------------------------------------- документ */}
      <div
        className="flex-1 overflow-y-auto p-0 sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-label="Предпросмотр коммерческого предложения"
        onClick={(event) => event.target === event.currentTarget && onClose()}
      >
        <motion.div
          initial={reduced ? undefined : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="offer-sheet mx-auto max-w-[900px] shadow-[var(--lift)]"
        >
          <OfferDocument
            configuration={configuration}
            result={result}
            roofLayout={roofLayout}
            place={place}
            date={date}
          />
        </motion.div>
      </div>

      {saving === 'saved' && (
        <div className="no-print shell-wide pb-4">
          <Note level="ok">Проект сохранён — он появился в разделе «Проекты».</Note>
        </div>
      )}
    </div>,
    document.body,
  );
}
