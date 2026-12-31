'use client';
import { useState, useEffect, useCallback } from 'react';
// Shared between pages so navigation is instant; only changed data is downloaded.
let cache = null,
  tag = '';
async function load() {
  const response = await fetch('/api/reports' + (tag ? '?since=' + encodeURIComponent(tag) : ''), {
    cache: 'no-store',
  });
  let next = await response.json();
  if (!response.ok) throw Error(next.error || 'Could not read reports.');
  if (next.unchanged) return cache;
  if (next.encoding === 'gzip-base64') {
    const raw = Uint8Array.from(atob(next.payload), (c) => c.charCodeAt(0));
    next = await new Response(
      new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).json();
  }
  cache = next;
  tag = next.version + ':' + (next.updatedAt || '');
  return cache;
}
export function useReports() {
  const [data, setData] = useState(cache),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(!cache),
    [checkedAt, setCheckedAt] = useState(null);
  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setCheckedAt(new Date());
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 60000);
    const visible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', visible);
    // The admin page announces a publish so open dashboards refresh at once.
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kf-reports');
    if (channel) channel.onmessage = () => refresh();
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', visible);
      channel?.close();
    };
  }, [refresh]);
  return { data, error, loading, refresh, checkedAt };
}
