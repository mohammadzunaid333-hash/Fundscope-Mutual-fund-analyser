#!/usr/bin/env python3
"""
Quantitative Financial Metrics Calculator for FundScope.
Computes CAGR, Daily Returns, Annualized Volatility, Sharpe Ratio,
Sortino Ratio, Maximum Drawdown, Beta, and Alpha from SQLite nav_history.
"""

from __future__ import annotations

import math
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_PATH = ROOT_DIR / "data" / "db" / "bluestock_mf.db"
DAYS_PER_YEAR = 365.25
TRADING_DAYS_PER_YEAR = 252


def _parse_date(iso: str) -> datetime:
    return datetime.strptime(iso, "%Y-%m-%d")


def compute_cagr(start_nav: float, end_nav: float, years: float) -> Optional[float]:
    if start_nav <= 0 or end_nav <= 0 or years <= 0:
        return None
    val = (end_nav / start_nav) ** (1.0 / years) - 1.0
    return val if math.isfinite(val) else None


def compute_metrics_from_series(
    points: List[Tuple[str, float]],
    benchmark_points: Optional[List[Tuple[str, float]]] = None,
    risk_free_rate: float = 0.065,
) -> Dict[str, Optional[float]]:
    if not points:
        return {
            "latest_nav": None,
            "cagr": None,
            "volatility": None,
            "sharpe_ratio": None,
            "sortino_ratio": None,
            "max_drawdown": None,
            "beta": None,
            "alpha": None,
            "observations_count": 0,
        }

    first_date, first_nav = points[0]
    last_date, last_nav = points[-1]
    days = (_parse_date(last_date) - _parse_date(first_date)).days
    years = days / DAYS_PER_YEAR
    cagr = compute_cagr(first_nav, last_nav, years) if years >= 0.25 else None

    daily_returns: List[Tuple[str, float]] = []
    for i in range(1, len(points)):
        prev_nav = points[i - 1][1]
        curr_date, curr_nav = points[i]
        if prev_nav > 0 and curr_nav > 0:
            daily_returns.append((curr_date, (curr_nav / prev_nav) - 1.0))

    volatility: Optional[float] = None
    downside_dev: Optional[float] = None
    if len(daily_returns) >= 30:
        rets = [r for _, r in daily_returns]
        n = len(rets)
        mean_r = sum(rets) / n
        var_r = sum((r - mean_r) ** 2 for r in rets) / (n - 1)
        volatility = math.sqrt(max(0.0, var_r)) * math.sqrt(TRADING_DAYS_PER_YEAR)

        daily_rf = (1.0 + risk_free_rate) ** (1.0 / TRADING_DAYS_PER_YEAR) - 1.0
        downside_sq = sum(min(0.0, r - daily_rf) ** 2 for r in rets) / n
        downside_dev = math.sqrt(max(0.0, downside_sq)) * math.sqrt(TRADING_DAYS_PER_YEAR)

    sharpe = (cagr - risk_free_rate) / volatility if (cagr is not None and volatility and volatility > 1e-9) else None
    sortino = (cagr - risk_free_rate) / downside_dev if (cagr is not None and downside_dev and downside_dev > 1e-9) else None

    # Maximum drawdown
    peak = points[0][1]
    max_dd = 0.0
    for _, nav in points:
        if nav > peak:
            peak = nav
        if peak > 0:
            dd = (nav - peak) / peak
            if dd < max_dd:
                max_dd = dd

    # Benchmark Beta & Alpha
    beta: Optional[float] = None
    alpha: Optional[float] = None
    if benchmark_points and len(benchmark_points) >= 60 and len(daily_returns) >= 60:
        bench_map: Dict[str, float] = {}
        for i in range(1, len(benchmark_points)):
            p_nav = benchmark_points[i - 1][1]
            c_date, c_nav = benchmark_points[i]
            if p_nav > 0 and c_nav > 0:
                bench_map[c_date] = (c_nav / p_nav) - 1.0

        paired_f: List[float] = []
        paired_b: List[float] = []
        for d, r_f in daily_returns:
            if d in bench_map:
                paired_f.append(r_f)
                paired_b.append(bench_map[d])

        if len(paired_f) >= 60:
            m = len(paired_f)
            mf = sum(paired_f) / m
            mb = sum(paired_b) / m
            cov = sum((paired_f[i] - mf) * (paired_b[i] - mb) for i in range(m))
            var_b = sum((paired_b[i] - mb) ** 2 for i in range(m))
            if var_b > 1e-12:
                beta = cov / var_b
                prod_f = 1.0
                prod_b = 1.0
                for i in range(m):
                    prod_f *= 1.0 + paired_f[i]
                    prod_b *= 1.0 + paired_b[i]
                ann_f = prod_f ** (TRADING_DAYS_PER_YEAR / m) - 1.0
                ann_b = prod_b ** (TRADING_DAYS_PER_YEAR / m) - 1.0
                alpha = ann_f - (risk_free_rate + beta * (ann_b - risk_free_rate))

    return {
        "latest_nav": last_nav,
        "cagr": cagr,
        "volatility": volatility,
        "sharpe_ratio": sharpe,
        "sortino_ratio": sortino,
        "max_drawdown": max_dd if len(points) >= 2 else None,
        "beta": beta,
        "alpha": alpha,
        "observations_count": len(points),
    }


def recompute_all_in_db(risk_free_rate: float = 0.065, benchmark_code: int = 120716) -> int:
    if not DB_PATH.exists():
        return 0
    conn = sqlite3.connect(DB_PATH)
    schemes = conn.execute("SELECT scheme_code FROM schemes").fetchall()
    bench_pts = conn.execute(
        "SELECT nav_date, nav FROM nav_history WHERE scheme_code = ? ORDER BY nav_date ASC",
        (benchmark_code,),
    ).fetchall()

    updated = 0
    with conn:
        for (code,) in schemes:
            pts = conn.execute(
                "SELECT nav_date, nav FROM nav_history WHERE scheme_code = ? ORDER BY nav_date ASC",
                (code,),
            ).fetchall()
            m = compute_metrics_from_series(pts, [] if code == benchmark_code else bench_pts, risk_free_rate)
            conn.execute(
                """
                UPDATE analysis_results
                SET analysis_date = datetime('now'),
                    cagr = ?, volatility = ?, sharpe_ratio = ?,
                    sortino_ratio = ?, max_drawdown = ?, beta = ?, alpha = ?
                WHERE scheme_code = ?
                """,
                (m["cagr"], m["volatility"], m["sharpe_ratio"], m["sortino_ratio"], m["max_drawdown"], m["beta"], m["alpha"], code),
            )
            updated += 1
    conn.close()
    return updated


if __name__ == "__main__":
    count = recompute_all_in_db()
    print(f"Recomputed metrics for {count} schemes in {DB_PATH}")
