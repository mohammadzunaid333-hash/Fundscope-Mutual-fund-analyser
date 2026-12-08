import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { AuthLayout, GoogleLogoIcon } from '../../components/AuthLayout';
import { useAuth } from '../../context/AuthContext';

export function LoginPage({
  onNavigateAuth,
}: {
  onNavigateAuth: (route: 'login' | 'signup' | 'forgot-password') => void;
}) {
  const { signInWithGoogle, signInWithEmail, isConfigured, sessionNotice, clearSessionNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const handleGoogleLogin = async () => {
    clearSessionNotice();
    setError(null);
    setSubmitting('google');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSessionNotice();
    setError(null);

    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting('email');
    try {
      await signInWithEmail(email, password, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white">Welcome Back</h2>
          <p className="text-xs text-slate-400 mt-1.5">
            Sign in to continue exploring intelligent mutual fund analytics.
          </p>
        </div>

        {(error || sessionNotice) && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error || sessionNotice}</span>
          </div>
        )}

        {/* Continue with Google */}
        <button
          type="button"
          disabled={!isConfigured || submitting !== null}
          onClick={handleGoogleLogin}
          className="w-full h-11 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-900 font-medium text-sm flex items-center justify-center gap-3 transition-colors shadow-sm"
        >
          <GoogleLogoIcon />
          <span>{submitting === 'google' ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-800" />
          <span className="mx-3 text-[11px] text-slate-500 whitespace-nowrap">or continue with email</span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        {/* Continue with Email */}
        <form onSubmit={handleEmailLogin} className="space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-300 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@example.com"
                className="w-full h-11 pl-10 pr-3.5 text-sm bg-[#080D1A] border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                Password
              </label>
              <button
                type="button"
                onClick={() => onNavigateAuth('forgot-password')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full h-11 pl-10 pr-11 text-sm bg-[#080D1A] border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded border-slate-700 bg-[#080D1A] accent-blue-600"
            />
            <span>Remember me on this device</span>
          </label>

          <button
            type="submit"
            disabled={!isConfigured || submitting !== null}
            className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 disabled:opacity-50 text-white font-medium text-sm transition-all shadow-lg shadow-blue-600/20"
          >
            {submitting === 'email' ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="pt-2 text-center text-xs text-slate-400">
          New to FundScope?{' '}
          <button
            type="button"
            onClick={() => onNavigateAuth('signup')}
            className="font-medium text-blue-400 hover:text-blue-300 transition-colors"
          >
            Create an account
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
