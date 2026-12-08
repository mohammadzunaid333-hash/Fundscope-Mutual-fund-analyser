import fs from 'fs';
import path from 'path';
import { getBenchmarkSchemeCode, getDb, getRiskFreeRate } from './database.ts';
import {
  classifyBroadCategory,
  fetchSchemeHistory,
  fetchSchemeLatest,
  normalizeMfapiDate,
} from './mfapi.ts';
import { computeSchemeMetrics, NavPoint } from './analytics.ts';

export const DEFAULT_SEED_SCHEMES: { code: number; isBenchmark?: boolean }[] = [
  { code: 120716, isBenchmark: true }, // UTI Nifty 50 Index Fund - Direct Growth (Benchmark)
  { code: 120684 }, // ICICI Prudential Nifty Next 50 Index Fund - Direct Growth
  { code: 122639 }, // Parag Parikh Flexi Cap Fund - Direct Growth
  { code: 118989 }, // HDFC Mid Cap Fund - Direct Growth
  { code: 120503 }, // Axis ELSS Tax Saver Fund - Direct Growth
  { code: 125497 }, // SBI Small Cap Fund - Direct Growth
  { code: 118834 }, // Mirae Asset Large & Midcap Fund - Direct Growth
  { code: 120586 }, // ICICI Prudential Large Cap Fund - Direct Growth
  { code: 120828 }, // Quant Small Cap Fund - Direct Growth
  { code: 120594 }, // ICICI Prudential Technology Fund - Direct Growth
  { code: 119775 }, // Kotak Mid Cap Fund - Direct Growth
  { code: 135781 }, // Mirae Asset ELSS Tax Saver Fund - Direct Growth
  { code: 119550 }, // ABSL Banking & PSU Debt Fund - Direct Growth
  { code: 119533 }, // ABSL Corporate Bond Fund - Direct Growth
  { code: 118968 }, // HDFC Balanced Advantage Fund - Direct Growth
  { code: 119062 }, // HDFC Aggressive Hybrid Fund - Direct Growth
];

let etlInProgress = false;

export function isEtlRunning(): boolean {
  return etlInProgress;
}

