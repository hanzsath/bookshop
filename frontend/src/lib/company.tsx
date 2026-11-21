import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { api } from './api';
import { getServiceAvailability, isExpectedMaintenanceApiError } from './maintenance';
import { useToast } from '../components/ui/Toast';
import { useAuth } from './auth';

export interface Company {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  packingChargeEnabled: boolean;
  packingCharge: string | number;
  permissions?: string[];
}

interface CompanyCtx {
  companies: Company[];
  active: Company | null;
  loading: boolean;
  setActive: (id: string) => void;
  reload: () => Promise<void>;
}

const Ctx = createContext<CompanyCtx | null>(null);
const STORAGE_KEY = 'bookshop.activeCompanyId';

export function CompanyProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { user } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [activeId, setActiveId] = useState<string | null>(
    () => localStorage.getItem(STORAGE_KEY)
  );
  const [loading, setLoading] = useState(true);
  const maintenanceBlocked = useRef(false);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  async function reload() {
    try {
      const rows = await api.get<Company[]>('/companies?filter=active');
      setCompanies(rows);
      maintenanceBlocked.current = false;
      // If activeId no longer exists (was deactivated), clear it
      if (activeId && !rows.some((c) => c.id === activeId)) {
        setActiveId(null);
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (error) {
      // Maintenance blocks this business endpoint. Preserve the last known
      // company selection and let the boundary show the maintenance screen.
      if (isExpectedMaintenanceApiError(error)) {
        maintenanceBlocked.current = true;
        return;
      }
      throw error;
    } finally {
      setLoading(false);
    }
  }

  reloadRef.current = reload;

  useEffect(() => {
    let reloadInFlight = false;
    let lastAvailability: string | null = null;
    const reportFailure = (error: unknown) => {
      toast.error(error instanceof Error ? error.message : 'Failed to load companies');
    };
    const load = () => {
      if (reloadInFlight) return;
      reloadInFlight = true;
      void reloadRef.current()
        .catch(reportFailure)
        .finally(() => { reloadInFlight = false; });
    };
    const onAvailability = (event: Event) => {
      const detail = (event as CustomEvent<{ availability?: string }>).detail;
      const availability = detail?.availability;
      if (!availability) return;
      const changed = availability !== lastAvailability;
      lastAvailability = availability;

      if (availability === 'available') {
        if (changed || maintenanceBlocked.current) {
          maintenanceBlocked.current = false;
          load();
        }
      } else if (availability === 'maintenance' && user?.role === 'superadmin') {
        if (changed) load();
      } else {
        maintenanceBlocked.current = true;
        setLoading(false);
      }
    };

    window.addEventListener('bookshop:maintenance-status', onAvailability);
    const initialAvailability = getServiceAvailability();
    if (initialAvailability !== 'unknown') {
      onAvailability(new CustomEvent('bookshop:maintenance-status', {
        detail: { availability: initialAvailability },
      }));
    }
    return () => window.removeEventListener('bookshop:maintenance-status', onAvailability);
  }, [user?.role]);

  function setActive(id: string) {
    setActiveId(id);
    localStorage.setItem(STORAGE_KEY, id);
  }

  const active = companies.find((c) => c.id === activeId) ?? null;

  return (
    <Ctx.Provider value={{ companies, active, loading, setActive, reload }}>
      {children}
    </Ctx.Provider>
  );
}

export function useCompany() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCompany outside CompanyProvider');
  return v;
}
