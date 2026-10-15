'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';

import { RoofArray } from '@/components/roof/RoofArray';
import { DEMO_SURFACE, RoofSurface, RoofSurfaceTop } from '@/components/roof/RoofSurface';
import { installOrder, panelGrid, projector } from '@/components/roof/perspective';
import type { Orientation, Quad } from '@/components/roof/perspective';
import { cn } from '@/lib/cn';
import type { RoofLayout } from '@/lib/types';

/**
 * Готовый проект на крыше — тот же снимок и та же раскладка, что человек сделал
 * на четвёртом шаге, но без инструментов: ручек области, панели инструментов и
 * сетки свободных мест здесь нет, есть результат.
 *
 * Раскладка не хранится картинкой и не пересчитывается заново «на глазок»:
 * из сохранённого проекта берутся размеры ската и область на снимке, по ним тем
 * же кодом строится та же сетка, и из неё берутся первые N мест в порядке
 * монтажа. Поэтому изображение здесь и в редакторе совпадает до модуля.
 *
 * Если своего снимка нет, показывается демонстрационный скат — и об этом прямо
 * сказано подписью, а не умолчанием.
 */

export function RoofShowcase({
  layout,
  panelCount,
  panelWidthMm,
  panelHeightMm,
  /** Проявлять модули по одному. Один раз за сеанс, а не при каждом рендере. */
  animate = false,
  aspect,
  className,
}: {
  layout: RoofLayout | null;
  panelCount: number;
  panelWidthMm: number;
  panelHeightMm: number;
  animate?: boolean;
  /**
   * Пропорции кадра. По умолчанию берутся у снимка. «auto» отдаёт их классам
   * вызывающего — только так они могут меняться по брейкпойнтам: встроенный
   * стиль всегда перебивает класс, и раньше кадр оставался в одних пропорциях
   * на всех экранах. Кадрирование берёт на себя `preserveAspectRatio="slice"`,
   * скат остаётся в центре.
   */
  aspect?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const [strokeScale, setStrokeScale] = useState(1);

  const demo = !layout?.image;
  const source = useMemo(
    () =>
      layout?.image
        ? { url: layout.image, width: 1600, height: 1000 }
        : { url: null, width: DEMO_SURFACE.width, height: DEMO_SURFACE.height },
    [layout?.image],
  );

  const zone = useMemo<Quad>(() => {
    const stored = layout?.zone;
    if (stored && stored.length === 4) return stored as Quad;
    return DEMO_SURFACE.roof;
  }, [layout?.zone]);

  const dims = useMemo(
    () => ({
      widthM: layout?.roofWidthM ?? DEMO_SURFACE.widthM,
      slopeM: layout?.roofSlopeM ?? DEMO_SURFACE.slopeM,
      orientation: (layout?.orientation ?? 'portrait') as Orientation,
    }),
    [layout?.roofWidthM, layout?.roofSlopeM, layout?.orientation],
  );

  const cells = useMemo(() => {
    const grid = panelGrid({
      widthM: dims.widthM,
      slopeM: dims.slopeM,
      panelWidthMm: layout?.panelWidthMm ?? panelWidthMm,
      panelHeightMm: layout?.panelHeightMm ?? panelHeightMm,
      orientation: dims.orientation,
    });
    return installOrder(grid.cells).slice(0, Math.max(0, panelCount));
  }, [dims, layout?.panelWidthMm, layout?.panelHeightMm, panelWidthMm, panelHeightMm, panelCount]);

  const map = useMemo(() => projector(zone), [zone]);

  const [visible, setVisible] = useState(animate && !reduced ? 0 : cells.length);

  useEffect(() => {
    if (!animate || reduced) {
      setVisible(cells.length);
      return;
    }
    setVisible(0);
    let frame = 0;
    const total = cells.length;
    const duration = Math.min(1400, 300 + total * 60);
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setVisible(Math.round(total * progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, reduced, cells.length]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => {
      const rendered = frame.clientWidth || source.width;
      setStrokeScale(Math.max(0.4, Math.min(4, source.width / rendered)));
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [source.width]);

  return (
    <div
      ref={frameRef}
      className={cn('relative overflow-hidden bg-graphite-900', className)}
      style={
        aspect === 'auto'
          ? undefined
          : { aspectRatio: aspect ?? `${source.width} / ${source.height}` }
      }
    >
      <motion.svg
        viewBox={`0 0 ${source.width} ${source.height}`}
        className="block h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label={
          demo
            ? `Демонстрационный скат с ${panelCount} солнечными модулями`
            : `Фотография вашей крыши с ${panelCount} размещёнными модулями`
        }
        initial={reduced ? undefined : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      >
        {source.url ? (
          <image
            href={source.url}
            x="0"
            y="0"
            width={source.width}
            height={source.height}
            preserveAspectRatio="none"
          />
        ) : (
          <RoofSurface />
        )}

        <RoofArray map={map} cells={cells} visible={visible} strokeScale={strokeScale} />

        {!source.url && <RoofSurfaceTop />}
      </motion.svg>
    </div>
  );
}
