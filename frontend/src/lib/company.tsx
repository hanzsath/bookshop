import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from './api';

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
  const [companies, setCompanies] = useState<Company[]>([]);
  const [activeId, setActiveId] = useState<string | null>(
    () => localStorage.getItem(STORAGE_KEY)
  );
  const [loading, setLoading] = useState(true);

  async function reload() {
    try {
      const rows = await api.get<Company[]>('/companies?filter=active');
      setCompanies(rows);
      // If activeId no longer exists (was deactivated), clear it
      if (activeId && !rows.some((c) => c.id === activeId)) {
        setActiveId(null);
        localStorage.removeItem(STORAGE_KEY);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { reload(); }, []);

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
