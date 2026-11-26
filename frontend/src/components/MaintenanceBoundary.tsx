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
  isValidMaintenanceStatusResponse,
  isMaintenanceResponse,
  isMaintenanceStatusUnavailableResponse,
  resolveMaintenanceBoundaryView,
  shouldClearMaintenanceAcknowledgementForStatus,
  type ServiceAvailability,
} from '../lib/maintenance';
import { serverClockOffset } from '../lib/maintenance-ui';
import { useToast } from './ui/Toast';
import MaintenancePage from '../pages/MaintenancePage';
import { MaintenanceAccessContext } from './MaintenanceAccessContext';
import Button from './ui/Button';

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
  const refreshController = useRef<AbortController | null>(null);
  const refreshAfterCurrent = useRef(false);
  const statusRequestVersion = useRef(0);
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

  const refresh = useCallback((queueAfterCurrent = false): Promise<void> => {
    if (refreshInFlight.current) {
      if (queueAfterCurrent) refreshAfterCurrent.current = true;
      return refreshInFlight.current;
    }

    const requestVersion = ++statusRequestVersion.current;
    const controller = new AbortController();

    const request = (async () => {
      try {
        const response = await api.get<unknown>('/maintenance/status', { signal: controller.signal });
        if (requestVersion !== statusRequestVersion.current) return;
        if (!isValidMaintenanceStatusResponse(response)) {
          publishAvailability('status-unavailable');
          return;
        }
        const next = response as Status;
        const clientReceivedAt = Date.now();
        setStatus({
          enabled: next.enabled,
          message: next.message || DEFAULT_MESSAGE,
          enabledAt: typeof next.enabledAt === 'string' ? next.enabledAt : null,
          estimatedEndAt: typeof next.estimatedEndAt === 'string' ? next.estimatedEndAt : null,
          serverTime: typeof next.serverTime === 'string' ? next.serverTime : null,
        });
        setServerClockOffsetMs(serverClockOffset(next.serverTime, clientReceivedAt));
        publishAvailability(next.enabled ? 'maintenance' : 'available');
        setStatusLoaded(true);
      } catch (error) {
        if (requestVersion !== statusRequestVersion.current) return;
        const body = (error as ApiFailure)?.body;
        publishAvailability(availabilityAfterStatusFailure(availabilityRef.current, body));
      }
    })();

    refreshInFlight.current = request;
    refreshController.current = controller;
    void request.finally(() => {
      if (refreshInFlight.current === request) {
        refreshInFlight.current = null;
        refreshController.current = null;
        if (refreshAfterCurrent.current) {
          refreshAfterCurrent.current = false;
          void refresh();
        }
      }
    });
    return request;
  }, [publishAvailability]);

  // Keep the existing single 15-second status poll and blocked-request refresh.
  useEffect(() => {
    // Queue a fresh request if StrictMode has just cleaned up an aborted setup.
    void refresh(true);
    const timer = window.setInterval(() => void refresh(), 15_000);
    const onBlockedRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string; method?: string }>).detail;
      statusRequestVersion.current += 1;
      if (isMaintenanceStatusUnavailableResponse({ code: detail?.code })) {
        publishAvailability('status-unavailable');
      } else if (isMaintenanceResponse({ code: detail?.code })) {
        publishAvailability('maintenance');
        if (detail?.method && !['GET', 'HEAD', 'OPTIONS'].includes(detail.method.toUpperCase())) {
          toastErrorRef.current('Maintenance is active. The requested change was not saved.');
        }
      }
      void refresh(true);
    };
    window.addEventListener('bookshop:maintenance', onBlockedRequest);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('bookshop:maintenance', onBlockedRequest);
      statusRequestVersion.current += 1;
      refreshAfterCurrent.current = false;
      refreshController.current?.abort();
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

    if (shouldClearMaintenanceAcknowledgementForStatus({
      statusLoaded,
      role: user.role,
      enabled: status.enabled,
      enabledAt: status.enabledAt,
    })) {
      clearMaintenanceAcknowledgement();
      return;
    }
    if (!statusLoaded || user.role !== 'superadmin' || !status.enabled || !status.enabledAt) return;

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
  const boundaryView = resolveMaintenanceBoundaryView({
    availability,
    role: user?.role,
    pathname,
    acknowledged: maintenanceAccessAcknowledged,
  });
  const canRenderApplication = pathname === '/login' || boundaryView === 'application';

  useEffect(() => {
    const content = contentRef.current;
    if (content) content.inert = Boolean(!canRenderApplication || standalone);
  }, [canRenderApplication, standalone]);

  useEffect(() => {
    if (!standalone || !statusLoaded || availability !== 'available') return;
    navigate(user ? '/' : '/login', { replace: true });
  }, [standalone, statusLoaded, availability, user, navigate]);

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

  const screenVisible = boundaryView === 'maintenance';

  return (
    <MaintenanceAccessContext.Provider value={{
      enabled: status.enabled,
      acknowledged: maintenanceAccessAcknowledged,
      returnToMaintenance,
    }}>
      <div ref={contentRef}>{canRenderApplication ? children : null}</div>
      {screenVisible && (
        <MaintenancePage
          availability="maintenance"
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
      {boundaryView === 'loading' && (
        <main className="grid min-h-dvh place-items-center bg-slate-50 px-6 text-sm text-slate-600" role="status" aria-live="polite">
          Checking service availability…
        </main>
      )}
      {boundaryView === 'unavailable' && (
        <main className="grid min-h-dvh place-items-center bg-slate-50 px-6" role="alert">
          <section className="max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-lg font-semibold text-slate-900">Unable to verify service availability</h1>
            <p className="text-sm leading-6 text-slate-600">Protected application access is paused until the service status can be confirmed.</p>
            <Button type="button" variant="secondary" onClick={() => void retryStatus()} disabled={retrying}>
              {retrying ? 'Checking…' : 'Retry now'}
            </Button>
          </section>
        </main>
      )}
    </MaintenanceAccessContext.Provider>
  );
}
