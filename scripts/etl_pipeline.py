#!/usr/bin/env python3
"""
FundScope Full ETL Pipeline (Extract, Transform, Load)
Fetches historical Indian Mutual Fund NAV series from MFAPI.in,
cleans/validates observations, prevents duplicates, and persists into SQLite (bluestock_mf.db).
"""

from __future__ import annotations

import json
import os
import sqlite3
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_PATH = ROOT_DIR / "data" / "db" / "bluestock_mf.db"
SCHEMA_PATH = ROOT_DIR / "sql" / "schema.sql"
RAW_DIR = ROOT_DIR / "data" / "raw"
MFAPI_BASE = "https://api.mfapi.in"

DEFAULT_SCHEMES: List[Tuple[int, int]] = [
    (120716, 1),  # UTI Nifty 50 Index Fund - Direct Growth (Benchmark)
    (120684, 0),
    (122639, 0),
    (118989, 0),
    (120503, 0),
    (125497, 0),
    (118834, 0),
    (120586, 0),
    (120828, 0),
    (120594, 0),
    (119775, 0),
    (135781, 0),
    (119550, 0),
    (119533, 0),
    (118968, 0),
    (119062, 0),
]


def classify_broad_category(scheme_category: Optional[str], scheme_name: Optional[str]) -> str:
    cat = (scheme_category or "").lower()
    name = (scheme_name or "").lower()
    if "index" in cat or "etf" in cat or "nifty" in name or "sensex" in name:
        if "debt" not in cat and "gilt" not in cat:
            return "Index"
    if any(k in cat for k in ("hybrid", "balanced", "arbitrage", "multi asset", "equity savings")):
        return "Hybrid"
    if any(k in cat for k in ("debt", "income", "liquid", "gilt", "bond", "money market", "overnight")):
        return "Debt"
    if any(k in cat for k in ("equity", "elss", "flexi cap", "large cap", "mid cap", "small cap", "sectoral", "thematic")):
        return "Equity"
    return "Other"


def normalize_date(dd_mm_yyyy: str) -> Optional[str]:
    try:
        dt = datetime.strptime((dd_mm_yyyy or "").strip(), "%d-%m-%Y")
        return dt.strftime("%Y-%m-%d")
    except ValueError:
        return None


def fetch_json_with_retry(url: str, retries: int = 2, timeout: int = 15) -> Dict:
    last_err: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={"Accept": "application/json", "User-Agent": "FundScope-Python-ETL/1.0"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def clean_nav_records(raw_records: List[Dict]) -> List[Tuple[str, float]]:
    seen = set()
    cleaned: List[Tuple[str, float]] = []
    for row in raw_records:
        iso_date = normalize_date(str(row.get("date", "")))
        if not iso_date or iso_date in seen:
            continue
        try:
            nav_val = float(row.get("nav", 0))
        except (TypeError, ValueError):
            continue
        if nav_val <= 0:
            continue
        seen.add(iso_date)
        cleaned.append((iso_date, nav_val))
    cleaned.sort(key=lambda x: x[0])
    return cleaned


def init_db(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA foreign_keys = ON;")
    if SCHEMA_PATH.exists():
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))


def run_etl(latest_only: bool = False, scheme_codes: Optional[List[int]] = None) -> Dict:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    init_db(conn)

    start_ts = time.time()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO etl_logs (execution_date, execution_status, records_processed, records_inserted, records_updated) VALUES (datetime('now'), 'RUNNING', 0, 0, 0)"
    )
    log_id = cur.lastrowid
    conn.commit()

    processed = 0
    inserted = 0
    failures: List[str] = []

    if scheme_codes:
        targets = [(c, 1 if c == 120716 else 0) for c in scheme_codes]
    else:
        existing = cur.execute("SELECT scheme_code, is_benchmark FROM schemes").fetchall()
        targets = existing if existing else DEFAULT_SCHEMES

    for code, is_bench in targets:
        endpoint = f"{MFAPI_BASE}/mf/{code}/latest" if latest_only else f"{MFAPI_BASE}/mf/{code}"
        try:
            payload = fetch_json_with_retry(endpoint)
            meta = payload.get("meta") or {}
            data = payload.get("data") or []
            processed += len(data)
            cleaned = clean_nav_records(data)

            scheme_name = (meta.get("scheme_name") or f"Scheme {code}").strip()
            fund_house = (meta.get("fund_house") or "").strip() or None
            scheme_category = (meta.get("scheme_category") or "").strip() or None
            scheme_type = (meta.get("scheme_type") or "").strip() or None
            broad_cat = classify_broad_category(scheme_category, scheme_name)

            with conn:
                conn.execute(
                    """
                    INSERT INTO schemes (scheme_code, scheme_name, fund_house, scheme_category, scheme_type, broad_category, is_benchmark)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(scheme_code) DO UPDATE SET
                        scheme_name = excluded.scheme_name,
                        fund_house = COALESCE(excluded.fund_house, schemes.fund_house),
                        scheme_category = COALESCE(excluded.scheme_category, schemes.scheme_category),
                        scheme_type = COALESCE(excluded.scheme_type, schemes.scheme_type),
                        broad_category = excluded.broad_category
                    """,
                    (code, scheme_name, fund_house, scheme_category, scheme_type, broad_cat, is_bench),
                )
                for nav_date, nav in cleaned:
                    res = conn.execute(
                        "INSERT OR IGNORE INTO nav_history (scheme_code, nav, nav_date) VALUES (?, ?, ?)",
                        (code, nav, nav_date),
                    )
                    if res.rowcount > 0:
                        inserted += 1
        except Exception as exc:
            failures.append(f"{code}: {exc}")

    duration_ms = int((time.time() - start_ts) * 1000)
    status = "SUCCESS" if not failures else ("PARTIAL" if len(failures) < len(targets) else "FAILED")
    err_msg = " | ".join(failures) if failures else None

    with conn:
        conn.execute(
            """
            UPDATE etl_logs
            SET execution_status = ?, records_processed = ?, records_inserted = ?,
                records_updated = ?, error_message = ?, duration_ms = ?
            WHERE id = ?
            """,
            (status, processed, inserted, len(targets) - len(failures), err_msg, duration_ms, log_id),
        )
    conn.close()

    return {
        "log_id": log_id,
        "status": status,
        "records_processed": processed,
        "records_inserted": inserted,
        "duration_ms": duration_ms,
        "failures": failures,
    }


if __name__ == "__main__":
    summary = run_etl(latest_only=False)
    print(json.dumps(summary, indent=2))
