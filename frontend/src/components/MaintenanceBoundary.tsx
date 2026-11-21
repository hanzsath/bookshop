import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import MaintenancePage from '../pages/MaintenancePage';
import { shouldShowMaintenance } from '../lib/maintenance';

interface Status { enabled: boolean; message: string }
const DEFAULT_MESSAGE = 'We are carrying out scheduled maintenance. Please try again soon.';

export default function MaintenanceBoundary({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const contentRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>({ enabled: false, message: DEFAULT_MESSAGE });
  const [statusLoaded, setStatusLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await api.get<Status>('/maintenance/status');
      setStatus({ enabled: next.enabled === true, message: next.message || DEFAULT_MESSAGE });
      setStatusLoaded(true);
    } catch {
      // The API's own gate fails closed when state cannot be read. Keep the
      // current screen and retry rather than inventing a maintenance state.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    const onBlockedRequest = () => { void refresh(); };
    window.addEventListener('bookshop:maintenance', onBlockedRequest);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('bookshop:maintenance', onBlockedRequest);
    };
  }, [refresh]);

  const activeForUser = shouldShowMaintenance({ enabled: status.enabled, role: user?.role, pathname });
  const standalone = pathname === '/maintenance';

  useEffect(() => {
    const content = contentRef.current;
    if (content) content.inert = Boolean(activeForUser && !standalone);
  }, [activeForUser, standalone]);

  useEffect(() => {
    if (standalone && statusLoaded && user?.role === 'superadmin') {
      navigate('/', { replace: true });
    } else if (standalone && statusLoaded && !status.enabled) {
      navigate(user ? '/' : '/login', { replace: true });
    }
  }, [standalone, statusLoaded, status.enabled, user, navigate]);

  return (
    <>
      <div ref={contentRef}>{children}</div>
      {((standalone && user?.role !== 'superadmin') || activeForUser) && status.enabled && (
        <MaintenancePage message={status.message} />
      )}
    </>
  );
}
