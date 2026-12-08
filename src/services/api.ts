import { getFreshIdToken } from './firebase';
import { UserProfile } from '../types/fundscope';

let onSessionExpiredCallback: ((reason?: string) => void) | null = null;

export function registerSessionExpiredHandler(handler: ((reason?: string) => void) | null): void {
  onSessionExpiredCallback = handler;
}

async function buildAuthHeaders(extra?: HeadersInit, forceRefresh = false): Promise<Headers> {
  const headers = new Headers(extra);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = await getFreshIdToken(forceRefresh);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

async function apiFetch<T>(url: string, options?: RequestInit, isPublic = false): Promise<T> {
  const headers = isPublic
    ? new Headers({ 'Content-Type': 'application/json', ...(options?.headers ?? {}) })
    : await buildAuthHeaders(options?.headers, false);

  let res = await fetch(url, { ...options, headers });

  if (!isPublic && res.status === 401) {
    // Attempt one forced Firebase ID token refresh before treating session as expired
    const refreshedToken = await getFreshIdToken(true);
    if (refreshedToken) {
      const retryHeaders = await buildAuthHeaders(options?.headers, false);
      retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
      res = await fetch(url, { ...options, headers: retryHeaders });
    }
    if (res.status === 401) {
      let msg = 'Your authentication session has expired. Please sign in again.';
      try {
        const body = await res.json();
        if (body?.error) msg = body.error;
      } catch {
        // ignore
      }
      onSessionExpiredCallback?.(msg);
      throw new Error(msg);
    }
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function downloadFileFromApi(url: string, filename: string, init?: RequestInit): Promise<void> {
  const headers = new Headers(init?.headers);
  const token = await getFreshIdToken(false);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    onSessionExpiredCallback?.('Session expired. Please sign in again to export reports.');
    throw new Error('Authentication required for report export.');
  }
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.error) message = err.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export const authApi = {
  getConfigStatus: () =>
    apiFetch<{ configured: boolean; provider: string; projectId: string | null }>(
      '/api/auth/config-status',
      undefined,
      true
    ),
  verify: (explicitToken?: string) =>
    apiFetch<{ authenticated: boolean; emailVerified: boolean; provider: string; user: UserProfile }>(
      '/api/auth/verify',
      {
        method: 'POST',
        headers: explicitToken ? { Authorization: `Bearer ${explicitToken}` } : undefined,
      }
    ),
  me: () =>
    apiFetch<{ emailVerified: boolean; provider: string; user: UserProfile }>('/api/auth/me'),
  updateProfile: (payload: {
    full_name?: string;
    preferred_category?: string;
    risk_profile?: string;
    profile_image?: string | null;
  }) =>
    apiFetch<{ message: string; user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  logout: () => apiFetch<{ status: string }>('/api/auth/logout', { method: 'POST' }),
};

export const api = {
  getHealth: () => apiFetch<any>('/api/health', undefined, true),
  getOverview: (params?: { category?: string; fundHouse?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    if (params?.fundHouse && params.fundHouse !== 'All') qs.set('fundHouse', params.fundHouse);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<any>(`/api/dashboard/overview${suffix}`);
  },
  getSchemes: (params?: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '' && v !== 'All') {
          qs.set(k, String(v));
        }
      }
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ total: number; page: number; pageSize: number; items: any[] }>(`/api/schemes${suffix}`);
  },
  searchRemoteSchemes: (q: string) =>
    apiFetch<{ query: string; results: { scheme_code: number; scheme_name: string; tracked: boolean }[] }>(
      `/api/schemes/search-remote?q=${encodeURIComponent(q)}`
    ),
  ingestScheme: (scheme_code: number) =>
    apiFetch<any>('/api/schemes/ingest', {
      method: 'POST',
      body: JSON.stringify({ scheme_code }),
    }),
  getSchemeDetail: (schemeCode: number) => apiFetch<any>(`/api/schemes/${schemeCode}`),
  getSchemeNav: (schemeCode: number, startDate?: string, endDate?: string) => {
    const qs = new URLSearchParams();
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ scheme_code: number; count: number; data: { nav_date: string; nav: number }[] }>(
      `/api/schemes/${schemeCode}/nav${suffix}`
    );
  },
  addToWatchlist: (schemeCode: number) =>
    apiFetch<any>(`/api/watchlist/${schemeCode}`, { method: 'POST' }),
  removeFromWatchlist: (schemeCode: number) =>
    apiFetch<any>(`/api/watchlist/${schemeCode}`, { method: 'DELETE' }),
  getPerformanceAnalytics: (
    schemeCode: number,
    params?: { startDate?: string; endDate?: string; riskFreeRate?: number; benchmarkCode?: number }
  ) => {
    const qs = new URLSearchParams();
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.riskFreeRate !== undefined) qs.set('riskFreeRate', String(params.riskFreeRate));
    if (params?.benchmarkCode) qs.set('benchmarkCode', String(params.benchmarkCode));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<any>(`/api/analytics/performance/${schemeCode}${suffix}`);
  },
  getAdvancedAnalytics: () => apiFetch<any>('/api/analytics/advanced'),
  compareFunds: (payload: { schemeCodes: number[]; startDate?: string; endDate?: string }) =>
    apiFetch<any>('/api/analytics/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getRecommendations: (payload: {
    investmentAmount: number;
    durationYears: number;
    riskTolerance: 'Conservative' | 'Moderate' | 'Aggressive';
    objective: string;
    preferredCategory?: string;
  }) =>
    apiFetch<any>('/api/recommendations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  analyzePortfolio: (payload: { holdings: { scheme_code: number; weight: number }[]; investmentAmount: number }) =>
    apiFetch<any>('/api/portfolio/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runMonteCarlo: (payload: {
    scheme_code: number;
    initialAmount: number;
    monthlySip: number;
    horizonYears: number;
    numSimulations: number;
  }) =>
    apiFetch<any>('/api/simulations/monte-carlo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getReportHistory: () => apiFetch<{ items: any[] }>('/api/reports/history'),
  getDataStatus: () => apiFetch<any>('/api/data/status'),
  runEtl: (payload?: { latestOnly?: boolean; schemeCodes?: number[] }) =>
    apiFetch<any>('/api/etl/run', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),
  getEtlLogs: (limit = 25) => apiFetch<{ items: any[] }>(`/api/etl/logs?limit=${limit}`),
  getSettings: () => apiFetch<any>('/api/settings'),
  updateSettings: (payload: any) =>
    apiFetch<any>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
