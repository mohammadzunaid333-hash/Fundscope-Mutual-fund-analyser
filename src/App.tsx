/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './layouts/AppShell';
import { ToastContainer } from './components/UiPrimitives';
import { OverviewPage } from './pages/OverviewPage';
import { FundExplorerPage } from './pages/FundExplorerPage';
import { PerformancePage } from './pages/PerformancePage';
import { ComparisonPage } from './pages/ComparisonPage';
import { RiskAnalysisPage } from './pages/RiskAnalysisPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { RecommenderPage } from './pages/RecommenderPage';
import { AdvancedAnalyticsPage } from './pages/AdvancedAnalyticsPage';
import { ReportsPage } from './pages/ReportsPage';
import { DataManagementPage } from './pages/DataManagementPage';
import { SettingsPage } from './pages/SettingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage } from './pages/auth/LoginPage';
import { SignupPage } from './pages/auth/SignupPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { NavTab, ToastMessage } from './types/fundscope';

type AuthRoute = 'login' | 'signup' | 'forgot-password';

const PATH_TO_TAB: Record<string, NavTab> = {
  '/': 'overview',
  '/dashboard': 'overview',
  '/explorer': 'explorer',
  '/performance': 'performance',
  '/comparison': 'comparison',
  '/risk': 'risk',
  '/portfolio': 'portfolio',
  '/recommendations': 'recommendations',
  '/advanced': 'advanced',
  '/reports': 'reports',
  '/data': 'data',
  '/settings': 'settings',
  '/profile': 'profile',
};

const TAB_TO_PATH: Record<NavTab, string> = {
  overview: '/',
  explorer: '/explorer',
  performance: '/performance',
  comparison: '/comparison',
  risk: '/risk',
  portfolio: '/portfolio',
  recommendations: '/recommendations',
  advanced: '/advanced',
  reports: '/reports',
  data: '/data',
  settings: '/settings',
  profile: '/profile',
};

function parseRouteFromLocation(): {
  isAuthPath: boolean;
  authRoute: AuthRoute;
  tab: NavTab;
  intendedPath: string;
} {
  const pathname = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search);
  const redirectParam = params.get('redirect');

  if (pathname === '/login') {
    return {
      isAuthPath: true,
      authRoute: 'login',
      tab: PATH_TO_TAB[redirectParam || '/'] ?? 'overview',
      intendedPath: redirectParam && PATH_TO_TAB[redirectParam] ? redirectParam : '/',
    };
  }
  if (pathname === '/signup') {
    return {
      isAuthPath: true,
      authRoute: 'signup',
      tab: 'overview',
      intendedPath: '/',
    };
  }
  if (pathname === '/forgot-password') {
    return {
      isAuthPath: true,
      authRoute: 'forgot-password',
      tab: 'overview',
      intendedPath: '/',
    };
  }

  const matchedTab = PATH_TO_TAB[pathname] ?? 'overview';
  return {
    isAuthPath: false,
    authRoute: 'login',
    tab: matchedTab,
    intendedPath: PATH_TO_TAB[pathname] ? pathname : '/',
  };
}

