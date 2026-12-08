import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  FileText,
  GitCompare,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { NavTab, SchemeRecord } from '../types/fundscope';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatInr, formatPct, shortSchemeName } from '../utils/formatters';

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Fund Explorer', icon: Compass },
  { id: 'performance', label: 'Performance Analytics', icon: TrendingUp },
  { id: 'comparison', label: 'Fund Comparison', icon: GitCompare },
  { id: 'risk', label: 'Risk Analysis', icon: ShieldAlert },
  { id: 'portfolio', label: 'Portfolio Analyzer', icon: PieChart },
  { id: 'recommendations', label: 'Smart Recommendations', icon: Sparkles },
  { id: 'advanced', label: 'Advanced Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports & Exports', icon: FileText },
  { id: 'data', label: 'Data Management', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  activeTab,
  onSelectTab,
  onSelectScheme,
  children,
}: {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onSelectScheme: (schemeCode: number, targetTab?: NavTab) => void;
  children: React.ReactNode;
}) {
  const { profile, firebaseUser, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SchemeRecord[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [recentActivity, setRecentActivity] = useState<{ etlLogs: any[]; recentReports: any[] }>({
    etlLogs: [],
    recentReports: [],
  });

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .getSchemes({ search: q, pageSize: 6 })
        .then((res) => setSearchResults(res.items))
        .catch(() => setSearchResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadNotifications = () => {
    setNotifOpen((prev) => {
      const next = !prev;
      if (next) {
        Promise.all([api.getEtlLogs(4), api.getReportHistory()])
          .then(([etl, rep]) => {
            setRecentActivity({ etlLogs: etl.items ?? [], recentReports: (rep.items ?? []).slice(0, 4) });
          })
          .catch(() => {});
      }
      return next;
    });
    setProfileOpen(false);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div className="min-h-screen bg-[#080D1A] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-[#0B1221] border-r border-slate-800/90 flex flex-col transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-14 px-4 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
          {!collapsed && (
            <button
              type="button"
              onClick={() => onSelectTab('overview')}
              className="flex items-center gap-2.5 text-left min-w-0"
            >
              <div className="w-7 h-7 rounded-lg bg-blue-600/15 border border-blue-500/40 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 text-blue-400" />
              </div>
              <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
                FundScope
              </span>
            </button>
          )}
          {collapsed && (
            <button
              type="button"
              onClick={() => onSelectTab('overview')}
              aria-label="FundScope Home"
              className="mx-auto w-8 h-8 rounded-lg bg-blue-600/15 border border-blue-500/40 flex items-center justify-center"
            >
              <Activity className="w-4 h-4 text-blue-400" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-400'}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-3.5 border-t border-slate-800/90 text-[11px] text-slate-500 space-y-1 shrink-0">
            <div className="font-medium text-slate-400">Indian Mutual Fund Analytics</div>
            <div>Source: MFAPI.in · SQLite Engine</div>
          </div>
        )}
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#0B1221]/95 backdrop-blur-md border-b border-slate-800/90 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-100 truncate">
                {activeNav?.label ?? 'FundScope'}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-400 truncate">
                Discover. Analyze. Understand. Invest Smarter.
              </div>
            </div>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchResults.length > 0) {
                  onSelectScheme(searchResults[0].scheme_code, 'performance');
                  setSearchOpen(false);
                  setSearchQuery('');
                }
              }}
              placeholder="Search scheme name, AMC, or code..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60"
            />

            {searchOpen && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-[#0F172A] border border-slate-700 rounded-xl shadow-2xl overflow-hidden z-50">
                {searchResults.length > 0 ? (
                  <div className="divide-y divide-slate-800/80">
                    {searchResults.map((s) => (
                      <button
                        key={s.scheme_code}
                        type="button"
                        onMouseDown={() => {
                          onSelectScheme(s.scheme_code, 'performance');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/70 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {shortSchemeName(s.scheme_name, 48)}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {s.scheme_code} · {s.broad_category} · NAV {formatInr(s.latest_nav)}
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-emerald-400 shrink-0">
                          {formatPct(s.return_1y, 1, true)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onMouseDown={() => {
                      onSelectTab('explorer');
                      setSearchOpen(false);
                    }}
                    className="w-full px-4 py-3 text-left text-xs text-slate-300 hover:bg-slate-800/60"
                  >
                    No local match. Click to search all 35,000+ schemes in Fund Explorer.
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right Controls: Notifications & User Profile */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={loadNotifications}
                aria-label="Recent ETL and report notifications"
                className="w-9 h-9 rounded-lg border border-slate-800 bg-[#080D1A] hover:bg-slate-800/80 flex items-center justify-center text-slate-300 transition-colors"
              >
                <Bell className="w-4 h-4" />
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#0F172A] border border-slate-700 rounded-xl shadow-2xl p-4 z-50">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-slate-100">System Activity</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {recentActivity.etlLogs.slice(0, 3).map((log) => (
                      <div key={`etl-${log.id}`} className="pb-2 border-b border-slate-800/80 last:border-0">
                        <div className="font-medium text-slate-200">
                          ETL Run #{log.id} · {log.execution_status}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                          {log.records_inserted} inserted · {log.records_updated} updated
                        </div>
                      </div>
                    ))}
                    {recentActivity.recentReports.slice(0, 2).map((rep) => (
                      <div key={`rep-${rep.id}`} className="pb-2 border-b border-slate-800/80 last:border-0">
                        <div className="font-medium text-slate-200">
                          {rep.report_type} ({rep.format})
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">{rep.title}</div>
                      </div>
                    ))}
                    {recentActivity.etlLogs.length === 0 && recentActivity.recentReports.length === 0 && (
                      <div className="text-slate-400 py-2">No recent activity recorded yet.</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              {(() => {
                const displayName = profile?.full_name || firebaseUser?.displayName || 'FundScope User';
                const displayEmail = profile?.email || firebaseUser?.email || '';
                const avatarSrc = profile?.profile_image || firebaseUser?.photoURL || null;
                const initials = displayName
                  .split(/\s+/)
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen((p) => !p);
                        setNotifOpen(false);
                      }}
                      className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-800 bg-[#080D1A] hover:bg-slate-800/80 transition-colors"
                    >
                      {avatarSrc && !avatarError ? (
                        <img
                          src={avatarSrc}
                          alt={displayName}
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarError(true)}
                          className="w-7 h-7 rounded-md object-cover"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-md bg-blue-600/20 text-blue-300 flex items-center justify-center text-xs font-semibold">
                          {initials || 'FS'}
                        </div>
                      )}
                      <div className="hidden sm:block text-left max-w-[140px]">
                        <div className="text-xs font-medium text-slate-200 leading-tight truncate">
                          {displayName}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-tight truncate">
                          {displayEmail}
                        </div>
                      </div>
                    </button>

                    {profileOpen && (
                      <div className="absolute right-0 mt-2 w-64 bg-[#0F172A] border border-slate-700 rounded-xl shadow-2xl p-2.5 z-50 text-xs">
                        <div className="px-2.5 pb-2.5 mb-2 border-b border-slate-800">
                          <div className="font-semibold text-slate-100 truncate">{displayName}</div>
                          <div className="text-slate-400 mt-0.5 truncate">{displayEmail}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTab('profile');
                            setProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 text-left px-2.5 py-2 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>My Profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTab('profile');
                            setProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 text-left px-2.5 py-2 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          <Settings className="w-3.5 h-3.5 text-slate-400" />
                          <span>Account Settings</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTab('profile');
                            setProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 text-left px-2.5 py-2 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                          <span>Security Settings</span>
                        </button>
                        <div className="my-1.5 border-t border-slate-800" />
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            void logout();
                          }}
                          className="w-full flex items-center gap-2.5 text-left px-2.5 py-2 rounded-lg text-rose-300 hover:bg-rose-500/10 hover:text-rose-200"
                        >
                          <LogOut className="w-3.5 h-3.5 text-rose-400" />
                          <span>Logout</span>
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
