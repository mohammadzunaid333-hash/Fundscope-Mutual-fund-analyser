export interface NavPoint {
  nav_date: string; // YYYY-MM-DD ascending
  nav: number;
}

export interface ComputedMetrics {
  latestNav: number | null;
  latestNavDate: string | null;
  firstNavDate: string | null;
  observationsCount: number;
  absoluteReturn: number | null;
  return1y: number | null;
  cagr3y: number | null;
  cagr5y: number | null;
  cagr: number | null;
  volatility: number | null;
  downsideDeviation: number | null;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  maxDrawdown: number | null;
  beta: number | null;
  alpha: number | null;
  benchmarkObservations: number;
  riskLevel: string;
}

export interface DrawdownPoint {
  nav_date: string;
  nav: number;
  peak: number;
  drawdown: number; // negative ratio, e.g. -0.15 = -15%
}

export interface RollingReturnPoint {
  nav_date: string;
  rolling_return: number;
}

export interface RollingReturnResult {
  windowYears: number;
  series: RollingReturnPoint[];
  summary: {
    count: number;
    min: number | null;
    max: number | null;
    median: number | null;
    mean: number | null;
    positivePct: number | null;
  };
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const DAYS_PER_YEAR = 365.25;
const TRADING_DAYS_PER_YEAR = 252;

export function daysBetween(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  return (e - s) / MS_PER_DAY;
}

function findPointNearDate(points: NavPoint[], targetIso: string, maxOffsetDays = 10): NavPoint | null {
  const targetMs = Date.parse(`${targetIso}T00:00:00Z`);
  let lo = 0;
  let hi = points.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const midMs = Date.parse(`${points[mid].nav_date}T00:00:00Z`);
    if (midMs === targetMs) return points[mid];
    if (midMs < targetMs) lo = mid + 1;
    else hi = mid - 1;
  }

  let best: NavPoint | null = null;
  let bestDiff = Infinity;
  for (const idx of [lo - 1, lo, lo + 1]) {
    if (idx >= 0 && idx < points.length) {
      const diffDays = Math.abs(Date.parse(`${points[idx].nav_date}T00:00:00Z`) - targetMs) / MS_PER_DAY;
      if (diffDays <= maxOffsetDays && diffDays < bestDiff) {
        best = points[idx];
        bestDiff = diffDays;
      }
    }
  }
  return best;
}

function subtractDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) - days * MS_PER_DAY;
  return new Date(ms).toISOString().slice(0, 10);
}

export function computeCagr(startNav: number, endNav: number, years: number): number | null {
  if (!(startNav > 0) || !(endNav > 0) || !(years > 0)) return null;
  const val = Math.pow(endNav / startNav, 1 / years) - 1;
  return Number.isFinite(val) ? val : null;
}

export function computeWindowReturn(points: NavPoint[], lookbackDays: number, annualize: boolean): number | null {
  if (points.length < 2) return null;
  const latest = points[points.length - 1];
  const targetDate = subtractDaysIso(latest.nav_date, lookbackDays);
  const startPoint = findPointNearDate(points, targetDate, 12);
  if (!startPoint || startPoint.nav <= 0) return null;
  const actualDays = daysBetween(startPoint.nav_date, latest.nav_date);
  if (actualDays < lookbackDays * 0.85) return null;

  if (!annualize) {
    // 1-year return is absolute if ~1Y, or annualized over exact actualDays/365.25
    const years = actualDays / DAYS_PER_YEAR;
    return computeCagr(startPoint.nav, latest.nav, years);
  }
  const years = actualDays / DAYS_PER_YEAR;
  return computeCagr(startPoint.nav, latest.nav, years);
}

export function computeDailyReturns(points: NavPoint[]): { date: string; ret: number }[] {
  const returns: { date: string; ret: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1].nav;
    const curr = points[i].nav;
    if (prev > 0 && curr > 0) {
      returns.push({
        date: points[i].nav_date,
        ret: curr / prev - 1,
      });
    }
  }
  return returns;
}

