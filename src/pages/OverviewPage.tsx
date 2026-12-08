import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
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
  KpiCard,
  LoadingSkeleton,
  Panel,
  SectionHeader,
} from '../components/UiPrimitives';
import { NavTab, SchemeRecord } from '../types/fundscope';

type SortField = 'return_1y' | 'cagr_3y' | 'cagr_5y' | 'latest_nav' | 'sharpe_ratio';

export function OverviewPage({
  onSelectScheme,
  onNavigate,
  onToast,
}: {
  onSelectScheme: (code: number, tab?: NavTab) => void;
  onNavigate: (tab: NavTab) => void;
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [fundHouseFilter, setFundHouseFilter] = useState<string>('All');
  const [sortField, setSortField] = useState<SortField>('return_1y');
  const [sortAsc, setSortAsc] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchOverview = async (cat = categoryFilter, house = fundHouseFilter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getOverview({ category: cat, fundHouse: house });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview(categoryFilter, fundHouseFilter);
  }, [categoryFilter, fundHouseFilter]);

  const handleManualQuickSync = async () => {
    setRefreshing(true);
    try {
      const res = await api.runEtl({ latestOnly: true });
      onToast({
        type: 'success',
        title: 'Latest NAV Sync Complete',
        description: `${res.recordsInserted} new observations loaded (${res.status}).`,
      });
      await fetchOverview();
    } catch (err) {
      onToast({
        type: 'error',
        title: 'NAV Sync Failed',
        description: err instanceof Error ? err.message : 'Unable to sync from MFAPI.in',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const sortedFunds = useMemo(() => {
    const list: SchemeRecord[] = data?.topFunds ?? [];
    return [...list].sort((a, b) => {
      const va = a[sortField] ?? -999;
      const vb = b[sortField] ?? -999;
      return sortAsc ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
  }, [data, sortField, sortAsc]);

  if (loading && !data) return <LoadingSkeleton rows={6} />;
  if (error && !data) return <ErrorState message={error} onRetry={() => fetchOverview()} />;
  if (!data || data.kpis.totalSchemes === 0) {
    return (
      <EmptyState
        title="Initializing Mutual Fund Warehouse"
        description="No schemes are loaded yet. Trigger an ETL fetch from MFAPI.in to populate live Indian mutual fund NAV records."
        actionLabel="Run Initial ETL Fetch"
        onAction={handleManualQuickSync}
      />
    );
  }

  const kpis = data.kpis;
  const marketOverview: any[] = data.marketOverview ?? [];
  const categoriesOrder = ['Equity', 'Debt', 'Hybrid', 'Index'];
  const orderedMarket = categoriesOrder.map(
    (cat) =>
      marketOverview.find((m) => m.category === cat) ?? {
        category: cat,
        count: 0,
        avg_return_1y: null,
        avg_volatility: null,
        best_return_1y: null,
      }
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortAsc((p) => !p);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const { profile, firebaseUser } = useAuth();
  const displayName = profile?.full_name || firebaseUser?.displayName || 'Investor';

  return (
    <div className="space-y-6">
      {/* Personalized Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Welcome back, {displayName}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Here&apos;s your mutual fund intelligence overview.
          </p>
        </div>
        {profile?.preferred_category && profile.preferred_category !== 'All' && (
          <div className="text-xs text-slate-400">
            Focus Mandate: <span className="text-slate-200 font-medium">{profile.preferred_category}</span> · Risk Profile:{' '}
            <span className="text-teal-400 font-medium">{profile.risk_profile}</span>
          </div>
        )}
      </div>

      {/* Global Filter & Action Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
            {['All', 'Equity', 'Debt', 'Hybrid', 'Index'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <select
            value={fundHouseFilter}
            onChange={(e) => setFundHouseFilter(e.target.value)}
            aria-label="Filter by Fund House"
            className="h-9 px-3 text-xs bg-[#0F172A] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="All">All Fund Houses</option>
            {(data.fundHouses ?? []).map((fh: string) => (
              <option key={fh} value={fh}>
                {fh}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="px-3.5 py-2 text-xs font-medium bg-[#0F172A] hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Explore MFAPI Directory
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={handleManualQuickSync}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing NAV...' : 'Sync Latest NAV'}</span>
          </button>
        </div>
      </div>

      {/* 8 Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Mutual Funds Tracked"
          value={String(kpis.totalSchemes)}
          subtext={`${kpis.totalNavRecords?.toLocaleString('en-IN') ?? 0} verified NAV rows`}
          onClick={() => onNavigate('explorer')}
        />
        <KpiCard
          label="Total Fund Categories"
          value={String(kpis.totalCategories)}
          subtext="Equity · Debt · Hybrid · Index"
        />
        <KpiCard
          label="Latest Available NAV Date"
          value={kpis.latestNavDate ?? 'N/A'}
          subtext={
            kpis.bestFund?.latest_nav
              ? `Top fund NAV: ${formatInr(kpis.bestFund.latest_nav)}`
              : 'Live MFAPI.in series'
          }
        />
        <KpiCard
          label="Average 1-Year Category Return"
          value={formatPct(kpis.avgReturn1y, 2, true)}
          toneClass={returnToneClass(kpis.avgReturn1y)}
          subtext={`Risk-free rate: ${(Number(kpis.riskFreeRate ?? 0.065) * 100).toFixed(2)}%`}
        />
        <KpiCard
          label="Best-Performing Fund (1Y)"
          value={formatPct(kpis.bestFund?.return_1y, 2, true)}
          toneClass="text-emerald-400"
          subtext={kpis.bestFund ? shortSchemeName(kpis.bestFund.scheme_name, 34) : 'N/A'}
          onClick={kpis.bestFund ? () => onSelectScheme(kpis.bestFund.scheme_code, 'performance') : undefined}
        />
        <KpiCard
          label="Lowest-Performing Fund (1Y)"
          value={formatPct(kpis.lowestFund?.return_1y, 2, true)}
          toneClass={returnToneClass(kpis.lowestFund?.return_1y)}
          subtext={kpis.lowestFund ? shortSchemeName(kpis.lowestFund.scheme_name, 34) : 'N/A'}
          onClick={
            kpis.lowestFund ? () => onSelectScheme(kpis.lowestFund.scheme_code, 'performance') : undefined
          }
        />
        <KpiCard
          label="Funds Analyzed"
          value={`${kpis.analyzedSchemes} / ${kpis.totalSchemes}`}
          subtext="Sufficient observations (>= 30 days)"
          onClick={() => onNavigate('performance')}
        />
        <KpiCard
          label="Last Successful ETL Update"
          value={kpis.lastEtlStatus ?? 'Pending'}
          toneClass={kpis.lastEtlStatus === 'SUCCESS' ? 'text-teal-400' : 'text-amber-400'}
          subtext={kpis.lastEtlDate ? `${kpis.lastEtlDate} UTC` : 'Run ETL in Data Management'}
          onClick={() => onNavigate('data')}
        />
      </div>

      {/* A. Market Overview */}
      <section>
        <SectionHeader
          title="Market Overview by Mandate"
          subtitle="Equal-weighted category averages computed from stored historical NAV series"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {orderedMarket.map((cat) => (
            <Panel key={cat.category} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-100">{cat.category} Funds</span>
                <span className="text-xs font-mono tabular-nums text-slate-400">{cat.count} schemes</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80">
                <div>
                  <div className="text-[11px] text-slate-400">Avg 1Y Return</div>
                  <div className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${returnToneClass(cat.avg_return_1y)}`}>
                    {formatPct(cat.avg_return_1y, 2, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Avg Volatility</div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-slate-200 mt-0.5">
                    {formatPct(cat.avg_volatility, 2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">3Y Avg CAGR</div>
                  <div className={`text-xs font-mono tabular-nums mt-0.5 ${returnToneClass(cat.avg_cagr_3y)}`}>
                    {formatPct(cat.avg_cagr_3y, 2, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Best 1Y</div>
                  <div className="text-xs font-mono tabular-nums text-teal-400 mt-0.5">
                    {formatPct(cat.best_return_1y, 2, true)}
                  </div>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      </section>

      {/* B. Performance Trends Charts */}
      <section className="space-y-4">
        <SectionHeader
          title="Performance Trends & Distribution"
          subtitle={`Primary NAV trajectory for ${shortSchemeName(data.charts.showcaseSchemeName, 50)} alongside benchmark & category analytics`}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* NAV Historical Trend (2 cols) */}
          <Panel className="p-4 lg:col-span-2">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Historical NAV Trend (INR)</h3>
                <p className="text-xs text-slate-400 truncate max-w-lg">{data.charts.showcaseSchemeName}</p>
              </div>
              <button
                type="button"
                onClick={() => onSelectScheme(data.charts.showcaseSchemeCode, 'performance')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
              >
                Full Analytics
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.charts.navTrend}>
                  <defs>
                    <linearGradient id="navFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="nav_date" tick={{ fill: '#64748B', fontSize: 11 }} minTickGap={30} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    width={58}
                    domain={['auto', 'auto']}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                    formatter={(value: any) => [formatInr(Number(value)), 'NAV']}
                  />
                  <Area type="monotone" dataKey="nav" stroke="#3B82F6" strokeWidth={2} fill="url(#navFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {/* Fund Performance Distribution */}
          <Panel className="p-4">
            <h3 className="text-sm font-semibold text-slate-100">1Y Return Distribution</h3>
            <p className="text-xs text-slate-400 mb-3">Count of tracked schemes by return bracket</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.performanceDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} allowDecimals={false} width={30} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                    formatter={(v: any) => [`${v} funds`, 'Count']}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} fill="#14B8A6" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Monthly Return Trend */}
          <Panel className="p-4">
            <h3 className="text-sm font-semibold text-slate-100">Monthly Benchmark Return (%)</h3>
            <p className="text-xs text-slate-400 mb-3">Trailing 24 calendar months</p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.monthlyReturns}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="period" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={18} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} width={40} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                    formatter={(v: any) => [`${v}%`, 'Monthly Return']}
                  />
                  <Bar dataKey="return_pct" radius={[2, 2, 0, 0]}>
                    {(data.charts.monthlyReturns ?? []).map((entry: any, i: number) => (
                      <Cell key={i} fill={entry.return_pct >= 0 ? '#10B981' : '#EF4444'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {/* Yearly Return Comparison */}
          <Panel className="p-4">
            <h3 className="text-sm font-semibold text-slate-100">Yearly Benchmark Return (%)</h3>
            <p className="text-xs text-slate-400 mb-3">Calendar-year progression</p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.yearlyReturns}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="year" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} width={40} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                    formatter={(v: any) => [`${v}%`, 'Annual Return']}
                  />
                  <Bar dataKey="return_pct" radius={[3, 3, 0, 0]}>
                    {(data.charts.yearlyReturns ?? []).map((entry: any, i: number) => (
                      <Cell key={i} fill={entry.return_pct >= 0 ? '#3B82F6' : '#EF4444'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {/* Category-wise Average 1Y & 3Y Performance */}
          <Panel className="p-4">
            <h3 className="text-sm font-semibold text-slate-100">Category Performance (%)</h3>
            <p className="text-xs text-slate-400 mb-3">Average 1Y Return vs 3Y CAGR</p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(data.charts.categoryPerformance ?? []).map((c: any) => ({
                    category: c.category,
                    ret1y: c.avg_return_1y !== null ? Number((c.avg_return_1y * 100).toFixed(2)) : 0,
                    cagr3y: c.avg_cagr_3y !== null ? Number((c.avg_cagr_3y * 100).toFixed(2)) : 0,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="category" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} width={40} tickFormatter={(v) => `${v}%`} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                  <Bar dataKey="ret1y" name="Avg 1Y %" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="cagr3y" name="Avg 3Y CAGR %" fill="#14B8A6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      </section>

      {/* C. Top Performing Funds Table */}
      <section>
        <SectionHeader
          title="Top Performing Tracked Funds"
          subtitle="Click any column header to sort or select a scheme to inspect its full quantitative tear sheet"
        />
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-4">Fund Name & Category</th>
                  <th className="py-3 px-3 text-right">
                    <button type="button" onClick={() => toggleSort('latest_nav')} className="inline-flex items-center gap-1 hover:text-slate-200">
                      Latest NAV <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button type="button" onClick={() => toggleSort('return_1y')} className="inline-flex items-center gap-1 hover:text-slate-200">
                      1Y Return <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button type="button" onClick={() => toggleSort('cagr_3y')} className="inline-flex items-center gap-1 hover:text-slate-200">
                      3Y CAGR <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button type="button" onClick={() => toggleSort('cagr_5y')} className="inline-flex items-center gap-1 hover:text-slate-200">
                      5Y CAGR <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button type="button" onClick={() => toggleSort('sharpe_ratio')} className="inline-flex items-center gap-1 hover:text-slate-200">
                      Sharpe <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right">Risk Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {sortedFunds.map((fund) => (
                  <tr
                    key={fund.scheme_code}
                    onClick={() => onSelectScheme(fund.scheme_code, 'performance')}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-medium text-slate-100 truncate">{fund.scheme_name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {fund.broad_category} · {fund.scheme_category ?? 'Mutual Fund'} · Code {fund.scheme_code}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {formatInr(fund.latest_nav)}
                    </td>
                    <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${returnToneClass(fund.return_1y)}`}>
                      {formatPct(fund.return_1y, 2, true)}
                    </td>
                    <td className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${returnToneClass(fund.cagr_3y)}`}>
                      {formatPct(fund.cagr_3y, 2, true)}
                    </td>
                    <td className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${returnToneClass(fund.cagr_5y)}`}>
                      {formatPct(fund.cagr_5y, 2, true)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {formatRatio(fund.sharpe_ratio)}
                    </td>
                    <td className={`py-3 px-4 text-right font-medium whitespace-nowrap ${riskToneClass(fund.risk_level)}`}>
                      {fund.risk_level ?? 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </section>

      {/* D. Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Recent ETL Executions</h3>
          <div className="space-y-2.5 text-xs">
            {(data.recentActivity?.etlLogs ?? []).map((log: any) => (
              <div key={log.id} className="pb-2.5 border-b border-slate-800/70 last:border-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-slate-200">
                    Run #{log.id} · {log.execution_status}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                    {log.execution_date}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                  +{log.records_inserted} rows
                </div>
              </div>
            ))}
            {(data.recentActivity?.etlLogs ?? []).length === 0 && (
              <div className="text-xs text-slate-500">No ETL logs yet.</div>
            )}
          </div>
        </Panel>

        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Latest NAV Updates</h3>
          <div className="space-y-2.5 text-xs">
            {(data.recentActivity?.newlyAddedSchemes ?? []).map((s: any) => (
              <button
                key={s.scheme_code}
                type="button"
                onClick={() => onSelectScheme(s.scheme_code, 'performance')}
                className="w-full text-left pb-2.5 border-b border-slate-800/70 last:border-0 flex items-center justify-between gap-2 hover:text-blue-300"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-200 truncate">{shortSchemeName(s.scheme_name, 34)}</div>
                  <div className="text-[11px] text-slate-400">{s.broad_category} · {s.latest_nav_date ?? 'N/A'}</div>
                </div>
                <div className="font-mono tabular-nums text-slate-200 shrink-0">{formatInr(s.latest_nav)}</div>
              </button>
            ))}
          </div>
        </Panel>

        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Recently Generated Reports</h3>
          <div className="space-y-2.5 text-xs">
            {(data.recentActivity?.recentReports ?? []).map((r: any) => (
              <div key={r.id} className="pb-2.5 border-b border-slate-800/70 last:border-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-slate-200 truncate">{r.title}</div>
                  <div className="text-[11px] text-slate-400">
                    {r.report_type} · {r.created_at}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-teal-400 shrink-0">{r.format}</span>
              </div>
            ))}
            {(data.recentActivity?.recentReports ?? []).length === 0 && (
              <div className="text-xs text-slate-500">
                No reports exported yet. Visit Reports & Exports to generate PDFs or CSVs.
              </div>
            )}
          </div>
        </Panel>
      </section>
    </div>
  );
}
