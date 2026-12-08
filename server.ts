import express, { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  extractBearerToken,
  getFirebaseProjectId,
  updateUserProfile,
  verifyFirebaseToken,
} from './server/auth.ts';
import {
  getBenchmarkSchemeCode,
  getDb,
  getRiskFreeRate,
  getSetting,
  setSetting,
} from './server/database.ts';
import { checkMfapiHealth, searchRemoteDirectory } from './server/mfapi.ts';
import {
  analyzeAndOptimizePortfolio,
  computeDrawdownSeries,
  computeMonthlyAndYearlyReturns,
  computeReturnDistribution,
  computeRollingReturns,
  computeSchemeMetrics,
  runMonteCarloSimulation,
} from './server/analytics.ts';
import {
  ensureInitialDatabaseSeeded,
  getSchemeNavPoints,
  ingestSchemeFromMfapi,
  isEtlRunning,
  recomputeAllMetrics,
  runEtlPipeline,
} from './server/etl.ts';
import { generateRecommendations } from './server/recommender.ts';
import {
  buildComparisonCsv,
  buildComparisonPdf,
  buildIndividualFundPdf,
  buildPortfolioPdf,
  buildSchemeNavCsv,
  buildSchemesCsv,
} from './server/reports.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication requests. Please wait a minute before retrying.' },
});

const requireVerifiedAuth = createAuthMiddleware({ allowUnverifiedEmail: false });
const requireTokenOnly = createAuthMiddleware({ allowUnverifiedEmail: true });

// Clean error helper
function parsePositiveInt(val: unknown, fieldName: string): number {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    const err = new Error(`Invalid ${fieldName}: must be a positive integer.`);
    (err as any).statusCode = 400;
    throw err;
  }
  return num;
}

function parseIsoDateOrUndefined(val: unknown): string | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const err = new Error('Invalid date format: expected YYYY-MM-DD.');
    (err as any).statusCode = 400;
    throw err;
  }
  return val.trim();
}

// ==========================================
// HEALTH & SETTINGS
// ==========================================

