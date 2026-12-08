import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { AuthLayout } from '../../components/AuthLayout';
import { useAuth } from '../../context/AuthContext';

export function VerifyEmailPage() {
  const { firebaseUser, resendVerificationEmail, refreshVerificationStatus, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleCheck = async () => {
    setError(null);
    setMessage(null);
    setChecking(true);
    try {
      const ok = await refreshVerificationStatus();
      if (!ok) {
        setError('Your email is not verified yet. Open the verification link in your inbox and try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check verification status.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setMessage(null);
    setResending(true);
    try {
      await resendVerificationEmail();
      setMessage('A fresh verification email has been sent to your inbox.');
      setCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-5">
        <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
          <MailCheck className="w-5 h-5 text-blue-400" />
        </div>

        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
            Verify Your Email Address
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            We sent a verification link to{' '}
            <span className="font-mono text-slate-200">{firebaseUser?.email ?? 'your email'}</span>. Verify your address to unlock the FundScope analytics workspace.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {message && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        <div className="space-y-3 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 disabled:opacity-50 text-white font-medium text-sm inline-flex items-center justify-center gap-2 transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking Verification...' : "I've Verified — Continue to Dashboard"}</span>
          </button>

          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={handleResend}
            className="w-full h-11 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-medium text-sm transition-colors"
          >
            {cooldown > 0
              ? `Resend Available in ${cooldown}s`
              : resending
                ? 'Sending Email...'
                : 'Resend Verification Email'}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-800/80 flex justify-center">
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out / Use Different Account</span>
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
