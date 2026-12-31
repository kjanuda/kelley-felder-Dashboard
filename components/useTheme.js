'use client';
import { useSyncExternalStore } from 'react';
const EVENT = 'kf:theme';
const subscribe = (notify) => {
  window.addEventListener(EVENT, notify);
  return () => window.removeEventListener(EVENT, notify);
};
export function useTheme() {
  const theme = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme || 'light',
    () => 'light',
  );
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('kf-theme', next);
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  };
  return { theme, toggle };
}
