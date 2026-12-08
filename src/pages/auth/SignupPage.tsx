import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { AuthLayout, GoogleLogoIcon } from '../../components/AuthLayout';
import { useAuth } from '../../context/AuthContext';

export function SignupPage({
  onNavigateAuth,
}: {
  onNavigateAuth: (route: 'login' | 'signup' | 'forgot-password') => void;
}) {
  const { signUpWithEmail, signInWithGoogle, isConfigured } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => {
    const checks = {
      length: password.length >= 8,
      upper: /[A-Z]/.test(password),
      number: /\d/.test(password),
      special: /[^A-Za-z0-9]/.test(password),
    };
    const score = Object.values(checks).filter(Boolean).length;
    const label =
      score === 0 ? '' : score === 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';
    const barColor =
      score <= 1 ? 'bg-rose-500' : score === 2 ? 'bg-amber-500' : score === 3 ? 'bg-blue-500' : 'bg-emerald-500';
    return { checks, score, label, barColor };
  }, [password]);

  const handleGoogleSignup = async () => {
    setError(null);
    setSubmitting('google');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-up failed.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms and Conditions to create your account.');
      return;
    }

    setSubmitting('email');
    try {
      await signUpWithEmail(fullName, email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account registration failed.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
            Create Your FundScope Account
          </h2>
          <p className="text-xs text-slate-400 mt-1.5">
            Access personalized mutual fund analytics, portfolios, and PDF intelligence reports.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          disabled={!isConfigured || submitting !== null}
          onClick={handleGoogleSignup}
          className="w-full h-11 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-900 font-medium text-sm flex items-center justify-center gap-3 transition-colors"
        >
          <GoogleLogoIcon />
          <span>{submitting === 'google' ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>

        <div className="relative flex items-center">
          <div className="flex-grow border-t border-slate-800" />
          <span className="mx-3 text-[11px] text-slate-500 whitespace-nowrap">or register with email</span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        <form onSubmit={handleSignup} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="signup-name" className="block text-xs font-medium text-slate-300 mb-1">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full h-10 pl-10 pr-3.5 text-sm bg-[#080D1A] border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-xs font-medium text-slate-300 mb-1">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@example.com"
                className="w-full h-10 pl-10 pr-3.5 text-sm bg-[#080D1A] border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-xs font-medium text-slate-300 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full h-10 pl-10 pr-11 text-sm bg-[#080D1A] border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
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

            {password.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        strength.score >= idx ? strength.barColor : 'bg-slate-800'
                      }`}
                    />
                  ))}
                  <span className="text-[11px] text-slate-400 font-medium ml-1 w-12 text-right">
                    {strength.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-400">
                  {[
                    ['8+ characters', strength.checks.length],
                    ['Uppercase letter', strength.checks.upper],
                    ['Number', strength.checks.number],
                    ['Special symbol', strength.checks.special],
                  ].map(([lbl, ok]) => (
                    <div key={String(lbl)} className={`flex items-center gap-1 ${ok ? 'text-teal-400' : ''}`}>
                      <Check className="w-3 h-3" />
                      <span>{lbl}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="signup-confirm" className="block text-xs font-medium text-slate-300 mb-1">
              Confirm Password
            </label>
            <input
              id="signup-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="w-full h-10 px-3.5 text-sm bg-[#080D1A] border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-400 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-slate-700 bg-[#080D1A] accent-blue-600"
            />
            <span>
              I agree to FundScope&apos;s Terms of Service and acknowledge that analytics are for educational research only.
            </span>
          </label>

          <button
            type="submit"
            disabled={!isConfigured || submitting !== null}
            className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 disabled:opacity-50 text-white font-medium text-sm transition-all shadow-lg shadow-blue-600/20"
          >
            {submitting === 'email' ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="pt-1 text-center text-xs text-slate-400">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => onNavigateAuth('login')}
            className="font-medium text-blue-400 hover:text-blue-300 transition-colors"
          >
            Sign in
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
