import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Check, Download, Plus, X } from 'lucide-react';
import { api, downloadFileFromApi } from '../services/api';
import {
  formatInr,
  formatPct,
  formatRatio,
  returnToneClass,
  riskToneClass,
  shortSchemeName,
} from '../utils/formatters';
import { ErrorState, LoadingSkeleton, Panel, SectionHeader } from '../components/UiPrimitives';
import { SchemeRecord } from '../types/fundscope';

const SERIES_COLORS = ['#3B82F6', '#14B8A6', '#F59E0B', '#EC4899', '#A855F7'];

export function ComparisonPage({
  onToast,
}: {
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<number[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSchemes({ pageSize: 100 })
      .then((res) => {
        setSchemes(res.items);
        if (res.items.length >= 3) {
          const initial = res.items.slice(0, 3).map((s) => s.scheme_code);
          setSelectedCodes(initial);
          runComparison(initial);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const runComparison = async (codes = selectedCodes, sd = startDate, ed = endDate) => {
    if (codes.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.compareFunds({
        schemeCodes: codes,
        startDate: sd || undefined,
        endDate: ed || undefined,
      });
      setComparison(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setLoading(false);
    }
  };

  const toggleFund = (code: number) => {
    if (selectedCodes.includes(code)) {
      if (selectedCodes.length <= 2) {
        onToast({ type: 'info', title: 'Minimum 2 Funds Required', description: 'Keep at least 2 funds selected to compare.' });
        return;
      }
      const next = selectedCodes.filter((c) => c !== code);
      setSelectedCodes(next);
      runComparison(next);
    } else {
      if (selectedCodes.length >= 5) {
        onToast({ type: 'info', title: 'Maximum 5 Funds', description: 'Deselect a fund before adding another.' });
        return;
      }
      const next = [...selectedCodes, code];
      setSelectedCodes(next);
      runComparison(next);
    }
  };

  if (loading && !comparison) return <LoadingSkeleton rows={5} />;
  if (error && !comparison) return <ErrorState message={error} onRetry={() => runComparison()} />;

  const funds: any[] = comparison?.funds ?? [];

  return (
    <div className="space-y-6">
      {/* Multi-fund Selection & Range Controls */}
      <Panel className="p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Select 2 to 5 Mutual Funds to Compare</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {comparison?.assumptions?.note} Risk-free rate:{' '}
              {((comparison?.assumptions?.riskFreeRate ?? 0.065) * 100).toFixed(2)}% p.a.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
            <button
              type="button"
              onClick={() => runComparison()}
              className="h-9 px-3.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg whitespace-nowrap"
            >
              Update Range
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFileFromApi('/api/reports/compare', 'FundScope_Comparison_Report.pdf', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ schemeCodes: selectedCodes }),
                }).catch((e) => onToast({ type: 'error', title: 'PDF Failed', description: e.message }))
              }
              className="h-9 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFileFromApi('/api/exports/comparison.csv', 'FundScope_Comparison.csv', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ schemeCodes: selectedCodes }),
                }).catch((e) => onToast({ type: 'error', title: 'CSV Failed', description: e.message }))
              }
              className="h-9 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Fund selector buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-40 overflow-y-auto pt-2 border-t border-slate-800/80">
          {schemes.map((s) => {
            const activeIdx = selectedCodes.indexOf(s.scheme_code);
            const active = activeIdx >= 0;
            return (
              <button
                key={s.scheme_code}
                type="button"
                onClick={() => toggleFund(s.scheme_code)}
                className={`px-3 py-2 rounded-lg text-left text-xs border flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-blue-600/15 border-blue-500/40 text-slate-100'
                    : 'bg-[#080D1A] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="truncate">{shortSchemeName(s.scheme_name, 30)}</span>
                {active ? (
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: SERIES_COLORS[activeIdx % SERIES_COLORS.length] }} />
                ) : (
                  <Plus className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                )}
              </button>
            );
          })}
        </div>
      </Panel>

      {/* Normalized Growth Chart (Base = 100) */}
      <Panel className="p-4">
        <SectionHeader
          title="Normalized Growth Comparison (Base = 100)"
          subtitle={`Aligned overlapping window: ${comparison?.assumptions?.dateRange?.normalizedBaseStart ?? 'N/A'} to ${comparison?.assumptions?.dateRange?.normalizedBaseEnd ?? 'N/A'}`}
        />
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={comparison?.normalizedSeries ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis dataKey="date" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={28} />
              <YAxis tick={{ fill: '#64748B', fontSize: 11 }} width={48} domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {funds.map((f, idx) => (
                <Line
                  key={f.scheme_code}
                  type="monotone"
                  dataKey={String(f.scheme_code)}
                  name={shortSchemeName(f.scheme_name, 26)}
                  stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      {/* Return Comparison & Risk-Return Scatter */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Return Comparison (% Annualized)</h3>
          <p className="text-xs text-slate-400 mb-3">1-Year Return vs 3-Year CAGR across selected schemes</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={funds.map((f) => ({
                  name: shortSchemeName(f.scheme_name, 16),
                  r1y: f.return1y !== null ? Number((f.return1y * 100).toFixed(2)) : 0,
                  cagr3y: f.cagr3y !== null ? Number((f.cagr3y * 100).toFixed(2)) : 0,
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={42} tickFormatter={(v) => `${v}%`} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="r1y" name="1Y Return %" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="cagr3y" name="3Y CAGR %" fill="#14B8A6" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Risk-Return Scatter Plot</h3>
          <p className="text-xs text-slate-400 mb-3">Annualized Volatility (%) vs Full-Period CAGR (%)</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis
                  type="number"
                  dataKey="vol"
                  name="Volatility"
                  unit="%"
                  tick={{ fill: '#64748B', fontSize: 10 }}
                />
                <YAxis
                  type="number"
                  dataKey="cagr"
                  name="CAGR"
                  unit="%"
                  tick={{ fill: '#64748B', fontSize: 10 }}
                />
                <ZAxis range={[90, 90]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                  formatter={(value: any, name: any) => [`${value}%`, name]}
                />
                <Scatter
                  name="Compared Funds"
                  data={funds
                    .filter((f) => f.volatility !== null && f.cagr !== null)
                    .map((f) => ({
                      name: shortSchemeName(f.scheme_name, 26),
                      vol: Number((f.volatility * 100).toFixed(2)),
                      cagr: Number((f.cagr * 100).toFixed(2)),
                    }))}
                  fill="#3B82F6"
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Ranking & Metrics Table */}
      <Panel className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800/80">
          <h3 className="text-sm font-semibold text-slate-100">Performance Ranking & Risk Matrix</h3>
          <p className="text-xs text-slate-400">Ranked by Sharpe Ratio over the selected analysis window</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] font-medium text-slate-400">
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-3">Mutual Fund</th>
                <th className="py-3 px-3 text-right">Latest NAV</th>
                <th className="py-3 px-3 text-right">1Y Ret</th>
                <th className="py-3 px-3 text-right">3Y CAGR</th>
                <th className="py-3 px-3 text-right">5Y CAGR</th>
                <th className="py-3 px-3 text-right">Volatility</th>
                <th className="py-3 px-3 text-right">Sharpe</th>
                <th className="py-3 px-3 text-right">Sortino</th>
                <th className="py-3 px-3 text-right">Max DD</th>
                <th className="py-3 px-4 text-right">Beta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {funds.map((f) => (
                <tr key={f.scheme_code} className="hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono font-semibold text-blue-400">#{f.rank}</td>
                  <td className="py-3 px-3 max-w-xs">
                    <div className="font-medium text-slate-100 truncate">{f.scheme_name}</div>
                    <div className={`text-[11px] ${riskToneClass(f.riskLevel)}`}>
                      {f.broad_category} · {f.riskLevel}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatInr(f.latestNav)}</td>
                  <td className={`py-3 px-3 text-right font-mono tabular-nums ${returnToneClass(f.return1y)}`}>
                    {formatPct(f.return1y, 2, true)}
                  </td>
                  <td className={`py-3 px-3 text-right font-mono tabular-nums ${returnToneClass(f.cagr3y)}`}>
                    {formatPct(f.cagr3y, 2, true)}
                  </td>
                  <td className={`py-3 px-3 text-right font-mono tabular-nums ${returnToneClass(f.cagr5y)}`}>
                    {formatPct(f.cagr5y, 2, true)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPct(f.volatility, 2)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-teal-400">{formatRatio(f.sharpeRatio)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatRatio(f.sortinoRatio)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-400">{formatPct(f.maxDrawdown, 2)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatRatio(f.beta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
