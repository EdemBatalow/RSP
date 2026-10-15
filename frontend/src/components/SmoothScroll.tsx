'use client';

import { useEffect } from 'react';
import Lenis from 'lenis';

/**
 * Инерционный скролл. На тач-устройствах отключён: нативная прокрутка там
 * ощущается лучше, а Lenis ломает pull-to-refresh и жесты редактора крыши.
 */
export function SmoothScroll() {
  useEffect(() => {
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (coarsePointer || reducedMotion) return;

    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1, touchMultiplier: 1.4 });

    let frame = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, []);

  return null;
}
