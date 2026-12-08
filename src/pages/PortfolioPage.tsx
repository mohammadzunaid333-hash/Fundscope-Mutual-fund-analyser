import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Download, Plus, Trash2 } from 'lucide-react';
import { api, downloadFileFromApi } from '../services/api';
import { formatInrCompact, shortSchemeName } from '../utils/formatters';
import { ErrorState, KpiCard, LoadingSkeleton, Panel, SectionHeader } from '../components/UiPrimitives';
import { SchemeRecord } from '../types/fundscope';

export function PortfolioPage({
  onToast,
}: {
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [holdings, setHoldings] = useState<{ scheme_code: number; weight: number }[]>([]);
  const [investmentAmount, setInvestmentAmount] = useState<number>(500000);
  const [analysis, setAnalysis] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addCode, setAddCode] = useState<number>(0);

  useEffect(() => {
    api
      .getSchemes({ pageSize: 100 })
      .then((res) => {
        setSchemes(res.items);
        if (res.items.length >= 3) {
          const init = [
            { scheme_code: res.items[0].scheme_code, weight: 40 },
            { scheme_code: res.items[1].scheme_code, weight: 35 },
            { scheme_code: res.items[2].scheme_code, weight: 25 },
          ];
          setHoldings(init);
          setAddCode(res.items[3]?.scheme_code ?? res.items[0].scheme_code);
          runAnalysis(init, 500000);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const runAnalysis = async (h = holdings, amt = investmentAmount) => {
    if (h.length < 2) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await api.analyzePortfolio({ holdings: h, investmentAmount: amt });
      setAnalysis(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Portfolio optimization failed');
    } finally {
      setLoading(false);
      setAnalyzing(false);
    }
  };

  const handleApplyCandidate = (weights: { schemeCode: number; weightPct: number }[], label: string) => {
    const updated = weights.map((w) => ({ scheme_code: w.schemeCode, weight: w.weightPct }));
    setHoldings(updated);
    runAnalysis(updated, investmentAmount);
    onToast({ type: 'info', title: `Applied ${label} Weights`, description: 'Portfolio re-evaluated with optimized weights.' });
  };

  const handleAddHolding = () => {
    if (!addCode || holdings.some((h) => h.scheme_code === addCode)) return;
    if (holdings.length >= 6) {
      onToast({ type: 'info', title: 'Maximum 6 Holdings', description: 'Remove a fund before adding another.' });
      return;
    }
    const next = [...holdings, { scheme_code: addCode, weight: 20 }];
    setHoldings(next);
  };

  const handleEqualize = () => {
    if (holdings.length === 0) return;
    const w = Number((100 / holdings.length).toFixed(1));
    const next = holdings.map((h) => ({ ...h, weight: w }));
    setHoldings(next);
    runAnalysis(next, investmentAmount);
  };

  if (loading && !analysis) return <LoadingSkeleton rows={6} />;

  const totalWeight = holdings.reduce((a, b) => a + Number(b.weight || 0), 0);

  return (
    <div className="space-y-6">
      {/* Builder Panel */}
      <Panel className="p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Portfolio Construction & Markowitz Optimizer</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select 2–6 funds, assign allocation weights, and compute covariance-adjusted risk, Sharpe ratio, and efficient frontier
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400 whitespace-nowrap">Capital (₹)</label>
              <input
                type="number"
                min={5000}
                step={10000}
                value={investmentAmount}
                onChange={(e) => setInvestmentAmount(Number(e.target.value) || 100000)}
                className="w-32 h-9 px-2.5 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
              />
            </div>
            <button
              type="button"
              onClick={handleEqualize}
              className="h-9 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg whitespace-nowrap"
            >
              Equal Weight
            </button>
            <button
              type="button"
              disabled={analyzing || holdings.length < 2}
              onClick={() => runAnalysis()}
              className="h-9 px-4 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
            >
              {analyzing ? 'Optimizing...' : 'Run Optimization'}
            </button>
            <button
              type="button"
              disabled={!analysis}
              onClick={() =>
                downloadFileFromApi('/api/reports/portfolio', 'FundScope_Portfolio_Analysis.pdf', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ holdings, investmentAmount }),
                }).catch((e) => onToast({ type: 'error', title: 'PDF Failed', description: e.message }))
              }
              className="h-9 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* Holdings Editor */}
        <div className="space-y-2 pt-3 border-t border-slate-800/80">
          {holdings.map((h, idx) => {
            const scheme = schemes.find((s) => s.scheme_code === h.scheme_code);
            return (
              <div
                key={h.scheme_code}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-lg bg-[#080D1A] border border-slate-800/90"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-100 truncate">
                    {scheme?.scheme_name ?? `Scheme ${h.scheme_code}`}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {scheme?.broad_category ?? 'Fund'} · Code {h.scheme_code}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={h.weight}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setHoldings((prev) => prev.map((p, i) => (i === idx ? { ...p, weight: val } : p)));
                    }}
                    className="w-28 accent-blue-500"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={h.weight}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setHoldings((prev) => prev.map((p, i) => (i === idx ? { ...p, weight: val } : p)));
                    }}
                    className="w-16 h-8 px-2 text-xs text-right bg-[#0F172A] border border-slate-700 rounded text-slate-100 font-mono"
                  />
                  <span className="text-xs text-slate-400">%</span>
                  <button
                    type="button"
                    disabled={holdings.length <= 2}
                    onClick={() => setHoldings((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove holding"
                    className="p-1.5 text-slate-500 hover:text-rose-400 disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2">
              <select
                value={addCode}
                onChange={(e) => setAddCode(Number(e.target.value))}
                className="h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-200 max-w-xs"
              >
                {schemes.map((s) => (
                  <option key={s.scheme_code} value={s.scheme_code}>
                    {shortSchemeName(s.scheme_name, 42)} ({s.broad_category})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddHolding}
                className="h-9 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Fund</span>
              </button>
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              Input Weight Sum: {totalWeight.toFixed(1)}% (auto-normalized to 100% on calculation)
            </div>
          </div>
        </div>
      </Panel>

      {error && <ErrorState message={error} onRetry={() => runAnalysis()} />}

      {analysis && (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard
              label="Expected Annual Return"
              value={`${analysis.currentPortfolio.expectedReturnPct.toFixed(2)}%`}
              toneClass="text-emerald-400"
              subtext={`${analysis.overlappingDays} overlapping days`}
            />
            <KpiCard
              label="Portfolio Volatility"
              value={`${analysis.currentPortfolio.volatilityPct.toFixed(2)}%`}
              subtext="Covariance-adjusted"
            />
            <KpiCard
              label="Portfolio Sharpe Ratio"
              value={analysis.currentPortfolio.sharpeRatio.toFixed(3)}
              toneClass="text-teal-400"
              subtext={`Rf = ${(analysis.riskFreeRate * 100).toFixed(2)}%`}
            />
            <KpiCard
              label="Historical Max Drawdown"
              value={`${analysis.currentPortfolio.maxDrawdownPct.toFixed(2)}%`}
              toneClass="text-rose-400"
              subtext={`${analysis.dateRange.start} to ${analysis.dateRange.end}`}
            />
            <KpiCard
              label="1Y Expected Corpus"
              value={formatInrCompact(analysis.currentPortfolio.projected1YValue)}
              subtext={`On ${formatInrCompact(analysis.totalInvestmentAmount)} invested`}
            />
          </div>

          {/* Efficient Frontier & Cumulative Portfolio Growth */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Markowitz Efficient Frontier</h3>
                  <p className="text-xs text-slate-400">400 simulated weight allocations · Volatility (%) vs Return (%)</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyCandidate(analysis.maxSharpeCandidate.weights, 'Max-Sharpe')}
                    className="px-2.5 py-1 text-[11px] font-medium bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/40 text-teal-300 rounded-md whitespace-nowrap"
                  >
                    Apply Max-Sharpe
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyCandidate(analysis.minVarianceCandidate.weights, 'Min-Variance')}
                    className="px-2.5 py-1 text-[11px] font-medium bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 rounded-md whitespace-nowrap"
                  >
                    Apply Min-Vol
                  </button>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis type="number" dataKey="volatility" name="Volatility" unit="%" tick={{ fill: '#64748B', fontSize: 10 }} domain={['auto', 'auto']} />
                    <YAxis type="number" dataKey="expectedReturn" name="Expected Return" unit="%" tick={{ fill: '#64748B', fontSize: 10 }} domain={['auto', 'auto']} />
                    <ZAxis range={[35, 35]} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                      formatter={(v: any, n: any) => [`${v}%`, n]}
                    />
                    <Scatter name="Simulated Portfolios" data={analysis.simulationCloud} fill="#334155" />
                    <Scatter name="Efficient Frontier" data={analysis.efficientFrontier} fill="#3B82F6" />
                    <Scatter
                      name="Current Portfolio"
                      data={[
                        {
                          volatility: analysis.currentPortfolio.volatilityPct,
                          expectedReturn: analysis.currentPortfolio.expectedReturnPct,
                        },
                      ]}
                      fill="#F59E0B"
                    />
                    <Scatter
                      name="Max Sharpe"
                      data={[
                        {
                          volatility: analysis.maxSharpeCandidate.volatilityPct,
                          expectedReturn: analysis.maxSharpeCandidate.expectedReturnPct,
                        },
                      ]}
                      fill="#14B8A6"
                    />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-slate-400">
                <span>Current: {analysis.currentPortfolio.expectedReturnPct}% ret / {analysis.currentPortfolio.volatilityPct}% vol</span>
                <span>Max-Sharpe: {analysis.maxSharpeCandidate.expectedReturnPct}% ret / Sharpe {analysis.maxSharpeCandidate.sharpeRatio}</span>
                <span>Min-Vol: {analysis.minVarianceCandidate.volatilityPct}% vol</span>
              </div>
            </Panel>

            <Panel className="p-4">
              <h3 className="text-sm font-semibold text-slate-100 mb-1">Backtested Weighted Portfolio Index</h3>
              <p className="text-xs text-slate-400 mb-3">Base = 100 across {analysis.overlappingDays} overlapping days</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analysis.portfolioSeries}>
                    <defs>
                      <linearGradient id="portFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#14B8A6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="date" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={25} />
                    <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={46} domain={['auto', 'auto']} />
                    <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                    <Area type="monotone" dataKey="index" name="Portfolio Index" stroke="#14B8A6" strokeWidth={2} fill="url(#portFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* Correlation Matrix & Disclaimer */}
          <Panel className="p-4 overflow-x-auto">
            <SectionHeader
              title="Pairwise Daily Return Correlation Matrix"
              subtitle="Lower correlation improves diversification efficiency across holdings"
            />
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 px-3 text-left">Fund</th>
                  {analysis.correlationMatrix.labels.map((lbl: string, i: number) => (
                    <th key={i} className="py-2 px-3 text-right font-medium">
                      {shortSchemeName(lbl, 18)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {analysis.correlationMatrix.values.map((row: number[], rIdx: number) => (
                  <tr key={rIdx}>
                    <td className="py-2.5 px-3 font-medium text-slate-200 max-w-xs truncate">
                      {shortSchemeName(analysis.correlationMatrix.labels[rIdx], 30)}
                    </td>
                    {row.map((val: number, cIdx: number) => (
                      <td
                        key={cIdx}
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          val >= 0.85 ? 'text-amber-300' : val <= 0.3 ? 'text-teal-400' : 'text-slate-300'
                        }`}
                      >
                        {val.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-[11px] text-slate-400">{analysis.disclaimer}</p>
          </Panel>
        </>
      )}
    </div>
  );
}