export function computeDrawdownSeries(points: NavPoint[]): { maxDrawdown: number | null; series: DrawdownPoint[] } {
  if (points.length === 0) return { maxDrawdown: null, series: [] };
  let peak = points[0].nav;
  let maxDd = 0;
  const series: DrawdownPoint[] = [];

  for (const pt of points) {
    if (pt.nav > peak) peak = pt.nav;
    const dd = peak > 0 ? (pt.nav - peak) / peak : 0;
    if (dd < maxDd) maxDd = dd;
    series.push({
      nav_date: pt.nav_date,
      nav: pt.nav,
      peak,
      drawdown: dd,
    });
  }
  return {
    maxDrawdown: points.length >= 2 ? maxDd : null,
    series,
  };
}

export function classifyRiskLevel(volatility: number | null, broadCategory?: string): string {
  if (volatility === null) {
    if (broadCategory === 'Debt') return 'Low to Moderate';
    if (broadCategory === 'Hybrid') return 'Moderate';
    return 'Insufficient Data';
  }
  if (volatility < 0.04) return 'Low';
  if (volatility < 0.09) return 'Low to Moderate';
  if (volatility < 0.14) return 'Moderate';
  if (volatility < 0.20) return 'High';
  return 'Very High';
}

export function computeSchemeMetrics(
  points: NavPoint[],
  benchmarkPoints: NavPoint[] = [],
  riskFreeRate = 0.065,
  broadCategory?: string
): ComputedMetrics {
  if (points.length === 0) {
    return {
      latestNav: null,
      latestNavDate: null,
      firstNavDate: null,
      observationsCount: 0,
      absoluteReturn: null,
      return1y: null,
      cagr3y: null,
      cagr5y: null,
      cagr: null,
      volatility: null,
      downsideDeviation: null,
      sharpeRatio: null,
      sortinoRatio: null,
      maxDrawdown: null,
      beta: null,
      alpha: null,
      benchmarkObservations: 0,
      riskLevel: classifyRiskLevel(null, broadCategory),
    };
  }

  const first = points[0];
  const latest = points[points.length - 1];
  const totalDays = daysBetween(first.nav_date, latest.nav_date);
  const totalYears = totalDays / DAYS_PER_YEAR;

  const absoluteReturn = first.nav > 0 ? latest.nav / first.nav - 1 : null;
  const cagr = totalYears >= 0.25 ? computeCagr(first.nav, latest.nav, totalYears) : null;
  const return1y = computeWindowReturn(points, 365, true);
  const cagr3y = computeWindowReturn(points, 1095, true);
  const cagr5y = computeWindowReturn(points, 1826, true);

  const dailyReturns = computeDailyReturns(points);
  let volatility: number | null = null;
  let downsideDeviation: number | null = null;

  if (dailyReturns.length >= 30) {
    const n = dailyReturns.length;
    const mean = dailyReturns.reduce((acc, d) => acc + d.ret, 0) / n;
    const variance = dailyReturns.reduce((acc, d) => acc + (d.ret - mean) ** 2, 0) / (n - 1);
    volatility = Math.sqrt(Math.max(0, variance)) * Math.sqrt(TRADING_DAYS_PER_YEAR);

    const dailyRf = Math.pow(1 + riskFreeRate, 1 / TRADING_DAYS_PER_YEAR) - 1;
    const downsideSq =
      dailyReturns.reduce((acc, d) => {
        const diff = d.ret - dailyRf;
        return acc + (diff < 0 ? diff * diff : 0);
      }, 0) / n;
    downsideDeviation = Math.sqrt(Math.max(0, downsideSq)) * Math.sqrt(TRADING_DAYS_PER_YEAR);
  }

  // Annualized return for Sharpe/Sortino uses full-period CAGR if >= 1y, else annualized from available span >= 0.25y
  const annualizedRet = cagr;
  const sharpeRatio =
    annualizedRet !== null && volatility !== null && volatility > 1e-9
      ? (annualizedRet - riskFreeRate) / volatility
      : null;

  const sortinoRatio =
    annualizedRet !== null && downsideDeviation !== null && downsideDeviation > 1e-9
      ? (annualizedRet - riskFreeRate) / downsideDeviation
      : null;

  const { maxDrawdown } = computeDrawdownSeries(points);

  // Benchmark Beta & Alpha
  let beta: number | null = null;
  let alpha: number | null = null;
  let benchmarkObservations = 0;

  if (benchmarkPoints.length >= 60 && dailyReturns.length >= 60) {
    const benchReturns = computeDailyReturns(benchmarkPoints);
    const benchMap = new Map<string, number>();
    for (const b of benchReturns) {
      benchMap.set(b.date, b.ret);
    }

    const pairedFund: number[] = [];
    const pairedBench: number[] = [];
    for (const f of dailyReturns) {
      const bRet = benchMap.get(f.date);
      if (bRet !== undefined) {
        pairedFund.push(f.ret);
        pairedBench.push(bRet);
      }
    }

    benchmarkObservations = pairedFund.length;
    if (pairedFund.length >= 60) {
      const m = pairedFund.length;
      const meanF = pairedFund.reduce((a, b) => a + b, 0) / m;
      const meanB = pairedBench.reduce((a, b) => a + b, 0) / m;

      let cov = 0;
      let varB = 0;
      for (let i = 0; i < m; i++) {
        const df = pairedFund[i] - meanF;
        const db = pairedBench[i] - meanB;
        cov += df * db;
        varB += db * db;
      }

      if (varB > 1e-12) {
        beta = cov / varB;
        // Annualized paired returns for CAPM alpha over overlapping period
        const fundAnn = Math.pow(
          pairedFund.reduce((prod, r) => prod * (1 + r), 1),
          TRADING_DAYS_PER_YEAR / m
        ) - 1;
        const benchAnn = Math.pow(
          pairedBench.reduce((prod, r) => prod * (1 + r), 1),
          TRADING_DAYS_PER_YEAR / m
        ) - 1;

        if (Number.isFinite(fundAnn) && Number.isFinite(benchAnn)) {
          alpha = fundAnn - (riskFreeRate + beta * (benchAnn - riskFreeRate));
        }
      }
    }
  }

  return {
    latestNav: latest.nav,
    latestNavDate: latest.nav_date,
    firstNavDate: first.nav_date,
    observationsCount: points.length,
    absoluteReturn,
    return1y,
    cagr3y,
    cagr5y,
    cagr,
    volatility,
    downsideDeviation,
    sharpeRatio,
    sortinoRatio,
    maxDrawdown,
    beta,
    alpha,
    benchmarkObservations,
    riskLevel: classifyRiskLevel(volatility, broadCategory),
  };
}

