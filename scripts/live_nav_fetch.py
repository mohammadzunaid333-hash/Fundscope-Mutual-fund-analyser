#!/usr/bin/env python3
"""
Scheduled Incremental Live NAV Fetcher (Default: Weekdays at 8:00 PM IST).
Example cron entry:
  0 20 * * 1-5 TZ=Asia/Kolkata /usr/bin/python3 /path/to/scripts/live_nav_fetch.py
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from etl_pipeline import run_etl
from compute_metrics import recompute_all_in_db


def main() -> None:
    etl_result = run_etl(latest_only=True)
    updated_metrics = recompute_all_in_db()
    print(json.dumps({"etl": etl_result, "metrics_recomputed": updated_metrics}, indent=2))


if __name__ == "__main__":
    main()
