export type NavTab =
  | 'overview'
  | 'explorer'
  | 'performance'
  | 'comparison'
  | 'risk'
  | 'portfolio'
  | 'recommendations'
  | 'advanced'
  | 'reports'
  | 'data'
  | 'settings'
  | 'profile';

export interface UserProfile {
  id: number;
  firebase_uid: string;
  full_name: string;
  email: string;
  profile_image: string | null;
  auth_provider: string;
  email_verified: number;
  preferred_category: string;
  risk_profile: string;
  created_at: string;
  updated_at: string;
}

export interface SchemeRecord {
  scheme_code: number;
  scheme_name: string;
  fund_house: string | null;
  scheme_category: string | null;
  scheme_type: string | null;
  broad_category: string;
  is_benchmark: number;
  created_at?: string;
  latest_nav: number | null;
  latest_nav_date: string | null;
  absolute_return: number | null;
  return_1y: number | null;
  cagr_3y: number | null;
  cagr_5y: number | null;
  cagr: number | null;
  volatility: number | null;
  sharpe_ratio: number | null;
  sortino_ratio: number | null;
  max_drawdown: number | null;
  beta: number | null;
  alpha: number | null;
  observations_count: number;
  first_nav_date: string | null;
  risk_level: string | null;
  in_watchlist?: number;
}

export interface CategoryOverview {
  category: string;
  count: number;
  avg_return_1y: number | null;
  avg_cagr_3y: number | null;
  avg_cagr_5y: number | null;
  avg_volatility: number | null;
  avg_sharpe: number | null;
  best_return_1y: number | null;
  min_return_1y: number | null;
}

export interface EtlLogRecord {
  id: number;
  execution_date: string;
  execution_status: 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
  records_processed: number;
  records_inserted: number;
  records_updated: number;
  error_message: string | null;
  duration_ms: number | null;
}

export interface GeneratedReportRecord {
  id: number;
  report_type: string;
  title: string;
  scheme_codes: string;
  format: 'PDF' | 'CSV';
  created_at: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}