export function computeRollingReturns(points: NavPoint[], windowYears: 1 | 3 | 5): RollingReturnResult {
  const lookbackDays = Math.round(windowYears * DAYS_PER_YEAR);
  const series: RollingReturnPoint[] = [];

  if (points.length < 30) {
    return {
      windowYears,
      series: [],
      summary: { count: 0, min: null, max: null, median: null, mean: null, positivePct: null },
    };
  }

  // Sample weekly (~every 5 observations) if very dense so chart stays crisp while accurate
  const step = points.length > 900 ? 5 : 1;
  for (let i = 0; i < points.length; i += step) {
    const endPt = points[i];
    const targetIso = subtractDaysIso(endPt.nav_date, lookbackDays);
    const startPt = findPointNearDate(points, targetIso, 10);
    if (!startPt || startPt.nav <= 0) continue;
    const actualDays = daysBetween(startPt.nav_date, endPt.nav_date);
    if (actualDays < lookbackDays * 0.9) continue;
    const cagrVal = computeCagr(startPt.nav, endPt.nav, actualDays / DAYS_PER_YEAR);
    if (cagrVal !== null) {
      series.push({ nav_date: endPt.nav_date, rolling_return: cagrVal });
    }
  }

  if (series.length === 0) {
    return {
      windowYears,
      series: [],
      summary: { count: 0, min: null, max: null, median: null, mean: null, positivePct: null },
    };
  }

  const sorted = series.map((s) => s.rolling_return).sort((a, b) => a - b);
  const count = sorted.length;
  const mean = sorted.reduce((a, b) => a + b, 0) / count;
  const median = count % 2 === 1 ? sorted[(count - 1) / 2] : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
  const positivePct = sorted.filter((v) => v > 0).length / count;

  return {
    windowYears,
    series,
    summary: {
      count,
      min: sorted[0],
      max: sorted[count - 1],
      median,
      mean,
      positivePct,
    },
  };
}

