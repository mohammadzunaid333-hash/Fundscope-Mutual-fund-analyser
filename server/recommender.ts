import { getDb } from './database.ts';

export interface RecommendationRequest {
  investmentAmount: number;
  durationYears: number;
  riskTolerance: 'Conservative' | 'Moderate' | 'Aggressive';
  objective:
    | 'Capital preservation'
    | 'Long-term wealth creation'
    | 'Balanced growth'
    | 'Income-oriented investing';
  preferredCategory?: string; // 'All' | 'Equity' | 'Debt' | 'Hybrid' | 'Index'
}

interface CandidateRow {
  scheme_code: number;
  scheme_name: string;
  fund_house: string | null;
  scheme_category: string | null;
  broad_category: string;
  latest_nav: number | null;
  latest_nav_date: string | null;
  return_1y: number | null;
  cagr_3y: number | null;
  cagr_5y: number | null;
  cagr: number | null;
  volatility: number | null;
  sharpe_ratio: number | null;
  sortino_ratio: number | null;
  max_drawdown: number | null;
  beta: number | null;
  alpha: number | null;
  observations_count: number;
  first_nav_date: string | null;
  risk_level: string | null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function normalizeFeature(value: number | null, min: number, max: number, invert = false): number {
  if (value === null || !Number.isFinite(value)) return 0.35;
  if (max - min <= 1e-9) return 0.5;
  const scaled = clamp01((value - min) / (max - min));
  return invert ? 1 - scaled : scaled;
}

function getCategoryAlignmentScore(
  broadCategory: string,
  riskTolerance: RecommendationRequest['riskTolerance'],
  objective: RecommendationRequest['objective'],
  durationYears: number
): number {
  const matrix: Record<string, Record<string, number>> = {
    Conservative: { Debt: 1.0, Hybrid: 0.65, Index: 0.35, Equity: 0.15, Other: 0.3 },
    Moderate: { Hybrid: 0.95, Index: 0.9, Equity: 0.72, Debt: 0.65, Other: 0.45 },
    Aggressive: { Equity: 1.0, Index: 0.8, Hybrid: 0.55, Debt: 0.2, Other: 0.45 },
  };
  let base = matrix[riskTolerance]?.[broadCategory] ?? 0.5;

  if (objective === 'Capital preservation' || objective === 'Income-oriented investing') {
    if (broadCategory === 'Debt') base = Math.min(1, base + 0.15);
    else if (broadCategory === 'Equity') base = Math.max(0.1, base - 0.25);
  } else if (objective === 'Long-term wealth creation' && durationYears >= 5) {
    if (broadCategory === 'Equity' || broadCategory === 'Index') base = Math.min(1, base + 0.1);
  } else if (objective === 'Balanced growth') {
    if (broadCategory === 'Hybrid' || broadCategory === 'Index') base = Math.min(1, base + 0.1);
  }

  if (durationYears < 3 && broadCategory === 'Equity') {
    base = Math.max(0.15, base - 0.25);
  }

  return clamp01(base);
}

export function generateRecommendations(req: RecommendationRequest) {
  const db = getDb();
  const prefCat = req.preferredCategory && req.preferredCategory !== 'All' ? req.preferredCategory : null;

  const rows = db
    .prepare(
      `SELECT
         s.scheme_code, s.scheme_name, s.fund_house, s.scheme_category, s.broad_category,
         ar.latest_nav, ar.latest_nav_date, ar.return_1y, ar.cagr_3y, ar.cagr_5y,
         ar.cagr, ar.volatility, ar.sharpe_ratio, ar.sortino_ratio, ar.max_drawdown,
         ar.beta, ar.alpha, ar.observations_count, ar.first_nav_date, ar.risk_level
       FROM schemes s
       INNER JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       WHERE ar.observations_count >= 90
         AND (? IS NULL OR s.broad_category = ?)`
    )
    .all(prefCat, prefCat) as CandidateRow[];

  if (rows.length === 0) {
    return {
      query: req,
      methodology: 'Multi-factor quantitative suitability ranking across tracked mutual funds.',
      disclaimer:
        'Educational quantitative analytics only. Not personalized investment advice. Mutual fund investments are subject to market risks.',
      recommendations: [],
    };
  }

  // Compute feature bounds across candidate universe
  const validCagr = rows.map((r) => r.cagr_3y ?? r.cagr ?? 0);
  const validSharpe = rows.map((r) => r.sharpe_ratio ?? 0);
  const validSortino = rows.map((r) => r.sortino_ratio ?? 0);
  const validVol = rows.map((r) => r.volatility ?? 0.12);
  const validDd = rows.map((r) => Math.abs(r.max_drawdown ?? -0.15));
  const validObs = rows.map((r) => r.observations_count);

  const bounds = {
    cagrMin: Math.min(...validCagr),
    cagrMax: Math.max(...validCagr),
    sharpeMin: Math.min(...validSharpe),
    sharpeMax: Math.max(...validSharpe),
    sortinoMin: Math.min(...validSortino),
    sortinoMax: Math.max(...validSortino),
    volMin: Math.min(...validVol),
    volMax: Math.max(...validVol),
    ddMin: Math.min(...validDd),
    ddMax: Math.max(...validDd),
    obsMax: Math.max(...validObs, 1250),
  };

  // Profile-specific weights summing to 1.00
  const weights =
    req.riskTolerance === 'Conservative'
      ? { cagr: 0.15, sharpe: 0.22, sortino: 0.18, lowVol: 0.20, lowDd: 0.15, alignment: 0.10 }
      : req.riskTolerance === 'Moderate'
        ? { cagr: 0.22, sharpe: 0.25, sortino: 0.18, lowVol: 0.12, lowDd: 0.11, alignment: 0.12 }
        : { cagr: 0.30, sharpe: 0.25, sortino: 0.18, lowVol: 0.05, lowDd: 0.10, alignment: 0.12 };

  const scored = rows.map((r) => {
    const perfMetric = r.cagr_3y ?? r.cagr ?? r.return_1y;
    const cagrScore = normalizeFeature(perfMetric, bounds.cagrMin, bounds.cagrMax);
    const sharpeScore = normalizeFeature(r.sharpe_ratio, bounds.sharpeMin, bounds.sharpeMax);
    const sortinoScore = normalizeFeature(r.sortino_ratio, bounds.sortinoMin, bounds.sortinoMax);
    const lowVolScore = normalizeFeature(r.volatility, bounds.volMin, bounds.volMax, true);
    const lowDdScore = normalizeFeature(
      r.max_drawdown !== null ? Math.abs(r.max_drawdown) : null,
      bounds.ddMin,
      bounds.ddMax,
      true
    );
    const historyFactor = clamp01(r.observations_count / Math.min(bounds.obsMax, 1250));
    const categoryScore = getCategoryAlignmentScore(
      r.broad_category,
      req.riskTolerance,
      req.objective,
      req.durationYears
    );

    const rawComposite =
      weights.cagr * cagrScore +
      weights.sharpe * sharpeScore +
      weights.sortino * sortinoScore +
      weights.lowVol * lowVolScore +
      weights.lowDd * lowDdScore +
      weights.alignment * categoryScore;

    // Penalize thin history (< 1 year) slightly for reliability
    const historyAdjustment = 0.85 + 0.15 * historyFactor;
    const matchScore = Math.round(clamp01(rawComposite * historyAdjustment) * 1000) / 10;

    const reasons: string[] = [];
    if (categoryScore >= 0.8) {
      reasons.push(`${r.broad_category} mandate aligns with your ${req.riskTolerance.toLowerCase()} risk tolerance and ${req.objective.toLowerCase()} goal.`);
    }
    if (r.sharpe_ratio !== null && r.sharpe_ratio >= 0.8) {
      reasons.push(`Strong risk-adjusted efficiency with Sharpe Ratio of ${r.sharpe_ratio.toFixed(2)}.`);
    }
    if (perfMetric !== null) {
      reasons.push(
        `Historical ${r.cagr_3y !== null ? '3Y CAGR' : 'full-period CAGR'} of ${(perfMetric * 100).toFixed(2)}% across ${r.observations_count} NAV observations.`
      );
    }
    if (r.max_drawdown !== null && Math.abs(r.max_drawdown) <= 0.15) {
      reasons.push(`Contained historical peak-to-trough drawdown (${(r.max_drawdown * 100).toFixed(1)}%).`);
    }
    if (reasons.length === 0) {
      reasons.push(`Balanced composite profile across historical return, volatility, and track record.`);
    }

    const limitations: string[] = [];
    if (r.observations_count < 750) {
      limitations.push(`Shorter tracked NAV history (${r.observations_count} days); 3Y/5Y stability may not be fully tested across market cycles.`);
    }
    if (r.volatility !== null && r.volatility > 0.18) {
      limitations.push(`Elevated annualized volatility (${(r.volatility * 100).toFixed(1)}%) can cause sharp interim drawdowns.`);
    }
    if (r.max_drawdown !== null && Math.abs(r.max_drawdown) > 0.25) {
      limitations.push(`Experienced a historical maximum drawdown of ${(r.max_drawdown * 100).toFixed(1)}%.`);
    }
    limitations.push('Quantitative ranking relies solely on historical NAV series and excludes expense ratio, exit load, or fund manager changes.');

    const projectedIllustration =
      perfMetric !== null
        ? Math.round(req.investmentAmount * Math.pow(1 + Math.max(-0.5, Math.min(0.35, perfMetric)), req.durationYears))
        : null;

    return {
      scheme_code: r.scheme_code,
      scheme_name: r.scheme_name,
      fund_house: r.fund_house,
      scheme_category: r.scheme_category,
      broad_category: r.broad_category,
      latest_nav: r.latest_nav,
      latest_nav_date: r.latest_nav_date,
      match_score: matchScore,
      risk_classification: r.risk_level,
      metrics: {
        return_1y: r.return_1y,
        cagr_3y: r.cagr_3y,
        cagr_5y: r.cagr_5y,
        cagr: r.cagr,
        volatility: r.volatility,
        sharpe_ratio: r.sharpe_ratio,
        sortino_ratio: r.sortino_ratio,
        max_drawdown: r.max_drawdown,
        observations_count: r.observations_count,
      },
      factor_breakdown: {
        return_score: Math.round(cagrScore * 100),
        sharpe_score: Math.round(sharpeScore * 100),
        sortino_score: Math.round(sortinoScore * 100),
        stability_score: Math.round(((lowVolScore + lowDdScore) / 2) * 100),
        profile_alignment: Math.round(categoryScore * 100),
      },
      historical_projection_inr: projectedIllustration,
      reasons,
      limitations,
    };
  });

  scored.sort((a, b) => b.match_score - a.match_score);

  return {
    query: req,
    scoringWeights: weights,
    evaluatedFundsCount: rows.length,
    methodology:
      'Transparent multi-factor scoring combining normalized historical CAGR, Sharpe Ratio, Sortino Ratio, annualized volatility, maximum drawdown, track-record depth, and category-risk profile alignment.',
    disclaimer:
      'Recommendations represent educational quantitative analytics based on historical NAV data and user-selected parameters. They do not constitute personalized financial advice or guarantee future returns.',
    recommendations: scored.slice(0, 5),
  };
}
