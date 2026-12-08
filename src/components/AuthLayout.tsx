import React from 'react';
import { Activity, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function GoogleLogoIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.225 1.18-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.045 21.18 7.22 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.03 14.04A7.18 7.18 0 0 1 4.65 12c0-.71.13-1.4.38-2.04V6.82H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.18l4-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.22 0 3.045 2.82 1.03 6.82l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
      />
    </svg>
  );
}

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { isConfigured, configError } = useAuth();

  return (
    <div className="min-h-screen bg-[#060A14] text-slate-100 relative overflow-hidden flex flex-col lg:flex-row">
      {/* Subtle geometric financial backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-32 w-[540px] h-[540px] rounded-full bg-blue-600/12 blur-[120px]" />
        <div className="absolute bottom-0 right-0 w-[480px] h-[480px] rounded-full bg-teal-500/10 blur-[120px]" />
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.07]"
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="authCurve" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#14B8A6" />
            </linearGradient>
          </defs>
          <path
            d="M0 700 Q 260 640, 460 560 T 920 410 T 1440 210"
            fill="none"
            stroke="url(#authCurve)"
            strokeWidth="2.5"
          />
          <path
            d="M0 780 Q 300 720, 560 630 T 1040 500 T 1440 340"
            fill="none"
            stroke="#3B82F6"
            strokeWidth="1.2"
            strokeDasharray="6 6"
          />
        </svg>
      </div>

      {/* Left Brand Showcase Column (Desktop) */}
      <div className="relative z-10 lg:w-[46%] p-6 sm:p-10 lg:p-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/70 bg-[#080D1A]/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center">
            <Activity className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white leading-none">
              FUNDSCOPE
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Discover. Analyze. Understand. Invest Smarter.
            </div>
          </div>
        </div>

        <div className="hidden lg:block my-auto py-12 max-w-md space-y-6">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white leading-snug text-balance">
            Institutional Mutual Fund Intelligence for Indian Markets
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Track live MFAPI.in NAV histories, evaluate Sharpe and Sortino efficiency, optimize multi-fund portfolios on the Markowitz frontier, and export analytical reports.
          </p>

          <div className="space-y-3 pt-4 border-t border-slate-800/80 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-200">Live AMFI & MFAPI.in Data Warehouse</div>
                <div className="text-slate-400 mt-0.5">Clean SQLite time-series storage with automated NAV validation</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-200">Quantitative Risk & Simulation Engine</div>
                <div className="text-slate-400 mt-0.5">Rolling returns, underwater drawdowns, CAPM alpha, and Monte Carlo GBM</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-1.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-200">Protected Research Workspace</div>
                <div className="text-slate-400 mt-0.5">Firebase Authentication with verified server-side session enforcement</div>
              </div>
            </div>
          </div>
        </div>

        <div className="hidden lg:block text-[11px] text-slate-500">
          Educational financial analytics platform · Indian Mutual Funds (INR ₹)
        </div>
      </div>

      {/* Right Glassmorphic Authentication Card Column */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-[440px]">
          {!isConfigured && configError && (
            <div className="mb-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Firebase Configuration Required</div>
                <div className="mt-1 text-amber-200/80">{configError}</div>
              </div>
            </div>
          )}

          <div className="bg-[#0F172A]/85 backdrop-blur-xl border border-slate-800/90 rounded-2xl p-6 sm:p-8 shadow-2xl">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
