import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { formatInr, formatInrCompact, formatPct, formatRatio, riskToneClass } from '../utils/formatters';
import { ErrorState, Panel, SectionHeader } from '../components/UiPrimitives';
import { NavTab } from '../types/fundscope';

export function RecommenderPage({
  onSelectScheme,
}: {
  onSelectScheme: (code: number, tab?: NavTab) => void;
}) {
  const [investmentAmount, setInvestmentAmount] = useState(100000);
  const [durationYears, setDurationYears] = useState(5);
  const [riskTolerance, setRiskTolerance] = useState<'Conservative' | 'Moderate' | 'Aggressive'>('Moderate');
  const [objective, setObjective] = useState<
    'Capital preservation' | 'Long-term wealth creation' | 'Balanced growth' | 'Income-oriented investing'
  >('Balanced growth');
  const [preferredCategory, setPreferredCategory] = useState('All');

  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.getRecommendations({
        investmentAmount,
        durationYears,
        riskTolerance,
        objective,
        preferredCategory,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate recommendations');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Panel className="p-5">
        <SectionHeader
          title="Intelligent Mutual Fund Recommendation Engine"
          subtitle="Transparent multi-factor quantitative scoring across CAGR, Sharpe, Sortino, Volatility, Max Drawdown, and Mandate Fit"
        />

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Investment Amount (₹)</label>
            <input
              type="number"
              min={500}
              step={5000}
              value={investmentAmount}
              onChange={(e) => setInvestmentAmount(Number(e.target.value) || 5000)}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Duration (Years)</label>
            <input
              type="number"
              min={1}
              max={30}
              value={durationYears}
              onChange={(e) => setDurationYears(Number(e.target.value) || 1)}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Risk Tolerance</label>
            <select
              value={riskTolerance}
              onChange={(e) => setRiskTolerance(e.target.value as any)}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              <option value="Conservative">Conservative</option>
              <option value="Moderate">Moderate</option>
              <option value="Aggressive">Aggressive</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Investment Objective</label>
            <select
              value={objective}
              onChange={(e) => setObjective(e.target.value as any)}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              <option value="Capital preservation">Capital preservation</option>
              <option value="Long-term wealth creation">Long-term wealth creation</option>
              <option value="Balanced growth">Balanced growth</option>
              <option value="Income-oriented investing">Income-oriented investing</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Preferred Category</label>
            <select
              value={preferredCategory}
              onChange={(e) => setPreferredCategory(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              {['All', 'Equity', 'Debt', 'Hybrid', 'Index'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="h-9 px-4 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{loading ? 'Scoring Funds...' : 'Generate Top 5'}</span>
          </button>
        </form>
      </Panel>

      {error && <ErrorState message={error} />}

      {result && (
        <div className="space-y-4">
          <Panel className="p-4 text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <span className="font-semibold text-slate-100">Model Transparency: </span>
              <span>{result.methodology}</span>
            </div>
            <span className="font-mono text-slate-400 shrink-0">
              Evaluated {result.evaluatedFundsCount} eligible schemes
            </span>
          </Panel>

          <div className="space-y-4">
            {(result.recommendations ?? []).map((rec: any, idx: number) => (
              <Panel key={rec.scheme_code} className="p-5">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-400">
                      Rank #{idx + 1} · {rec.broad_category} · {rec.fund_house ?? 'AMC'} ·{' '}
                      <span className={riskToneClass(rec.risk_classification)}>{rec.risk_classification}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-100 mt-1">{rec.scheme_name}</h3>

                    {/* Factor Breakdown Bars */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4">
                      {[
                        ['Return Factor', rec.factor_breakdown.return_score],
                        ['Sharpe Factor', rec.factor_breakdown.sharpe_score],
                        ['Sortino Factor', rec.factor_breakdown.sortino_score],
                        ['Stability', rec.factor_breakdown.stability_score],
                        ['Profile Fit', rec.factor_breakdown.profile_alignment],
                      ].map(([label, score]) => (
                        <div key={String(label)}>
                          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                            <span>{label}</span>
                            <span className="font-mono text-slate-200">{score}%</span>
                          </div>
                          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-500 rounded-full"
                              style={{ width: `${Math.min(100, Number(score))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Reasons & Limitations */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-800/80 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-teal-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Why This Matched</span>
                        </div>
                        <ul className="space-y-1 text-slate-300">
                          {rec.reasons.map((r: string, i: number) => (
                            <li key={i}>• {r}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Key Limitations & Risks</span>
                        </div>
                        <ul className="space-y-1 text-slate-400">
                          {rec.limitations.map((l: string, i: number) => (
                            <li key={i}>• {l}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>

                  {/* Right Score & Metrics Column */}
                  <div className="lg:w-64 shrink-0 lg:border-l lg:border-slate-800/80 lg:pl-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="text-[11px] text-slate-400">Quantitative Match Score</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-teal-400 mt-0.5">
                        {rec.match_score} / 100
                      </div>
                      <div className="mt-3 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Latest NAV</span>
                          <span className="font-mono text-slate-100">{formatInr(rec.latest_nav)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">3Y / Full CAGR</span>
                          <span className="font-mono text-emerald-400">
                            {formatPct(rec.metrics.cagr_3y ?? rec.metrics.cagr, 2, true)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Sharpe / Sortino</span>
                          <span className="font-mono text-slate-200">
                            {formatRatio(rec.metrics.sharpe_ratio)} / {formatRatio(rec.metrics.sortino_ratio)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Max Drawdown</span>
                          <span className="font-mono text-rose-400">{formatPct(rec.metrics.max_drawdown, 1)}</span>
                        </div>
                        {rec.historical_projection_inr !== null && (
                          <div className="flex justify-between pt-1.5 border-t border-slate-800">
                            <span className="text-slate-400">{durationYears}Y Historical Pace</span>
                            <span className="font-mono text-blue-400">{formatInrCompact(rec.historical_projection_inr)}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectScheme(rec.scheme_code, 'performance')}
                      className="w-full py-2 px-3 text-xs font-medium bg-slate-800 hover:bg-blue-600 text-slate-100 rounded-lg transition-colors"
                    >
                      Inspect Full Analytics
                    </button>
                  </div>
                </div>
              </Panel>
            ))}
          </div>

          <Panel className="p-4 text-xs text-slate-400">
            <strong className="text-slate-200">Educational Analytics Disclaimer: </strong>
            {result.disclaimer}
          </Panel>
        </div>
      )}
    </div>
  );
}
