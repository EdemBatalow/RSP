'use client';

import { useEffect, useState } from 'react';

import * as api from './api';
import type { Battery, Inverter } from './types';

/**
 * Аккумуляторы и инверторы из каталога магазина для выбора на шаге «Система».
 * Загружаются один раз за сеанс: список меняется только через админку.
 */

export interface Catalog {
  batteries: Battery[];
  inverters: Inverter[];
}

/** Аккумуляторы меньше 40 А·ч в домашний блок не ставят — так же считает бэкенд. */
export const MIN_HOUSE_BATTERY_AH = 40;

let pending: Promise<Catalog> | null = null;

export function useCatalog(): Catalog | null {
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  useEffect(() => {
    let alive = true;
    pending ??= Promise.all([api.getBatteries(), api.getInverters()]).then(
      ([batteries, inverters]) => ({
        batteries: batteries.filter((item) => item.capacity_ah >= MIN_HOUSE_BATTERY_AH),
        inverters,
      }),
    );
    pending
      .then((value) => {
        if (alive) setCatalog(value);
      })
      .catch(() => {
        pending = null;
      });
    return () => {
      alive = false;
    };
  }, []);

  return catalog;
}
