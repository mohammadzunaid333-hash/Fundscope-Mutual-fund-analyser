import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from etl_pipeline import clean_nav_records, classify_broad_category, normalize_date


class TestEtlPipeline(unittest.TestCase):
    def test_date_normalization_and_cleaning(self):
        self.assertEqual(normalize_date("27-11-2026"), "2026-11-27")
        self.assertIsNone(normalize_date("invalid-date"))
        self.assertIsNone(normalize_date("31-02-2026"))

    def test_duplicate_prevention_and_invalid_nav_filtering(self):
        raw = [
            {"date": "27-11-2026", "nav": "105.50"},
            {"date": "27-11-2026", "nav": "105.50"},  # duplicate
            {"date": "26-11-2026", "nav": "-10.00"},  # invalid negative
            {"date": "25-11-2026", "nav": "N/A"},     # non-numeric
            {"date": "24-11-2026", "nav": "104.10"},
        ]
        cleaned = clean_nav_records(raw)
        self.assertEqual(len(cleaned), 2)
        self.assertEqual(cleaned[0], ("2026-11-24", 104.10))
        self.assertEqual(cleaned[1], ("2026-11-27", 105.50))

    def test_sqlite_unique_constraint(self):
        schema_sql = (Path(__file__).resolve().parent.parent / "sql" / "schema.sql").read_text(encoding="utf-8")
        with tempfile.TemporaryDirectory() as tmp:
            db_file = Path(tmp) / "test.db"
            conn = sqlite3.connect(db_file)
            conn.executescript(schema_sql)
            conn.execute(
                "INSERT INTO schemes (scheme_code, scheme_name, broad_category) VALUES (?, ?, ?)",
                (120716, "UTI Nifty 50 Index Fund", "Index"),
            )
            conn.execute(
                "INSERT OR IGNORE INTO nav_history (scheme_code, nav, nav_date) VALUES (?, ?, ?)",
                (120716, 150.25, "2026-11-27"),
            )
            conn.execute(
                "INSERT OR IGNORE INTO nav_history (scheme_code, nav, nav_date) VALUES (?, ?, ?)",
                (120716, 150.25, "2026-11-27"),
            )
            count = conn.execute("SELECT COUNT(*) FROM nav_history").fetchone()[0]
            conn.close()
            self.assertEqual(count, 1)

    def test_category_classification(self):
        self.assertEqual(classify_broad_category("Other Scheme - Index Funds", "UTI Nifty 50"), "Index")
        self.assertEqual(classify_broad_category("Debt Scheme - Corporate Bond Fund", "ABSL Bond"), "Debt")
        self.assertEqual(classify_broad_category("Hybrid Schemes - Aggressive Hybrid Fund", "HDFC Hybrid"), "Hybrid")
        self.assertEqual(classify_broad_category("Equity Scheme - Flexi Cap Fund", "Parag Parikh"), "Equity")


if __name__ == "__main__":
    unittest.main()
