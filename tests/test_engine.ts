import assert from 'node:assert/strict';
import {
  computeCagr,
  computeDrawdownSeries,
  computeRollingReturns,
  computeSchemeMetrics,
  NavPoint,
} from '../server/analytics.ts';
import { classifyBroadCategory, normalizeMfapiDate } from '../server/mfapi.ts';

function makeSeries(days: number, dailyGrowth = 0.0005, startNav = 100): NavPoint[] {
  const pts: NavPoint[] = [];
  let nav = startNav;
  const baseMs = Date.parse('2023-01-01T00:00:00Z');
  for (let i = 0; i < days; i++) {
    const iso = new Date(baseMs + i * 86400000).toISOString().slice(0, 10);
    if (i > 0) {
      const wave = i % 10 === 0 ? -0.004 : dailyGrowth;
      nav = nav * (1 + wave);
    }
    pts.push({ nav_date: iso, nav: Number(nav.toFixed(4)) });
  }
  return pts;
}

// 1. Date normalization & classification
assert.equal(normalizeMfapiDate('27-11-2026'), '2026-11-27');
assert.equal(normalizeMfapiDate('31-02-2026'), null);
assert.equal(classifyBroadCategory('Equity Scheme - Flexi Cap Fund', 'Test Fund'), 'Equity');
assert.equal(classifyBroadCategory('Other Scheme - Index Funds', 'Nifty 50 Index'), 'Index');

// 2. CAGR math
const cagr = computeCagr(100, 121, 2);
assert.ok(cagr !== null && Math.abs(cagr - 0.1) < 1e-6);
assert.equal(computeCagr(0, 121, 2), null);

// 3. Drawdown & Metrics
const pts = makeSeries(420);
const dd = computeDrawdownSeries(pts);
assert.ok(dd.maxDrawdown !== null && dd.maxDrawdown < 0);

const metrics = computeSchemeMetrics(pts, pts, 0.065, 'Equity');
assert.ok(metrics.cagr !== null);
assert.ok(metrics.volatility !== null && metrics.volatility > 0);
assert.ok(metrics.sharpeRatio !== null);
assert.ok(metrics.sortinoRatio !== null);
assert.ok(metrics.beta !== null && Math.abs(metrics.beta - 1) < 1e-4);

// 4. Rolling 1Y returns
const rolling = computeRollingReturns(pts, 1);
assert.ok(rolling.summary.count > 10);

console.log('All FundScope TypeScript quantitative unit tests passed!');