app.get('/api/health', (_req: Request, res: Response) => {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM schemes) AS schemes,
        (SELECT COUNT(*) FROM nav_history) AS nav_records`
    )
    .get() as { schemes: number; nav_records: number };
  res.json({
    status: 'ok',
    service: 'FundScope Analytics API',
    database: 'SQLite (bluestock_mf.db)',
    schemes: counts.schemes,
    navRecords: counts.nav_records,
    etlRunning: isEtlRunning(),
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// AUTHENTICATION ENDPOINTS (FIREBASE + SQLITE)
// ==========================================

app.get('/api/auth/config-status', (_req: Request, res: Response) => {
  const projectId = getFirebaseProjectId();
  res.json({
    configured: Boolean(projectId),
    provider: 'firebase',
    projectId: projectId ?? null,
  });
});

app.post('/api/auth/verify', authRateLimiter, requireTokenOnly, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    authenticated: true,
    emailVerified: req.authUser!.emailVerified,
    provider: req.authUser!.provider,
    user: req.authUser!.profile,
  });
});

app.get('/api/auth/me', authRateLimiter, requireTokenOnly, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    emailVerified: req.authUser!.emailVerified,
    provider: req.authUser!.provider,
    user: req.authUser!.profile,
  });
});

app.patch('/api/auth/profile', authRateLimiter, requireVerifiedAuth, (req: AuthenticatedRequest, res: Response) => {
  const { full_name, preferred_category, risk_profile, profile_image } = req.body ?? {};
  const updated = updateUserProfile(req.authUser!.uid, {
    full_name,
    preferred_category,
    risk_profile,
    profile_image,
  });
  res.json({
    message: 'Profile updated successfully.',
    user: updated,
  });
});

app.post('/api/auth/logout', authRateLimiter, async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) {
    try {
      await verifyFirebaseToken(token);
    } catch {
      // Allow logout even if token already expired
    }
  }
  res.json({ status: 'logged_out', timestamp: new Date().toISOString() });
});

// Protect all FundScope analytics, explorer, ETL, reporting, and settings routes
app.use('/api', requireVerifiedAuth);

app.get('/api/settings', (_req: Request, res: Response) => {
  const db = getDb();
  const benchmarks = db
    .prepare('SELECT scheme_code, scheme_name, broad_category FROM schemes ORDER BY is_benchmark DESC, scheme_name ASC')
    .all();

  res.json({
    riskFreeRate: getRiskFreeRate(),
    benchmarkSchemeCode: getBenchmarkSchemeCode(),
    etlScheduleCron: getSetting('etl_schedule_cron', '0 20 * * 1-5'),
    etlScheduleLabel: getSetting('etl_schedule_label', 'Weekdays at 8:00 PM IST'),
    annualizationConvention: getSetting(
      'annualization_convention',
      'Calendar days / 365.25 for CAGR; 252 trading days for volatility & ratios'
    ),
    availableBenchmarks: benchmarks,
  });
});

app.put('/api/settings', (req: Request, res: Response) => {
  const { riskFreeRate, benchmarkSchemeCode, etlScheduleCron, etlScheduleLabel } = req.body ?? {};

  if (riskFreeRate !== undefined) {
    const rf = Number(riskFreeRate);
    if (!Number.isFinite(rf) || rf < 0 || rf > 0.25) {
      return res.status(400).json({ error: 'riskFreeRate must be between 0 and 0.25 (0% to 25%).' });
    }
    setSetting('risk_free_rate', String(rf));
  }

  if (benchmarkSchemeCode !== undefined) {
    const code = parsePositiveInt(benchmarkSchemeCode, 'benchmarkSchemeCode');
    setSetting('benchmark_scheme_code', String(code));
  }

  if (typeof etlScheduleCron === 'string' && etlScheduleCron.trim()) {
    setSetting('etl_schedule_cron', etlScheduleCron.trim());
  }
  if (typeof etlScheduleLabel === 'string' && etlScheduleLabel.trim()) {
    setSetting('etl_schedule_label', etlScheduleLabel.trim());
  }

  const recomputedCount = recomputeAllMetrics();
  res.json({
    message: 'Settings saved and analytical metrics recalculated.',
    recomputedCount,
    riskFreeRate: getRiskFreeRate(),
    benchmarkSchemeCode: getBenchmarkSchemeCode(),
  });
});

// ==========================================
// DASHBOARD OVERVIEW
// ==========================================

app.get('/api/dashboard/overview', (req: Request, res: Response) => {
  const db = getDb();
  const categoryFilter = typeof req.query.category === 'string' && req.query.category !== 'All' ? req.query.category : null;
  const fundHouseFilter = typeof req.query.fundHouse === 'string' && req.query.fundHouse !== 'All' ? req.query.fundHouse : null;

  const summary = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM schemes) AS totalSchemes,
        (SELECT COUNT(DISTINCT broad_category) FROM schemes) AS totalCategories,
        (SELECT COUNT(*) FROM nav_history) AS totalNavRecords,
        (SELECT MAX(nav_date) FROM nav_history) AS latestNavDate,
        (SELECT COUNT(*) FROM analysis_results WHERE observations_count >= 30) AS analyzedSchemes`
    )
    .get() as Record<string, any>;

  const lastEtl = db
    .prepare('SELECT * FROM etl_logs ORDER BY id DESC LIMIT 1')
    .get() as Record<string, any> | undefined;

  const allFunds = db
    .prepare(
      `SELECT
         s.scheme_code, s.scheme_name, s.fund_house, s.scheme_category, s.scheme_type,
         s.broad_category, s.is_benchmark, s.created_at,
         ar.latest_nav, ar.latest_nav_date, ar.absolute_return, ar.return_1y,
         ar.cagr_3y, ar.cagr_5y, ar.cagr, ar.volatility, ar.sharpe_ratio,
         ar.sortino_ratio, ar.max_drawdown, ar.beta, ar.alpha, ar.observations_count,
         ar.first_nav_date, ar.risk_level,
         CASE WHEN w.scheme_code IS NOT NULL THEN 1 ELSE 0 END AS in_watchlist
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       LEFT JOIN watchlist w ON w.scheme_code = s.scheme_code
       WHERE (? IS NULL OR s.broad_category = ?)
         AND (? IS NULL OR s.fund_house = ?)
       ORDER BY COALESCE(ar.return_1y, ar.cagr, -999) DESC`
    )
    .all(categoryFilter, categoryFilter, fundHouseFilter, fundHouseFilter) as Record<string, any>[];

  const with1Y = allFunds.filter((f) => f.return_1y !== null && Number.isFinite(f.return_1y));
  const bestFund = with1Y.length > 0 ? with1Y[0] : allFunds[0] ?? null;
  const lowestFund = with1Y.length > 0 ? with1Y[with1Y.length - 1] : allFunds[allFunds.length - 1] ?? null;
  const avgReturn1y =
    with1Y.length > 0 ? with1Y.reduce((acc, f) => acc + Number(f.return_1y), 0) / with1Y.length : null;

  const categoryBreakdown = db
    .prepare(
      `SELECT
         s.broad_category AS category,
         COUNT(*) AS count,
         AVG(ar.return_1y) AS avg_return_1y,
         AVG(ar.cagr_3y) AS avg_cagr_3y,
         AVG(ar.cagr_5y) AS avg_cagr_5y,
         AVG(ar.volatility) AS avg_volatility,
         AVG(ar.sharpe_ratio) AS avg_sharpe,
         MAX(ar.return_1y) AS best_return_1y,
         MIN(ar.return_1y) AS min_return_1y
       FROM schemes s
       INNER JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       GROUP BY s.broad_category
       ORDER BY count DESC`
    )
    .all() as Record<string, any>[];

  // Primary market showcase series from benchmark or top fund
  const showcaseCode =
    (bestFund?.scheme_code as number | undefined) ?? getBenchmarkSchemeCode();
  const benchmarkCode = getBenchmarkSchemeCode();
  const showcasePts = getSchemeNavPoints(showcaseCode);
  const benchPts = getSchemeNavPoints(benchmarkCode);
  const monthlyYearly = computeMonthlyAndYearlyReturns(benchPts.length >= 30 ? benchPts : showcasePts);

  // Downsample showcase NAV to ~120 points for fast overview chart
  const step = Math.max(1, Math.floor(showcasePts.length / 120));
  const navTrend = showcasePts
    .filter((_, idx) => idx % step === 0 || idx === showcasePts.length - 1)
    .slice(-120);

  // Performance distribution buckets across tracked funds (1Y return %)
  const perfBuckets = [
    { label: '< 0%', min: -Infinity, max: 0, count: 0 },
    { label: '0–8%', min: 0, max: 0.08, count: 0 },
    { label: '8–15%', min: 0.08, max: 0.15, count: 0 },
    { label: '15–25%', min: 0.15, max: 0.25, count: 0 },
    { label: '25%+', min: 0.25, max: Infinity, count: 0 },
  ];
  for (const f of with1Y) {
    const r = Number(f.return_1y);
    const b = perfBuckets.find((bk) => r >= bk.min && r < bk.max);
    if (b) b.count++;
  }

  const recentEtlLogs = db
    .prepare('SELECT * FROM etl_logs ORDER BY id DESC LIMIT 5')
    .all();
  const recentReports = db
    .prepare('SELECT * FROM generated_reports ORDER BY id DESC LIMIT 5')
    .all();
  const newlyAddedSchemes = db
    .prepare(
      `SELECT s.scheme_code, s.scheme_name, s.broad_category, s.created_at, ar.latest_nav, ar.latest_nav_date
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       ORDER BY s.created_at DESC
       LIMIT 5`
    )
    .all();

  const fundHouses = (
    db.prepare('SELECT DISTINCT fund_house FROM schemes WHERE fund_house IS NOT NULL ORDER BY fund_house ASC').all() as {
      fund_house: string;
    }[]
  ).map((r) => r.fund_house);

  res.json({
    kpis: {
      totalSchemes: summary.totalSchemes,
      totalCategories: summary.totalCategories,
      totalNavRecords: summary.totalNavRecords,
      analyzedSchemes: summary.analyzedSchemes,
      latestNavDate: summary.latestNavDate,
      avgReturn1y,
      bestFund,
      lowestFund,
      lastEtlStatus: lastEtl?.execution_status ?? null,
      lastEtlDate: lastEtl?.execution_date ?? null,
      riskFreeRate: getRiskFreeRate(),
    },
    marketOverview: categoryBreakdown,
    charts: {
      showcaseSchemeName: bestFund?.scheme_name ?? 'Benchmark Index',
      showcaseSchemeCode: showcaseCode,
      navTrend,
      monthlyReturns: monthlyYearly.monthly,
      yearlyReturns: monthlyYearly.yearly,
      categoryPerformance: categoryBreakdown,
      performanceDistribution: perfBuckets.map(({ label, count }) => ({ label, count })),
    },
    topFunds: allFunds,
    fundHouses,
    recentActivity: {
      etlLogs: recentEtlLogs,
      recentReports,
      newlyAddedSchemes,
    },
  });
});

