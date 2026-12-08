-- FundScope Normalized SQLite Schema (bluestock_mf.db)
-- Enforces referential integrity, unique NAV observations, and query indexes.

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS schemes (
    scheme_code INTEGER PRIMARY KEY,
    scheme_name TEXT NOT NULL,
    fund_house TEXT,
    scheme_category TEXT,
    scheme_type TEXT,
    broad_category TEXT NOT NULL DEFAULT 'Other',
    is_benchmark INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS nav_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scheme_code INTEGER NOT NULL,
    nav REAL NOT NULL CHECK (nav > 0),
    nav_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (scheme_code) REFERENCES schemes(scheme_code) ON DELETE CASCADE,
    UNIQUE (scheme_code, nav_date)
);

CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scheme_code INTEGER NOT NULL UNIQUE,
    added_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (scheme_code) REFERENCES schemes(scheme_code) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS etl_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    execution_date TEXT NOT NULL DEFAULT (datetime('now')),
    execution_status TEXT NOT NULL CHECK (execution_status IN ('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED')),
    records_processed INTEGER NOT NULL DEFAULT 0,
    records_inserted INTEGER NOT NULL DEFAULT 0,
    records_updated INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    duration_ms INTEGER
);

CREATE TABLE IF NOT EXISTS analysis_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scheme_code INTEGER NOT NULL UNIQUE,
    analysis_date TEXT NOT NULL DEFAULT (datetime('now')),
    risk_free_rate REAL NOT NULL DEFAULT 0.065,
    latest_nav REAL,
    latest_nav_date TEXT,
    absolute_return REAL,
    return_1y REAL,
    cagr_3y REAL,
    cagr_5y REAL,
    cagr REAL,
    volatility REAL,
    sharpe_ratio REAL,
    sortino_ratio REAL,
    max_drawdown REAL,
    beta REAL,
    alpha REAL,
    observations_count INTEGER NOT NULL DEFAULT 0,
    first_nav_date TEXT,
    risk_level TEXT,
    FOREIGN KEY (scheme_code) REFERENCES schemes(scheme_code) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS generated_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_type TEXT NOT NULL,
    title TEXT NOT NULL,
    scheme_codes TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('PDF', 'CSV')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    firebase_uid TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    profile_image TEXT,
    auth_provider TEXT NOT NULL DEFAULT 'password',
    email_verified INTEGER NOT NULL DEFAULT 0,
    preferred_category TEXT NOT NULL DEFAULT 'All',
    risk_profile TEXT NOT NULL DEFAULT 'Moderate',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for fast time-series, ranking, and filtering queries
CREATE INDEX IF NOT EXISTS idx_nav_scheme_date ON nav_history (scheme_code, nav_date ASC);
CREATE INDEX IF NOT EXISTS idx_nav_date ON nav_history (nav_date DESC);
CREATE INDEX IF NOT EXISTS idx_schemes_broad_cat ON schemes (broad_category);
CREATE INDEX IF NOT EXISTS idx_schemes_fund_house ON schemes (fund_house);
CREATE INDEX IF NOT EXISTS idx_analysis_cagr ON analysis_results (cagr DESC);
CREATE INDEX IF NOT EXISTS idx_analysis_sharpe ON analysis_results (sharpe_ratio DESC);
CREATE INDEX IF NOT EXISTS idx_etl_exec_date ON etl_logs (execution_date DESC);
CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON users (firebase_uid);
