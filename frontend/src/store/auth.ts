'use client';

import { create } from 'zustand';

import * as api from '@/lib/api';
import type { User } from '@/lib/types';

interface AuthState {
  user: User | null;
  ready: boolean;
  pending: boolean;
  error: string | null;

  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, fullName?: string) => Promise<boolean>;
  logout: () => void;
  clearError: () => void;
}

export const useAuth = create<AuthState>()((set) => ({
  user: null,
  ready: false,
  pending: false,
  error: null,

  /** Восстановление сессии по сохранённому токену при загрузке страницы. */
  hydrate: async () => {
    if (!api.getToken()) {
      set({ ready: true, user: null });
      return;
    }
    try {
      const user = await api.getMe();
      set({ user, ready: true });
    } catch {
      api.setToken(null);
      set({ user: null, ready: true });
    }
  },

  login: async (email, password) => {
    set({ pending: true, error: null });
    try {
      const token = await api.login({ email, password });
      api.setToken(token.access_token);
      set({ user: token.user, pending: false, ready: true });
      return true;
    } catch (error) {
      set({
        pending: false,
        error: error instanceof api.ApiError ? error.message : 'Неверная почта или пароль.',
      });
      return false;
    }
  },

  register: async (email, password, fullName) => {
    set({ pending: true, error: null });
    try {
      const token = await api.register({ email, password, full_name: fullName });
      api.setToken(token.access_token);
      set({ user: token.user, pending: false, ready: true });
      return true;
    } catch (error) {
      set({
        pending: false,
        error:
          error instanceof api.ApiError
            ? error.message
            : 'Не удалось создать аккаунт. Попробуйте ещё раз.',
      });
      return false;
    }
  },

  logout: () => {
    api.setToken(null);
    set({ user: null });
  },

  clearError: () => set({ error: null }),
}));