// ==========================================
// SCHEMES & EXPLORER & WATCHLIST
// ==========================================

app.get('/api/schemes', (req: Request, res: Response) => {
  const db = getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' && req.query.category !== 'All' ? req.query.category : null;
  const fundHouse = typeof req.query.fundHouse === 'string' && req.query.fundHouse !== 'All' ? req.query.fundHouse : null;
  const riskLevel = typeof req.query.riskLevel === 'string' && req.query.riskLevel !== 'All' ? req.query.riskLevel : null;
  const watchlistOnly = req.query.watchlistOnly === 'true';
  const minReturn = req.query.minReturn !== undefined && req.query.minReturn !== '' ? Number(req.query.minReturn) / 100 : null;
  const maxReturn = req.query.maxReturn !== undefined && req.query.maxReturn !== '' ? Number(req.query.maxReturn) / 100 : null;
  const period = typeof req.query.period === 'string' ? req.query.period : '1Y';

  const returnCol = period === '3Y' ? 'ar.cagr_3y' : period === '5Y' ? 'ar.cagr_5y' : period === 'ALL' ? 'ar.cagr' : 'ar.return_1y';

  const rows = db
    .prepare(
      `SELECT
         s.scheme_code, s.scheme_name, s.fund_house, s.scheme_category, s.scheme_type,
         s.broad_category, s.is_benchmark, s.created_at,
         ar.latest_nav, ar.latest_nav_date, ar.absolute_return, ar.return_1y,
         ar.cagr_3y, ar.cagr_5y, ar.cagr, ar.volatility, ar.sharpe_ratio,
         ar.sortino_ratio, ar.max_drawdown, ar.beta, ar.alpha, ar.observations_count,
         ar.first_nav_date, ar.risk_level,
         CASE WHEN w.scheme_code IS NOT NULL THEN 1 ELSE 0 END AS in_watchlist
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       LEFT JOIN watchlist w ON w.scheme_code = s.scheme_code
       WHERE (? IS NULL OR s.broad_category = ?)
         AND (? IS NULL OR s.fund_house = ?)
         AND (? IS NULL OR ar.risk_level = ?)
         AND (? = 0 OR w.scheme_code IS NOT NULL)
         AND (? IS NULL OR ${returnCol} >= ?)
         AND (? IS NULL OR ${returnCol} <= ?)
       ORDER BY COALESCE(${returnCol}, -999) DESC`
    )
    .all(
      category,
      category,
      fundHouse,
      fundHouse,
      riskLevel,
      riskLevel,
      watchlistOnly ? 1 : 0,
      minReturn,
      minReturn,
      maxReturn,
      maxReturn
    ) as Record<string, any>[];

  const filtered = search
    ? rows.filter(
        (r) =>
          String(r.scheme_name).toLowerCase().includes(search) ||
          String(r.scheme_code).includes(search) ||
          String(r.fund_house ?? '').toLowerCase().includes(search)
      )
    : rows;

  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 50));
  const total = filtered.length;
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);

  res.json({
    total,
    page,
    pageSize,
    items,
  });
});

