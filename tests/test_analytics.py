import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from compute_metrics import compute_cagr, compute_metrics_from_series


class TestFinancialAnalytics(unittest.TestCase):
    def test_cagr_valid_and_edge_cases(self):
        # 100 -> 121 over 2 years = 10% CAGR
        cagr = compute_cagr(100.0, 121.0, 2.0)
        self.assertIsNotNone(cagr)
        self.assertAlmostEqual(cagr, 0.10, places=6)

        # Invalid zero/negative inputs must return None (never silently 0)
        self.assertIsNone(compute_cagr(0.0, 121.0, 2.0))
        self.assertIsNone(compute_cagr(100.0, -5.0, 2.0))
        self.assertIsNone(compute_cagr(100.0, 121.0, 0.0))

    def test_insufficient_observations_handled_honestly(self):
        # Empty dataset
        empty_m = compute_metrics_from_series([])
        self.assertEqual(empty_m["observations_count"], 0)
        self.assertIsNone(empty_m["cagr"])
        self.assertIsNone(empty_m["sharpe_ratio"])
        self.assertIsNone(empty_m["max_drawdown"])

        # Short 10-day dataset (< 30 days volatility threshold)
        short_pts = [(f"2026-01-{i+1:02d}", 100.0 + i) for i in range(10)]
        short_m = compute_metrics_from_series(short_pts)
        self.assertIsNone(short_m["volatility"])
        self.assertIsNone(short_m["sharpe_ratio"])
        self.assertIsNone(short_m["sortino_ratio"])
        self.assertEqual(short_m["max_drawdown"], 0.0)

    def test_drawdown_sharpe_sortino_and_zero_vol_guard(self):
        # Flat NAV series (zero volatility -> Sharpe must be None; Sortino with rf=0 must be None)
        flat_pts = [(f"2025-{(i//28)+1:02d}-{(i%28)+1:02d}", 100.0) for i in range(120)]
        flat_m = compute_metrics_from_series(flat_pts, risk_free_rate=0.065)
        self.assertEqual(flat_m["volatility"], 0.0)
        self.assertIsNone(flat_m["sharpe_ratio"])
        self.assertLess(flat_m["sortino_ratio"], 0.0)
        flat_zero_rf = compute_metrics_from_series(flat_pts, risk_free_rate=0.0)
        self.assertIsNone(flat_zero_rf["sortino_ratio"])

        # Realistic series with peak 120 dropping to 90 (-25% drawdown)
        pts = []
        for i in range(180):
            month = (i // 28) + 1
            day = (i % 28) + 1
            nav = 100.0 + i * 0.2
            if i == 100:
                nav = 120.0
            elif i == 101:
                nav = 90.0
            pts.append((f"2025-{month:02d}-{day:02d}", nav))
        m = compute_metrics_from_series(pts)
        self.assertLessEqual(m["max_drawdown"], -0.249)
        self.assertIsNotNone(m["volatility"])
        self.assertIsNotNone(m["sharpe_ratio"])


if __name__ == "__main__":
    unittest.main()
