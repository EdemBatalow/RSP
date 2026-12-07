'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import * as api from '@/lib/api';
import {
  DEFAULT_BACKUP_HOURS,
  DEFAULT_ESSENTIAL_LOAD_W,
  SIZING_STRATEGY,
  SYSTEM_HAS_ARRAY,
  SYSTEM_PERFORMANCE_RATIO,
  designPoint,
  essentialLoad,
  requiredArrayKw,
} from '@/lib/calculations';
import {
  HOUSE_PRESETS,
  flatProfile,
  normalize,
  presetProfile,
  profileFromDevices,
  rescale,
  summarize,
} from '@/lib/consumption';
import type { LoadMode, Profile } from '@/lib/consumption';
import type {
  CalculationRequest,
  CalculationResult,
  Configuration,
  Chemistry,
  DeviceInput,
  EquipmentSelection,
  RoofLayout,
  SystemType,
  TiltResponse,
} from '@/lib/types';

/**
 * Состояние сценария расчёта.
 *
 * Хранилище держит только введённое пользователем и ответы сервера. Всё
 * производное — профиль потребления, предварительная оценка мощности — считается
 * функциями расчётного слоя (`lib/consumption`, `lib/calculations`) и здесь
 * только вызывается: формулы не должны жить ни в компонентах, ни в store.
 *
 * Сценарий состоит из восьми экранов. Шесть ведут к результату — именно их
 * считает индикатор прогресса. Седьмой и восьмой — продолжение: комплектация и
 * готовый проект появляются тогда, когда есть что комплектовать.
 */

export const STEP_LOAD = 1;
export const STEP_PLACE = 2;
export const STEP_SUN = 3;
export const STEP_ROOF = 4;
export const STEP_SYSTEM = 5;
export const STEP_RESULT = 6;
export const STEP_EQUIPMENT = 7;
export const STEP_PROJECT = 8;

interface CalculatorState {
  /* --- 01 потребление --- */
  loadMode: LoadMode;
  presetSlug: string | null;
  averageMonthlyKwh: number;
  monthly: number[];
  devices: DeviceInput[];

  /* --- 02 дом и локация --- */
  regionSlug: string | null;
  regionName: string | null;
  latitude: number | null;
  longitude: number | null;

  /* --- 03 солнце: ориентация ската --- */
  azimuth: number;
  useOptimalTilt: boolean;
  tilt: number;
  tiltData: TiltResponse | null;
  tiltLoading: boolean;

  /* --- 04 крыша --- */
  roofLayout: RoofLayout | null;
  /** Число модулей, которое пользователь утвердил в редакторе вопреки расчёту. */
  panelCountOverride: number | null;

  /* --- 05 система --- */
  systemType: SystemType;
  chemistry: Chemistry;
  autonomyDays: number;
  /** Сколько часов важные приборы работают от аккумуляторов при отключении сети. */
  backupHours: number;
  /** Средняя мощность важных приборов, Вт — если они не отмечены в списке приборов. */
  essentialLoadW: number;
  tariff: number;

  /* --- 05/07 оборудование: модели, выбранные вручную вместо подобранных --- */
  panelId: number | null;
  inverterId: number | null;
  batteryId: number | null;
  /** Число аккумуляторов в блоке резерва; null — подобрать автоматически. */
  batteryCount: number | null;

  /* --- 06–08 результат --- */
  result: CalculationResult | null;
  selection: EquipmentSelection | null;
  configurations: Configuration[] | null;
  configKey: string | null;
  configuring: boolean;
  /** Вступление итогового экрана уже проигрывали в этом сеансе. */
  projectIntroSeen: boolean;
  /** Слепок исходных данных на момент расчёта — по нему видно, что он устарел. */
  resultSignature: string | null;

  /* --- служебное --- */
  step: number;
  maxStep: number;
  loading: boolean;
  error: string | null;
  projectId: string | null;

  /* --- действия --- */
  setLoadMode: (mode: LoadMode) => void;
  applyPreset: (slug: string) => void;
  setAverageMonthly: (value: number) => void;
  setMonth: (index: number, value: number) => void;
  setMonthly: (values: number[]) => void;

  addDevice: (device: Omit<DeviceInput, 'id'>) => void;
  updateDevice: (id: string, patch: Partial<DeviceInput>) => void;
  removeDevice: (id: string) => void;
  clearDevices: () => void;

  setRegion: (slug: string, name: string, latitude: number, longitude: number) => void;
  setCoordinates: (latitude: number, longitude: number) => void;

