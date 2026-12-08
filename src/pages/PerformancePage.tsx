import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Info } from 'lucide-react';
import { api, downloadFileFromApi } from '../services/api';
import {
  formatInr,
  formatPct,
  formatRatio,
  returnToneClass,
  riskToneClass,
} from '../utils/formatters';
import {
  ErrorState,
  KpiCard,
  LoadingSkeleton,
  Panel,
  SectionHeader,
} from '../components/UiPrimitives';
import { SchemeRecord } from '../types/fundscope';

export function PerformancePage({
  selectedSchemeCode,
  onChangeSchemeCode,
  onToast,
}: {
  selectedSchemeCode: number;
  onChangeSchemeCode: (code: number) => void;
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rfInput, setRfInput] = useState('6.5');
  const [rollingWindow, setRollingWindow] = useState<'1Y' | '3Y' | '5Y'>('1Y');

  useEffect(() => {
    api
      .getSchemes({ pageSize: 100 })
      .then((res) => setSchemes(res.items))
      .catch(() => {});
  }, []);

  const fetchPerformance = async () => {
    setLoading(true);
    setError(null);
    try {
      const rfDecimal = Number(rfInput) / 100;
      const res = await api.getPerformanceAnalytics(selectedSchemeCode, {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        riskFreeRate: Number.isFinite(rfDecimal) ? rfDecimal : undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to calculate performance analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPerformance();
  }, [selectedSchemeCode]);

  if (loading && !data) return <LoadingSkeleton rows={6} />;
  if (error && !data) return <ErrorState message={error} onRetry={fetchPerformance} />;

  const m = data?.metrics ?? {};
  const rollingObj = data?.rollingReturns?.[rollingWindow];

  return (
    <div className="space-y-6">
      {/* Control Toolbar */}
      <Panel className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Mutual Fund Scheme</label>
            <select
              value={selectedSchemeCode}
              onChange={(e) => onChangeSchemeCode(Number(e.target.value))}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              {schemes.map((s) => (
                <option key={s.scheme_code} value={s.scheme_code}>
                  {s.scheme_name} ({s.scheme_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Risk-Free Rate (% p.a.)</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="20"
              value={rfInput}
              onChange={(e) => setRfInput(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchPerformance}
              className="flex-1 h-9 px-3 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              Recalculate
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFileFromApi(
                  `/api/reports/performance/${selectedSchemeCode}`,
                  `FundScope_Performance_${selectedSchemeCode}.pdf`
                ).catch((err) => onToast({ type: 'error', title: 'PDF Failed', description: err.message }))
              }
              title="Download Performance PDF"
              className="h-9 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </Panel>

      {/* Scheme Title Strip */}
      {data?.scheme && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">{data.scheme.scheme_name}</h2>
            <div className="text-xs text-slate-400 mt-0.5">
              {data.scheme.fund_house ?? 'AMC'} · {data.scheme.broad_category} · {m.observationsCount ?? 0} observations ({m.firstNavDate ?? 'N/A'} to {m.latestNavDate ?? 'N/A'})
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Risk Classification</div>
            <div className={`text-sm font-semibold ${riskToneClass(m.riskLevel)}`}>{m.riskLevel ?? 'N/A'}</div>
          </div>
        </div>
      )}

      {/* 10 Quantitative Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <KpiCard label="Latest NAV" value={formatInr(m.latestNav)} subtext={m.latestNavDate ?? 'N/A'} />
        <KpiCard
          label="Absolute Return"
          value={formatPct(m.absoluteReturn, 2, true)}
          toneClass={returnToneClass(m.absoluteReturn)}
          subtext="Selected span total"
        />
        <KpiCard
          label="Full-Period CAGR"
          value={formatPct(m.cagr, 2, true)}
          toneClass={returnToneClass(m.cagr)}
          subtext="Calendar days / 365.25"
        />
        <KpiCard
          label="1-Year Return"
          value={formatPct(m.return1y, 2, true)}
          toneClass={returnToneClass(m.return1y)}
          subtext={m.return1y === null ? 'Insufficient history (<1Y)' : 'Trailing 365 days'}
        />
        <KpiCard
          label="3Y / 5Y CAGR"
          value={`${formatPct(m.cagr3y, 1, true)} / ${formatPct(m.cagr5y, 1, true)}`}
          subtext="Annualized windows"
        />
        <KpiCard
          label="Annualized Volatility"
          value={formatPct(m.volatility, 2)}
          subtext="Daily std dev × √252"
        />
        <KpiCard
          label="Sharpe Ratio"
          value={formatRatio(m.sharpeRatio)}
          toneClass={m.sharpeRatio !== null && m.sharpeRatio > 1 ? 'text-teal-400' : 'text-slate-100'}
          subtext={`Rf = ${(Number(data?.assumptions?.riskFreeRate ?? 0.065) * 100).toFixed(2)}%`}
        />
        <KpiCard
          label="Sortino Ratio"
          value={formatRatio(m.sortinoRatio)}
          toneClass={m.sortinoRatio !== null && m.sortinoRatio > 1.2 ? 'text-teal-400' : 'text-slate-100'}
          subtext={`Downside dev: ${formatPct(m.downsideDeviation, 2)}`}
        />
        <KpiCard
          label="Maximum Drawdown"
          value={formatPct(m.maxDrawdown, 2)}
          toneClass="text-rose-400"
          subtext="Peak-to-trough decline"
        />
        <KpiCard
          label="Beta / CAPM Alpha"
          value={`${formatRatio(m.beta)} / ${formatPct(m.alpha, 2, true)}`}
          toneClass={returnToneClass(m.alpha)}
          subtext={m.beta === null ? 'Benchmark N/A' : `${m.benchmarkObservations} paired days`}
        />
      </div>

      {/* Assumptions & Transparency Disclosure */}
      <Panel className="p-3.5 flex items-start gap-3 text-xs text-slate-300">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <span className="font-medium text-slate-100">Calculation Conventions: </span>
          <span>
            CAGR uses actual calendar day span divided by 365.25. Volatility and Sortino downside deviation annualize
            daily NAV returns using 252 trading days. Risk-free rate is set to{' '}
            {(Number(data?.assumptions?.riskFreeRate ?? 0.065) * 100).toFixed(2)}% p.a.{' '}
            {data?.assumptions?.benchmarkNote}
          </span>
        </div>
      </Panel>

      {/* Historical NAV + Underwater Drawdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Historical NAV Trajectory</h3>
          <p className="text-xs text-slate-400 mb-3">Actual daily NAV observations from MFAPI.in</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.navSeries ?? []}>
                <defs>
                  <linearGradient id="perfNavFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="nav_date" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={30} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={52} domain={['auto', 'auto']} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                  formatter={(v: any) => [formatInr(Number(v)), 'NAV']}
                />
                <Area type="monotone" dataKey="nav" stroke="#3B82F6" strokeWidth={2} fill="url(#perfNavFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Underwater Drawdown Curve (%)</h3>
          <p className="text-xs text-slate-400 mb-3">Percentage decline from running historical NAV peak</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.drawdownSeries ?? []}>
                <defs>
                  <linearGradient id="ddFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#EF4444" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#EF4444" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="nav_date" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={30} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={45} tickFormatter={(v) => `${v}%`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                  formatter={(v: any) => [`${v}%`, 'Drawdown']}
                />
                <Area type="monotone" dataKey="drawdown_pct" stroke="#EF4444" strokeWidth={1.6} fill="url(#ddFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Rolling Returns & Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel className="p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Rolling Returns ({rollingWindow})</h3>
              <p className="text-xs text-slate-400">
                {rollingObj?.summary?.count > 0
                  ? `${rollingObj.summary.count} windows · Positive ${formatPct(rollingObj.summary.positivePct, 1)} · Median ${formatPct(rollingObj.summary.median)}`
                  : 'Insufficient history for selected rolling horizon'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#080D1A] border border-slate-800 rounded-lg">
              {(['1Y', '3Y', '5Y'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setRollingWindow(w)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    rollingWindow === w ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          {rollingObj?.series?.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={rollingObj.series.map((s: any) => ({
                    nav_date: s.nav_date,
                    pct: Number((s.rolling_return * 100).toFixed(2)),
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="nav_date" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={28} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={44} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                    formatter={(v: any) => [`${v}%`, `${rollingWindow} Rolling CAGR`]}
                  />
                  <Line type="monotone" dataKey="pct" stroke="#14B8A6" strokeWidth={1.8} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              Not enough historical NAV observations for a {rollingWindow} rolling window.
            </div>
          )}
        </Panel>

        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Daily Return Distribution</h3>
          <p className="text-xs text-slate-400 mb-3">
            Mean daily: {data?.returnDistribution?.meanPct ?? 'N/A'}% · Daily std: {data?.returnDistribution?.stdPct ?? 'N/A'}%
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.returnDistribution?.bins ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 9 }} minTickGap={16} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={35} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                  formatter={(v: any) => [`${v} days`, 'Frequency']}
                />
                <Bar dataKey="count" radius={[2, 2, 0, 0]}>
                  {(data?.returnDistribution?.bins ?? []).map((b: any, idx: number) => (
                    <Cell key={idx} fill={b.midpoint >= 0 ? '#3B82F6' : '#F59E0B'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </div>
  );
}
