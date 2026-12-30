'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Category } from '@/lib/categories';

type Listener = () => void;

let cache: Category[] | null = null;
let inflight: Promise<Category[] | null> | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const l of listeners) l();
}

async function fetchCategories(force = false): Promise<Category[] | null> {
  if (!force && cache) return cache;
  if (!force && inflight) return inflight;

  inflight = (async () => {
    try {
      const res = await fetch('/api/categories', { cache: 'no-store' });
      if (!res.ok) {
        inflight = null;
        if (res.status === 401) {
          cache = null;
          notify();
        }
        return cache;
      }
      const data = (await res.json()) as Category[];
      cache = Array.isArray(data) ? data : [];
      inflight = null;
      notify();
      return cache;
    } catch {
      inflight = null;
      return cache;
    }
  })();

  return inflight;
}

export function refreshCategories() {
  return fetchCategories(true);
}

export function useCategories() {
  const [categories, setCategories] = useState<Category[] | null>(cache);
  const [loading, setLoading] = useState(!cache);

  useEffect(() => {
    let mounted = true;
    const sync = () => {
      if (mounted) setCategories(cache ? [...cache] : null);
    };
    listeners.add(sync);

    (async () => {
      setLoading(!cache);
      await fetchCategories(false);
      if (mounted) {
        setCategories(cache ? [...cache] : null);
        setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      listeners.delete(sync);
    };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    await fetchCategories(true);
    setCategories(cache ? [...cache] : null);
    setLoading(false);
  }, []);

  return { categories: categories ?? [], allCategories: categories ?? [], loading, refresh };
}