  setAzimuth: (value: number) => void;
  setUseOptimalTilt: (value: boolean) => void;
  setTilt: (value: number) => void;
  loadTilt: () => Promise<void>;

  setRoofLayout: (layout: RoofLayout | null) => void;
  setPanelCountOverride: (value: number | null) => void;

  setSystemType: (value: SystemType) => void;
  setChemistry: (value: Chemistry) => void;
  setAutonomyDays: (value: number) => void;
  setBackupHours: (value: number) => void;
  setEssentialLoadW: (value: number) => void;
  setTariff: (value: number) => void;
  setPanelId: (value: number | null) => void;
  setInverterId: (value: number | null) => void;
  setBatteryId: (value: number | null) => void;
  setBatteryCount: (value: number | null) => void;

  loadConfigurations: (force?: boolean) => Promise<void>;
  chooseConfiguration: (key: string) => void;
  markProjectIntroSeen: () => void;
  replaceComponent: (kind: ComponentKind, id: number) => Promise<void>;
  activeConfiguration: () => Configuration | null;

  goTo: (step: number) => void;
  reset: () => void;

  /* --- производные --- */
  profile: () => Profile;
  /** Оценка станции до ответа сервера — по тем же формулам, но на клиенте. */
  preview: () => Preview;
  hasPlace: () => boolean;
  /** В системе есть солнечные панели — нужны шаги «Солнце» и «Крыша». */
  hasArray: () => boolean;
  /** Мощность важных приборов для расчёта: по отмеченным приборам или заданная вручную. */
  effectiveEssentialLoad: () => number;
  /** Важные приборы отмечены в списке — мощность считается по ним. */
  essentialFromDevices: () => boolean;
  canCalculate: () => boolean;
  /** Данные правились после расчёта — показанный результат больше не про них. */
  isStale: () => boolean;

  /** Запрос к расчётному ядру из текущего состояния — один на все вызовы. */
  request: () => CalculationRequest;
  runCalculation: () => Promise<CalculationResult | null>;
}

export type ComponentKind = 'panels' | 'inverter' | 'batteries';

export interface Preview {
  /** Пиковые солнечные часы в расчётный период, кВт·ч/м² в сутки. */
  poa: number | null;
  designMonth: number | null;
  designDailyKwh: number;
  performanceRatio: number;
  requiredKw: number | null;
  panelCount: number | null;
  panelPowerW: number;
}

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

/** Модуль по умолчанию: тот же, что берёт бэкенд, пока каталог не выбран. */
const DEFAULT_PANEL_W = 550;

const DEFAULT_PRESET = HOUSE_PRESETS[1];

/**
 * Всё, что влияет на ответ сервера. Расхождение слепка с текущим состоянием
 * означает, что показанная станция посчитана по другим данным.
 */
function signatureOf(state: CalculatorState): string {
  return JSON.stringify([
    state.monthly,
    state.regionSlug,
    state.latitude,
    state.longitude,
    state.azimuth,
    state.useOptimalTilt,
    state.tilt,
    state.systemType,
    state.chemistry,
    state.autonomyDays,
    state.backupHours,
    state.effectiveEssentialLoad(),
    state.tariff,
    state.panelId,
    state.inverterId,
    state.batteryId,
    state.batteryCount,
    state.panelCountOverride,
  ]);
}

const INITIAL = {
  loadMode: 'typical' as LoadMode,
  presetSlug: DEFAULT_PRESET.slug as string | null,
  averageMonthlyKwh: DEFAULT_PRESET.averageMonthlyKwh,
  monthly: presetProfile(DEFAULT_PRESET),
  devices: [] as DeviceInput[],

  regionSlug: 'simferopol' as string | null,
  regionName: 'Симферополь' as string | null,
  latitude: 44.95 as number | null,
  longitude: 34.1 as number | null,

  azimuth: 0,
  useOptimalTilt: true,
  tilt: 30,
  tiltData: null as TiltResponse | null,
  tiltLoading: false,

  roofLayout: null as RoofLayout | null,
  panelCountOverride: null as number | null,

  systemType: 'hybrid' as SystemType,
  chemistry: 'AGM' as Chemistry,
  autonomyDays: 2,
  backupHours: DEFAULT_BACKUP_HOURS,
  essentialLoadW: DEFAULT_ESSENTIAL_LOAD_W,
  tariff: 6,
  panelId: null as number | null,
  inverterId: null as number | null,
  batteryId: null as number | null,
  batteryCount: null as number | null,

  result: null as CalculationResult | null,
  selection: null as EquipmentSelection | null,
  resultSignature: null as string | null,
  configurations: null as Configuration[] | null,
  configKey: null as string | null,
  configuring: false,
  projectIntroSeen: false,

  step: STEP_LOAD,
  maxStep: STEP_LOAD,
  loading: false,
  error: null as string | null,
  projectId: null as string | null,
};