export function getSchemeNavPoints(schemeCode: number, startDate?: string, endDate?: string): NavPoint[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT nav_date, nav
       FROM nav_history
       WHERE scheme_code = ?
         AND (? IS NULL OR nav_date >= ?)
         AND (? IS NULL OR nav_date <= ?)
       ORDER BY nav_date ASC`
    )
    .all(schemeCode, startDate ?? null, startDate ?? null, endDate ?? null, endDate ?? null) as NavPoint[];
  return rows;
}

export function recomputeAllMetrics(): number {
  const db = getDb();
  const riskFreeRate = getRiskFreeRate();
  const benchmarkCode = getBenchmarkSchemeCode();
  const benchmarkPoints = getSchemeNavPoints(benchmarkCode);

  const schemes = db
    .prepare('SELECT scheme_code, broad_category, is_benchmark FROM schemes')
    .all() as { scheme_code: number; broad_category: string; is_benchmark: number }[];

  const upsert = db.prepare(`
    INSERT INTO analysis_results (
      scheme_code, analysis_date, risk_free_rate, latest_nav, latest_nav_date,
      absolute_return, return_1y, cagr_3y, cagr_5y, cagr,
      volatility, sharpe_ratio, sortino_ratio, max_drawdown,
      beta, alpha, observations_count, first_nav_date, risk_level
    )
    VALUES (?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(scheme_code) DO UPDATE SET
      analysis_date = datetime('now'),
      risk_free_rate = excluded.risk_free_rate,
      latest_nav = excluded.latest_nav,
      latest_nav_date = excluded.latest_nav_date,
      absolute_return = excluded.absolute_return,
      return_1y = excluded.return_1y,
      cagr_3y = excluded.cagr_3y,
      cagr_5y = excluded.cagr_5y,
      cagr = excluded.cagr,
      volatility = excluded.volatility,
      sharpe_ratio = excluded.sharpe_ratio,
      sortino_ratio = excluded.sortino_ratio,
      max_drawdown = excluded.max_drawdown,
      beta = excluded.beta,
      alpha = excluded.alpha,
      observations_count = excluded.observations_count,
      first_nav_date = excluded.first_nav_date,
      risk_level = excluded.risk_level
  `);

  const tx = db.transaction(() => {
    let updated = 0;
    for (const s of schemes) {
      const pts = getSchemeNavPoints(s.scheme_code);
      const benchForScheme = s.scheme_code === benchmarkCode ? [] : benchmarkPoints;
      const metrics = computeSchemeMetrics(pts, benchForScheme, riskFreeRate, s.broad_category);
      upsert.run(
        s.scheme_code,
        riskFreeRate,
        metrics.latestNav,
        metrics.latestNavDate,
        metrics.absoluteReturn,
        metrics.return1y,
        metrics.cagr3y,
        metrics.cagr5y,
        metrics.cagr,
        metrics.volatility,
        metrics.sharpeRatio,
        metrics.sortinoRatio,
        metrics.maxDrawdown,
        metrics.beta,
        metrics.alpha,
        metrics.observationsCount,
        metrics.firstNavDate,
        metrics.riskLevel
      );
      updated++;
    }
    return updated;
  });

  return tx();
}

export async function ingestSchemeFromMfapi(
  schemeCode: number,
  options: { isBenchmark?: boolean; latestOnly?: boolean; recompute?: boolean } = {}
): Promise<{
  schemeCode: number;
  schemeName: string;
  recordsProcessed: number;
  recordsInserted: number;
}> {
  const db = getDb();
  const payload = options.latestOnly
    ? await fetchSchemeLatest(schemeCode)
    : await fetchSchemeHistory(schemeCode);

  const meta = payload.meta;
  const schemeName = (meta.scheme_name || `Scheme ${schemeCode}`).trim();
  const fundHouse = meta.fund_house?.trim() || null;
  const schemeCategory = meta.scheme_category?.trim() || null;
  const schemeType = meta.scheme_type?.trim() || null;
  const broadCategory = classifyBroadCategory(schemeCategory ?? undefined, schemeName);
  const isBench = options.isBenchmark ? 1 : 0;

  // Clean & deduplicate NAV records
  const cleanedMap = new Map<string, number>();
  let recordsProcessed = 0;
  for (const row of payload.data) {
    recordsProcessed++;
    const isoDate = normalizeMfapiDate(row.date);
    const navNum = Number(row.nav);
    if (!isoDate || !Number.isFinite(navNum) || navNum <= 0) {
      continue;
    }
    if (!cleanedMap.has(isoDate)) {
      cleanedMap.set(isoDate, navNum);
    }
  }

  const upsertScheme = db.prepare(`
    INSERT INTO schemes (scheme_code, scheme_name, fund_house, scheme_category, scheme_type, broad_category, is_benchmark)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(scheme_code) DO UPDATE SET
      scheme_name = excluded.scheme_name,
      fund_house = COALESCE(excluded.fund_house, schemes.fund_house),
      scheme_category = COALESCE(excluded.scheme_category, schemes.scheme_category),
      scheme_type = COALESCE(excluded.scheme_type, schemes.scheme_type),
      broad_category = excluded.broad_category,
      is_benchmark = MAX(schemes.is_benchmark, excluded.is_benchmark)
  `);

  const insertNav = db.prepare(`
    INSERT OR IGNORE INTO nav_history (scheme_code, nav, nav_date)
    VALUES (?, ?, ?)
  `);

  const recordsInserted = db.transaction(() => {
    upsertScheme.run(
      schemeCode,
      schemeName,
      fundHouse,
      schemeCategory,
      schemeType,
      broadCategory,
      isBench
    );
    let inserted = 0;
    for (const [isoDate, navVal] of cleanedMap.entries()) {
      const info = insertNav.run(schemeCode, navVal, isoDate);
      if (info.changes > 0) inserted++;
    }
    return inserted;
  })();

  // Write processed snapshot summary optionally on full ingest
  if (options.recompute !== false) {
    recomputeAllMetrics();
  }

  return {
    schemeCode,
    schemeName,
    recordsProcessed,
    recordsInserted,
  };
}

function exportProcessedSnapshots(): void {
  try {
    const db = getDb();
    const processedDir = path.resolve(process.cwd(), 'data', 'processed');
    fs.mkdirSync(processedDir, { recursive: true });
    const rows = db
      .prepare(
        `SELECT s.scheme_code, s.scheme_name, s.fund_house, s.scheme_category, s.broad_category,
                ar.latest_nav, ar.latest_nav_date, ar.return_1y, ar.cagr_3y, ar.cagr_5y,
                ar.cagr, ar.volatility, ar.sharpe_ratio, ar.sortino_ratio, ar.max_drawdown,
                ar.beta, ar.alpha, ar.observations_count, ar.risk_level
         FROM schemes s
         LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
         ORDER BY s.scheme_code ASC`
      )
      .all() as Record<string, unknown>[];

    if (rows.length === 0) return;
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            const val = r[h];
            if (val === null || val === undefined) return '';
            const s = String(val);
            return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(',')
      ),
    ];
    fs.writeFileSync(path.join(processedDir, 'schemes_metrics_snapshot.csv'), csvLines.join('\n'), 'utf-8');
  } catch {
    // Non-fatal snapshot export
  }
}

export async function runEtlPipeline(options: {
  latestOnly?: boolean;
  seedIfEmpty?: boolean;
  schemeCodes?: number[];
} = {}): Promise<{
  logId: number;
  status: string;
  recordsProcessed: number;
  recordsInserted: number;
  recordsUpdated: number;
  failures: { schemeCode: number; error: string }[];
  durationMs: number;
}> {
  if (etlInProgress) {
    throw new Error('An ETL pipeline execution is already in progress.');
  }

  etlInProgress = true;
  const start = Date.now();
  const db = getDb();

  const logInsert = db
    .prepare(
      `INSERT INTO etl_logs (execution_date, execution_status, records_processed, records_inserted, records_updated)
       VALUES (datetime('now'), 'RUNNING', 0, 0, 0)`
    )
    .run();
  const logId = Number(logInsert.lastInsertRowid);

  let recordsProcessed = 0;
  let recordsInserted = 0;
  let recordsUpdated = 0;
  const failures: { schemeCode: number; error: string }[] = [];

  try {
    let targets: { code: number; isBenchmark?: boolean }[] = [];
    if (options.schemeCodes && options.schemeCodes.length > 0) {
      targets = options.schemeCodes.map((c) => ({ code: c }));
    } else {
      const existing = db
        .prepare('SELECT scheme_code, is_benchmark FROM schemes ORDER BY scheme_code ASC')
        .all() as { scheme_code: number; is_benchmark: number }[];
      if (existing.length === 0) {
        targets = DEFAULT_SEED_SCHEMES;
      } else {
        targets = existing.map((e) => ({ code: e.scheme_code, isBenchmark: e.is_benchmark === 1 }));
      }
    }

    // Process in small batches of 4 to avoid overloading MFAPI.in
    const batchSize = 4;
    for (let i = 0; i < targets.length; i += batchSize) {
      const batch = targets.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map((t) =>
          ingestSchemeFromMfapi(t.code, {
            isBenchmark: t.isBenchmark,
            latestOnly: options.latestOnly,
            recompute: false,
          })
        )
      );

      results.forEach((res, idx) => {
        const code = batch[idx].code;
        if (res.status === 'fulfilled') {
          recordsProcessed += res.value.recordsProcessed;
          recordsInserted += res.value.recordsInserted;
        } else {
          failures.push({
            schemeCode: code,
            error: res.reason instanceof Error ? res.reason.message : 'Fetch failed',
          });
        }
      });
    }

    recordsUpdated = recomputeAllMetrics();
    exportProcessedSnapshots();

    const durationMs = Date.now() - start;
    const status =
      failures.length === 0
        ? 'SUCCESS'
        : failures.length < targets.length
          ? 'PARTIAL'
          : 'FAILED';
    const errorMessage =
      failures.length > 0
        ? failures.map((f) => `${f.schemeCode}: ${f.error}`).join(' | ')
        : null;

    db.prepare(
      `UPDATE etl_logs
       SET execution_status = ?, records_processed = ?, records_inserted = ?,
           records_updated = ?, error_message = ?, duration_ms = ?
       WHERE id = ?`
    ).run(status, recordsProcessed, recordsInserted, recordsUpdated, errorMessage, durationMs, logId);

    return {
      logId,
      status,
      recordsProcessed,
      recordsInserted,
      recordsUpdated,
      failures,
      durationMs,
    };
  } catch (err) {
    const durationMs = Date.now() - start;
    const message = err instanceof Error ? err.message : 'ETL pipeline error';
    db.prepare(
      `UPDATE etl_logs
       SET execution_status = 'FAILED', records_processed = ?, records_inserted = ?,
           records_updated = ?, error_message = ?, duration_ms = ?
       WHERE id = ?`
    ).run(recordsProcessed, recordsInserted, recordsUpdated, message, durationMs, logId);
    throw err;
  } finally {
    etlInProgress = false;
  }
}

export async function ensureInitialDatabaseSeeded(): Promise<void> {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM schemes').get() as { cnt: number };
  if (row.cnt === 0) {
    console.log('[FundScope ETL] Empty database detected. Seeding live mutual fund data from MFAPI.in...');
    try {
      const result = await runEtlPipeline({ seedIfEmpty: true });
      console.log(
        `[FundScope ETL] Seeded ${result.recordsUpdated} schemes, ${result.recordsInserted} NAV rows in ${result.durationMs}ms (${result.status}).`
      );
    } catch (err) {
      console.error('[FundScope ETL] Initial MFAPI seed failed:', err);
    }
  }
}