export function computeMonthlyAndYearlyReturns(points: NavPoint[]) {
  if (points.length < 2) {
    return { monthly: [], yearly: [] };
  }

  const byMonth = new Map<string, { first: NavPoint; last: NavPoint }>();
  const byYear = new Map<string, { first: NavPoint; last: NavPoint }>();

  for (const pt of points) {
    const ym = pt.nav_date.slice(0, 7);
    const yr = pt.nav_date.slice(0, 4);
    const mEntry = byMonth.get(ym);
    if (!mEntry) byMonth.set(ym, { first: pt, last: pt });
    else mEntry.last = pt;

    const yEntry = byYear.get(yr);
    if (!yEntry) byYear.set(yr, { first: pt, last: pt });
    else yEntry.last = pt;
  }

  const monthKeys = Array.from(byMonth.keys()).sort();
  const monthly: { period: string; return_pct: number }[] = [];
  for (let i = 0; i < monthKeys.length; i++) {
    const key = monthKeys[i];
    const curr = byMonth.get(key)!;
    const prevLast = i > 0 ? byMonth.get(monthKeys[i - 1])!.last.nav : curr.first.nav;
    if (prevLast > 0) {
      monthly.push({
        period: key,
        return_pct: Number((((curr.last.nav / prevLast) - 1) * 100).toFixed(2)),
      });
    }
  }

  const yearKeys = Array.from(byYear.keys()).sort();
  const yearly: { year: string; return_pct: number }[] = [];
  for (let i = 0; i < yearKeys.length; i++) {
    const key = yearKeys[i];
    const curr = byYear.get(key)!;
    const prevLast = i > 0 ? byYear.get(yearKeys[i - 1])!.last.nav : curr.first.nav;
    if (prevLast > 0) {
      yearly.push({
        year: key,
        return_pct: Number((((curr.last.nav / prevLast) - 1) * 100).toFixed(2)),
      });
    }
  }

  return { monthly: monthly.slice(-24), yearly };
}

export function computeReturnDistribution(points: NavPoint[], numBins = 24) {
  const daily = computeDailyReturns(points).map((d) => d.ret * 100);
  if (daily.length < 30) {
    return { bins: [], meanPct: null, stdPct: null, minPct: null, maxPct: null };
  }

  const n = daily.length;
  const meanPct = daily.reduce((a, b) => a + b, 0) / n;
  const stdPct = Math.sqrt(daily.reduce((a, b) => a + (b - meanPct) ** 2, 0) / (n - 1));
  const sorted = [...daily].sort((a, b) => a - b);
  // Clip extreme 0.5% tails for clean histogram readability while reporting actual min/max
  const lowBound = sorted[Math.floor(n * 0.005)];
  const highBound = sorted[Math.ceil(n * 0.995) - 1];
  const span = Math.max(0.5, highBound - lowBound);
  const step = span / numBins;

  const counts = new Array<number>(numBins).fill(0);
  for (const val of daily) {
    let idx = Math.floor((val - lowBound) / step);
    if (idx < 0) idx = 0;
    if (idx >= numBins) idx = numBins - 1;
    counts[idx]++;
  }

  const bins = counts.map((count, i) => {
    const rangeStart = lowBound + i * step;
    const rangeEnd = rangeStart + step;
    return {
      label: `${rangeStart.toFixed(2)}%`,
      midpoint: Number(((rangeStart + rangeEnd) / 2).toFixed(3)),
      count,
    };
  });

  return {
    bins,
    meanPct: Number(meanPct.toFixed(4)),
    stdPct: Number(stdPct.toFixed(4)),
    minPct: Number(sorted[0].toFixed(3)),
    maxPct: Number(sorted[n - 1].toFixed(3)),
  };
}

