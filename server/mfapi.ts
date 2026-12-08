export interface MfapiDirectoryItem {
  schemeCode: number;
  schemeName: string;
}

export interface MfapiNavPoint {
  date: string; // DD-MM-YYYY
  nav: string;
}

export interface MfapiSchemeMeta {
  fund_house?: string;
  scheme_type?: string;
  scheme_category?: string;
  scheme_code: number;
  scheme_name: string;
  isin_growth?: string | null;
  isin_div_reinvestment?: string | null;
}

export interface MfapiSchemeResponse {
  meta: MfapiSchemeMeta;
  data: MfapiNavPoint[];
  status: string;
}

const MFAPI_BASE = 'https://api.mfapi.in';
const DIRECTORY_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

let directoryCache: { items: MfapiDirectoryItem[]; fetchedAt: number } | null = null;

export function classifyBroadCategory(schemeCategory?: string, schemeName?: string): string {
  const cat = (schemeCategory ?? '').toLowerCase();
  const name = (schemeName ?? '').toLowerCase();

  if (cat.includes('index') || cat.includes('etf') || name.includes('nifty') || name.includes('sensex') || name.includes('index fund')) {
    if (!cat.includes('debt') && !cat.includes('gilt')) {
      return 'Index';
    }
  }
  if (cat.includes('hybrid') || cat.includes('balanced') || cat.includes('arbitrage') || cat.includes('multi asset') || cat.includes('equity savings')) {
    return 'Hybrid';
  }
  if (
    cat.includes('debt') ||
    cat.includes('income') ||
    cat.includes('liquid') ||
    cat.includes('gilt') ||
    cat.includes('bond') ||
    cat.includes('money market') ||
    cat.includes('overnight') ||
    cat.includes('short duration') ||
    cat.includes('ultra short') ||
    cat.includes('credit risk')
  ) {
    return 'Debt';
  }
  if (
    cat.includes('equity') ||
    cat.includes('elss') ||
    cat.includes('flexi cap') ||
    cat.includes('multi cap') ||
    cat.includes('large cap') ||
    cat.includes('mid cap') ||
    cat.includes('small cap') ||
    cat.includes('sectoral') ||
    cat.includes('thematic') ||
    cat.includes('focused') ||
    cat.includes('value') ||
    cat.includes('contra') ||
    cat.includes('dividend yield')
  ) {
    return 'Equity';
  }
  return 'Other';
}

export function normalizeMfapiDate(ddmmyyyy: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec((ddmmyyyy || '').trim());
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const iso = `${yyyy}-${mm}-${dd}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  // Ensure no calendar rollover (e.g. Feb 30)
  if (
    parsed.getUTCFullYear() !== Number(yyyy) ||
    parsed.getUTCMonth() + 1 !== Number(mm) ||
    parsed.getUTCDate() !== Number(dd)
  ) {
    return null;
  }
  return iso;
}

async function fetchWithRetry(url: string, retries = 2, timeoutMs = 15000): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'FundScope-Analytics/1.0',
        },
      });
      clearTimeout(timer);
      if (!response.ok) {
        throw new Error(`MFAPI HTTP ${response.status} for ${url}`);
      }
      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unknown MFAPI network failure');
}

export async function fetchSchemeDirectory(forceRefresh = false): Promise<MfapiDirectoryItem[]> {
  if (!forceRefresh && directoryCache && Date.now() - directoryCache.fetchedAt < DIRECTORY_TTL_MS) {
    return directoryCache.items;
  }
  const res = await fetchWithRetry(`${MFAPI_BASE}/mf`, 2, 20000);
  const json = (await res.json()) as MfapiDirectoryItem[];
  if (!Array.isArray(json)) {
    throw new Error('Invalid scheme directory payload from MFAPI.in');
  }
  directoryCache = { items: json, fetchedAt: Date.now() };
  return json;
}

export async function searchRemoteDirectory(query: string, limit = 25): Promise<MfapiDirectoryItem[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  // Try direct MFAPI search endpoint first for low latency
  try {
    const res = await fetchWithRetry(`${MFAPI_BASE}/mf/search?q=${encodeURIComponent(query.trim())}`, 1, 8000);
    const json = (await res.json()) as MfapiDirectoryItem[];
    if (Array.isArray(json) && json.length > 0) {
      return json.slice(0, limit);
    }
  } catch {
    // Fall back to full cached directory filtering
  }

  const all = await fetchSchemeDirectory();
  const isNumeric = /^\d+$/.test(q);
  const matches: MfapiDirectoryItem[] = [];
  for (const item of all) {
    if (isNumeric && String(item.schemeCode).includes(q)) {
      matches.push(item);
    } else if (item.schemeName.toLowerCase().includes(q)) {
      matches.push(item);
    }
    if (matches.length >= limit) break;
  }
  return matches;
}

export async function fetchSchemeHistory(schemeCode: number): Promise<MfapiSchemeResponse> {
  if (!Number.isInteger(schemeCode) || schemeCode <= 0) {
    throw new Error('Invalid mutual fund scheme code');
  }
  const res = await fetchWithRetry(`${MFAPI_BASE}/mf/${schemeCode}`, 2, 18000);
  const json = (await res.json()) as MfapiSchemeResponse;
  if (!json || !json.meta || !Array.isArray(json.data)) {
    throw new Error(`No valid scheme payload returned for ${schemeCode}`);
  }
  return json;
}

export async function fetchSchemeLatest(schemeCode: number): Promise<MfapiSchemeResponse> {
  if (!Number.isInteger(schemeCode) || schemeCode <= 0) {
    throw new Error('Invalid mutual fund scheme code');
  }
  const res = await fetchWithRetry(`${MFAPI_BASE}/mf/${schemeCode}/latest`, 2, 10000);
  const json = (await res.json()) as MfapiSchemeResponse;
  if (!json || !json.meta || !Array.isArray(json.data)) {
    throw new Error(`No latest NAV payload returned for ${schemeCode}`);
  }
  return json;
}

export async function checkMfapiHealth(): Promise<{ reachable: boolean; latencyMs: number; sampleNavDate?: string; error?: string }> {
  const start = Date.now();
  try {
    const latest = await fetchSchemeLatest(120716);
    const latencyMs = Date.now() - start;
    const rawDate = latest.data?.[0]?.date;
    return {
      reachable: true,
      latencyMs,
      sampleNavDate: rawDate ? normalizeMfapiDate(rawDate) ?? rawDate : undefined,
    };
  } catch (err) {
    return {
      reachable: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unable to reach MFAPI.in',
    };
  }
}
