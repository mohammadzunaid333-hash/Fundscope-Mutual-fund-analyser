-- FundScope Parameterized Analytical SQL Queries
-- All queries use ? positional placeholders to prevent SQL injection.

-- 1. Fetch filtered schemes with computed metrics and watchlist state
SELECT
    s.scheme_code,
    s.scheme_name,
    s.fund_house,
    s.scheme_category,
    s.scheme_type,
    s.broad_category,
    s.is_benchmark,
    ar.latest_nav,
    ar.latest_nav_date,
    ar.absolute_return,
    ar.return_1y,
    ar.cagr_3y,
    ar.cagr_5y,
    ar.cagr,
    ar.volatility,
    ar.sharpe_ratio,
    ar.sortino_ratio,
    ar.max_drawdown,
    ar.beta,
    ar.alpha,
    ar.observations_count,
    ar.first_nav_date,
    ar.risk_level,
    CASE WHEN w.scheme_code IS NOT NULL THEN 1 ELSE 0 END AS in_watchlist
FROM schemes s
LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
LEFT JOIN watchlist w ON w.scheme_code = s.scheme_code
WHERE (? IS NULL OR s.broad_category = ?)
  AND (? IS NULL OR s.fund_house = ?)
  AND (? IS NULL OR ar.risk_level = ?)
ORDER BY ar.return_1y DESC;

-- 2. Historical NAV series for a scheme within an optional date window
SELECT nav_date, nav
FROM nav_history
WHERE scheme_code = ?
  AND (? IS NULL OR nav_date >= ?)
  AND (? IS NULL OR nav_date <= ?)
ORDER BY nav_date ASC;

-- 3. Category-level market overview aggregation
SELECT
    s.broad_category,
    COUNT(s.scheme_code) AS scheme_count,
    AVG(ar.return_1y) AS avg_return_1y,
    AVG(ar.cagr_3y) AS avg_cagr_3y,
    AVG(ar.cagr_5y) AS avg_cagr_5y,
    AVG(ar.volatility) AS avg_volatility,
    AVG(ar.sharpe_ratio) AS avg_sharpe,
    MAX(ar.return_1y) AS best_return_1y
FROM schemes s
INNER JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
GROUP BY s.broad_category
ORDER BY scheme_count DESC;

-- 4. Latest NAV date and global database summary
SELECT
    (SELECT COUNT(*) FROM schemes) AS total_schemes,
    (SELECT COUNT(DISTINCT broad_category) FROM schemes) AS total_categories,
    (SELECT COUNT(*) FROM nav_history) AS total_nav_records,
    (SELECT MAX(nav_date) FROM nav_history) AS latest_nav_date,
    (SELECT COUNT(*) FROM analysis_results WHERE observations_count >= 30) AS analyzed_schemes;

-- 5. Insert or ignore deduplicated NAV observation
INSERT OR IGNORE INTO nav_history (scheme_code, nav, nav_date)
VALUES (?, ?, ?);

-- 6. Recent ETL execution logs
SELECT
    id,
    execution_date,
    execution_status,
    records_processed,
    records_inserted,
    records_updated,
    error_message,
    duration_ms
FROM etl_logs
ORDER BY id DESC
LIMIT ?;
