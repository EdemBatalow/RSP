'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Frame,
  Grid2x2,
  ImagePlus,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';

import { RoofArray, RoofGrid, RoofZoneOutline } from '@/components/roof/RoofArray';
import { DEMO_SURFACE, RoofSurface, RoofSurfaceTop } from '@/components/roof/RoofSurface';
import {
  defaultZone,
  installOrder,
  panelGrid,
  projector,
  quadArea,
} from '@/components/roof/perspective';
import type { Orientation, Pt, Quad } from '@/components/roof/perspective';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Primitives';
import { SYSTEM_PERFORMANCE_RATIO } from '@/lib/calculations';
import { cn } from '@/lib/cn';
import { MAX_UPLOAD_BYTES, dataUrlBytes, prepareImage } from '@/lib/image';
import { num, panelsWord } from '@/lib/format';
import { STEP_ROOF, useCalculator } from '@/store/calculator';

/**
 * Редактор раскладки модулей на скате.
 *
 * Сценарий сведён к четырём шагам: снимок → область ската → автоматическая
 * раскладка → правки. Всё остальное инструмент считает сам.
 *
 * Работа идёт в координатах самого снимка: SVG получает viewBox по его
 * пикселям, поэтому область и модули не зависят от размера окна, переносятся
 * в сохранённый проект как есть и одинаково выглядят на телефоне и на большом
 * экране. Модули строятся проективным отображением из плоскости ската —
 * поэтому они ложатся по перспективе кровли, а не лежат прямоугольниками
 * поверх фотографии.
 *
 * Прежняя версия работала на Fabric.js и позволяла таскать по снимку отдельные
 * прямоугольники. Привязать их к перспективе в той модели было нельзя, поэтому
 * слой переписан на SVG; заодно из сборки ушла тяжёлая зависимость.
 */

type Stage = 'zone' | 'layout';

interface Source {
  demo: boolean;
  url: string | null;
  width: number;
  height: number;
}

const DEMO_SOURCE: Source = {
  demo: true,
  url: null,
  width: DEMO_SURFACE.width,
  height: DEMO_SURFACE.height,
};

/** Удельная выработка примера, кВт·ч на кВт массива за год. */
const FALLBACK_YIELD = 3012 / 2.75;

export interface RoofEditorProps {
  /**
   * Редактор внутри сценария расчёта: итог возвращается вызывающему шагу,
   * а не уводит на другую страницу. Отдельная страница /calculator/roof
   * продолжает работать без этих свойств.
   */
  embedded?: boolean;
  /** Сколько модулей нужно по расчёту — чтобы предложить ровно столько. */
  recommendedCount?: number | null;
  onApply?: (panelCount: number) => void;
}

