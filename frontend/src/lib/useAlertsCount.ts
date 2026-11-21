import { useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';
import { getServiceAvailability, type ServiceAvailability } from './maintenance';

const POLL_INTERVAL_MS = 60_000; // 60 seconds

export function useAlertsCount() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let serviceAvailability: ServiceAvailability = 'unknown';

    function pauseForMaintenance() {
      serviceAvailability = 'maintenance';
      if (user?.role === 'superadmin') {
        void fetchCount();
      } else if (!cancelled) {
        setCount(0);
      }
    }

    async function fetchCount() {
      if (serviceAvailability !== 'available' && user?.role !== 'superadmin') return;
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

    function onAvailability(event: Event) {
      const detail = (event as CustomEvent<{ availability?: ServiceAvailability }>).detail;
      if (!detail?.availability) return;
      const previousAvailability = serviceAvailability;
      serviceAvailability = detail.availability;
      if (serviceAvailability === 'available' && previousAvailability !== 'available') {
        void fetchCount();
      } else if (serviceAvailability !== 'available' &&
        user?.role === 'superadmin' && previousAvailability !== serviceAvailability) {
        void fetchCount();
      } else if (serviceAvailability !== 'available' && user?.role !== 'superadmin') {
        if (!cancelled) setCount(0);
        if (!cancelled) setLoading(false);
      }
    }

    window.addEventListener('bookshop:maintenance-status', onAvailability);
    window.addEventListener('bookshop:maintenance', pauseForMaintenance);

    const initialAvailability = getServiceAvailability();
    if (initialAvailability !== 'unknown') {
      onAvailability(new CustomEvent('bookshop:maintenance-status', {
        detail: { availability: initialAvailability },
      }));
    }

    // The boundary first checks the public status endpoint. Avoid making a
    // predictable business API request while service state is unknown.

    const interval = window.setInterval(fetchCount, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('bookshop:maintenance-status', onAvailability);
      window.removeEventListener('bookshop:maintenance', pauseForMaintenance);
    };
  }, [user?.role]);

  return { count, loading };
}
