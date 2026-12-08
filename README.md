# FundScope — Mutual Fund Analytics & Intelligence Platform

**Tagline:** *Discover. Analyze. Understand. Invest Smarter.*

FundScope is a full-stack quantitative mutual fund analytics and intelligence platform focused on Indian mutual funds (denominated in INR `₹`). It combines live NAV ingestion from **MFAPI.in**, a normalized **SQLite** warehouse (`data/db/bluestock_mf.db`), institutional risk/return analytics, Markowitz mean-variance portfolio optimization, Monte Carlo GBM simulation, an explainable multi-factor fund recommendation engine, and server-side **PDF** and **Excel-compatible CSV** report generation.

---

## Key Modules

1. **Executive Overview**: Database-driven KPIs, Equity/Debt/Hybrid/Index market breakdown, interactive NAV & return charts, sortable top funds table, and live recent activity.
2. **Fund Explorer**: Filter tracked schemes by category, AMC, risk tier, and return horizon, plus live search across the full **MFAPI.in** 35,000+ scheme directory with one-click SQLite ingestion and watchlisting.
3. **Performance Analytics**: Absolute Return, CAGR (`days / 365.25`), 1Y/3Y/5Y returns, Annualized Volatility (`daily std × √252`), Sharpe Ratio, Sortino Ratio, Benchmark Beta, CAPM Alpha, Maximum Drawdown, Rolling Returns (1Y/3Y/5Y), and Daily Return Distribution.
4. **Fund Comparison**: Select 2–5 schemes for Base-100 normalized growth charting, Risk-Return scatter plots, ranking matrices, and PDF/CSV exports.
5. **Risk Analysis**: Cross-universe Sharpe vs. Sortino comparison, risk-return frontier, and drawdown sensitivity table.
6. **Portfolio Analyzer**: Custom `₹` weight allocation builder, covariance & correlation matrices, Markowitz Efficient Frontier, and Max-Sharpe / Min-Variance candidates.
7. **Smart Recommendations**: Explainable multi-factor scoring engine matching user capital, horizon, risk tolerance, and investment objective with transparent limitations and disclaimers.
8. **Advanced Analytics**: Geometric Brownian Motion Monte Carlo wealth simulator (P5/Median/P95 bands), inception cohort analysis, category comparison, and volatility distribution.
9. **Reports & Exports**: Programmatic backend PDF fact sheets, comparison reports, portfolio reports (`pdfkit`), and UTF-8 BOM Excel CSV downloads.
10. **Data Management & Settings**: Live SQLite & MFAPI.in health diagnostics, manual ETL triggers, execution logs, and configurable risk-free rate & benchmark index.

---

## Quick Start (Web Application)

```bash
npm install
npm run dev
```

The Express + Vite full-stack server listens on `http://localhost:3000`. On first launch with an empty database, it automatically initializes `data/db/bluestock_mf.db` from `sql/schema.sql`, ingests 16 diverse Indian Direct Plan Growth mutual funds (including `120716` UTI Nifty 50 Index Fund as the equity benchmark) from `https://api.mfapi.in`, and computes all analytical metrics.

### Production Build & Start

```bash
npm run build
npm run start
```

---

## Python ETL & Automated Scheduler (Weekdays at 8:00 PM IST)

Standalone Python data engineering scripts operate on the exact same `data/db/bluestock_mf.db` database:

```bash
# Run full historical extract-transform-load
python3 scripts/etl_pipeline.py

# Run incremental latest NAV sync & metric recomputation
python3 scripts/live_nav_fetch.py

# Recompute all quantitative metrics
python3 scripts/compute_metrics.py

# Query top recommendations from CLI
python3 scripts/recommender.py
```

### Scheduling in Production (`cron` / `systemd`)

Because the web server does not assume continuous uptime when closed, configure an operating-system scheduler for weekday 8:00 PM IST NAV updates (after AMFI publishes end-of-day NAVs):

```cron
0 20 * * 1-5 TZ=Asia/Kolkata /usr/bin/python3 /path/to/app/scripts/live_nav_fetch.py >> /var/log/fundscope_etl.log 2>&1
```

---

## Connecting Power BI to `bluestock_mf.db`

Instead of a static binary `.pbix` snapshot, Power BI Desktop connects directly to the live SQLite warehouse:

1. Install the **SQLite ODBC Driver** (x64) on Windows.
2. Create a System DSN pointing to `data/db/bluestock_mf.db`.
3. In **Power BI Desktop**, select **Get Data -> ODBC**, choose the DSN, and load `schemes`, `nav_history`, `analysis_results`, and `etl_logs`.
4. Relate tables on `scheme_code` (`1:*` from `schemes` to `nav_history`, `1:1` to `analysis_results`).

---

## Firebase Authentication Configuration Guide

FundScope uses **Firebase Authentication** on the frontend (`firebase/auth`) paired with **Firebase Admin SDK** (`verifyIdToken`) token verification on Express API routes and user profile persistence in SQLite (`users` table in `data/db/bluestock_mf.db`).

### 1. Enable Sign-In Providers in Firebase Console
1. Open the [Firebase Console](https://console.firebase.google.com/) and select your project (`innate-timer-4wpgt` or your configured `FIREBASE_PROJECT_ID`).
2. Navigate to **Build → Authentication → Sign-in method**.
3. Ensure **Google** is enabled (configured automatically during provisioning; verify the Web SDK client ID and project support email are set).
4. Click **Add new provider → Email/Password**, toggle **Enable** on, and save.

### 2. Configure Authorized Domains
1. Go to **Authentication → Settings → Authorized domains**.
2. Confirm `localhost` and your Cloud Run / preview / production hostnames (e.g. `*.run.app` or your exact preview domain) are listed so Google OAuth popups and email action links work cleanly.

### 3. Email Verification & Password Reset Templates
- Under **Authentication → Templates**, customize the **Email address verification** and **Password reset** sender name/copy if desired. FundScope triggers `sendEmailVerification` upon account creation and `sendPasswordResetEmail` from `/forgot-password` and the **Security Settings** panel.

### 4. Environment & Security Notes
- Frontend configuration is loaded from `firebase-applet-config.json` with optional overrides via `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` (see `.env.example`).
- Backend token verification uses `FIREBASE_PROJECT_ID` (falling back to `firebase-applet-config.json`) via `firebase-admin`'s `verifyIdToken()`—no service-account private keys or plaintext passwords are stored in the repository or SQLite.

---

## Running Tests

```bash
# Run Python ETL & Quantitative Analytics unit tests
python3 -m unittest discover -s tests -p "test_*.py" -v

# Run TypeScript Analytics engine unit tests
npx tsx tests/test_engine.ts

# Run Firebase Auth middleware, SQLite profile, & API protection tests
npx tsx tests/test_auth.ts
```

---

## Disclaimer

All analytics, simulations, and recommendations produced by FundScope are strictly for educational and research purposes. Historical NAV performance does not guarantee future returns and does not constitute personalized financial advice.