export function RoofEditor({ embedded, recommendedCount = null, onApply }: RoofEditorProps = {}) {
  const router = useRouter();
  const { result, selection, roofLayout, setRoofLayout, tiltData, systemType, goTo } =
    useCalculator();

  const svgRef = useRef<SVGSVGElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<number | null>(null);
  const rampRef = useRef<number | null>(null);

  const [source, setSource] = useState<Source>(() =>
    roofLayout?.image
      ? { demo: false, url: roofLayout.image, width: 1600, height: 1000 }
      : DEMO_SOURCE,
  );
  const [zone, setZone] = useState<Quad>(DEMO_SURFACE.roof);
  const [dims, setDims] = useState({ widthM: DEMO_SURFACE.widthM, slopeM: DEMO_SURFACE.slopeM });
  const [orientation, setOrientation] = useState<Orientation>('portrait');
  const [stage, setStage] = useState<Stage>('zone');
  const [editingZone, setEditingZone] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [placed, setPlaced] = useState(0);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [strokeScale, setStrokeScale] = useState(1);

  /* --------------------------------------------------- габариты модуля */

  const panelMm = useMemo(
    () => ({
      width: selection?.panels?.width_mm ?? roofLayout?.panelWidthMm ?? 1134,
      height: selection?.panels?.height_mm ?? roofLayout?.panelHeightMm ?? 2278,
      powerW: selection?.panels?.power_w ?? result?.array.panel_power_w ?? 550,
    }),
    [
      selection?.panels?.width_mm,
      selection?.panels?.height_mm,
      selection?.panels?.power_w,
      roofLayout?.panelWidthMm,
      roofLayout?.panelHeightMm,
      result?.array.panel_power_w,
    ],
  );

  /* ------------------------------------------------------------ сетка */

  const grid = useMemo(
    () =>
      panelGrid({
        widthM: dims.widthM,
        slopeM: dims.slopeM,
        panelWidthMm: panelMm.width,
        panelHeightMm: panelMm.height,
        orientation,
      }),
    [dims.widthM, dims.slopeM, panelMm.width, panelMm.height, orientation],
  );

  const ordered = useMemo(() => installOrder(grid.cells), [grid.cells]);
  const kept = useMemo(
    () => ordered.filter((cell) => !removed.has(cell.key)),
    [ordered, removed],
  );

  const map = useMemo(() => projector(zone), [zone]);

  /* ------------------------------------------------------ показатели */

  const panelCount = stage === 'layout' ? kept.length : 0;
  /**
   * До раскладки показываем не ноль, а ёмкость области: пустой экран с «0,00 кВт»
   * и погашенными кнопками ничего не сообщает, а «поместится 14 модулей» сразу
   * говорит, ради чего нажимать «Разместить».
   */
  const previewCount = stage === 'layout' ? panelCount : ordered.length;
  const arrayKw = (previewCount * panelMm.powerW) / 1000;
  const occupiedM2 = previewCount * grid.panelAreaM2;
  const roofM2 = dims.widthM * dims.slopeM;

  // Удельную выработку считает бэкенд — берём её, а не делим одно на другое.
  // Пока расчёта нет, но приход солнца для точки уже известен, считаем по нему:
  // это цифра пользователя, а не константа из демонстрационного примера.
  const specificYield =
    result?.generation.specific_yield ??
    (tiltData
      ? tiltData.poa_annual_kwh_m2 * SYSTEM_PERFORMANCE_RATIO[systemType]
      : FALLBACK_YIELD);
  const annualKwh = arrayKw * specificYield;

  const annualNeed = result?.consumption.annual_kwh ?? null;
  const coverage = annualNeed ? (annualKwh / annualNeed) * 100 : null;

  /** Сколько модулей требует расчёт: готовый результат точнее оценки шага. */
  const needed = result?.array.panel_count ?? recommendedCount;

  /* --------------------------------------------- масштаб обводок к окну */

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => {
      const rendered = frame.clientWidth || source.width;
      // Единиц кадра на экранный пиксель: обводки и ручки не должны «толстеть».
      setStrokeScale(Math.max(0.4, Math.min(4, source.width / rendered)));
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [source.width]);

  /* ------------------------------------------------------ перетаскивание */

  /** Экранная точка → координаты снимка. Матрица SVG учитывает и поля, и масштаб. */
  const toImage = useCallback((event: { clientX: number; clientY: number }): Pt | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, y: local.y };
  }, []);

  const onHandleDown = (index: number) => (event: React.PointerEvent) => {
    event.preventDefault();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    dragRef.current = index;
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (dragRef.current === null) return;
    const point = toImage(event);
    if (!point) return;
    const index = dragRef.current;
    setZone((current) => {
      const next = [...current] as Quad;
      next[index] = {
        x: Math.max(0, Math.min(source.width, point.x)),
        y: Math.max(0, Math.min(source.height, point.y)),
      };
      return next;
    });
  };

  const endDrag = (event: React.PointerEvent) => {
    if (dragRef.current === null) return;
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    dragRef.current = null;
  };

  const nudgeHandle = (index: number, dx: number, dy: number) => {
    setZone((current) => {
      const next = [...current] as Quad;
      next[index] = {
        x: Math.max(0, Math.min(source.width, next[index].x + dx)),
        y: Math.max(0, Math.min(source.height, next[index].y + dy)),
      };
      return next;
    });
  };

  /* -------------------------------------------------- автоматическая раскладка */

  const stopRamp = () => {
    if (rampRef.current !== null) {
      cancelAnimationFrame(rampRef.current);
      rampRef.current = null;
    }
  };

  /**
   * @param limit сколько модулей ставить. Без него скат заполняется целиком;
   *   с ним лишние места остаются свободными — так предлагается ровно то
   *   количество, которое требует расчёт станции.
   */
  const autoPlace = useCallback((limit?: number) => {
    const seats = ordered.length;
    if (seats === 0) {
      setError('Область слишком мала для модулей — расширьте её или уточните размеры ската.');
      return;
    }
    const total = limit ? Math.min(limit, seats) : seats;
    setError(null);
    // Порядок установки идёт от карниза вверх, поэтому «первые N» — это
    // нижние ряды: именно так монтажники и заполняют неполный скат.
    setRemoved(new Set(ordered.slice(total).map((cell) => cell.key)));
    setSelected(null);
    setEditingZone(false);
    setStage('layout');

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      setPlaced(total);
      setPlacing(false);
      return;
    }

    stopRamp();
    setPlacing(true);
    setPlaced(0);

    // Установка идёт от карниза вверх; длительность растёт с числом модулей,
    // но упирается в потолок, иначе на большой крыше ожидание становится долгим.
    const duration = Math.min(1700, 320 + total * 55);
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setPlaced(Math.round(total * progress));
      if (progress < 1) {
        rampRef.current = requestAnimationFrame(step);
      } else {
        rampRef.current = null;
        setPlacing(false);
      }
    };
    rampRef.current = requestAnimationFrame(step);
  }, [ordered]);

  useEffect(() => stopRamp, []);

  // Правка области или ориентации сбрасывает раскладку: старые места больше не годятся.
  useEffect(() => {
    setRemoved(new Set());
    setSelected(null);
  }, [orientation, dims.widthM, dims.slopeM]);

  /* ---------------------------------------------------- клавиатура */

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (stage !== 'layout') return;
    if (event.key === 'Escape') {
      setSelected(null);
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selected) {
      event.preventDefault();
      setRemoved((current) => new Set(current).add(selected));
      setSelected(null);
      return;
    }

    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [1, 0],
      ArrowDown: [-1, 0],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();

    const current = kept.find((cell) => cell.key === selected) ?? kept[0];
    if (!current) return;
    const target = kept.find(
      (cell) => cell.row === current.row + delta[0] && cell.column === current.column + delta[1],
    );
    setSelected((target ?? current).key);
  };

  /* -------------------------------------------------------- загрузка фото */

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Файл больше 10 МБ. Уменьшите изображение и попробуйте снова.');
      return;
    }
    try {
      const prepared = await prepareImage(file);
      setSource({ demo: false, url: prepared.dataUrl, width: prepared.width, height: prepared.height });
      setZone(defaultZone(prepared.width, prepared.height));
      setStage('zone');
      setEditingZone(true);
      setRemoved(new Set());
      setSelected(null);
      setPlaced(0);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось загрузить изображение.');
    }
  };

  const useDemo = () => {
    setSource(DEMO_SOURCE);
    setZone(DEMO_SURFACE.roof);
    setDims({ widthM: DEMO_SURFACE.widthM, slopeM: DEMO_SURFACE.slopeM });
    setStage('zone');
    setEditingZone(true);
    setRemoved(new Set());
    setPlaced(0);
    setError(null);
  };

  /* --------------------------------------------------------- применение */

  const applyToCalculation = () => {
    if (panelCount === 0) return;
    setRoofLayout({
      image: source.url && dataUrlBytes(source.url) < 1_500_000 ? source.url : null,
      scale: null,
      panelCount,
      // Не только размещённые модули, но и сколько их вообще помещается: этим
      // ограничен вариант комплектации «вся крыша».
      capacity: ordered.length,
      areaM2: Number(occupiedM2.toFixed(2)),
      panelWidthMm: panelMm.width,
      panelHeightMm: panelMm.height,
      zone: zone.map((point) => ({ x: Math.round(point.x), y: Math.round(point.y) })),
      roofWidthM: dims.widthM,
      roofSlopeM: dims.slopeM,
      orientation,
      panels: kept.map((cell) => {
        const centre = map((cell.u0 + cell.u1) / 2, (cell.v0 + cell.v1) / 2);
        return {
          id: cell.key,
          left: Math.round(centre.x),
          top: Math.round(centre.y),
          angle: 0,
          orientation,
        };
      }),
    });

    setApplied(true);
    if (onApply) {
      onApply(panelCount);
      return;
    }
    // С отдельной страницы возвращаемся не «куда-нибудь в расчёт», а на тот шаг
    // сценария, которому принадлежит раскладка: иначе итог работы теряется из виду.
    goTo(STEP_ROOF);
    router.push('/calculator');
  };

  const exportScheme = () => {
    const svg = svgRef.current;
    if (!svg) return;
    // Экспорт из SVG: разметка сериализуется как есть, без растрового промежутка.
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'solarcalc-раскладка.svg';
    link.click();
    URL.revokeObjectURL(url);
  };

  /* ------------------------------------------------------------------ вид */

  const zoneTooSmall = quadArea(zone) < source.width * source.height * 0.01;
  const handleRadius = 11 * strokeScale;
  const visibleCells = stage === 'layout' ? kept : [];
  const shownCount = placing ? placed : visibleCells.length;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
      <div className="min-w-0">
        {/* ------------------------------------------------------- панель инструментов */}
        <div className="flex items-center gap-1 overflow-x-auto border border-[var(--rule)] border-b-0 bg-paper-0 px-2 py-2">
          <Tool
            icon={<Frame size={16} />}
            label="Область"
            active={editingZone}
            onClick={() => setEditingZone((value) => !value)}
            hint="Показать и подвинуть углы рабочей области ската"
          />
          <Tool
            icon={<Sparkles size={16} />}
            label="Разместить"
            primary
            onClick={() => autoPlace(recommendedCount ?? undefined)}
            hint="Заполнить область модулями автоматически"
          />
          <span className="mx-1 h-6 w-px shrink-0 bg-[var(--rule)]" aria-hidden />
          <Tool
            icon={<RotateCw size={16} />}
            label={orientation === 'portrait' ? 'Вертикально' : 'Горизонтально'}
            onClick={() =>
              setOrientation((value) => (value === 'portrait' ? 'landscape' : 'portrait'))
            }
            hint="Ориентация модулей на скате"
          />
          <Tool
            icon={<Grid2x2 size={16} />}
            label="Сетка"
            active={showGrid}
            onClick={() => setShowGrid((value) => !value)}
            hint="Показать свободные посадочные места"
          />
          <Tool
            icon={<Trash2 size={16} />}
            label="Убрать"
            disabled={!selected}
            onClick={() => {
              if (!selected) return;
              setRemoved((current) => new Set(current).add(selected));
              setSelected(null);
            }}
            hint="Убрать выбранный модуль — например, там, где мешает дымоход"
          />
          <span className="flex-1" />
          <label className="shrink-0 cursor-pointer rounded-[var(--radius-sm)] px-3 py-2 text-[0.8125rem] text-graphite-600 transition-colors hover:bg-paper-100 hover:text-graphite-900">
            <span className="flex items-center gap-2">
              <ImagePlus size={16} />
              <span className="hidden sm:inline">Своё фото</span>
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => handleFile(event.target.files?.[0])}
            />
          </label>
        </div>

        {/* ------------------------------------------------------------ рабочая область */}
        <div
          ref={frameRef}
          /* Высота ограничена: вертикальный снимок иначе выталкивает панель
             итога и кнопки далеко за нижний край экрана. При упоре в предел SVG
             сам вписывается в кадр, а getScreenCTM продолжает попадать точно. */
          className="relative max-h-[68vh] border border-[var(--rule)] bg-graphite-900"
          style={{ aspectRatio: `${source.width} / ${source.height}` }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${source.width} ${source.height}`}
            className="block h-full w-full touch-none focus:outline-none"
            tabIndex={0}
            role="application"
            aria-label="Рабочая область: скат крыши и раскладка солнечных модулей"
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
          >
            {source.demo ? (
              <RoofSurface />
            ) : (
              <image
                href={source.url ?? ''}
                x="0"
                y="0"
                width={source.width}
                height={source.height}
                preserveAspectRatio="none"
              />
            )}

            {/* затемнение вне области — взгляд собирается на скате */}
            {(editingZone || stage === 'layout') && (
              <path
                d={`M0,0H${source.width}V${source.height}H0Z M${zone
                  .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                  .join('L')}Z`}
                fillRule="evenodd"
                fill="rgba(13,19,16,0.22)"
                pointerEvents="none"
              />
            )}

            <RoofZoneOutline quad={zone} strokeScale={strokeScale} />

            {showGrid && stage === 'layout' && !placing && (
              <RoofGrid
                map={map}
                cells={ordered.filter((cell) => removed.has(cell.key))}
                strokeScale={strokeScale}
              />
            )}

            <RoofArray
              map={map}
              cells={visibleCells}
              visible={shownCount}
              selected={selected}
              onSelect={(key) => setSelected((current) => (current === key ? null : key))}
              strokeScale={strokeScale}
            />

            {source.demo && <RoofSurfaceTop />}

            {/* ручки области */}
            {editingZone &&
              zone.map((point, index) => (
                <g key={index}>
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={handleRadius * 2.2}
                    fill="transparent"
                    className="cursor-grab"
                    onPointerDown={onHandleDown(index)}
                  />
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={handleRadius}
                    fill="var(--color-paper-0)"
                    stroke="var(--color-green-600)"
                    strokeWidth={3 * strokeScale}
                    tabIndex={0}
                    role="button"
                    aria-label={`${ZONE_LABELS[index]} угол области. Стрелки — сдвинуть`}
                    className="cursor-grab focus:outline-none"
                    onPointerDown={onHandleDown(index)}
                    onKeyDown={(event) => {
                      const shift = event.shiftKey ? 24 : 6;
                      const moves: Record<string, [number, number]> = {
                        ArrowLeft: [-shift, 0],
                        ArrowRight: [shift, 0],
                        ArrowUp: [0, -shift],
                        ArrowDown: [0, shift],
                      };
                      const move = moves[event.key];
                      if (!move) return;
                      event.preventDefault();
                      nudgeHandle(index, move[0] * strokeScale, move[1] * strokeScale);
                    }}
                  />
                </g>
              ))}
          </svg>

          {/* ------------------------------------------------------------- накладки */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 md:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Overlay>
                {num(dims.widthM, 1)} × {num(dims.slopeM, 1)} м · {num(roofM2, 0)} м² ската
              </Overlay>
              {result && (
                <Overlay>
                  уклон {num(result.tilt.used_tilt, 0)}° · {azimuth(result.tilt.azimuth)}
                </Overlay>
              )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-2">
              <Overlay>
                {stage === 'layout'
                  ? `${panelCount} ${panelsWord(panelCount)} · ${num(occupiedM2, 1)} м²`
                  : 'Подведите углы к краям ската'}
              </Overlay>
              {selected && (
                <Overlay tone="green">
                  ряд {(kept.find((c) => c.key === selected)?.row ?? 0) + 1} · модуль{' '}
                  {panelMm.powerW} Вт
                </Overlay>
              )}
            </div>
          </div>

          {/* строка хода раскладки */}
          {placing && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
              <span className="numeric rounded-[var(--radius-sm)] bg-graphite-900/85 px-4 py-2 text-[0.8125rem] text-paper-50">
                Проектируем размещение… {placed} / {visibleCells.length}
              </span>
            </div>
          )}

        </div>

        {source.demo && (
          <p className="type-small mt-3 text-graphite-500">
            Показан демонстрационный скат: дымоход на нём занимает одно место — уберите этот
            модуль кнопкой «Убрать». Загрузите своё фото, чтобы посчитать вашу крышу.
          </p>
        )}

        {error && (
          <Note level="danger" className="mt-4">
            {error}
          </Note>
        )}
        {zoneTooSmall && !error && (
          <Note level="warning" className="mt-4">
            Область слишком мала — раздвиньте углы по краям ската.
          </Note>
        )}

        {/* ------------------------------------------------------------ размеры ската */}
        <div className="mt-4 grid gap-4 border border-[var(--rule)] bg-paper-0 p-4 sm:grid-cols-2">
          <Field
            label="Ширина ската"
            value={dims.widthM}
            onChange={(value) => setDims((d) => ({ ...d, widthM: value }))}
            hint="вдоль конька"
          />
          <Field
            label="Длина ската"
            value={dims.slopeM}
            onChange={(value) => setDims((d) => ({ ...d, slopeM: value }))}
            hint="по уклону, от конька до карниза"
          />
          <p className="type-small text-graphite-500 sm:col-span-2">
            Два размера задают масштаб: по ним считаются площадь, число модулей и мощность.
            Достаточно измерить рулеткой или взять из проекта дома.
          </p>
        </div>
      </div>

      {/* ------------------------------------------------------------------ итог */}
      <aside className="flex flex-col gap-4 xl:sticky xl:top-28">
        <div className="border border-[var(--rule)] bg-paper-0">
          <div className="border-b border-[var(--rule)] px-5 py-3">
            <span className="type-index text-graphite-500">Проект раскладки</span>
          </div>

          <div className="px-5 py-5">
            <div className="type-index text-graphite-500">
              {stage === 'layout' ? 'Мощность массива' : 'Поместится на скате'}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="type-figure text-green-700">{num(arrayKw, 2)}</span>
              <span className="type-small text-graphite-500">кВт</span>
            </div>

            <dl className="mt-5">
              <Row
                term={stage === 'layout' ? 'Модулей' : 'Свободных мест'}
                value={`${previewCount} ${panelsWord(previewCount)}`}
              />
              <Row term="Занятая площадь" value={`${num(occupiedM2, 1)} м²`} note={`из ${num(roofM2, 0)} м²`} />
              <Row term="Выработка" value={`${num(annualKwh, 0)} кВт·ч`} note="в год" />
              {coverage !== null && (
                <Row term="Покрытие потребления" value={`${num(coverage, 0)} %`} />
              )}
              {needed !== null && (
                <Row
                  term="Нужно по расчёту"
                  value={`${needed} ${panelsWord(needed)}`}
                  note={result ? `${num(result.array.power_kw, 2)} кВт` : 'предварительно'}
                />
              )}
            </dl>

            {stage === 'layout' && needed !== null && panelCount > 0 && panelCount < needed && (
              <Note level="warning" className="mt-4">
                Модулей меньше, чем требует расчёт: станция закроет меньшую долю потребления.
              </Note>
            )}

            <div className="mt-5 flex flex-col gap-2">
              {stage === 'layout' ? (
                <Button size="md" full disabled={panelCount === 0} onClick={applyToCalculation}>
                  {applied ? <Check size={15} /> : null}
                  {embedded ? 'Взять эту раскладку' : 'Подобрать оборудование'}
                </Button>
              ) : needed !== null && needed < ordered.length ? (
                <>
                  {/* Два разных намерения: закрыть свой расход — или использовать
                      скат целиком. Выбор явный, потому что цифры у них разные. */}
                  <Button size="md" full onClick={() => autoPlace(needed)}>
                    <Sparkles size={15} />
                    Разместить {needed} {panelsWord(needed)}
                  </Button>
                  <Button variant="quiet" size="md" full onClick={() => autoPlace()}>
                    Заполнить скат целиком — {ordered.length}
                  </Button>
                </>
              ) : (
                <Button size="md" full disabled={previewCount === 0} onClick={() => autoPlace()}>
                  <Sparkles size={15} />
                  Разместить модули
                </Button>
              )}
              <Button
                variant="quiet"
                size="md"
                full
                disabled={panelCount === 0}
                onClick={exportScheme}
              >
                <Download size={15} />
                Скачать схему
              </Button>
            </div>
          </div>
        </div>

        {!result && (
          <p className="type-small text-graphite-500">
            Пока станция не посчитана, берётся типовой модуль 550 Вт, а выработка оценивается по
            приходу солнца для вашей точки. После расчёта подставятся точные значения.
          </p>
        )}

        {source.demo && (
          <button
            type="button"
            onClick={useDemo}
            className="type-small text-left text-graphite-500 underline-offset-4 transition-colors hover:text-graphite-800 hover:underline"
          >
            Сбросить пример
          </button>
        )}
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------- мелочи вида */

const ZONE_LABELS = ['Дальний левый', 'Дальний правый', 'Ближний правый', 'Ближний левый'];

function azimuth(value: number): string {
  const abs = Math.abs(value);
  if (abs <= 22) return 'юг';
  if (abs <= 67) return value < 0 ? 'юго-восток' : 'юго-запад';
  if (abs <= 112) return value < 0 ? 'восток' : 'запад';
  return 'север';
}

/** Накладка на снимке: тёмная плашка, читаемая на любой фотографии. */
function Overlay({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'green';
}) {
  return (
    <span
      className={cn(
        'numeric rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[0.75rem] leading-none',
        tone === 'green'
          ? 'bg-green-600/90 text-paper-0'
          : 'bg-graphite-900/78 text-paper-100',
      )}
    >
      {children}
    </span>
  );
}

function Tool({
  icon,
  label,
  onClick,
  active,
  disabled,
  primary,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  primary?: boolean;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      /* Подпись скрыта на узком экране, поэтому имя задаётся явно: иначе у
         кнопки остаётся только иконка и она оказывается безымянной для скринридера. */
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'flex shrink-0 items-center gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-[0.8125rem] transition-colors duration-200',
        'disabled:pointer-events-none disabled:opacity-35',
        primary
          ? 'bg-green-600 text-paper-0 hover:bg-green-700'
          : active
            ? 'bg-green-50 text-green-800'
            : 'text-graphite-600 hover:bg-paper-100 hover:text-graphite-900',
      )}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function Row({ term, value, note }: { term: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] py-2.5 last:border-0">
      <dt className="type-body text-graphite-500">{term}</dt>
      <dd className="shrink-0 text-right">
        <span className="numeric block text-[0.9375rem] whitespace-nowrap text-graphite-900">
          {value}
        </span>
        {note && <span className="type-small block whitespace-nowrap text-graphite-400">{note}</span>}
      </dd>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  hint: string;
}) {
  return (
    <label className="block">
      <span className="type-index text-graphite-500">{label}</span>
      <span className="relative mt-2 block">
        <input
          type="number"
          min={1}
          max={60}
          step={0.1}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next) && next > 0) onChange(next);
          }}
          className="numeric h-11 w-full rounded-[var(--radius-md)] border border-[var(--rule)] bg-paper-50 px-4 pr-8 text-right text-graphite-900 focus:border-green-600 focus:shadow-[inset_0_-2px_0_var(--color-green-600)] focus:outline-none"
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[0.8125rem] text-graphite-500">
          м
        </span>
      </span>
      <span className="type-small mt-1.5 block text-graphite-400">{hint}</span>
    </label>
  );
}
