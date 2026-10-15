'use client';

import { motion, useInView, useReducedMotion } from 'framer-motion';
import type { TargetAndTransition, VariantLabels } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * Набор кинематографичных появлений для повествовательных секций.
 *
 * Один общий принцип: движение всегда объясняет структуру. Заголовок собирается
 * построчно, изображение открывается маской снизу вверх, число досчитывается,
 * график вычерчивается. Ничего не прыгает и не масштабируется без причины.
 */

const EASE = [0.16, 1, 0.3, 1] as const;
const VIEWPORT = { once: true, margin: '-12% 0px -8% 0px' } as const;

/*
 * Отрицательные поля наблюдателя задаются всегда четырьмя значениями с нулём по
 * горизонтали. Одно значение в rootMargin сжимает рамку со всех сторон, включая
 * боковые: при ширине окна 1440 px «-10 %» отрезает по 144 px слева и справа, и
 * узкие элементы у левого края макета — вертикальные линейки, подписи в первой
 * колонке — никогда не считаются попавшими в кадр, и их анимация не запускается.
 */

/**
 * prefers-reduced-motion выключает движение, но не состояние.
 *
 * Начальные значения намеренно одинаковы в обоих режимах. Если менять их по
 * медиазапросу, разметка сервера расходится с первой отрисовкой клиента —
 * запрос читается только в браузере, — и React сообщает об ошибке гидратации.
 * Поэтому режим влияет исключительно на длительность: при нём переход
 * мгновенный, и элемент оказывается в конечном состоянии, ни разу не сдвинувшись.
 */
export function timing(reduced: boolean | null, duration: number, delay = 0) {
  return reduced ? { duration: 0, delay: 0 } : { duration, delay, ease: EASE };
}

/**
 * Первый экран находится над сгибом, и ждать его попадания в кадр нельзя:
 * с отрицательным margin наблюдателя вход либо запаздывает, либо не срабатывает
 * вовсе. Поэтому у всех появлений есть режим `immediate` — анимация от монтажа,
 * а не от скролла. Внутренние секции продолжают работать по кадру.
 */
type Shown = TargetAndTransition | VariantLabels;

function enterProps(
  immediate: boolean,
  shown: Shown,
): { animate?: Shown; whileInView?: Shown; viewport?: typeof VIEWPORT } {
  return immediate ? { animate: shown } : { whileInView: shown, viewport: VIEWPORT };
}

/* ------------------------------------------------------------------ Rise */

/** Базовое появление блока: подъём на 20px с длинным замедлением. */
export function Rise({
  children,
  delay = 0,
  distance = 20,
  className,
  as = 'div',
  immediate = false,
}: {
  children: ReactNode;
  delay?: number;
  distance?: number;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'li' | 'header' | 'figure';
  immediate?: boolean;
}) {
  const reduced = useReducedMotion();
  const Component = motion[as];

  return (
    <Component
      initial={{ opacity: 0, y: distance }}
      {...enterProps(immediate, { opacity: 1, y: 0 })}
      transition={timing(reduced, 0.85, delay)}
      className={className}
    >
      {children}
    </Component>
  );
}

/* ------------------------------------------------------------ LineReveal */

/**
 * Построчный выход заголовка: каждая строка выезжает из-под собственной маски.
 * Текст передаётся массивом строк — переносы задаёт автор, а не браузер,
 * иначе маска рвёт слова в непредсказуемых местах.
 *
 * Наблюдение за появлением висит на самом заголовке, а строки анимируются
 * вариантами. Иначе не работает: строка стартует смещённой на 105% вниз и
 * целиком отсекается родителем с overflow-hidden, а IntersectionObserver
 * учитывает отсечение предками и никогда не считает её попавшей в кадр —
 * анимация не запускается, и заголовок остаётся невидимым навсегда.
 */
export function LineReveal({
  lines,
  delay = 0,
  stagger = 0.08,
  className,
  lineClassName,
  as = 'h2',
  immediate = false,
  id,
}: {
  lines: ReactNode[];
  delay?: number;
  stagger?: number;
  className?: string;
  lineClassName?: string;
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'div';
  immediate?: boolean;
  id?: string;
}) {
  const reduced = useReducedMotion();
  const Component = motion[as];

  return (
    <Component
      id={id}
      initial="hidden"
      {...enterProps(immediate, 'shown')}
      variants={{
        hidden: {},
        shown: {
          transition: reduced
            ? { staggerChildren: 0, delayChildren: 0 }
            : { staggerChildren: stagger, delayChildren: delay },
        },
      }}
      className={className}
    >
      {lines.map((line, index) => (
        <span key={index} className={cn('block overflow-hidden', lineClassName)}>
          <motion.span
            className="block"
            variants={{
              hidden: { opacity: 0, y: '105%' },
              shown: { opacity: 1, y: 0, transition: timing(reduced, 0.95) },
            }}
          >
            {line}
            {/* Пробел на конце строки: строки — блочные элементы, и без него
                текст заголовка склеивается в одно слово при чтении вслух
                и при копировании. Визуально не проявляется. */}{' '}
          </motion.span>
        </span>
      ))}
    </Component>
  );
}