app.get('/api/schemes/search-remote', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      return res.json({ query: q, results: [] });
    }
    const db = getDb();
    const existingCodes = new Set(
      (db.prepare('SELECT scheme_code FROM schemes').all() as { scheme_code: number }[]).map((r) => r.scheme_code)
    );
    const remote = await searchRemoteDirectory(q, 25);
    res.json({
      query: q,
      results: remote.map((item) => ({
        scheme_code: item.schemeCode,
        scheme_name: item.schemeName,
        tracked: existingCodes.has(item.schemeCode),
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/schemes/ingest', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schemeCode = parsePositiveInt(req.body?.scheme_code, 'scheme_code');
    const result = await ingestSchemeFromMfapi(schemeCode, { recompute: true });
    res.status(201).json({
      message: `Ingested ${result.schemeName} (${result.recordsInserted} new NAV records).`,
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/schemes/:scheme_code', (req: Request, res: Response) => {
  const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.*, ar.*, CASE WHEN w.scheme_code IS NOT NULL THEN 1 ELSE 0 END AS in_watchlist
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       LEFT JOIN watchlist w ON w.scheme_code = s.scheme_code
       WHERE s.scheme_code = ?`
    )
    .get(schemeCode);
  if (!row) {
    return res.status(404).json({ error: `Scheme ${schemeCode} not found in local database.` });
  }
  res.json(row);
});

app.get('/api/schemes/:scheme_code/nav', (req: Request, res: Response) => {
  const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
  const startDate = parseIsoDateOrUndefined(req.query.startDate);
  const endDate = parseIsoDateOrUndefined(req.query.endDate);
  const points = getSchemeNavPoints(schemeCode, startDate, endDate);
  res.json({
    scheme_code: schemeCode,
    count: points.length,
    data: points,
  });
});

app.get('/api/watchlist', (_req: Request, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.scheme_code, s.scheme_name, s.broad_category, ar.latest_nav, ar.latest_nav_date,
              ar.return_1y, ar.cagr_3y, ar.sharpe_ratio, ar.risk_level, w.added_at
       FROM watchlist w
       INNER JOIN schemes s ON s.scheme_code = w.scheme_code
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       ORDER BY w.added_at DESC`
    )
    .all();
  res.json({ items: rows });
});

app.post('/api/watchlist/:scheme_code', (req: Request, res: Response) => {
  const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
  const db = getDb();
  const exists = db.prepare('SELECT 1 FROM schemes WHERE scheme_code = ?').get(schemeCode);
  if (!exists) {
    return res.status(404).json({ error: `Scheme ${schemeCode} must be tracked before adding to watchlist.` });
  }
  db.prepare('INSERT OR IGNORE INTO watchlist (scheme_code) VALUES (?)').run(schemeCode);
  res.status(201).json({ scheme_code: schemeCode, in_watchlist: true });
});

app.delete('/api/watchlist/:scheme_code', (req: Request, res: Response) => {
  const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
  const db = getDb();
  db.prepare('DELETE FROM watchlist WHERE scheme_code = ?').run(schemeCode);
  res.json({ scheme_code: schemeCode, in_watchlist: false });
});

// ==========================================
// PERFORMANCE & ADVANCED ANALYTICS
// ==========================================

app.get('/api/analytics/performance/:scheme_code', (req: Request, res: Response) => {
  const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
  const startDate = parseIsoDateOrUndefined(req.query.startDate);
  const endDate = parseIsoDateOrUndefined(req.query.endDate);
  const customRf =
    req.query.riskFreeRate !== undefined && req.query.riskFreeRate !== ''
      ? Number(req.query.riskFreeRate)
      : getRiskFreeRate();

  if (!Number.isFinite(customRf) || customRf < 0 || customRf > 0.25) {
    return res.status(400).json({ error: 'riskFreeRate must be between 0 and 0.25.' });
  }

  const db = getDb();
  const scheme = db
    .prepare(
      `SELECT s.*, CASE WHEN w.scheme_code IS NOT NULL THEN 1 ELSE 0 END AS in_watchlist
       FROM schemes s
       LEFT JOIN watchlist w ON w.scheme_code = s.scheme_code
       WHERE s.scheme_code = ?`
    )
    .get(schemeCode) as Record<string, any> | undefined;

  if (!scheme) {
    return res.status(404).json({ error: `Scheme ${schemeCode} not found.` });
  }

  const points = getSchemeNavPoints(schemeCode, startDate, endDate);
  const benchmarkCode =
    req.query.benchmarkCode !== undefined && req.query.benchmarkCode !== ''
      ? parsePositiveInt(req.query.benchmarkCode, 'benchmarkCode')
      : getBenchmarkSchemeCode();

  const benchmarkScheme = db
    .prepare('SELECT scheme_code, scheme_name FROM schemes WHERE scheme_code = ?')
    .get(benchmarkCode) as { scheme_code: number; scheme_name: string } | undefined;

  const benchmarkPoints =
    schemeCode === benchmarkCode ? [] : getSchemeNavPoints(benchmarkCode, startDate, endDate);

  const metrics = computeSchemeMetrics(points, benchmarkPoints, customRf, scheme.broad_category);
  const dd = computeDrawdownSeries(points);
  const rolling1Y = computeRollingReturns(points, 1);
  const rolling3Y = computeRollingReturns(points, 3);
  const rolling5Y = computeRollingReturns(points, 5);
  const { monthly, yearly } = computeMonthlyAndYearlyReturns(points);
  const distribution = computeReturnDistribution(points, 24);

  // Downsample chart series for responsive UI rendering
  const stepNav = Math.max(1, Math.floor(points.length / 260));
  const navSeries = points.filter((_, idx) => idx % stepNav === 0 || idx === points.length - 1);
  const drawdownSeries = dd.series
    .filter((_, idx) => idx % stepNav === 0 || idx === dd.series.length - 1)
    .map((p) => ({
      nav_date: p.nav_date,
      drawdown_pct: Number((p.drawdown * 100).toFixed(2)),
    }));

  res.json({
    scheme,
    benchmark: schemeCode === benchmarkCode ? null : benchmarkScheme ?? null,
    assumptions: {
      riskFreeRate: customRf,
      cagrConvention: 'Actual calendar days / 365.25',
      annualizationDays: 252,
      dateRange: {
        start: points[0]?.nav_date ?? null,
        end: points[points.length - 1]?.nav_date ?? null,
      },
      benchmarkNote:
        metrics.beta === null
          ? 'Beta & Alpha require at least 60 overlapping daily observations with a distinct benchmark index.'
          : `Computed over ${metrics.benchmarkObservations} overlapping trading days against ${benchmarkScheme?.scheme_name ?? benchmarkCode}.`,
    },
    metrics,
    navSeries,
    drawdownSeries,
    monthlyReturns: monthly,
    yearlyReturns: yearly,
    rollingReturns: {
      '1Y': rolling1Y,
      '3Y': rolling3Y,
      '5Y': rolling5Y,
    },
    returnDistribution: distribution,
  });
});

app.get('/api/analytics/advanced', (_req: Request, res: Response) => {
  const db = getDb();
  const funds = db
    .prepare(
      `SELECT s.scheme_code, s.scheme_name, s.broad_category, s.fund_house,
              ar.return_1y, ar.cagr_3y, ar.cagr_5y, ar.cagr, ar.volatility,
              ar.sharpe_ratio, ar.sortino_ratio, ar.max_drawdown, ar.beta, ar.alpha,
              ar.first_nav_date, ar.observations_count, ar.risk_level
       FROM schemes s
       INNER JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       WHERE ar.observations_count >= 30`
    )
    .all() as Record<string, any>[];

  // Cohort analysis by earliest tracked NAV year
  const cohortMap = new Map<string, Record<string, any>[]>();
  const getCohortLabel = (firstDate: string | null) => {
    if (!firstDate) return 'Unknown';
    const yr = Number(firstDate.slice(0, 4));
    if (yr <= 2015) return '2013–2015 Cohort';
    if (yr <= 2018) return '2016–2018 Cohort';
    if (yr <= 2021) return '2019–2021 Cohort';
    return '2022+ Cohort';
  };

  for (const f of funds) {
    const label = getCohortLabel(f.first_nav_date);
    const list = cohortMap.get(label) ?? [];
    list.push(f);
    cohortMap.set(label, list);
  }

  const avgOf = (arr: Record<string, any>[], field: string) => {
    const valid = arr.map((x) => x[field]).filter((v) => v !== null && Number.isFinite(v)) as number[];
    return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
  };

  const cohorts = Array.from(cohortMap.entries()).map(([cohort, items]) => ({
    cohort,
    count: items.length,
    avgReturn1y: avgOf(items, 'return_1y'),
    avgCagr3y: avgOf(items, 'cagr_3y'),
    avgCagr: avgOf(items, 'cagr'),
    avgVolatility: avgOf(items, 'volatility'),
    avgSharpe: avgOf(items, 'sharpe_ratio'),
    avgMaxDrawdown: avgOf(items, 'max_drawdown'),
  }));

  const categories = ['Equity', 'Debt', 'Hybrid', 'Index', 'Other']
    .map((cat) => {
      const items = funds.filter((f) => f.broad_category === cat);
      if (items.length === 0) return null;
      return {
        category: cat,
        count: items.length,
        avgReturn1y: avgOf(items, 'return_1y'),
        avgCagr3y: avgOf(items, 'cagr_3y'),
        avgCagr5y: avgOf(items, 'cagr_5y'),
        avgVolatility: avgOf(items, 'volatility'),
        avgSharpe: avgOf(items, 'sharpe_ratio'),
        avgMaxDrawdown: avgOf(items, 'max_drawdown'),
      };
    })
    .filter(Boolean);

  // Volatility distribution bins
  const volBins = [
    { label: '0–5%', min: 0, max: 0.05, count: 0 },
    { label: '5–10%', min: 0.05, max: 0.1, count: 0 },
    { label: '10–15%', min: 0.1, max: 0.15, count: 0 },
    { label: '15–20%', min: 0.15, max: 0.2, count: 0 },
    { label: '20%+', min: 0.2, max: Infinity, count: 0 },
  ];
  for (const f of funds) {
    if (f.volatility === null) continue;
    const v = Number(f.volatility);
    const bin = volBins.find((b) => v >= b.min && v < b.max);
    if (bin) bin.count++;
  }

  const riskReturnScatter = funds
    .filter((f) => f.volatility !== null && (f.cagr_3y !== null || f.cagr !== null))
    .map((f) => ({
      scheme_code: f.scheme_code,
      scheme_name: f.scheme_name,
      category: f.broad_category,
      volatilityPct: Number((Number(f.volatility) * 100).toFixed(2)),
      cagrPct: Number((Number(f.cagr_3y ?? f.cagr) * 100).toFixed(2)),
      sharpe: f.sharpe_ratio !== null ? Number(Number(f.sharpe_ratio).toFixed(2)) : null,
      maxDrawdownPct: f.max_drawdown !== null ? Number((Number(f.max_drawdown) * 100).toFixed(2)) : null,
    }));

  res.json({
    cohorts,
    categories,
    volatilityDistribution: volBins.map(({ label, count }) => ({ label, count })),
    riskReturnScatter,
  });
});

app.post('/api/analytics/compare', (req: Request, res: Response) => {
  const codes = req.body?.schemeCodes;
  if (!Array.isArray(codes) || codes.length < 2 || codes.length > 5) {
    return res.status(400).json({ error: 'Select between 2 and 5 mutual funds to compare.' });
  }
  const cleanCodes = Array.from(new Set(codes.map((c) => parsePositiveInt(c, 'schemeCode'))));
  const startDate = parseIsoDateOrUndefined(req.body?.startDate);
  const endDate = parseIsoDateOrUndefined(req.body?.endDate);

  const db = getDb();
  const riskFreeRate = getRiskFreeRate();
  const benchmarkCode = getBenchmarkSchemeCode();
  const benchmarkPoints = getSchemeNavPoints(benchmarkCode, startDate, endDate);

  const placeholders = cleanCodes.map(() => '?').join(',');
  const schemes = db
    .prepare(`SELECT * FROM schemes WHERE scheme_code IN (${placeholders})`)
    .all(...cleanCodes) as Record<string, any>[];

  if (schemes.length === 0) {
    return res.status(404).json({ error: 'Selected schemes not found in database.' });
  }

  const perFund = schemes.map((s) => {
    const pts = getSchemeNavPoints(s.scheme_code, startDate, endDate);
    const metrics = computeSchemeMetrics(
      pts,
      s.scheme_code === benchmarkCode ? [] : benchmarkPoints,
      riskFreeRate,
      s.broad_category
    );
    return { scheme: s, points: pts, metrics };
  });

  // Build Base-100 normalized comparison series over common or union dates (sampled to ~120 points)
  const validFunds = perFund.filter((f) => f.points.length >= 2);
  let normalizedSeries: Record<string, string | number>[] = [];

  if (validFunds.length >= 1) {
    // Find latest common start date so Base=100 comparison is apples-to-apples!
    const maxStart = validFunds
      .map((f) => f.points[0].nav_date)
      .sort()
      .slice(-1)[0];
    const minEnd = validFunds
      .map((f) => f.points[f.points.length - 1].nav_date)
      .sort()[0];

    const dateMaps = validFunds.map((f) => {
      const m = new Map<string, number>();
      for (const p of f.points) {
        if (p.nav_date >= maxStart && p.nav_date <= minEnd) {
          m.set(p.nav_date, p.nav);
        }
      }
      return m;
    });

    const baseDates = Array.from(dateMaps[0].keys()).sort();
    const commonDates = baseDates.filter((d) => dateMaps.every((m) => m.has(d)));

    if (commonDates.length >= 2) {
      const bases = dateMaps.map((m) => m.get(commonDates[0])!);
      const step = Math.max(1, Math.floor(commonDates.length / 120));
      normalizedSeries = commonDates
        .filter((_, idx) => idx % step === 0 || idx === commonDates.length - 1)
        .map((date) => {
          const row: Record<string, string | number> = { date };
          validFunds.forEach((f, idx) => {
            const nav = dateMaps[idx].get(date)!;
            row[String(f.scheme.scheme_code)] = Number(((nav / bases[idx]) * 100).toFixed(2));
          });
          return row;
        });
    }
  }

  const ranking = [...perFund]
    .sort((a, b) => (b.metrics.sharpeRatio ?? -99) - (a.metrics.sharpeRatio ?? -99))
    .map((f, idx) => ({
      rank: idx + 1,
      scheme_code: f.scheme.scheme_code,
      scheme_name: f.scheme.scheme_name,
      broad_category: f.scheme.broad_category,
      ...f.metrics,
    }));

  res.json({
    assumptions: {
      riskFreeRate,
      dateRange: {
        requestedStart: startDate ?? 'Earliest available',
        requestedEnd: endDate ?? 'Latest available',
        normalizedBaseStart: normalizedSeries[0]?.date ?? null,
        normalizedBaseEnd: normalizedSeries[normalizedSeries.length - 1]?.date ?? null,
      },
      note: 'Normalized growth chart indexes all compared funds to 100 on their earliest overlapping observation date.',
    },
    funds: ranking,
    normalizedSeries,
  });
});

// ==========================================
// RECOMMENDER, PORTFOLIO & MONTE CARLO
// ==========================================

app.post('/api/recommendations', (req: Request, res: Response) => {
  const { investmentAmount, durationYears, riskTolerance, objective, preferredCategory } = req.body ?? {};
  const amount = Number(investmentAmount);
  const years = Number(durationYears);

  if (!Number.isFinite(amount) || amount < 500) {
    return res.status(400).json({ error: 'Investment amount must be at least ₹500.' });
  }
  if (!Number.isFinite(years) || years < 1 || years > 40) {
    return res.status(400).json({ error: 'Investment duration must be between 1 and 40 years.' });
  }
  if (!['Conservative', 'Moderate', 'Aggressive'].includes(riskTolerance)) {
    return res.status(400).json({ error: 'Invalid riskTolerance value.' });
  }
  if (
    ![
      'Capital preservation',
      'Long-term wealth creation',
      'Balanced growth',
      'Income-oriented investing',
    ].includes(objective)
  ) {
    return res.status(400).json({ error: 'Invalid investment objective.' });
  }

  const result = generateRecommendations({
    investmentAmount: amount,
    durationYears: years,
    riskTolerance,
    objective,
    preferredCategory: typeof preferredCategory === 'string' ? preferredCategory : 'All',
  });

  res.json(result);
});

app.post('/api/portfolio/analyze', (req: Request, res: Response, next: NextFunction) => {
  try {
    const holdingsInput = req.body?.holdings;
    const totalAmount = Number(req.body?.investmentAmount ?? 100000);
    if (!Array.isArray(holdingsInput) || holdingsInput.length < 2 || holdingsInput.length > 6) {
      return res.status(400).json({ error: 'Provide between 2 and 6 holdings to analyze a portfolio.' });
    }
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({ error: 'investmentAmount must be positive.' });
    }

    const db = getDb();
    const holdings = holdingsInput.map((item: any) => {
      const code = parsePositiveInt(item.scheme_code, 'scheme_code');
      const weight = Number(item.weight);
      if (!Number.isFinite(weight) || weight < 0) {
        throw Object.assign(new Error('Holding weights must be non-negative numbers.'), { statusCode: 400 });
      }
      const row = db.prepare('SELECT scheme_name FROM schemes WHERE scheme_code = ?').get(code) as
        | { scheme_name: string }
        | undefined;
      if (!row) {
        throw Object.assign(new Error(`Scheme ${code} not found in database.`), { statusCode: 404 });
      }
      return {
        schemeCode: code,
        schemeName: row.scheme_name,
        weight,
        points: getSchemeNavPoints(code),
      };
    });

    const result = analyzeAndOptimizePortfolio(holdings, totalAmount, getRiskFreeRate());
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/simulations/monte-carlo', (req: Request, res: Response, next: NextFunction) => {
  try {
    const schemeCode = parsePositiveInt(req.body?.scheme_code, 'scheme_code');
    const initialAmount = Number(req.body?.initialAmount ?? 100000);
    const monthlySip = Number(req.body?.monthlySip ?? 0);
    const horizonYears = Number(req.body?.horizonYears ?? 5);
    const numSimulations = Number(req.body?.numSimulations ?? 500);

    if (!Number.isFinite(initialAmount) || initialAmount < 0) {
      return res.status(400).json({ error: 'initialAmount must be >= 0.' });
    }
    if (!Number.isFinite(monthlySip) || monthlySip < 0) {
      return res.status(400).json({ error: 'monthlySip must be >= 0.' });
    }
    if (initialAmount === 0 && monthlySip === 0) {
      return res.status(400).json({ error: 'Provide a positive initial investment or monthly SIP.' });
    }

    const db = getDb();
    const scheme = db.prepare('SELECT scheme_code, scheme_name FROM schemes WHERE scheme_code = ?').get(schemeCode) as
      | { scheme_code: number; scheme_name: string }
      | undefined;
    if (!scheme) {
      return res.status(404).json({ error: `Scheme ${schemeCode} not found.` });
    }

    const points = getSchemeNavPoints(schemeCode);
    const sim = runMonteCarloSimulation({
      points,
      initialAmount,
      monthlySip,
      horizonYears,
      numSimulations,
    });
    res.json({ scheme, ...sim });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// REPORTS & EXPORTS (PDF + EXCEL CSV)
// ==========================================

app.get('/api/reports/history', (_req: Request, res: Response) => {
  const db = getDb();
  const items = db.prepare('SELECT * FROM generated_reports ORDER BY id DESC LIMIT 25').all();
  res.json({ items });
});

app.get('/api/reports/fund/:scheme_code', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
    const pdf = await buildIndividualFundPdf(schemeCode, 'fund');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="FundScope_Fund_${schemeCode}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

app.get('/api/reports/performance/:scheme_code', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
    const pdf = await buildIndividualFundPdf(schemeCode, 'performance');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="FundScope_Performance_${schemeCode}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

app.post('/api/reports/compare', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const codes = req.body?.schemeCodes;
    if (!Array.isArray(codes) || codes.length < 2 || codes.length > 5) {
      return res.status(400).json({ error: 'Provide 2 to 5 schemeCodes for comparison PDF.' });
    }
    const cleanCodes = codes.map((c: unknown) => parsePositiveInt(c, 'schemeCode'));
    const pdf = await buildComparisonPdf(cleanCodes);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="FundScope_Comparison_Report.pdf"');
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

app.post('/api/reports/portfolio', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const holdingsInput = req.body?.holdings;
    const totalAmount = Number(req.body?.investmentAmount ?? 100000);
    if (!Array.isArray(holdingsInput) || holdingsInput.length < 2) {
      return res.status(400).json({ error: 'Provide at least 2 holdings for portfolio PDF.' });
    }
    const db = getDb();
    const holdings = holdingsInput.map((item: any) => {
      const code = parsePositiveInt(item.scheme_code, 'scheme_code');
      const row = db.prepare('SELECT scheme_name FROM schemes WHERE scheme_code = ?').get(code) as
        | { scheme_name: string }
        | undefined;
      if (!row) throw Object.assign(new Error(`Scheme ${code} not found.`), { statusCode: 404 });
      return {
        schemeCode: code,
        schemeName: row.scheme_name,
        weight: Number(item.weight) || 0,
        points: getSchemeNavPoints(code),
      };
    });
    const analysis = analyzeAndOptimizePortfolio(holdings, totalAmount, getRiskFreeRate());
    const pdf = await buildPortfolioPdf(analysis);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="FundScope_Portfolio_Analysis.pdf"');
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

app.get('/api/exports/schemes.csv', (_req: Request, res: Response) => {
  const csv = buildSchemesCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="FundScope_Schemes_Dataset.csv"');
  res.send(csv);
});

app.get('/api/exports/nav/:scheme_code.csv', (req: Request, res: Response) => {
  const schemeCode = parsePositiveInt(req.params.scheme_code, 'scheme_code');
  const csv = buildSchemeNavCsv(schemeCode);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="FundScope_NAV_${schemeCode}.csv"`);
  res.send(csv);
});

app.post('/api/exports/comparison.csv', (req: Request, res: Response) => {
  const codes = req.body?.schemeCodes;
  if (!Array.isArray(codes) || codes.length < 2) {
    return res.status(400).json({ error: 'Provide at least 2 schemeCodes.' });
  }
  const cleanCodes = codes.map((c: unknown) => parsePositiveInt(c, 'schemeCode'));
  const csv = buildComparisonCsv(cleanCodes);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="FundScope_Comparison.csv"');
  res.send(csv);
});

// ==========================================
// DATA MANAGEMENT & ETL
// ==========================================

app.get('/api/data/status', async (_req: Request, res: Response) => {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM schemes) AS totalSchemes,
        (SELECT COUNT(*) FROM nav_history) AS totalNavRecords,
        (SELECT MAX(nav_date) FROM nav_history) AS latestNavDate,
        (SELECT MIN(nav_date) FROM nav_history) AS earliestNavDate,
        (SELECT COUNT(*) FROM analysis_results) AS analyzedSchemes,
        (SELECT COUNT(*) FROM watchlist) AS watchlistCount`
    )
    .get() as Record<string, any>;

  const lastLog = db.prepare('SELECT * FROM etl_logs ORDER BY id DESC LIMIT 1').get();
  const mfapi = await checkMfapiHealth();

  res.json({
    databaseStatus: 'Connected',
    databaseEngine: 'SQLite (WAL Mode)',
    ...counts,
    etlRunning: isEtlRunning(),
    lastEtl: lastLog ?? null,
    schedule: {
      cron: getSetting('etl_schedule_cron', '0 20 * * 1-5'),
      label: getSetting('etl_schedule_label', 'Weekdays at 8:00 PM IST'),
      note: 'In production, configure OS cron or systemd timer to invoke scripts/live_nav_fetch.py on weekdays at 20:00 IST. Server does not assume continuous uptime when closed.',
    },
    apiConnectivity: mfapi,
  });
});

app.post('/api/etl/run', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const latestOnly = Boolean(req.body?.latestOnly);
    const schemeCodes = Array.isArray(req.body?.schemeCodes)
      ? req.body.schemeCodes.map((c: unknown) => parsePositiveInt(c, 'schemeCode'))
      : undefined;

    const result = await runEtlPipeline({ latestOnly, schemeCodes });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get('/api/etl/logs', (req: Request, res: Response) => {
  const db = getDb();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const logs = db.prepare('SELECT * FROM etl_logs ORDER BY id DESC LIMIT ?').all(limit);
  res.json({ items: logs });
});

// Global API error handler
app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
  console.error('[FundScope API Error]', err?.message ?? err);
  res.status(status).json({
    error: err?.message || 'Internal server error',
  });
});

async function startServer() {
  getDb();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[FundScope] Server running at http://0.0.0.0:${PORT}`);
    // Seed live MFAPI data if SQLite is empty without blocking initial socket binding
    void ensureInitialDatabaseSeeded();
  });
}

if (process.env.FUNDSCOPE_NO_LISTEN !== 'true') {
  startServer();
}
