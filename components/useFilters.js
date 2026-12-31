'use client';
// Global filters live in the URL, so every view can be bookmarked and shared.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

export const MULTI = ['report', 'department', 'brand', 'category', 'location', 'price', 'band'];
const SINGLE = ['from', 'to', 'month', 'flat', 'q', 'date', 'salesPreset', 'saleFrom', 'saleTo', 'comparisonFrom', 'comparisonTo', 'ageShareDept'];
// Filters that follow the user from page to page.
export const CARRY = ['report', 'department', 'brand', 'category', 'location', 'price', 'from', 'to'];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function parseFilters(search) {
  const q = new URLSearchParams(search),
    f = {};
  for (const k of MULTI) {
    const values = q.getAll(k).filter(Boolean);
    if (values.length) f[k] = values;
  }
  for (const k of SINGLE) {
    const v = q.get(k);
    if (v && (!['from', 'to', 'month'].includes(k) || MONTH.test(v))) f[k] = v;
  }
  return f;
}
export function toQuery(f, only) {
  const q = new URLSearchParams();
  for (const k of MULTI)
    if (!only || only.includes(k)) for (const v of [].concat(f[k] || [])) q.append(k, v);
  for (const k of SINGLE) if ((!only || only.includes(k)) && f[k]) q.set(k, f[k]);
  return q.toString();
}
const EVENT = 'kf:filters';
const subscribe = (notify) => {
  window.addEventListener('popstate', notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener(EVENT, notify);
  };
};
export function setSearch(query) {
  history.replaceState(history.state, '', location.pathname + (query ? '?' + query : ''));
  window.dispatchEvent(new Event(EVENT));
}
export function useFilters() {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => '',
  );
  // Client navigation can change the URL after the first render; read it again.
  useEffect(() => {
    const id = setTimeout(() => window.dispatchEvent(new Event(EVENT)), 60);
    return () => clearTimeout(id);
  }, []);
  const f = useMemo(() => parseFilters(search), [search]);
  const apply = useCallback((patch) => {
    setSearch(toQuery({ ...parseFilters(window.location.search), ...patch }));
  }, []);
  const reset = useCallback(() => setSearch(''), []);
  // Cross-filtering: click to select one value, click again to clear it.
  const toggle = useCallback((key, value) => {
    const current = parseFilters(window.location.search)[key];
    const same = MULTI.includes(key)
      ? current?.length === 1 && current[0] === value
      : current === value;
    apply({ [key]: same ? '' : MULTI.includes(key) ? [value] : value });
  }, [apply]);
  return { f, apply, reset, toggle };
}
