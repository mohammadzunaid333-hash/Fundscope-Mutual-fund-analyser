import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '../services/api';
import { ErrorState, LoadingSkeleton, Panel, SectionHeader } from '../components/UiPrimitives';

export function SettingsPage({
  onToast,
}: {
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [riskFreePct, setRiskFreePct] = useState('6.5');
  const [benchmarkCode, setBenchmarkCode] = useState<number>(120716);
  const [etlCron, setEtlCron] = useState('0 20 * * 1-5');
  const [etlLabel, setEtlLabel] = useState('Weekdays at 8:00 PM IST');
  const [convention, setConvention] = useState('');
  const [benchmarks, setBenchmarks] = useState<{ scheme_code: number; scheme_name: string; broad_category: string }[]>([]);

  const loadSettings = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSettings();
      setRiskFreePct((Number(res.riskFreeRate) * 100).toFixed(2));
      setBenchmarkCode(res.benchmarkSchemeCode);
      setEtlCron(res.etlScheduleCron);
      setEtlLabel(res.etlScheduleLabel);
      setConvention(res.annualizationConvention);
      setBenchmarks(res.availableBenchmarks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const rfDecimal = Number(riskFreePct) / 100;
      const res = await api.updateSettings({
        riskFreeRate: rfDecimal,
        benchmarkSchemeCode: benchmarkCode,
        etlScheduleCron: etlCron,
        etlScheduleLabel: etlLabel,
      });
      onToast({
        type: 'success',
        title: 'Settings Saved',
        description: `Updated assumptions and recalculated ${res.recomputedCount} mutual fund schemes.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Save Failed',
        description: err instanceof Error ? err.message : 'Invalid setting value',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={loadSettings} />;

  return (
    <div className="space-y-6 max-w-3xl">
      <Panel className="p-6">
        <SectionHeader
          title="Quantitative Model & Pipeline Configuration"
          subtitle="Changes to risk-free rate or benchmark index automatically recompute Sharpe, Sortino, Beta, and Alpha across SQLite"
        />

        <form onSubmit={handleSave} className="space-y-5 mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Risk-Free Rate (% p.a.)
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="20"
                value={riskFreePct}
                onChange={(e) => setRiskFreePct(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Default 6.50% proxies Indian 91-Day T-Bill / 10Y G-Sec yield.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Benchmark Scheme (Beta & Alpha)
              </label>
              <select
                value={benchmarkCode}
                onChange={(e) => setBenchmarkCode(Number(e.target.value))}
                className="w-full h-10 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
              >
                {benchmarks.map((b) => (
                  <option key={b.scheme_code} value={b.scheme_code}>
                    {b.scheme_name} ({b.scheme_code})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Used to align overlapping daily returns for Beta and CAPM Alpha.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ETL Cron Expression (IST)
              </label>
              <input
                type="text"
                value={etlCron}
                onChange={(e) => setEtlCron(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Schedule Description
              </label>
              <input
                type="text"
                value={etlLabel}
                onChange={(e) => setEtlLabel(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
              />
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#080D1A] border border-slate-800 text-xs text-slate-400 space-y-1">
            <div className="font-medium text-slate-200">Annualization & Missing-Data Policy</div>
            <div>{convention}</div>
            <div>
              Metrics with insufficient historical observations (&lt; 30 daily returns for volatility, &lt; 60 overlapping days for Beta/Alpha, or &lt; 85% of lookback span for 1Y/3Y/5Y CAGR) are explicitly returned as unavailable (N/A) rather than zero.
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving & Recalculating...' : 'Save & Recalculate Metrics'}</span>
            </button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
