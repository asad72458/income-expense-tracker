import { useEffect, useState } from 'react';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface CacheEntry<T> {
  data: T;
  ts: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 60_000;

export function getCachedData<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  return entry.data as T;
}

export function setCachedData<T>(key: string, data: T): void {
  memoryCache.set(key, { data, ts: Date.now() });
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function isCacheFresh(key: string): boolean {
  const entry = memoryCache.get(key);
  if (!entry) return false;
  return Date.now() - entry.ts < CACHE_TTL_MS;
}

export async function apiRequest<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options?.headers || {}),
      },
      cache: 'no-store',
    });
    const text = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    if (!res.ok) {
      const errMsg =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : `Request failed (${res.status})`;
      return { ok: false, status: res.status, error: errMsg };
    }
    return { ok: true, status: res.status, data: parsed as T };
  } catch {
    return { ok: false, status: 0, error: 'Network error' };
  }
}

/**
 * Stale-while-revalidate hook for dedicated per-page APIs.
 * - Instantly returns cached data if available (0ms UI transition)
 * - Fetches fresh data from the dedicated endpoint in the background
 * - Re-fetches automatically when `dataVersion` changes after any optimistic mutation
 */
export function useCachedApi<T extends { configured?: boolean }>(
  url: string | null,
  dataVersion: number,
  enabled = true,
): { data: T | null; loading: boolean; refreshing: boolean } {
  const [data, setData] = useState<T | null>(() => (url ? getCachedData<T>(url) : null));
  const [loading, setLoading] = useState<boolean>(() => Boolean(enabled && url && !getCachedData<T>(url)));
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!enabled || !url) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const cached = getCachedData<T>(url);
    if (cached) {
      setData(cached);
      setLoading(false);
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    void apiRequest<T>(url).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data && res.data.configured) {
        setCachedData(url, res.data);
        setData(res.data);
      }
      setLoading(false);
      setRefreshing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [url, dataVersion, enabled]);

  return { data, loading, refreshing };
}
