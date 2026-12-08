import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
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
import { Play } from 'lucide-react';
import { api } from '../services/api';
import { formatInrCompact, formatPct, formatRatio, returnToneClass, shortSchemeName } from '../utils/formatters';
import { ErrorState, KpiCard, LoadingSkeleton, Panel, SectionHeader } from '../components/UiPrimitives';
import { SchemeRecord } from '../types/fundscope';

export function AdvancedAnalyticsPage({
  selectedSchemeCode,
  onChangeSchemeCode,
}: {
  selectedSchemeCode: number;
  onChangeSchemeCode: (code: number) => void;
}) {
  const [subTab, setSubTab] = useState<'montecarlo' | 'cohort' | 'category' | 'distribution'>('montecarlo');
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [advData, setAdvData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Monte Carlo state
  const [initialAmount, setInitialAmount] = useState(100000);
  const [monthlySip, setMonthlySip] = useState(10000);
  const [horizonYears, setHorizonYears] = useState(7);
  const [numSimulations, setNumSimulations] = useState(500);
  const [mcResult, setMcResult] = useState<any>(null);
  const [mcLoading, setMcLoading] = useState(false);

  useEffect(() => {
    Promise.all([api.getSchemes({ pageSize: 100 }), api.getAdvancedAnalytics()])
      .then(([schRes, advRes]) => {
        setSchemes(schRes.items);
        setAdvData(advRes);
        setLoading(false);
        runSimulation(selectedSchemeCode, initialAmount, monthlySip, horizonYears, numSimulations);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const runSimulation = async (
    code = selectedSchemeCode,
    init = initialAmount,
    sip = monthlySip,
    yrs = horizonYears,
    sims = numSimulations
  ) => {
    setMcLoading(true);
    try {
      const res = await api.runMonteCarlo({
        scheme_code: code,
        initialAmount: init,
        monthlySip: sip,
        horizonYears: yrs,
        numSimulations: sims,
      });
      setMcResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setMcLoading(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;
  if (error && !advData) return <ErrorState message={error} />;

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg w-fit">
        {[
          { id: 'montecarlo', label: 'Monte Carlo Simulation' },
          { id: 'cohort', label: 'Cohort Analysis' },
          { id: 'category', label: 'Category Analysis' },
          { id: 'distribution', label: 'Volatility & Risk Distribution' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. Monte Carlo Simulation */}
      {subTab === 'montecarlo' && (
        <div className="space-y-5">
          <Panel className="p-4">
            <SectionHeader
              title="Monte Carlo Wealth Projection (Geometric Brownian Motion)"
              subtitle="Calibrated strictly from historical daily log-return drift and volatility of the selected fund"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Underlying Mutual Fund</label>
                <select
                  value={selectedSchemeCode}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onChangeSchemeCode(next);
                  }}
                  className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
                >
                  {schemes.map((s) => (
                    <option key={s.scheme_code} value={s.scheme_code}>
                      {shortSchemeName(s.scheme_name, 42)} ({s.broad_category})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Lump Sum (₹)</label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={initialAmount}
                  onChange={(e) => setInitialAmount(Number(e.target.value) || 0)}
                  className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Monthly SIP (₹)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={monthlySip}
                  onChange={(e) => setMonthlySip(Number(e.target.value) || 0)}
                  className="w-full h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Horizon (Yrs) / Paths</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={horizonYears}
                    onChange={(e) => setHorizonYears(Number(e.target.value) || 5)}
                    className="w-full h-9 px-2 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
                  />
                  <input
                    type="number"
                    min={100}
                    max={2000}
                    step={100}
                    value={numSimulations}
                    onChange={(e) => setNumSimulations(Number(e.target.value) || 500)}
                    className="w-full h-9 px-2 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={mcLoading}
                onClick={() => runSimulation()}
                className="h-9 px-4 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{mcLoading ? 'Simulating...' : 'Run Simulation'}</span>
              </button>
            </div>
          </Panel>

          {mcResult && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard
                  label="Total Capital Contributed"
                  value={formatInrCompact(mcResult.summary.totalInvested)}
                  subtext={`${mcResult.assumptions.horizonYears} years horizon`}
                />
                <KpiCard
                  label="5th Percentile (Downside)"
                  value={formatInrCompact(mcResult.summary.p5Terminal)}
                  toneClass="text-amber-400"
                  subtext="Stress scenario outcome"
                />
                <KpiCard
                  label="Median Projected Value (P50)"
                  value={formatInrCompact(mcResult.summary.medianTerminal)}
                  toneClass="text-teal-400"
                  subtext={`${mcResult.assumptions.simulations} GBM paths`}
                />
                <KpiCard
                  label="95th Percentile (Upside)"
                  value={formatInrCompact(mcResult.summary.p95Terminal)}
                  toneClass="text-emerald-400"
                  subtext="Favorable market regime"
                />
                <KpiCard
                  label="Simulated Gain Probability"
                  value={`${mcResult.summary.probabilityOfProfitPct}%`}
                  subtext={`Hist drift ${mcResult.assumptions.historicalAnnualizedDrift}% / vol ${mcResult.assumptions.historicalAnnualizedVolatility}%`}
                />
              </div>

              <Panel className="p-4">
                <h3 className="text-sm font-semibold text-slate-100 mb-1">
                  Projected Value Confidence Fan (5th / Median / 95th Percentile)
                </h3>
                <p className="text-xs text-slate-400 mb-3">
                  {mcResult.scheme?.scheme_name} · {mcResult.assumptions.observationsUsed} historical trading days calibrated
                </p>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={mcResult.timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="yearLabel" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={16} />
                      <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={64} tickFormatter={(v) => formatInrCompact(v)} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                        formatter={(v: any, name: any) => [formatInrCompact(Number(v)), name]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Area type="monotone" dataKey="p95" name="95th Percentile" stroke="#10B981" fill="#10B981" fillOpacity={0.12} strokeWidth={1.5} />
                      <Area type="monotone" dataKey="p50" name="Median (50th)" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.18} strokeWidth={2.2} />
                      <Area type="monotone" dataKey="p5" name="5th Percentile" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.08} strokeWidth={1.5} />
                      <Line type="monotone" dataKey="invested" name="Capital Invested" stroke="#94A3B8" strokeDasharray="4 4" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-3 text-[11px] text-slate-400">
                  <strong className="text-slate-300">Hypothetical Simulation Notice: </strong>
                  {mcResult.assumptions.disclaimer}
                </p>
              </Panel>
            </>
          )}
        </div>
      )}

      {/* 2. Cohort Analysis */}
      {subTab === 'cohort' && (
        <div className="space-y-4">
          <Panel className="p-4">
            <SectionHeader
              title="Fund Cohort Performance Analysis"
              subtitle="Schemes grouped by earliest tracked NAV inception year cohort"
            />
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(advData?.cohorts ?? []).map((c: any) => ({
                    cohort: c.cohort,
                    cagr: c.avgCagr !== null ? Number((c.avgCagr * 100).toFixed(2)) : 0,
                    vol: c.avgVolatility !== null ? Number((c.avgVolatility * 100).toFixed(2)) : 0,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="cohort" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} width={42} tickFormatter={(v) => `${v}%`} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="cagr" name="Avg Full-Period CAGR %" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="vol" name="Avg Volatility %" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] text-slate-400">
                  <th className="py-3 px-4">Inception Cohort</th>
                  <th className="py-3 px-3 text-right">Schemes</th>
                  <th className="py-3 px-3 text-right">Avg 1Y Return</th>
                  <th className="py-3 px-3 text-right">Avg 3Y CAGR</th>
                  <th className="py-3 px-3 text-right">Avg Volatility</th>
                  <th className="py-3 px-3 text-right">Avg Sharpe</th>
                  <th className="py-3 px-4 text-right">Avg Max Drawdown</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(advData?.cohorts ?? []).map((c: any) => (
                  <tr key={c.cohort}>
                    <td className="py-3 px-4 font-medium text-slate-100">{c.cohort}</td>
                    <td className="py-3 px-3 text-right font-mono">{c.count}</td>
                    <td className={`py-3 px-3 text-right font-mono ${returnToneClass(c.avgReturn1y)}`}>{formatPct(c.avgReturn1y, 2, true)}</td>
                    <td className={`py-3 px-3 text-right font-mono ${returnToneClass(c.avgCagr3y)}`}>{formatPct(c.avgCagr3y, 2, true)}</td>
                    <td className="py-3 px-3 text-right font-mono">{formatPct(c.avgVolatility, 2)}</td>
                    <td className="py-3 px-3 text-right font-mono text-teal-400">{formatRatio(c.avgSharpe)}</td>
                    <td className="py-3 px-4 text-right font-mono text-rose-400">{formatPct(c.avgMaxDrawdown, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {/* 3. Category Analysis */}
      {subTab === 'category' && (
        <div className="space-y-4">
          <Panel className="p-4">
            <SectionHeader
              title="Cross-Category Performance & Risk Comparison"
              subtitle="Comparing Equity, Debt, Hybrid, and Index fund mandates"
            />
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(advData?.categories ?? []).map((c: any) => ({
                    category: c.category,
                    r1y: c.avgReturn1y !== null ? Number((c.avgReturn1y * 100).toFixed(2)) : 0,
                    cagr3y: c.avgCagr3y !== null ? Number((c.avgCagr3y * 100).toFixed(2)) : 0,
                    cagr5y: c.avgCagr5y !== null ? Number((c.avgCagr5y * 100).toFixed(2)) : 0,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="category" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} width={42} tickFormatter={(v) => `${v}%`} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="r1y" name="1Y Avg %" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="cagr3y" name="3Y CAGR %" fill="#14B8A6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="cagr5y" name="5Y CAGR %" fill="#8B5CF6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] text-slate-400">
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-3 text-right">Funds</th>
                  <th className="py-3 px-3 text-right">1Y Avg</th>
                  <th className="py-3 px-3 text-right">3Y CAGR</th>
                  <th className="py-3 px-3 text-right">5Y CAGR</th>
                  <th className="py-3 px-3 text-right">Volatility</th>
                  <th className="py-3 px-3 text-right">Sharpe</th>
                  <th className="py-3 px-4 text-right">Avg Max DD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(advData?.categories ?? []).map((c: any) => (
                  <tr key={c.category}>
                    <td className="py-3 px-4 font-semibold text-slate-100">{c.category}</td>
                    <td className="py-3 px-3 text-right font-mono">{c.count}</td>
                    <td className={`py-3 px-3 text-right font-mono ${returnToneClass(c.avgReturn1y)}`}>{formatPct(c.avgReturn1y, 2, true)}</td>
                    <td className={`py-3 px-3 text-right font-mono ${returnToneClass(c.avgCagr3y)}`}>{formatPct(c.avgCagr3y, 2, true)}</td>
                    <td className={`py-3 px-3 text-right font-mono ${returnToneClass(c.avgCagr5y)}`}>{formatPct(c.avgCagr5y, 2, true)}</td>
                    <td className="py-3 px-3 text-right font-mono">{formatPct(c.avgVolatility, 2)}</td>
                    <td className="py-3 px-3 text-right font-mono text-teal-400">{formatRatio(c.avgSharpe)}</td>
                    <td className="py-3 px-4 text-right font-mono text-rose-400">{formatPct(c.avgMaxDrawdown, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {/* 4. Volatility & Risk-Return Distribution */}
      {subTab === 'distribution' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel className="p-4">
            <h3 className="text-sm font-semibold text-slate-100 mb-1">Volatility Distribution Across Tracked Funds</h3>
            <p className="text-xs text-slate-400 mb-3">Annualized daily return standard deviation buckets</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={advData?.volatilityDistribution ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} allowDecimals={false} width={30} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                  <Bar dataKey="count" name="Funds" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-4">
            <h3 className="text-sm font-semibold text-slate-100 mb-1">Max Drawdown vs CAGR Dispersion</h3>
            <p className="text-xs text-slate-400 mb-3">Evaluating downside severity relative to historical compounding</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis type="number" dataKey="maxDrawdownPct" name="Max Drawdown" unit="%" tick={{ fill: '#64748B', fontSize: 10 }} />
                  <YAxis type="number" dataKey="cagrPct" name="CAGR" unit="%" tick={{ fill: '#64748B', fontSize: 10 }} />
                  <ZAxis range={[75, 75]} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                  <Scatter name="Funds" data={advData?.riskReturnScatter ?? []} fill="#14B8A6" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
