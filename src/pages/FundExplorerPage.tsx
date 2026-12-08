import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bookmark, BookmarkCheck, Download, Plus, Search, TrendingUp } from 'lucide-react';
import { api, downloadFileFromApi } from '../services/api';
import {
  formatInr,
  formatPct,
  formatRatio,
  returnToneClass,
  riskToneClass,
  shortSchemeName,
} from '../utils/formatters';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Panel,
  SectionHeader,
} from '../components/UiPrimitives';
import { NavTab, SchemeRecord } from '../types/fundscope';

export function FundExplorerPage({
  onSelectScheme,
  onToast,
}: {
  onSelectScheme: (code: number, tab?: NavTab) => void;
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [fundHouse, setFundHouse] = useState('All');
  const [riskLevel, setRiskLevel] = useState('All');
  const [period, setPeriod] = useState<'1Y' | '3Y' | '5Y'>('1Y');
  const [minReturn, setMinReturn] = useState('');
  const [maxReturn, setMaxReturn] = useState('');
  const [watchlistOnly, setWatchlistOnly] = useState(false);

  // Remote MFAPI.in live search
  const [remoteQuery, setRemoteQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<{ scheme_code: number; scheme_name: string; tracked: boolean }[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [ingestingCode, setIngestingCode] = useState<number | null>(null);

  // Selected scheme detail preview
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [detailNav, setDetailNav] = useState<{ nav_date: string; nav: number }[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadSchemes = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSchemes({
        search: search || undefined,
        category,
        fundHouse,
        riskLevel,
        period,
        minReturn: minReturn || undefined,
        maxReturn: maxReturn || undefined,
        watchlistOnly,
        pageSize: 100,
      });
      setSchemes(res.items);
      if (res.items.length > 0 && !selectedDetail) {
        openDetail(res.items[0].scheme_code);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load mutual fund schemes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchemes();
  }, [category, fundHouse, riskLevel, period, watchlistOnly]);

  const openDetail = async (code: number) => {
    setDetailLoading(true);
    try {
      const [detail, navRes] = await Promise.all([api.getSchemeDetail(code), api.getSchemeNav(code)]);
      setSelectedDetail(detail);
      const pts = navRes.data ?? [];
      const step = Math.max(1, Math.floor(pts.length / 180));
      setDetailNav(pts.filter((_, idx) => idx % step === 0 || idx === pts.length - 1));
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Detail Load Failed',
        description: err instanceof Error ? err.message : 'Unable to load scheme NAV history',
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleWatchlist = async (scheme: SchemeRecord) => {
    try {
      if (scheme.in_watchlist) {
        await api.removeFromWatchlist(scheme.scheme_code);
        onToast({ type: 'info', title: 'Removed from Watchlist', description: shortSchemeName(scheme.scheme_name, 42) });
      } else {
        await api.addToWatchlist(scheme.scheme_code);
        onToast({ type: 'success', title: 'Added to Watchlist', description: shortSchemeName(scheme.scheme_name, 42) });
      }
      await loadSchemes();
      if (selectedDetail?.scheme_code === scheme.scheme_code) {
        setSelectedDetail((prev: any) => ({ ...prev, in_watchlist: scheme.in_watchlist ? 0 : 1 }));
      }
    } catch (err) {
      onToast({ type: 'error', title: 'Watchlist Error', description: err instanceof Error ? err.message : 'Failed' });
    }
  };

  const handleRemoteSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (remoteQuery.trim().length < 2) return;
    setRemoteLoading(true);
    try {
      const res = await api.searchRemoteSchemes(remoteQuery.trim());
      setRemoteResults(res.results);
    } catch (err) {
      onToast({
        type: 'error',
        title: 'MFAPI.in Search Failed',
        description: err instanceof Error ? err.message : 'Could not query MFAPI.in directory',
      });
    } finally {
      setRemoteLoading(false);
    }
  };

  const handleIngestRemote = async (code: number) => {
    setIngestingCode(code);
    try {
      const res = await api.ingestScheme(code);
      onToast({
        type: 'success',
        title: 'Scheme Ingested into SQLite',
        description: `${shortSchemeName(res.schemeName, 40)} · ${res.recordsInserted} NAV rows added`,
      });
      setRemoteResults((prev) => prev.map((r) => (r.scheme_code === code ? { ...r, tracked: true } : r)));
      await loadSchemes();
      await openDetail(code);
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Ingest Failed',
        description: err instanceof Error ? err.message : 'Failed to fetch scheme history from MFAPI.in',
      });
    } finally {
      setIngestingCode(null);
    }
  };

  const fundHouses = Array.from(new Set(schemes.map((s) => s.fund_house).filter(Boolean))) as string[];

  return (
    <div className="space-y-6">
      {/* Live MFAPI.in Discovery Bar */}
      <Panel className="p-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Discover Any Indian Mutual Fund (MFAPI.in Live)</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Search the complete AMFI/MFAPI.in registry by scheme name or code and ingest full historical NAV into SQLite
            </p>
          </div>
          <form onSubmit={handleRemoteSearch} className="flex items-center gap-2 w-full lg:w-auto lg:min-w-[420px]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={remoteQuery}
                onChange={(e) => setRemoteQuery(e.target.value)}
                placeholder="e.g. Nippon India Small Cap, 118778, SBI Bluechip..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={remoteLoading || remoteQuery.trim().length < 2}
              className="px-4 h-9 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {remoteLoading ? 'Searching...' : 'Search MFAPI'}
            </button>
          </form>
        </div>

        {remoteResults.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-800/80 max-h-60 overflow-y-auto divide-y divide-slate-800/60">
            {remoteResults.map((item) => (
              <div key={item.scheme_code} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-slate-400 mr-2">{item.scheme_code}</span>
                  <span className="text-slate-100 font-medium">{item.scheme_name}</span>
                </div>
                {item.tracked ? (
                  <button
                    type="button"
                    onClick={() => openDetail(item.scheme_code)}
                    className="px-3 py-1.5 text-xs font-medium text-teal-400 hover:text-teal-300 border border-teal-500/30 rounded-md whitespace-nowrap shrink-0"
                  >
                    View Tracked
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={ingestingCode === item.scheme_code}
                    onClick={() => handleIngestRemote(item.scheme_code)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-blue-600 text-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{ingestingCode === item.scheme_code ? 'Ingesting...' : 'Ingest & Analyze'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* Local Database Filters */}
      <Panel className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Filter Tracked Schemes</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadSchemes()}
                placeholder="Name or scheme code..."
                className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={loadSchemes}
                className="px-3 h-9 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg whitespace-nowrap"
              >
                Apply
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              {['All', 'Equity', 'Debt', 'Hybrid', 'Index', 'Other'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Risk Level</label>
            <select
              value={riskLevel}
              onChange={(e) => setRiskLevel(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              {['All', 'Low', 'Low to Moderate', 'Moderate', 'High', 'Very High'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Return Period & Range (%)</label>
            <div className="flex gap-1.5">
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as '1Y' | '3Y' | '5Y')}
                className="h-9 px-2 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
              >
                <option value="1Y">1Y</option>
                <option value="3Y">3Y</option>
                <option value="5Y">5Y</option>
              </select>
              <input
                type="number"
                value={minReturn}
                onChange={(e) => setMinReturn(e.target.value)}
                placeholder="Min %"
                className="w-full h-9 px-2 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
              />
              <input
                type="number"
                value={maxReturn}
                onChange={(e) => setMaxReturn(e.target.value)}
                placeholder="Max %"
                className="w-full h-9 px-2 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
              />
            </div>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setWatchlistOnly((w) => !w)}
              className={`w-full h-9 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                watchlistOnly
                  ? 'bg-teal-600/20 border-teal-500/40 text-teal-300'
                  : 'bg-[#080D1A] border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {watchlistOnly ? 'Watchlist Active' : 'Watchlist Only'}
            </button>
          </div>
        </div>
      </Panel>

      {/* Main Split: Scheme List (Left) + Scheme Detail Fact Sheet (Right) */}
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadSchemes} />
      ) : schemes.length === 0 ? (
        <EmptyState
          title="No Matching Mutual Funds"
          description="Try widening your return range, clearing category filters, or searching MFAPI.in above to ingest a new scheme."
          actionLabel="Reset Filters"
          onAction={() => {
            setSearch('');
            setCategory('All');
            setFundHouse('All');
            setRiskLevel('All');
            setMinReturn('');
            setMaxReturn('');
            setWatchlistOnly(false);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Scheme Directory Table */}
          <Panel className="xl:col-span-7 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Tracked Mutual Funds ({schemes.length})
              </span>
              <span className="text-[11px] text-slate-400">Select a fund to inspect details</span>
            </div>
            <div className="divide-y divide-slate-800/70 max-h-[640px] overflow-y-auto">
              {schemes.map((s) => {
                const isSelected = selectedDetail?.scheme_code === s.scheme_code;
                return (
                  <div
                    key={s.scheme_code}
                    onClick={() => openDetail(s.scheme_code)}
                    className={`p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-600/10' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-100 truncate">{s.scheme_name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {s.broad_category} · {s.fund_house ?? 'AMC'} · Code {s.scheme_code}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-mono tabular-nums text-slate-200">{formatInr(s.latest_nav)}</div>
                        <div className={`text-[11px] font-mono tabular-nums ${returnToneClass(s.return_1y)}`}>
                          1Y: {formatPct(s.return_1y, 2, true)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlist(s);
                        }}
                        aria-label={s.in_watchlist ? 'Remove from watchlist' : 'Save to watchlist'}
                        className="p-1.5 rounded-md text-slate-400 hover:text-teal-400 hover:bg-slate-800"
                      >
                        {s.in_watchlist ? (
                          <BookmarkCheck className="w-4 h-4 text-teal-400" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* Fund Detail Fact Sheet */}
          <Panel className="xl:col-span-5 p-5 space-y-5">
            {detailLoading || !selectedDetail ? (
              <div className="py-16 text-center text-xs text-slate-400">Loading historical NAV details...</div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-400">
                      Code {selectedDetail.scheme_code} · {selectedDetail.broad_category} ·{' '}
                      {selectedDetail.fund_house ?? 'Fund House N/A'}
                    </div>
                    <h3 className="text-base font-semibold text-slate-100 mt-1 leading-snug">
                      {selectedDetail.scheme_name}
                    </h3>
                    <div className="text-xs text-slate-400 mt-1">
                      {selectedDetail.scheme_category ?? 'Category unavailable'} · {selectedDetail.scheme_type ?? 'Open Ended'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800/80">
                  <div>
                    <div className="text-[11px] text-slate-400">Latest NAV</div>
                    <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                      {formatInr(selectedDetail.latest_nav)}
                    </div>
                    <div className="text-[10px] text-slate-500">{selectedDetail.latest_nav_date ?? 'N/A'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">1Y Performance</div>
                    <div className={`text-base font-semibold font-mono tabular-nums mt-0.5 ${returnToneClass(selectedDetail.return_1y)}`}>
                      {formatPct(selectedDetail.return_1y, 2, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">3Y CAGR</div>
                    <div className={`text-base font-semibold font-mono tabular-nums mt-0.5 ${returnToneClass(selectedDetail.cagr_3y)}`}>
                      {formatPct(selectedDetail.cagr_3y, 2, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">5Y CAGR</div>
                    <div className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${returnToneClass(selectedDetail.cagr_5y)}`}>
                      {formatPct(selectedDetail.cagr_5y, 2, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Volatility / Max DD</div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-slate-200 mt-0.5">
                      {formatPct(selectedDetail.volatility, 1)} / {formatPct(selectedDetail.max_drawdown, 1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Risk Level</div>
                    <div className={`text-sm font-semibold mt-0.5 ${riskToneClass(selectedDetail.risk_level)}`}>
                      {selectedDetail.risk_level ?? 'N/A'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-2">
                    Historical NAV Curve ({selectedDetail.observations_count} observations)
                  </div>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={detailNav}>
                        <defs>
                          <linearGradient id="detailNavFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#14B8A6" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="nav_date" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={25} />
                        <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={48} domain={['auto', 'auto']} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                          formatter={(v: any) => [formatInr(Number(v)), 'NAV']}
                        />
                        <Area type="monotone" dataKey="nav" stroke="#14B8A6" strokeWidth={1.8} fill="url(#detailNavFill)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => onSelectScheme(selectedDetail.scheme_code, 'performance')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Deep Analytics</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFileFromApi(
                        `/api/reports/fund/${selectedDetail.scheme_code}`,
                        `FundScope_Fund_${selectedDetail.scheme_code}.pdf`
                      ).catch((err) => onToast({ type: 'error', title: 'PDF Failed', description: err.message }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Fact Sheet PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFileFromApi(
                        `/api/exports/nav/${selectedDetail.scheme_code}.csv`,
                        `FundScope_NAV_${selectedDetail.scheme_code}.csv`
                      ).catch((err) => onToast({ type: 'error', title: 'CSV Failed', description: err.message }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>NAV CSV</span>
                  </button>
                </div>
              </>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