export const useCalculator = create<CalculatorState>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      /* ------------------------------------------------------ потребление */

      setLoadMode: (loadMode) => {
        const state = get();
        // Переключение способа ввода не должно терять введённое: профиль
        // переносится в новый режим, а не сбрасывается в значение по умолчанию.
        if (loadMode === 'devices') {
          set({ loadMode, monthly: profileFromDevices(state.devices) });
          return;
        }
        if (loadMode === 'average') {
          set({ loadMode, monthly: flatProfile(state.averageMonthlyKwh) });
          return;
        }
        set({ loadMode });
      },

      applyPreset: (slug) => {
        const preset = HOUSE_PRESETS.find((item) => item.slug === slug);
        if (!preset) return;
        set({
          presetSlug: slug,
          averageMonthlyKwh: preset.averageMonthlyKwh,
          monthly: presetProfile(preset),
        });
      },

      setAverageMonthly: (value) => {
        const state = get();
        const averageMonthlyKwh = Math.max(0, value);
        set({
          averageMonthlyKwh,
          // В режиме среднего график ровный; в остальных сохраняем форму года.
          monthly:
            state.loadMode === 'average'
              ? flatProfile(averageMonthlyKwh)
              : rescale(state.monthly, averageMonthlyKwh),
        });
      },

      setMonth: (index, value) =>
        set((state) => {
          const monthly = [...state.monthly];
          monthly[index] = Math.max(0, Math.round(value * 10) / 10);
          const annual = monthly.reduce((sum, item) => sum + item, 0);
          return { monthly, averageMonthlyKwh: annual / 12, presetSlug: null };
        }),

      setMonthly: (values) => {
        const monthly = normalize(values);
        const annual = monthly.reduce((sum, item) => sum + item, 0);
        set({ monthly, averageMonthlyKwh: annual / 12, presetSlug: null });
      },

      /* ---------------------------------------------------------- приборы */

      addDevice: (device) =>
        set((state) => {
          const devices = [...state.devices, { ...device, id: uid() }];
          return { devices, monthly: profileFromDevices(devices) };
        }),

      updateDevice: (id, patch) =>
        set((state) => {
          const devices = state.devices.map((device) =>
            device.id === id ? { ...device, ...patch } : device,
          );
          return { devices, monthly: profileFromDevices(devices) };
        }),

      removeDevice: (id) =>
        set((state) => {
          const devices = state.devices.filter((device) => device.id !== id);
          return { devices, monthly: profileFromDevices(devices) };
        }),

      clearDevices: () => set({ devices: [], monthly: profileFromDevices([]) }),

      /* --------------------------------------------------------- локация */

      setRegion: (regionSlug, regionName, latitude, longitude) =>
        set({ regionSlug, regionName, latitude, longitude, tiltData: null }),

      setCoordinates: (latitude, longitude) =>
        set({ latitude, longitude, regionSlug: null, regionName: null, tiltData: null }),

      /* ----------------------------------------------------------- солнце */

      setAzimuth: (azimuth) => set({ azimuth }),
      setUseOptimalTilt: (useOptimalTilt) => set({ useOptimalTilt }),
      setTilt: (tilt) => set({ tilt }),

      loadTilt: async () => {
        const state = get();
        if (!state.hasPlace()) return;
        set({ tiltLoading: true });
        try {
          const tiltData = await api.calculateTilt({
            region_slug: state.regionSlug,
            latitude: state.regionSlug ? null : state.latitude,
            longitude: state.regionSlug ? null : state.longitude,
            tilt: state.useOptimalTilt ? null : state.tilt,
            azimuth: state.azimuth,
          });
          set({ tiltData, tiltLoading: false, error: null });
        } catch (error) {
          set({
            tiltLoading: false,
            error:
              error instanceof api.ApiError
                ? error.message
                : 'Не удалось получить данные по солнцу для этой точки.',
          });
        }
      },

      /* ----------------------------------------------------------- крыша */

      setRoofLayout: (roofLayout) => set({ roofLayout }),
      setPanelCountOverride: (panelCountOverride) => set({ panelCountOverride }),

      /* --------------------------------------------------------- система */

      setSystemType: (systemType) => set({ systemType }),
      setChemistry: (chemistry) => set({ chemistry }),
      setAutonomyDays: (autonomyDays) => set({ autonomyDays }),
      setBackupHours: (backupHours) => set({ backupHours }),
      setEssentialLoadW: (essentialLoadW) =>
        set({ essentialLoadW: Math.max(50, Math.min(20000, Math.round(essentialLoadW) || 0)) }),
      setTariff: (tariff) => set({ tariff: Math.max(0.5, tariff) }),
      setPanelId: (panelId) => set({ panelId }),
      setInverterId: (inverterId) => set({ inverterId }),
      setBatteryId: (batteryId) => set({ batteryId }),
      setBatteryCount: (batteryCount) => set({ batteryCount }),

      /* -------------------------------------------------------- навигация */

      goTo: (step) =>
        set((state) => ({
          step,
          maxStep: Math.max(state.maxStep, step),
          error: null,
        })),

      reset: () => set({ ...INITIAL, monthly: presetProfile(DEFAULT_PRESET), devices: [] }),

      /* ------------------------------------------------------ производные */

      profile: () => summarize(get().monthly),

      preview: () => {
        const state = get();
        const profile = summarize(state.monthly);
        const performanceRatio = SYSTEM_PERFORMANCE_RATIO[state.systemType];
        const panelPowerW = state.result?.array.panel_power_w ?? DEFAULT_PANEL_W;
        const monthlyPoa = state.tiltData?.monthly_poa ?? null;

        if (!monthlyPoa || !SYSTEM_HAS_ARRAY[state.systemType]) {
          return {
            poa: null,
            designMonth: null,
            designDailyKwh: profile.dailyKwh,
            performanceRatio,
            requiredKw: null,
            panelCount: null,
            panelPowerW,
          };
        }

        const point = designPoint(
          monthlyPoa,
          profile.monthly,
          SIZING_STRATEGY[state.systemType],
        );
        const requiredKw = requiredArrayKw(point.dailyKwh, point.poa, performanceRatio);

        return {
          poa: point.poa,
          designMonth: point.month,
          designDailyKwh: point.dailyKwh,
          performanceRatio,
          requiredKw,
          panelCount: Math.max(1, Math.ceil((requiredKw * 1000) / panelPowerW)),
          panelPowerW,
        };
      },

      hasPlace: () => {
        const state = get();
        return Boolean(state.regionSlug) || (state.latitude !== null && state.longitude !== null);
      },

      hasArray: () => SYSTEM_HAS_ARRAY[get().systemType],

      essentialFromDevices: () => {
        const state = get();
        return state.loadMode === 'devices' && state.devices.some((device) => device.essential);
      },

      effectiveEssentialLoad: () => {
        const state = get();
        if (state.essentialFromDevices()) return Math.max(50, essentialLoad(state.devices));
        return state.essentialLoadW;
      },

      canCalculate: () => {
        const state = get();
        return summarize(state.monthly).annualKwh > 0 && state.hasPlace();
      },

      isStale: () => {
        const state = get();
        if (!state.result || !state.resultSignature) return false;
        return signatureOf(state) !== state.resultSignature;
      },

      /* ----------------------------------------------------------- расчёт */

      request: () => {
        const state = get();
        return {
          // Профиль по месяцам — единственный источник потребления: любой
          // способ ввода уже приведён к нему на первом шаге.
          monthly_consumption_kwh: summarize(state.monthly).monthly,
          devices: null,
          manual_daily_kwh: null,
          autonomy_days: state.autonomyDays,
          backup_hours: state.backupHours,
          essential_load_w: state.effectiveEssentialLoad(),
          system_type: state.systemType,
          battery_chemistry: state.chemistry,
          region_slug: state.regionSlug,
          latitude: state.regionSlug ? null : state.latitude,
          longitude: state.regionSlug ? null : state.longitude,
          roof: {
            azimuth: state.azimuth,
            tilt: state.useOptimalTilt ? null : state.tilt,
          },
          panel_id: state.panelId,
          inverter_id: state.inverterId,
          battery_id: state.batteryId,
          battery_count: state.batteryCount,
          panel_count_override: state.panelCountOverride,
          tariff_rub_kwh: state.tariff,
        };
      },

      runCalculation: async () => {
        const state = get();
        if (!state.canCalculate()) {
          set({ error: 'Укажите потребление и расположение дома.' });
          return null;
        }

        set({ loading: true, error: null });
        try {
          const result = await api.calculate(state.request());
          set({
            result,
            loading: false,
            resultSignature: signatureOf(get()),
            // Комплекты собраны под прежнюю станцию — они устарели вместе с ней.
            configurations: null,
          });
          return result;
        } catch (error) {
          set({
            loading: false,
            error:
              error instanceof api.ApiError
                ? error.message
                : 'Не удалось выполнить расчёт с этими данными.',
          });
          return null;
        }
      },

      /* ------------------------------------------------------ комплектация */

      loadConfigurations: async (force = false) => {
        const state = get();
        if (!state.result) return;
        if (state.configurations && !force) return;
        if (state.configuring) return;

        set({ configuring: true, error: null });
        try {
          const configurations = await api.getConfigurations({
            calculation: state.request(),
            // Ёмкость ската — не число размещённых модулей, а сколько их вообще
            // помещается: именно она ограничивает вариант «вся крыша».
            roof_capacity_panels: state.roofLayout?.capacity ?? null,
            panel_id: state.panelId,
            inverter_id: state.inverterId,
            battery_id: state.batteryId,
          });

          const previous = state.configKey;
          const active =
            configurations.find((item) => item.key === previous) ??
            configurations.find((item) => item.recommended) ??
            configurations[0] ??
            null;

          set({
            configurations,
            configuring: false,
            configKey: active?.key ?? null,
            selection: active?.selection ?? null,
          });
        } catch (error) {
          set({
            configuring: false,
            error:
              error instanceof api.ApiError
                ? error.message
                : 'Не удалось собрать комплект под эти параметры.',
          });
        }
      },

      // Флаг не сохраняется между сеансами: сборка проекта — часть впечатления
      // от результата, и при новом визите её стоит показать снова, но ровно раз.
      markProjectIntroSeen: () => set({ projectIntroSeen: true }),

      chooseConfiguration: (key) => {
        const state = get();
        const chosen = state.configurations?.find((item) => item.key === key);
        if (!chosen) return;
        set({ configKey: key, selection: chosen.selection });
      },

      replaceComponent: async (kind, id) => {
        // Ручной выбор модели — это новые исходные данные для подбора, поэтому
        // варианты пересобираются целиком: у другой панели другое количество,
        // другая площадь и другая цена всего комплекта.
        if (kind === 'panels') set({ panelId: id });
        if (kind === 'inverter') set({ inverterId: id });
        if (kind === 'batteries') set({ batteryId: id });

        // Любая модель меняет и расчёт: панель — число модулей, инвертор —
        // напряжение шины, аккумулятор — состав блока и часы резерва.
        await get().runCalculation();
        await get().loadConfigurations(true);
      },

      activeConfiguration: () => {
        const state = get();
        if (!state.configurations) return null;
        return (
          state.configurations.find((item) => item.key === state.configKey) ??
          state.configurations.find((item) => item.recommended) ??
          state.configurations[0] ??
          null
        );
      },
    }),
    {
      name: 'solarcalc.calculator',
      // Второй сценарий несовместим с сохранённым состоянием первого: там был
      // другой набор шагов и потребление хранилось иначе. Прежний прогресс не
      // мигрируем — восстанавливать неполные данные хуже, чем начать заново.
      version: 2,
      migrate: () => ({ ...INITIAL, monthly: presetProfile(DEFAULT_PRESET) }),
      partialize: (state) => ({
        loadMode: state.loadMode,
        presetSlug: state.presetSlug,
        averageMonthlyKwh: state.averageMonthlyKwh,
        monthly: state.monthly,
        devices: state.devices,
        regionSlug: state.regionSlug,
        regionName: state.regionName,
        latitude: state.latitude,
        longitude: state.longitude,
        azimuth: state.azimuth,
        useOptimalTilt: state.useOptimalTilt,
        tilt: state.tilt,
        roofLayout: state.roofLayout,
        panelCountOverride: state.panelCountOverride,
        systemType: state.systemType,
        chemistry: state.chemistry,
        autonomyDays: state.autonomyDays,
        backupHours: state.backupHours,
        essentialLoadW: state.essentialLoadW,
        tariff: state.tariff,
        panelId: state.panelId,
        inverterId: state.inverterId,
        batteryId: state.batteryId,
        batteryCount: state.batteryCount,
        result: state.result,
        configKey: state.configKey,
        selection: state.selection,
        resultSignature: state.resultSignature,
        step: state.step,
        maxStep: state.maxStep,
        projectId: state.projectId,
      }),
    },
  ),
);
