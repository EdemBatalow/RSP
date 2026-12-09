/** Тонкий клиент REST API. Вся бизнес-логика живёт на бэкенде. */

import type {
  AppliancePreset,
  Configuration,
  AuthToken,
  Battery,
  BatteryTypeInfo,
  CalculationRequest,
  CalculationResult,
  Chemistry,
  EquipmentSelection,
  Inverter,
  Project,
  ProjectSummary,
  Region,
  SolarPanel,
  SystemType,
  SystemTypeInfo,
  TiltResponse,
  User,
} from './types';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:8000';

const API_V1 = `${API_BASE}/api/v1`;
const TOKEN_KEY = 'solarcalc.token';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Машиночитаемый код из тела ошибки: VALIDATION_ERROR, NOT_FOUND, CONFLICT… */
    readonly code?: string,
    /** Совпадает с заголовком X-Request-ID и записью в журнале сервера. */
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Единый формат ошибки API: {"error": {code, message, details, requestId, timestamp}}. */
interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ field: string; issue: string }>;
    requestId?: string;
  };
}

function toApiError(payload: unknown, status: number): ApiError {
  const error = (payload as ErrorPayload | null)?.error;
  if (!error) return new ApiError('Не удалось выполнить запрос', status);
  const issue = error.details?.[0]?.issue;
  // Для ошибок валидации конкретное замечание полезнее общего заголовка.
  let message =
    issue && (error.code === 'VALIDATION_ERROR' || error.code === 'MALFORMED_JSON')
      ? issue
      : (error.message ?? 'Не удалось выполнить запрос');
  if (status >= 500 && error.requestId) message = `${message} Код запроса: ${error.requestId}`;
  return new ApiError(message, status, error.code, error.requestId);
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* приватный режим браузера — работаем без сохранения сессии */
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_V1}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('Сервер расчёта недоступен. Проверьте соединение и повторите.', 0);
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? (JSON.parse(text) as unknown) : null;
  } catch {
    // Прокси или сервер вернули не JSON (например, HTML страницы 502).
    if (response.ok) throw new ApiError('Сервер вернул некорректный ответ', response.status);
  }

  if (!response.ok) throw toApiError(payload, response.status);

  return payload as T;
}

/* --- расчёт --- */

export const calculate = (payload: CalculationRequest) =>
  request<CalculationResult>('/calculate', { method: 'POST', body: JSON.stringify(payload) });

export const calculateTilt = (payload: {
  region_slug?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  tilt?: number | null;
  azimuth: number;
}) => request<TiltResponse>('/calculate/tilt', { method: 'POST', body: JSON.stringify(payload) });

/* --- справочники --- */

export const getRegions = (search?: string) =>
  request<Region[]>(`/reference/regions${search ? `?search=${encodeURIComponent(search)}` : ''}`);

export const getAppliances = () => request<AppliancePreset[]>('/reference/appliances');

export const getSystemTypes = () => request<SystemTypeInfo[]>('/reference/system-types');

export const getBatteryTypes = () => request<BatteryTypeInfo[]>('/reference/battery-types');

/* --- оборудование --- */

export const getPanels = (includeInactive = false) =>
  request<SolarPanel[]>(`/equipment/panels?include_inactive=${includeInactive}`);

export const getInverters = (includeInactive = false) =>
  request<Inverter[]>(`/equipment/inverters?include_inactive=${includeInactive}`);

export const getBatteries = (includeInactive = false) =>
  request<Battery[]>(`/equipment/batteries?include_inactive=${includeInactive}`);

export const selectEquipment = (payload: {
  pv_power_kw: number;
  battery_usable_kwh: number;
  inverter_power_kw: number;
  surge_power_kw?: number;
  system_type: SystemType;
  system_voltage: number;
  chemistry?: Chemistry | null;
  panel_id?: number | null;
  inverter_id?: number | null;
  battery_id?: number | null;
}) =>
  request<EquipmentSelection>('/equipment/select', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

/**
 * Готовые варианты комплектации под один и тот же дом. Сервер сам прогоняет
 * расчёт для каждого варианта — на клиенте ничего не пересчитывается.
 */
export const getConfigurations = (payload: {
  calculation: CalculationRequest;
  roof_capacity_panels?: number | null;
  panel_id?: number | null;
  inverter_id?: number | null;
  battery_id?: number | null;
}) =>
  request<Configuration[]>('/equipment/configurations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

/* --- авторизация --- */

export const register = (payload: { email: string; password: string; full_name?: string }) =>
  request<AuthToken>('/auth/register', { method: 'POST', body: JSON.stringify(payload) });

export const login = (payload: { email: string; password: string }) =>
  request<AuthToken>('/auth/login', { method: 'POST', body: JSON.stringify(payload) });

export const getMe = () => request<User>('/auth/me');

/* --- проекты --- */

export const getProjects = () => request<ProjectSummary[]>('/projects');

export const getProject = (id: string) => request<Project>(`/projects/${id}`);

export const createProject = (payload: {
  title: string;
  input_data: Record<string, unknown>;
  calculation_result?: unknown;
  equipment_selection?: unknown;
  roof_layout?: unknown;
}) => request<Project>('/projects', { method: 'POST', body: JSON.stringify(payload) });

export const updateProject = (id: string, payload: Record<string, unknown>) =>
  request<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });

export const duplicateProject = (id: string) =>
  request<Project>(`/projects/${id}/duplicate`, { method: 'POST' });

export const deleteProject = (id: string) =>
  request<void>(`/projects/${id}`, { method: 'DELETE' });

/* --- админка --- */

export const adminStats = () =>
  request<{ panels: number; inverters: number; batteries: number; projects: number; users: number }>(
    '/admin/stats',
  );

export const adminCreate = (kind: 'panels' | 'inverters' | 'batteries', payload: unknown) =>
  request<unknown>(`/admin/${kind}`, { method: 'POST', body: JSON.stringify(payload) });

export const adminUpdate = (
  kind: 'panels' | 'inverters' | 'batteries',
  id: number,
  payload: unknown,
) => request<unknown>(`/admin/${kind}/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });

export const adminDelete = (kind: 'panels' | 'inverters' | 'batteries', id: number) =>
  request<void>(`/admin/${kind}/${id}`, { method: 'DELETE' });