/* ------------------------------------------------------------ MaskReveal */

/**
 * Раскрытие изображения или схемы шторкой. Работает через clip-path, поэтому
 * содержимое не масштабируется и не теряет резкость.
 */
export function MaskReveal({
  children,
  delay = 0,
  direction = 'up',
  className,
  duration = 1.15,
  immediate = false,
}: {
  children: ReactNode;
  delay?: number;
  direction?: 'up' | 'left' | 'right';
  className?: string;
  duration?: number;
  immediate?: boolean;
}) {
  const reduced = useReducedMotion();

  const closed =
    direction === 'up'
      ? 'inset(100% 0% 0% 0%)'
      : direction === 'left'
        ? 'inset(0% 100% 0% 0%)'
        : 'inset(0% 0% 0% 100%)';

  return (
    <motion.div
      initial={{ clipPath: closed }}
      {...enterProps(immediate, { clipPath: 'inset(0% 0% 0% 0%)' })}
      transition={timing(reduced, duration, delay)}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ----------------------------------------------------------------- Rule */

/**
 * Вертикальная волосяная линия, вычерчивающаяся сверху вниз. Ею сшиваются
 * границы секций: линия начинается в одной и уходит в следующую, поэтому стык
 * не читается как обрыв.
 *
 * Наблюдение висит на неподвижной обёртке с настоящей высотой, а вычерчивается
 * вложенная линия, и анимация задана явным `animate`. Ни на чём из этого нельзя
 * экономить: элемент со scaleY(0) имеет нулевую площадь и никогда не считается
 * попавшим в кадр, а вариант от родителя до потомка через whileInView сюда не
 * доходит — в обоих случаях линия не появляется вовсе.
 */
export function DropRule({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-10% 0px -10% 0px' });
  const reduced = useReducedMotion();

  return (
    <div ref={ref} className={cn('w-px', className)} aria-hidden>
      <motion.div
        className="h-full w-full origin-top bg-[var(--rule-strong)]"
        initial={{ scaleY: 0 }}
        animate={inView ? { scaleY: 1 } : undefined}
        transition={timing(reduced, 0.9)}
      />
    </div>
  );
}

/* --------------------------------------------------------------- Counter */

/** Досчёт числа при первом появлении в кадре. */
export function Counter({
  to,
  digits = 0,
  duration = 1400,
  delay = 0,
  immediate = false,
  className,
}: {
  to: number;
  digits?: number;
  duration?: number;
  /** Секунды до старта — чтобы число досчитывалось после появления своей подписи. */
  delay?: number;
  /**
   * Считать от монтажа, а не от попадания в кадр. Нужно там, где подпись
   * появляется по загрузке независимо от прокрутки: иначе на узком экране
   * плашка уже видна, а число в ней ещё стоит на нуле и выглядит поломкой.
   */
  immediate?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-10% 0px -10% 0px' });
  const reduced = useReducedMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!inView && !immediate) return;
    if (reduced) {
      setValue(to);
      return;
    }

    let frame = 0;
    const start = performance.now() + delay * 1000;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      // Экспоненциальное замедление — число «доезжает», а не тормозит рывком.
      setValue(to * (1 - Math.pow(1 - progress, 4)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, immediate, to, duration, delay, reduced]);

  return (
    <span ref={ref} className={className}>
      {value.toLocaleString('ru-RU', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })}
    </span>
  );
}

/* --------------------------------------------------------------- Parallax */

/** Сдержанный параллакс: смещение не более 40px, иначе распадается композиция. */
export function Parallax({
  children,
  amount = 28,
  className,
}: {
  children: ReactNode;
  amount?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const element = ref.current;
    if (!element) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const viewport = window.innerHeight || 1;
      // −1 над экраном, +1 под ним.
      const progress = (rect.top + rect.height / 2 - viewport / 2) / viewport;
      setOffset(Math.max(-1, Math.min(1, progress)) * amount);
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [amount, reduced]);

  return (
    <div ref={ref} className={className} style={{ transform: `translate3d(0, ${offset}px, 0)` }}>
      {children}
    </div>
  );
}

/* --------------------------------------------------------------- Stagger */

/** Последовательное появление списка: обёртка задаёт ритм, дети — шаг. */
export function Stagger({
  children,
  step = 0.07,
  className,
  as = 'div',
}: {
  children: ReactNode;
  step?: number;
  className?: string;
  as?: 'div' | 'ul' | 'ol' | 'dl';
}) {
  const reduced = useReducedMotion();
  const Component = motion[as];

  return (
    <Component
      initial="hidden"
      whileInView="shown"
      viewport={VIEWPORT}
      variants={{ hidden: {}, shown: { transition: { staggerChildren: reduced ? 0 : step } } }}
      className={className}
    >
      {children}
    </Component>
  );
}

export function StaggerItem({
  children,
  className,
  as = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'li' | 'article';
}) {
  const reduced = useReducedMotion();
  const Component = motion[as];

  return (
    <Component
      variants={{
        hidden: { opacity: 0, y: 18 },
        shown: { opacity: 1, y: 0, transition: timing(reduced, 0.8) },
      }}
      className={className}
    >
      {children}
    </Component>
  );
}
