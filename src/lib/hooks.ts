'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useLiveRefresh } from './realtime';

export interface Query<T> { data: T | null; error: string; loading: boolean; reload: () => void }

/** Fetches `path` (null = skip), refetches on an interval and on realtime events, ignores stale responses. */
export function useApi<T>(path: string | null, opts: { refreshMs?: number; live?: string[] } = {}): Query<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const mine = ++seq.current;
    try {
      const r = await api<T>(path);
      if (mine !== seq.current) return;
      setData(r); setError('');
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : 'Request failed');
    } finally { if (mine === seq.current) setLoading(false); }
  }, [path]);

  useEffect(() => {
    setLoading(true);
    load();
    if (!opts.refreshMs) return;
    const id = setInterval(load, opts.refreshMs);
    return () => clearInterval(id);
  }, [load, opts.refreshMs]);

  useLiveRefresh(opts.live ?? [], load, 2500);
  return { data, error, loading, reload: load };
}

/** Reads initial filter values from the URL once, so charts can deep-link into tables. */
export function useInitialParams(keys: string[], apply: (v: Record<string, string>) => void) {
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const found: Record<string, string> = {};
    keys.forEach((k) => { const v = sp.get(k); if (v) found[k] = v; });
    if (Object.keys(found).length) apply(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
