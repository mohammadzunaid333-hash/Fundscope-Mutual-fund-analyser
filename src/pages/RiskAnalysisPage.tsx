import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { api } from '../services/api';
import { formatPct, formatRatio, returnToneClass, riskToneClass, shortSchemeName } from '../utils/formatters';
import { ErrorState, KpiCard, LoadingSkeleton, Panel, SectionHeader } from '../components/UiPrimitives';
import { NavTab, SchemeRecord } from '../types/fundscope';

export function RiskAnalysisPage({
  onSelectScheme,
}: {
  onSelectScheme: (code: number, tab?: NavTab) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [advanced, setAdvanced] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [schRes, advRes] = await Promise.all([api.getSchemes({ pageSize: 100 }), api.getAdvancedAnalytics()]);
      setSchemes(schRes.items);
      setAdvanced(advRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load risk analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  const validVol = schemes.filter((s) => s.volatility !== null);
  const avgVol = validVol.length > 0 ? validVol.reduce((a, b) => a + Number(b.volatility), 0) / validVol.length : null;
  const highestSharpe = [...schemes].sort((a, b) => (b.sharpe_ratio ?? -99) - (a.sharpe_ratio ?? -99))[0];
  const worstDd = [...schemes].sort((a, b) => (a.max_drawdown ?? 0) - (b.max_drawdown ?? 0))[0];
  const lowestVol = [...validVol].sort((a, b) => Number(a.volatility) - Number(b.volatility))[0];

  const sharpeSortinoData = schemes
    .filter((s) => s.sharpe_ratio !== null)
    .slice(0, 10)
    .map((s) => ({
      name: shortSchemeName(s.scheme_name, 16),
      sharpe: Number((s.sharpe_ratio ?? 0).toFixed(2)),
      sortino: Number((s.sortino_ratio ?? 0).toFixed(2)),
    }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Universe Average Volatility"
          value={formatPct(avgVol, 2)}
          subtext="Annualized (Daily Std × √252)"
        />
        <KpiCard
          label="Best Risk-Adjusted (Sharpe)"
          value={formatRatio(highestSharpe?.sharpe_ratio)}
          toneClass="text-teal-400"
          subtext={highestSharpe ? shortSchemeName(highestSharpe.scheme_name, 32) : 'N/A'}
          onClick={highestSharpe ? () => onSelectScheme(highestSharpe.scheme_code, 'performance') : undefined}
        />
        <KpiCard
          label="Lowest Volatility Fund"
          value={formatPct(lowestVol?.volatility, 2)}
          toneClass="text-emerald-400"
          subtext={lowestVol ? shortSchemeName(lowestVol.scheme_name, 32) : 'N/A'}
          onClick={lowestVol ? () => onSelectScheme(lowestVol.scheme_code, 'performance') : undefined}
        />
        <KpiCard
          label="Deepest Historical Drawdown"
          value={formatPct(worstDd?.max_drawdown, 2)}
          toneClass="text-rose-400"
          subtext={worstDd ? shortSchemeName(worstDd.scheme_name, 32) : 'N/A'}
          onClick={worstDd ? () => onSelectScheme(worstDd.scheme_code, 'performance') : undefined}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Sharpe vs Sortino Ratio Comparison</h3>
          <p className="text-xs text-slate-400 mb-3">Total volatility efficiency vs downside-only risk efficiency</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sharpeSortinoData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} width={36} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="sharpe" name="Sharpe Ratio" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="sortino" name="Sortino Ratio" fill="#14B8A6" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-4">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Risk-Return Frontier Across Universe</h3>
          <p className="text-xs text-slate-400 mb-3">Annualized Volatility (%) vs 3Y/Full CAGR (%)</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" dataKey="volatilityPct" name="Volatility" unit="%" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis type="number" dataKey="cagrPct" name="CAGR" unit="%" tick={{ fill: '#64748B', fontSize: 10 }} />
                <ZAxis range={[75, 75]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }}
                  formatter={(v: any, n: any) => [`${v}%`, n]}
                />
                <Scatter name="Tracked Schemes" data={advanced?.riskReturnScatter ?? []} fill="#14B8A6" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800/80">
          <SectionHeader
            title="Risk Sensitivity & Drawdown Matrix"
            subtitle="Click any scheme to view its full underwater drawdown and rolling risk charts"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] text-slate-400">
                <th className="py-3 px-4">Scheme</th>
                <th className="py-3 px-3 text-right">Volatility</th>
                <th className="py-3 px-3 text-right">Max Drawdown</th>
                <th className="py-3 px-3 text-right">Sharpe</th>
                <th className="py-3 px-3 text-right">Sortino</th>
                <th className="py-3 px-3 text-right">Beta</th>
                <th className="py-3 px-3 text-right">CAPM Alpha</th>
                <th className="py-3 px-4 text-right">Risk Tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {schemes.map((s) => (
                <tr
                  key={s.scheme_code}
                  onClick={() => onSelectScheme(s.scheme_code, 'performance')}
                  className="hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="py-3 px-4 max-w-sm">
                    <div className="font-medium text-slate-100 truncate">{s.scheme_name}</div>
                    <div className="text-[11px] text-slate-400">{s.broad_category} · {s.observations_count} obs</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPct(s.volatility, 2)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-400">{formatPct(s.max_drawdown, 2)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-teal-400">{formatRatio(s.sharpe_ratio)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatRatio(s.sortino_ratio)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatRatio(s.beta)}</td>
                  <td className={`py-3 px-3 text-right font-mono tabular-nums ${returnToneClass(s.alpha)}`}>
                    {formatPct(s.alpha, 2, true)}
                  </td>
                  <td className={`py-3 px-4 text-right font-medium ${riskToneClass(s.risk_level)}`}>
                    {s.risk_level ?? 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