function gaussianRandom(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export interface MonteCarloInput {
  points: NavPoint[];
  initialAmount: number;
  monthlySip: number;
  horizonYears: number;
  numSimulations: number;
}

export function runMonteCarloSimulation(input: MonteCarloInput) {
  const { points, initialAmount, monthlySip, horizonYears, numSimulations } = input;
  const daily = computeDailyReturns(points);
  if (daily.length < 30) {
    throw new Error('At least 30 historical daily NAV observations are required for Monte Carlo simulation.');
  }

  // Monthly log-return parameters derived from historical daily log returns
  const logReturns = daily.map((d) => Math.log(1 + d.ret));
  const n = logReturns.length;
  const meanDailyLog = logReturns.reduce((a, b) => a + b, 0) / n;
  const varDailyLog = logReturns.reduce((a, b) => a + (b - meanDailyLog) ** 2, 0) / (n - 1);
  const stdDailyLog = Math.sqrt(Math.max(0, varDailyLog));

  // Scale from trading days to monthly steps (~21 trading days per month)
  const tradingDaysPerMonth = TRADING_DAYS_PER_YEAR / 12;
  const muMonth = meanDailyLog * tradingDaysPerMonth;
  const sigmaMonth = stdDailyLog * Math.sqrt(tradingDaysPerMonth);

  const totalMonths = Math.max(12, Math.min(240, Math.round(horizonYears * 12)));
  const sims = Math.max(100, Math.min(2000, Math.round(numSimulations)));

  // Matrix: paths[simIdx][month]
  const paths: number[][] = Array.from({ length: sims }, () => new Array<number>(totalMonths + 1));
  for (let s = 0; s < sims; s++) {
    paths[s][0] = initialAmount;
    for (let m = 1; m <= totalMonths; m++) {
      const z = gaussianRandom();
      const growth = Math.exp(muMonth + sigmaMonth * z);
      paths[s][m] = paths[s][m - 1] * growth + monthlySip;
    }
  }

  const percentile = (sorted: number[], p: number) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
    return Math.round(sorted[idx]);
  };

  const timeline: {
    month: number;
    yearLabel: string;
    invested: number;
    p5: number;
    p25: number;
    p50: number;
    p75: number;
    p95: number;
  }[] = [];

  for (let m = 0; m <= totalMonths; m++) {
    const vals = paths.map((p) => p[m]).sort((a, b) => a - b);
    const invested = Math.round(initialAmount + monthlySip * m);
    timeline.push({
      month: m,
      yearLabel: `Y${(m / 12).toFixed(1)}`,
      invested,
      p5: percentile(vals, 0.05),
      p25: percentile(vals, 0.25),
      p50: percentile(vals, 0.5),
      p75: percentile(vals, 0.75),
      p95: percentile(vals, 0.95),
    });
  }

  const terminal = timeline[timeline.length - 1];
  const samplePaths = paths.slice(0, 15).map((path, idx) => ({
    id: `path_${idx + 1}`,
    values: path.map((v) => Math.round(v)),
  }));

  const annualizedDrift = (meanDailyLog + 0.5 * varDailyLog) * TRADING_DAYS_PER_YEAR;
  const annualizedVol = stdDailyLog * Math.sqrt(TRADING_DAYS_PER_YEAR);

  return {
    assumptions: {
      observationsUsed: n,
      historicalAnnualizedDrift: Number((annualizedDrift * 100).toFixed(2)),
      historicalAnnualizedVolatility: Number((annualizedVol * 100).toFixed(2)),
      simulations: sims,
      horizonYears,
      initialAmount,
      monthlySip,
      model: 'Geometric Brownian Motion (historical daily log-return calibration)',
      disclaimer:
        'Hypothetical probabilistic projection based on historical NAV volatility and drift. Not a guaranteed forecast or investment advice.',
    },
    summary: {
      totalInvested: terminal.invested,
      p5Terminal: terminal.p5,
      medianTerminal: terminal.p50,
      p95Terminal: terminal.p95,
      probabilityOfProfitPct: Number(
        (
          (paths.filter((p) => p[totalMonths] > terminal.invested).length / sims) *
          100
        ).toFixed(1)
      ),
    },
    timeline,
    samplePaths,
  };
}

export interface PortfolioSchemeSeries {
  schemeCode: number;
  schemeName: string;
  weight: number;
  points: NavPoint[];
}

