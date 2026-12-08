#!/usr/bin/env python3
"""
FundScope Transparent Multi-Factor Recommender Engine (Python Module).
Reads computed financial metrics from SQLite bluestock_mf.db and scores schemes
against user risk tolerance, horizon, and objective.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Dict, List, Optional

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_PATH = ROOT_DIR / "data" / "db" / "bluestock_mf.db"


def recommend_funds(
    risk_tolerance: str = "Moderate",
    preferred_category: Optional[str] = None,
    limit: int = 5,
) -> List[Dict]:
    if not DB_PATH.exists():
        return []
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """
        SELECT s.scheme_code, s.scheme_name, s.broad_category,
               ar.cagr, ar.volatility, ar.sharpe_ratio, ar.sortino_ratio, ar.max_drawdown, ar.risk_level
        FROM schemes s
        INNER JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
        WHERE ar.observations_count >= 90
          AND (? IS NULL OR s.broad_category = ?)
        """,
        (preferred_category, preferred_category),
    ).fetchall()
    conn.close()

    scored: List[Dict] = []
    for r in rows:
        sharpe = r["sharpe_ratio"] or 0.0
        cagr = r["cagr"] or 0.0
        vol = r["volatility"] or 0.15
        if risk_tolerance == "Conservative":
            score = (0.3 * cagr * 100) + (35 * sharpe) - (40 * vol)
        elif risk_tolerance == "Aggressive":
            score = (1.5 * cagr * 100) + (25 * sharpe) - (5 * vol)
        else:
            score = (0.9 * cagr * 100) + (30 * sharpe) - (15 * vol)
        scored.append({
            "scheme_code": r["scheme_code"],
            "scheme_name": r["scheme_name"],
            "broad_category": r["broad_category"],
            "risk_level": r["risk_level"],
            "cagr": r["cagr"],
            "sharpe_ratio": r["sharpe_ratio"],
            "score": round(score, 2),
        })

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:limit]


if __name__ == "__main__":
    print(json.dumps(recommend_funds(), indent=2))
