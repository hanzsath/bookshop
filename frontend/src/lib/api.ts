import { isExpectedMaintenanceResponse } from './maintenance';

const BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(typeof FormData !== 'undefined' && init?.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (
      isExpectedMaintenanceResponse(body) &&
      typeof window !== 'undefined' &&
      path !== '/maintenance/status'
    ) {
      window.dispatchEvent(new CustomEvent('bookshop:maintenance', {
        detail: {
          code: body.code,
          method: (init?.method ?? 'GET').toUpperCase(),
          message: typeof body.message === 'string' ? body.message : undefined,
        },
      }));
    }
    throw Object.assign(new Error(body.error || res.statusText), {
      status: res.status,
      body,
    });
  }

  return res.json();
}

export const api = {
  get: <T>(path: string, options?: Pick<RequestInit, 'signal'>) =>
    request<T>(path, options),

  post: <T>(path: string, body?: any) =>
    request<T>(path, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),

  upload: <T>(path: string, body: FormData) =>
    request<T>(path, {
      method: 'POST',
      body,
    }),

  put: <T>(path: string, body?: any) =>
    request<T>(path, {
      method: 'PUT',
      body: JSON.stringify(body ?? {}),
    }),

  patch: <T>(path: string, body?: any) =>
    request<T>(path, {
      method: 'PATCH',
      body: JSON.stringify(body ?? {}),
    }),

  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