export function analyzeAndOptimizePortfolio(
  holdings: PortfolioSchemeSeries[],
  totalInvestmentAmount: number,
  riskFreeRate: number
) {
  if (holdings.length < 2) {
    throw new Error('Select at least 2 mutual funds to run portfolio covariance and optimization analysis.');
  }

  // Convert each holding to date -> daily return map
  const returnMaps = holdings.map((h) => {
    const map = new Map<string, number>();
    for (const d of computeDailyReturns(h.points)) {
      map.set(d.date, d.ret);
    }
    return map;
  });

  // Find intersecting dates across all holdings
  const firstDates = Array.from(returnMaps[0].keys()).sort();
  const commonDates = firstDates.filter((d) => returnMaps.every((m) => m.has(d)));

  if (commonDates.length < 40) {
    throw new Error(
      `Insufficient overlapping trading days (${commonDates.length} found, need at least 40) across the selected funds.`
    );
  }

  const k = holdings.length;
  const n = commonDates.length;
  const matrix: number[][] = holdings.map((_, idx) => commonDates.map((d) => returnMaps[idx].get(d)!));

  // Annualized arithmetic mean returns & covariance matrix
  const dailyMeans = matrix.map((arr) => arr.reduce((a, b) => a + b, 0) / n);
  const annReturns = dailyMeans.map((m) => m * TRADING_DAYS_PER_YEAR);

  const covMatrix: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const corrMatrix: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  for (let i = 0; i < k; i++) {
    for (let j = i; j < k; j++) {
      let sum = 0;
      for (let t = 0; t < n; t++) {
        sum += (matrix[i][t] - dailyMeans[i]) * (matrix[j][t] - dailyMeans[j]);
      }
      const annCov = (sum / (n - 1)) * TRADING_DAYS_PER_YEAR;
      covMatrix[i][j] = annCov;
      covMatrix[j][i] = annCov;
    }
  }

  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const denom = Math.sqrt(covMatrix[i][i] * covMatrix[j][j]);
      corrMatrix[i][j] = denom > 1e-12 ? Number((covMatrix[i][j] / denom).toFixed(3)) : i === j ? 1 : 0;
    }
  }

  const evalPortfolio = (w: number[]) => {
    let expRet = 0;
    for (let i = 0; i < k; i++) expRet += w[i] * annReturns[i];
    let variance = 0;
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        variance += w[i] * w[j] * covMatrix[i][j];
      }
    }
    const vol = Math.sqrt(Math.max(0, variance));
    const sharpe = vol > 1e-9 ? (expRet - riskFreeRate) / vol : 0;
    return { expRet, vol, sharpe };
  };

  // Normalize user weights
  const weightSum = holdings.reduce((acc, h) => acc + Math.max(0, h.weight), 0);
  const normWeights =
    weightSum > 0 ? holdings.map((h) => Math.max(0, h.weight) / weightSum) : holdings.map(() => 1 / k);

  const currentStats = evalPortfolio(normWeights);

  // Historical cumulative portfolio index & drawdown using normalized weights
  let indexVal = 100;
  let peak = 100;
  let maxDd = 0;
  const portfolioSeries: { date: string; index: number; drawdown: number }[] = [];
  for (let t = 0; t < n; t++) {
    let portRet = 0;
    for (let i = 0; i < k; i++) {
      portRet += normWeights[i] * matrix[i][t];
    }
    indexVal = indexVal * (1 + portRet);
    if (indexVal > peak) peak = indexVal;
    const dd = (indexVal - peak) / peak;
    if (dd < maxDd) maxDd = dd;
    if (t % Math.max(1, Math.floor(n / 120)) === 0 || t === n - 1) {
      portfolioSeries.push({
        date: commonDates[t],
        index: Number(indexVal.toFixed(2)),
        drawdown: Number((dd * 100).toFixed(2)),
      });
    }
  }

  // Deterministic pseudo-random Monte Carlo Markowitz sampling (seedable LCG for consistent UX)
  let seed = 424242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const cloud: { volatility: number; expectedReturn: number; sharpe: number; weights: number[] }[] = [];
  let maxSharpePort = { volatility: currentStats.vol, expectedReturn: currentStats.expRet, sharpe: currentStats.sharpe, weights: normWeights };
  let minVolPort = { volatility: currentStats.vol, expectedReturn: currentStats.expRet, sharpe: currentStats.sharpe, weights: normWeights };

  for (let s = 0; s < 400; s++) {
    const raw = holdings.map(() => -Math.log(Math.max(1e-6, rand())));
    const sum = raw.reduce((a, b) => a + b, 0);
    const w = raw.map((x) => x / sum);
    const stats = evalPortfolio(w);
    const pt = {
      volatility: Number((stats.vol * 100).toFixed(2)),
      expectedReturn: Number((stats.expRet * 100).toFixed(2)),
      sharpe: Number(stats.sharpe.toFixed(3)),
      weights: w.map((x) => Number((x * 100).toFixed(1))),
    };
    cloud.push({
      volatility: stats.vol,
      expectedReturn: stats.expRet,
      sharpe: stats.sharpe,
      weights: w,
    });
    if (stats.sharpe > maxSharpePort.sharpe) {
      maxSharpePort = { volatility: stats.vol, expectedReturn: stats.expRet, sharpe: stats.sharpe, weights: w };
    }
    if (stats.vol < minVolPort.volatility) {
      minVolPort = { volatility: stats.vol, expectedReturn: stats.expRet, sharpe: stats.sharpe, weights: w };
    }
  }

  // Extract efficient frontier upper envelope
  const sortedByVol = [...cloud].sort((a, b) => a.volatility - b.volatility);
  const efficientFrontier: { volatility: number; expectedReturn: number; sharpe: number }[] = [];
  let bestRetSoFar = -Infinity;
  for (const pt of sortedByVol) {
    if (pt.expectedReturn > bestRetSoFar) {
      bestRetSoFar = pt.expectedReturn;
      efficientFrontier.push({
        volatility: Number((pt.volatility * 100).toFixed(2)),
        expectedReturn: Number((pt.expectedReturn * 100).toFixed(2)),
        sharpe: Number(pt.sharpe.toFixed(3)),
      });
    }
  }

  return {
    overlappingDays: n,
    dateRange: { start: commonDates[0], end: commonDates[n - 1] },
    totalInvestmentAmount,
    riskFreeRate,
    currentPortfolio: {
      expectedReturnPct: Number((currentStats.expRet * 100).toFixed(2)),
      volatilityPct: Number((currentStats.vol * 100).toFixed(2)),
      sharpeRatio: Number(currentStats.sharpe.toFixed(3)),
      maxDrawdownPct: Number((maxDd * 100).toFixed(2)),
      projected1YValue: Math.round(totalInvestmentAmount * (1 + currentStats.expRet)),
      allocations: holdings.map((h, i) => ({
        schemeCode: h.schemeCode,
        schemeName: h.schemeName,
        weightPct: Number((normWeights[i] * 100).toFixed(1)),
        amountInr: Math.round(totalInvestmentAmount * normWeights[i]),
        individualAnnReturnPct: Number((annReturns[i] * 100).toFixed(2)),
        individualVolPct: Number((Math.sqrt(covMatrix[i][i]) * 100).toFixed(2)),
      })),
    },
    maxSharpeCandidate: {
      expectedReturnPct: Number((maxSharpePort.expectedReturn * 100).toFixed(2)),
      volatilityPct: Number((maxSharpePort.volatility * 100).toFixed(2)),
      sharpeRatio: Number(maxSharpePort.sharpe.toFixed(3)),
      weights: holdings.map((h, i) => ({
        schemeCode: h.schemeCode,
        schemeName: h.schemeName,
        weightPct: Number((maxSharpePort.weights[i] * 100).toFixed(1)),
      })),
    },
    minVarianceCandidate: {
      expectedReturnPct: Number((minVolPort.expectedReturn * 100).toFixed(2)),
      volatilityPct: Number((minVolPort.volatility * 100).toFixed(2)),
      sharpeRatio: Number(minVolPort.sharpe.toFixed(3)),
      weights: holdings.map((h, i) => ({
        schemeCode: h.schemeCode,
        schemeName: h.schemeName,
        weightPct: Number((minVolPort.weights[i] * 100).toFixed(1)),
      })),
    },
    correlationMatrix: {
      labels: holdings.map((h) => h.schemeName),
      codes: holdings.map((h) => h.schemeCode),
      values: corrMatrix,
    },
    portfolioSeries,
    simulationCloud: cloud.slice(0, 220).map((c) => ({
      volatility: Number((c.volatility * 100).toFixed(2)),
      expectedReturn: Number((c.expectedReturn * 100).toFixed(2)),
      sharpe: Number(c.sharpe.toFixed(2)),
    })),
    efficientFrontier,
    disclaimer:
      'Mean-variance optimization uses historical covariance and returns over overlapping dates. Past covariance does not guarantee future optimal weights; this is educational analytics, not financial advice.',
  };
}
