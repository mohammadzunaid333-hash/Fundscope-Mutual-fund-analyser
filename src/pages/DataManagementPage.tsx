import React, { useEffect, useState } from 'react';
import { Clock, Database, Download, Play, RefreshCw } from 'lucide-react';
import { api, downloadFileFromApi } from '../services/api';
import {
  ConfirmDialog,
  ErrorState,
  KpiCard,
  LoadingSkeleton,
  Panel,
  SectionHeader,
} from '../components/UiPrimitives';
import { EtlLogRecord } from '../types/fundscope';

export function DataManagementPage({
  onToast,
}: {
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const [status, setStatus] = useState<any>(null);
  const [logs, setLogs] = useState<EtlLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningMode, setRunningMode] = useState<'full' | 'latest' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const [st, lg] = await Promise.all([api.getDataStatus(), api.getEtlLogs(25)]);
      setStatus(st);
      setLogs(lg.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch data pipeline status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const executeEtl = async (latestOnly: boolean) => {
    setConfirmOpen(false);
    setRunningMode(latestOnly ? 'latest' : 'full');
    try {
      const res = await api.runEtl({ latestOnly });
      onToast({
        type: res.status === 'FAILED' ? 'error' : 'success',
        title: `ETL Pipeline ${res.status}`,
        description: `${res.recordsProcessed} processed · ${res.recordsInserted} inserted · ${res.recordsUpdated} schemes recalculated (${res.durationMs}ms)`,
      });
      await loadStatus();
    } catch (err) {
      onToast({
        type: 'error',
        title: 'ETL Pipeline Error',
        description: err instanceof Error ? err.message : 'ETL execution failed',
      });
    } finally {
      setRunningMode(null);
    }
  };

  if (loading && !status) return <LoadingSkeleton rows={6} />;
  if (error && !status) return <ErrorState message={error} onRetry={loadStatus} />;

  return (
    <div className="space-y-6">
      {/* Status KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="SQLite Database Status"
          value={status?.databaseStatus ?? 'Connected'}
          toneClass="text-teal-400"
          subtext={status?.databaseEngine ?? 'SQLite WAL'}
        />
        <KpiCard
          label="Tracked Mutual Funds"
          value={String(status?.totalSchemes ?? 0)}
          subtext={`${status?.analyzedSchemes ?? 0} analyzed · ${status?.watchlistCount ?? 0} watchlisted`}
        />
        <KpiCard
          label="Total Stored NAV Observations"
          value={(status?.totalNavRecords ?? 0).toLocaleString('en-IN')}
          subtext={`${status?.earliestNavDate ?? 'N/A'} to ${status?.latestNavDate ?? 'N/A'}`}
        />
        <KpiCard
          label="MFAPI.in Connectivity"
          value={status?.apiConnectivity?.reachable ? 'Reachable' : 'Unreachable'}
          toneClass={status?.apiConnectivity?.reachable ? 'text-emerald-400' : 'text-rose-400'}
          subtext={
            status?.apiConnectivity?.reachable
              ? `Latency ${status.apiConnectivity.latencyMs}ms · Latest ${status.apiConnectivity.sampleNavDate ?? ''}`
              : status?.apiConnectivity?.error ?? 'Check network'
          }
        />
      </div>

      {/* Pipeline Controls */}
      <Panel className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">ETL Pipeline Execution Controls</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Extracts real mutual fund NAV series from MFAPI.in, validates & deduplicates dates, loads SQLite, and recalculates all quantitative metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={runningMode !== null}
            onClick={() => executeEtl(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 rounded-lg whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningMode === 'latest' ? 'animate-spin' : ''}`} />
            <span>{runningMode === 'latest' ? 'Fetching Latest...' : 'Fetch Latest NAV'}</span>
          </button>

          <button
            type="button"
            disabled={runningMode !== null}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningMode === 'full' ? 'Running Full ETL...' : 'Run Full ETL Pipeline'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              downloadFileFromApi('/api/exports/schemes.csv', 'FundScope_Cleaned_Dataset.csv').catch((e) =>
                onToast({ type: 'error', title: 'Export Failed', description: e.message })
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/40 text-teal-300 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Cleaned CSV</span>
          </button>
        </div>
      </Panel>

      {/* Automated Scheduler Documentation */}
      <Panel className="p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Clock className="w-4 h-4 text-blue-400" />
          <span>Production Automation Schedule ({status?.schedule?.label})</span>
        </div>
        <p className="text-xs text-slate-300">{status?.schedule?.note}</p>
        <div className="p-3 bg-[#080D1A] border border-slate-800 rounded-lg font-mono text-xs text-teal-300 overflow-x-auto">
          {status?.schedule?.cron ?? '0 20 * * 1-5'} TZ=Asia/Kolkata python3 scripts/live_nav_fetch.py
        </div>
      </Panel>

      {/* ETL Execution Logs Table */}
      <Panel className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">ETL Execution & Error Logs</h3>
            <p className="text-xs text-slate-400">Audit trail of pipeline runs, inserted observations, and failed scheme diagnostics</p>
          </div>
          <button
            type="button"
            onClick={loadStatus}
            className="text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            Refresh Logs
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B1221] text-[11px] text-slate-400">
                <th className="py-3 px-4">Run ID</th>
                <th className="py-3 px-3">Timestamp (UTC)</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Processed</th>
                <th className="py-3 px-3 text-right">Inserted</th>
                <th className="py-3 px-3 text-right">Schemes Updated</th>
                <th className="py-3 px-3 text-right">Duration</th>
                <th className="py-3 px-4">Error / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-mono text-slate-400">#{log.id}</td>
                  <td className="py-3 px-3 font-mono text-slate-300">{log.execution_date}</td>
                  <td
                    className={`py-3 px-3 font-medium ${
                      log.execution_status === 'SUCCESS'
                        ? 'text-emerald-400'
                        : log.execution_status === 'PARTIAL'
                          ? 'text-amber-400'
                          : log.execution_status === 'FAILED'
                            ? 'text-rose-400'
                            : 'text-blue-400'
                    }`}
                  >
                    {log.execution_status}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{log.records_processed}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-teal-400">+{log.records_inserted}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{log.records_updated}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400">
                    {log.duration_ms !== null ? `${log.duration_ms}ms` : 'N/A'}
                  </td>
                  <td className="py-3 px-4 text-slate-400 max-w-xs truncate">
                    {log.error_message ?? 'Completed cleanly'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <ConfirmDialog
        open={confirmOpen}
        title="Run Full Historical ETL Sync?"
        description="This will fetch full historical NAV records from MFAPI.in for all tracked mutual funds, deduplicate records in SQLite, and recalculate all performance metrics."
        confirmLabel="Run Full ETL"
        onConfirm={() => executeEtl(false)}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
