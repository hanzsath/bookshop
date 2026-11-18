import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from './api';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  permissions: string[];
  role: 'superadmin' | 'admin' | 'user' | 'viewer';
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string, turnstileToken: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const res = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  async function login(username: string, password: string, turnstileToken: string) {
    const res = await api.post<{ user: AuthUser }>('/auth/login', { username, password, turnstileToken, });
    setUser(res.user);
  }

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      if (!(error instanceof Error) || !('status' in error) || error.status !== 401) {
        throw error;
      }
    }
    setUser(null);
  }

  useEffect(() => { refresh(); }, []);

  return <Ctx.Provider value={{ user, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
