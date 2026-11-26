import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  acknowledgeMaintenancePeriod,
  announceServiceAvailability,
  availabilityAfterStatusFailure,
  clearMaintenanceAcknowledgement,
  hasMaintenanceAcknowledgement,
  isMaintenanceResponse,
  isMaintenanceStatusUnavailableResponse,
  shouldShowAvailabilityScreen,
  type ServiceAvailability,
} from '../lib/maintenance';
import { serverClockOffset } from '../lib/maintenance-ui';
import { useToast } from './ui/Toast';
import MaintenancePage from '../pages/MaintenancePage';
import { MaintenanceAccessContext } from './MaintenanceAccessContext';

interface Status {
  enabled: boolean;
  message: string;
  enabledAt: string | null;
  estimatedEndAt: string | null;
  serverTime: string | null;
}
const DEFAULT_MESSAGE = 'We are carrying out scheduled maintenance. Please try again soon.';

interface ApiFailure extends Error {
  body?: unknown;
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

export default function MaintenanceBoundary({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { pathname: rawPathname } = useLocation();
  const pathname = normalizePath(rawPathname);
  const navigate = useNavigate();
  const { error: toastError } = useToast();
  const contentRef = useRef<HTMLDivElement>(null);
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const availabilityRef = useRef<ServiceAvailability>('unknown');
  const toastErrorRef = useRef(toastError);
  const previousIdentityRef = useRef<string | null>(null);
  const [status, setStatus] = useState<Status>({
    enabled: false,
    message: DEFAULT_MESSAGE,
    enabledAt: null,
    estimatedEndAt: null,
    serverTime: null,
  });
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [availability, setAvailability] = useState<ServiceAvailability>('unknown');
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => { toastErrorRef.current = toastError; }, [toastError]);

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
        const clientReceivedAt = Date.now();
        const enabled = next.enabled === true;
        setStatus({
          enabled,
          message: next.message || DEFAULT_MESSAGE,
          enabledAt: typeof next.enabledAt === 'string' ? next.enabledAt : null,
          estimatedEndAt: typeof next.estimatedEndAt === 'string' ? next.estimatedEndAt : null,
          serverTime: typeof next.serverTime === 'string' ? next.serverTime : null,
        });
        setServerClockOffsetMs(serverClockOffset(next.serverTime, clientReceivedAt));
        publishAvailability(enabled ? 'maintenance' : 'available');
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

  // Keep the existing single 15-second status poll and blocked-request refresh.
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    const onBlockedRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string; method?: string }>).detail;
      if (isMaintenanceStatusUnavailableResponse({ code: detail?.code })) {
        publishAvailability('status-unavailable');
      } else if (isMaintenanceResponse({ code: detail?.code })) {
        publishAvailability('maintenance');
        if (detail?.method && !['GET', 'HEAD', 'OPTIONS'].includes(detail.method.toUpperCase())) {
          toastErrorRef.current('Maintenance is active. The requested change was not saved.');
        }
      }
      void refresh();
    };
    window.addEventListener('bookshop:maintenance', onBlockedRequest);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('bookshop:maintenance', onBlockedRequest);
    };
  }, [publishAvailability, refresh]);

  // The initial auth lookup is not treated as a logout so a valid tab-session
  // acknowledgement survives a page refresh. A settled logout or identity/role
  // change clears it immediately.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      clearMaintenanceAcknowledgement();
      previousIdentityRef.current = null;
      return;
    }

    const identity = `${user.id}\u0000${user.role}`;
    if (previousIdentityRef.current && previousIdentityRef.current !== identity) {
      clearMaintenanceAcknowledgement();
    }
    previousIdentityRef.current = identity;

    if (!statusLoaded) return;
    if (user.role !== 'superadmin' || !status.enabled || !status.enabledAt) {
      clearMaintenanceAcknowledgement();
      return;
    }

    const scope = { userId: user.id, role: user.role, enabledAt: status.enabledAt };
    const valid = hasMaintenanceAcknowledgement(scope);
    if (!valid) clearMaintenanceAcknowledgement();
  }, [authLoading, user?.id, user?.role, statusLoaded, status.enabled, status.enabledAt]);

  const standalone = pathname === '/maintenance';
  useEffect(() => {
    if (standalone) {
      clearMaintenanceAcknowledgement();
    }
  }, [standalone]);

  // Derive validity from the current identity and server-reported maintenance
  // period during render. This closes the brief render window between a new
  // status response and the effect that synchronizes acknowledgement state.
  const hasCurrentAcknowledgement = Boolean(
    user?.role === 'superadmin' && status.enabled && status.enabledAt &&
    hasMaintenanceAcknowledgement({ userId: user.id, role: user.role, enabledAt: status.enabledAt }),
  );
  const maintenanceAccessAcknowledged = !standalone && availability === 'maintenance' && hasCurrentAcknowledgement;
  const showAvailabilityScreen = shouldShowAvailabilityScreen({
    availability,
    role: user?.role,
    pathname,
    acknowledged: maintenanceAccessAcknowledged,
  });

  useEffect(() => {
    const content = contentRef.current;
    if (content) content.inert = Boolean(showAvailabilityScreen || standalone);
  }, [showAvailabilityScreen, standalone]);

  useEffect(() => {
    if (!standalone || !statusLoaded || status.enabled) return;
    navigate(user ? '/' : '/login', { replace: true });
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

  const canAcknowledge = user?.role === 'superadmin' && status.enabled && Boolean(status.enabledAt);
  const goToDashboard = useCallback((): boolean => {
    if (!user || user.role !== 'superadmin' || !status.enabled || !status.enabledAt) return false;
    const saved = acknowledgeMaintenancePeriod({
      userId: user.id,
      role: user.role,
      enabledAt: status.enabledAt,
    });
    if (!saved) return false;
    navigate('/', { replace: true });
    return true;
  }, [navigate, status.enabled, status.enabledAt, user]);

  const returnToMaintenance = useCallback(() => {
    clearMaintenanceAcknowledgement();
    navigate('/maintenance');
  }, [navigate]);

  const screenVisible = showAvailabilityScreen;
  const screenAvailability = availability === 'maintenance' ||
    availability === 'status-unavailable' || availability === 'network-error'
    ? availability
    : 'network-error';

  return (
    <MaintenanceAccessContext.Provider value={{
      enabled: status.enabled,
      acknowledged: maintenanceAccessAcknowledged,
      returnToMaintenance,
    }}>
      <div ref={contentRef}>{children}</div>
      {screenVisible && (
        <MaintenancePage
          availability={screenAvailability}
          message={status.message}
          enabledAt={status.enabledAt}
          estimatedEndAt={status.estimatedEndAt}
          serverClockOffsetMs={serverClockOffsetMs}
          onRetry={() => void retryStatus()}
          retrying={retrying}
          onGoToDashboard={user?.role === 'superadmin' ? goToDashboard : undefined}
          canAcknowledge={canAcknowledge}
        />
      )}
    </MaintenanceAccessContext.Provider>
  );
}
