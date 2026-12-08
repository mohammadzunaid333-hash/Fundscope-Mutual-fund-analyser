import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api, downloadFileFromApi } from '../services/api';
import { shortSchemeName } from '../utils/formatters';
import { ErrorState, LoadingSkeleton, Panel, SectionHeader } from '../components/UiPrimitives';
import { GeneratedReportRecord, SchemeRecord } from '../types/fundscope';

export function ReportsPage({
  onToast,
}: {
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeRecord[]>([]);
  const [history, setHistory] = useState<GeneratedReportRecord[]>([]);
  const [selectedFund, setSelectedFund] = useState<number>(0);
  const [compareCodes, setCompareCodes] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [schRes, histRes] = await Promise.all([api.getSchemes({ pageSize: 100 }), api.getReportHistory()]);
      setSchemes(schRes.items);
      setHistory(histRes.items ?? []);
      if (schRes.items.length > 0 && !selectedFund) {
        setSelectedFund(schRes.items[0].scheme_code);
        setCompareCodes(schRes.items.slice(0, Math.min(3, schRes.items.length)).map((s) => s.scheme_code));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reporting workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const triggerDownload = async (key: string, url: string, filename: string, init?: RequestInit) => {
    setDownloading(key);
    try {
      await downloadFileFromApi(url, filename, init);
      onToast({ type: 'success', title: 'Report Downloaded', description: filename });
      const histRes = await api.getReportHistory();
      setHistory(histRes.items ?? []);
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Export Failed',
        description: err instanceof Error ? err.message : 'Unable to generate file',
      });
    } finally {
      setDownloading(null);
    }
  };

  const toggleCompareCode = (code: number) => {
    if (compareCodes.includes(code)) {
      if (compareCodes.length <= 2) return;
      setCompareCodes((prev) => prev.filter((c) => c !== code));
    } else {
      if (compareCodes.length >= 5) return;
      setCompareCodes((prev) => [...prev, code]);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Individual Fund & Performance PDFs */}
        <Panel className="p-5 space-y-4">
          <SectionHeader
            title="Individual Fund Analytical Reports"
            subtitle="Server-rendered PDF reports with NAV chart, rolling returns, methodology, and disclaimer"
          />
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Select Mutual Fund Scheme</label>
            <select
              value={selectedFund}
              onChange={(e) => setSelectedFund(Number(e.target.value))}
              className="w-full h-9 px-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
            >
              {schemes.map((s) => (
                <option key={s.scheme_code} value={s.scheme_code}>
                  {s.scheme_name} ({s.scheme_code})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              disabled={!selectedFund || downloading !== null}
              onClick={() =>
                triggerDownload(
                  'fund-pdf',
                  `/api/reports/fund/${selectedFund}`,
                  `FundScope_Fund_${selectedFund}.pdf`
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{downloading === 'fund-pdf' ? 'Generating...' : 'Download Fund Fact Sheet PDF'}</span>
            </button>
            <button
              type="button"
              disabled={!selectedFund || downloading !== null}
              onClick={() =>
                triggerDownload(
                  'perf-pdf',
                  `/api/reports/performance/${selectedFund}`,
                  `FundScope_Performance_${selectedFund}.pdf`
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 rounded-lg"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{downloading === 'perf-pdf' ? 'Generating...' : 'Performance & Risk PDF'}</span>
            </button>
            <button
              type="button"
              disabled={!selectedFund || downloading !== null}
              onClick={() =>
                triggerDownload(
                  'nav-csv',
                  `/api/exports/nav/${selectedFund}.csv`,
                  `FundScope_NAV_${selectedFund}.csv`
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Historical NAV CSV</span>
            </button>
          </div>
        </Panel>

        {/* Multi-Fund Comparison & Warehouse Exports */}
        <Panel className="p-5 space-y-4">
          <SectionHeader
            title="Multi-Fund Comparison & Warehouse Exports"
            subtitle="Compare 2–5 schemes or export the full cleaned SQLite analytics dataset for Excel / Power BI"
          />
          <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
            {schemes.map((s) => {
              const checked = compareCodes.includes(s.scheme_code);
              return (
                <button
                  key={s.scheme_code}
                  type="button"
                  onClick={() => toggleCompareCode(s.scheme_code)}
                  className={`px-2.5 py-1.5 text-left text-xs rounded-md border truncate ${
                    checked
                      ? 'bg-blue-600/15 border-blue-500/40 text-slate-100'
                      : 'bg-[#080D1A] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {checked ? '✓ ' : ''}
                  {shortSchemeName(s.scheme_name, 30)}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              disabled={compareCodes.length < 2 || downloading !== null}
              onClick={() =>
                triggerDownload('cmp-pdf', '/api/reports/compare', 'FundScope_Comparison_Report.pdf', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ schemeCodes: compareCodes }),
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading === 'cmp-pdf' ? 'Generating...' : `Comparison PDF (${compareCodes.length})`}</span>
            </button>
            <button
              type="button"
              disabled={compareCodes.length < 2 || downloading !== null}
              onClick={() =>
                triggerDownload('cmp-csv', '/api/exports/comparison.csv', 'FundScope_Comparison.csv', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ schemeCodes: compareCodes }),
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Comparison CSV</span>
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() =>
                triggerDownload('all-csv', '/api/exports/schemes.csv', 'FundScope_Schemes_Dataset.csv')
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/40 text-teal-300 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Full Tracked Dataset (Excel CSV)</span>
            </button>
          </div>
        </Panel>
      </div>

      {/* Report Generation History */}
      <Panel className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800/80">
          <h3 className="text-sm font-semibold text-slate-100">Generated Reports Audit Log</h3>
          <p className="text-xs text-slate-400">Tracks all PDF and CSV exports produced by the backend reporting service</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] text-slate-400">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-3">Report Type</th>
                <th className="py-3 px-3">Title / Scope</th>
                <th className="py-3 px-3">Format</th>
                <th className="py-3 px-4 text-right">Generated At (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-400">#{h.id}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-200">{h.report_type}</td>
                  <td className="py-2.5 px-3 text-slate-300">{h.title}</td>
                  <td className="py-2.5 px-3 font-mono text-teal-400">{h.format}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-slate-400">{h.created_at}</td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No reports generated yet. Use the controls above to download a PDF or CSV report.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