function FundScopeRouter() {
  const { firebaseUser, loading, emailVerified } = useAuth();
  const initial = parseRouteFromLocation();

  const [authRoute, setAuthRoute] = useState<AuthRoute>(initial.authRoute);
  const [activeTab, setActiveTab] = useState<NavTab>(initial.tab);
  const [intendedPath, setIntendedPath] = useState<string>(initial.intendedPath);
  const [selectedSchemeCode, setSelectedSchemeCode] = useState<number>(122639);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRouteFromLocation();
      if (parsed.isAuthPath) {
        setAuthRoute(parsed.authRoute);
      } else {
        setActiveTab(parsed.tab);
        setIntendedPath(parsed.intendedPath);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Protected Route Guard
  useEffect(() => {
    if (loading) return;
    const currentPath = window.location.pathname || '/';
    const isPublicAuthPath = ['/login', '/signup', '/forgot-password'].includes(currentPath);

    if (!firebaseUser) {
      // Unauthenticated user accessing protected URL -> redirect to /login and preserve destination
      if (!isPublicAuthPath) {
        const dest = PATH_TO_TAB[currentPath] ? currentPath : '/';
        setIntendedPath(dest);
        setAuthRoute('login');
        const targetUrl = dest !== '/' ? `/login?redirect=${encodeURIComponent(dest)}` : '/login';
        window.history.replaceState({}, '', targetUrl);
      }
      return;
    }

    if (!emailVerified) {
      if (currentPath !== '/verify-email') {
        window.history.replaceState({}, '', '/verify-email');
      }
      return;
    }

    // Authenticated + verified user visiting login/signup/verify -> redirect to intended destination
    if (isPublicAuthPath || currentPath === '/verify-email') {
      const targetTab = PATH_TO_TAB[intendedPath] ?? 'overview';
      setActiveTab(targetTab);
      window.history.replaceState({}, '', TAB_TO_PATH[targetTab]);
    }
  }, [firebaseUser, emailVerified, loading, intendedPath]);

  const navigateAuth = useCallback((route: AuthRoute) => {
    setAuthRoute(route);
    window.history.pushState({}, '', `/${route}`);
  }, []);

  const handleSelectTab = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    const nextPath = TAB_TO_PATH[tab] ?? '/';
    setIntendedPath(nextPath);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  }, []);

  const handleSelectScheme = useCallback(
    (schemeCode: number, targetTab: NavTab = 'performance') => {
      setSelectedSchemeCode(schemeCode);
      handleSelectTab(targetTab);
    },
    [handleSelectTab]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080D1A] text-slate-200 flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center animate-pulse">
          <Activity className="w-5 h-5 text-blue-400" />
        </div>
        <div className="text-xs font-medium text-slate-400">Verifying FundScope session...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    if (authRoute === 'signup') return <SignupPage onNavigateAuth={navigateAuth} />;
    if (authRoute === 'forgot-password') return <ForgotPasswordPage onNavigateAuth={navigateAuth} />;
    return <LoginPage onNavigateAuth={navigateAuth} />;
  }

  if (!emailVerified) {
    return <VerifyEmailPage />;
  }

  return (
    <AppShell activeTab={activeTab} onSelectTab={handleSelectTab} onSelectScheme={handleSelectScheme}>
      {activeTab === 'overview' && (
        <OverviewPage
          onSelectScheme={handleSelectScheme}
          onNavigate={handleSelectTab}
          onToast={pushToast}
        />
      )}
      {activeTab === 'explorer' && (
        <FundExplorerPage onSelectScheme={handleSelectScheme} onToast={pushToast} />
      )}
      {activeTab === 'performance' && (
        <PerformancePage
          selectedSchemeCode={selectedSchemeCode}
          onChangeSchemeCode={setSelectedSchemeCode}
          onToast={pushToast}
        />
      )}
      {activeTab === 'comparison' && <ComparisonPage onToast={pushToast} />}
      {activeTab === 'risk' && <RiskAnalysisPage onSelectScheme={handleSelectScheme} />}
      {activeTab === 'portfolio' && <PortfolioPage onToast={pushToast} />}
      {activeTab === 'recommendations' && <RecommenderPage onSelectScheme={handleSelectScheme} />}
      {activeTab === 'advanced' && (
        <AdvancedAnalyticsPage
          selectedSchemeCode={selectedSchemeCode}
          onChangeSchemeCode={setSelectedSchemeCode}
        />
      )}
      {activeTab === 'reports' && <ReportsPage onToast={pushToast} />}
      {activeTab === 'data' && <DataManagementPage onToast={pushToast} />}
      {activeTab === 'settings' && <SettingsPage onToast={pushToast} />}
      {activeTab === 'profile' && <ProfilePage onToast={pushToast} />}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FundScopeRouter />
    </AuthProvider>
  );
}
