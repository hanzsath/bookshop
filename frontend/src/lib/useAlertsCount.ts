import { useEffect, useState } from 'react';
import { api } from './api';

const POLL_INTERVAL_MS = 60_000; // 60 seconds

export function useAlertsCount() {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchCount() {
      try {
        const res = await api.get<{ items: unknown[]; count: number }>(
          '/alerts/low-stock',
        );
        if (!cancelled) setCount(res.count);
      } catch {
        // Silent fail — do not spam the console or block UI
        if (!cancelled) setCount(0);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    // First fetch immediately
    fetchCount();

    // Then every 60s
    const interval = window.setInterval(fetchCount, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  return { count, loading };
}
