'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemePreference } from '@/types/shelfmark';

export type FontPreference = 'sans' | 'serif' | 'mono';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  fontPreference: FontPreference;
  setPreference: (next: ThemePreference) => void;
  setFontPreference: (next: FontPreference) => void;
  applyLoadedPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'shelfmark-theme';
const FONT_STORAGE_KEY = 'shelfmark-font';
export const THEME_SYNC_EVENT = 'shelfmark:theme-changed';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyThemeClass(resolved: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
}

function applyFontDataset(font: FontPreference) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.font = font;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('light');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [fontPreference, setFontPreferenceState] = useState<FontPreference>('sans');

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const initial: ThemePreference =
      stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'light';
    setPreferenceState(initial);
    const resolved = initial === 'system' ? getSystemTheme() : initial;
    setResolvedTheme(resolved);
    applyThemeClass(resolved);

    const storedFont = window.localStorage.getItem(FONT_STORAGE_KEY);
    const initialFont: FontPreference =
      storedFont === 'serif' || storedFont === 'mono' ? storedFont : 'sans';
    setFontPreferenceState(initialFont);
    applyFontDataset(initialFont);

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      const current = (window.localStorage.getItem(STORAGE_KEY) as ThemePreference) || 'light';
      if (current === 'system') {
        const nextResolved = getSystemTheme();
        setResolvedTheme(nextResolved);
        applyThemeClass(nextResolved);
      }
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const applyLoadedPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
    const resolved = next === 'system' ? getSystemTheme() : next;
    setResolvedTheme(resolved);
    applyThemeClass(resolved);
  }, []);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      applyLoadedPreference(next);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(THEME_SYNC_EVENT, { detail: next }));
      }
    },
    [applyLoadedPreference],
  );

  const setFontPreference = useCallback((next: FontPreference) => {
    setFontPreferenceState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FONT_STORAGE_KEY, next);
    }
    applyFontDataset(next);
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        fontPreference,
        setPreference,
        setFontPreference,
        applyLoadedPreference,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
