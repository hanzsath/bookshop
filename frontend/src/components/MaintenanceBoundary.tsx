import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import MaintenancePage from '../pages/MaintenancePage';
import {
  announceServiceAvailability,
  availabilityAfterStatusFailure,
  isMaintenanceResponse,
  isMaintenanceStatusUnavailableResponse,
  shouldShowAvailabilityScreen,
  type ServiceAvailability,
} from '../lib/maintenance';

interface Status { enabled: boolean; message: string }
const DEFAULT_MESSAGE = 'We are carrying out scheduled maintenance. Please try again soon.';

interface ApiFailure extends Error {
  body?: unknown;
}

export default function MaintenanceBoundary({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const contentRef = useRef<HTMLDivElement>(null);
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const availabilityRef = useRef<ServiceAvailability>('unknown');
  const [status, setStatus] = useState<Status>({ enabled: false, message: DEFAULT_MESSAGE });
  const [availability, setAvailability] = useState<ServiceAvailability>('unknown');
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const publishAvailability = useCallback((next: ServiceAvailability) => {
    availabilityRef.current = next;
    setAvailability(next);
    announceServiceAvailability(next);
  }, []);

  const refresh = useCallback((): Promise<void> => {
    if (refreshInFlight.current) return refreshInFlight.current;

    const request = (async () => {
      try {
        const next = await api.get<Status>('/maintenance/status');
        setStatus({ enabled: next.enabled === true, message: next.message || DEFAULT_MESSAGE });
        const nextAvailability = next.enabled === true ? 'maintenance' : 'available';
        publishAvailability(nextAvailability);
        setStatusLoaded(true);
      } catch (error) {
        const body = (error as ApiFailure)?.body;
        publishAvailability(availabilityAfterStatusFailure(availabilityRef.current, body));
      }
    })();

    refreshInFlight.current = request;
    void request.finally(() => {
      if (refreshInFlight.current === request) refreshInFlight.current = null;
    });
    return request;
  }, [publishAvailability]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    const onBlockedRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string }>).detail;
      if (isMaintenanceStatusUnavailableResponse({ code: detail?.code })) {
        publishAvailability('status-unavailable');
      } else if (isMaintenanceResponse({ code: detail?.code })) {
        publishAvailability('maintenance');
      }
      void refresh();
    };
    window.addEventListener('bookshop:maintenance', onBlockedRequest);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('bookshop:maintenance', onBlockedRequest);
    };
  }, [publishAvailability, refresh]);

  const showAvailabilityScreen = shouldShowAvailabilityScreen({
    availability,
    role: user?.role,
    pathname,
  });
  const standalone = pathname === '/maintenance';

  useEffect(() => {
    const content = contentRef.current;
    if (content) content.inert = Boolean(showAvailabilityScreen);
  }, [showAvailabilityScreen]);

  useEffect(() => {
    if (standalone && statusLoaded && user?.role === 'superadmin') {
      navigate('/', { replace: true });
    } else if (standalone && statusLoaded && !status.enabled) {
      navigate(user ? '/' : '/login', { replace: true });
    }
  }, [standalone, statusLoaded, status.enabled, user, navigate]);

  async function retryStatus() {
    if (retrying) return;
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }

  const screenVisible = showAvailabilityScreen ||
    (standalone && user?.role !== 'superadmin' && availability === 'unknown');
  const screenAvailability = availability === 'maintenance' ||
    availability === 'status-unavailable' || availability === 'network-error'
    ? availability
    : 'network-error';

  return (
    <>
      <div ref={contentRef}>{children}</div>
      {screenVisible && (
        <MaintenancePage
          availability={screenAvailability}
          message={status.message}
          onRetry={() => void retryStatus()}
          retrying={retrying}
        />
      )}
    </>
  );
}
