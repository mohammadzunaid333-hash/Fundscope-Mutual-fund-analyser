import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, KeyRound, LogOut, Mail, Save, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Panel, SectionHeader } from '../components/UiPrimitives';

export function ProfilePage({
  onToast,
}: {
  onToast: (t: { type: 'success' | 'error' | 'info'; title: string; description?: string }) => void;
}) {
  const { profile, firebaseUser, emailVerified, updateProfilePreferences, sendResetEmail, logout } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [preferredCategory, setPreferredCategory] = useState(profile?.preferred_category ?? 'All');
  const [riskProfile, setRiskProfile] = useState(profile?.risk_profile ?? 'Moderate');
  const [saving, setSaving] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setPreferredCategory(profile.preferred_category || 'All');
      setRiskProfile(profile.risk_profile || 'Moderate');
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      onToast({ type: 'error', title: 'Invalid Name', description: 'Display name must be at least 2 characters.' });
      return;
    }
    setSaving(true);
    try {
      await updateProfilePreferences({
        full_name: fullName.trim(),
        preferred_category: preferredCategory,
        risk_profile: riskProfile,
      });
      onToast({
        type: 'success',
        title: 'Profile Updated',
        description: 'Display name and analytics preferences saved to SQLite.',
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Update Failed',
        description: err instanceof Error ? err.message : 'Unable to save profile',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!profile?.email) return;
    try {
      await sendResetEmail(profile.email);
      setResetSent(true);
      onToast({
        type: 'success',
        title: 'Password Reset Email Sent',
        description: `Check ${profile.email} for the reset link.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Reset Request Failed',
        description: err instanceof Error ? err.message : 'Unable to send reset email',
      });
    }
  };

  const avatarUrl = profile?.profile_image || firebaseUser?.photoURL || null;
  const initials = (profile?.full_name || profile?.email || 'FS')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const providerLabel =
    profile?.auth_provider === 'google.com' ? 'Google OAuth 2.0' : 'Email & Password';

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Identity Overview */}
      <Panel className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {avatarUrl && !imgFailed ? (
            <img
              src={avatarUrl}
              alt={profile?.full_name ?? 'User avatar'}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-16 h-16 rounded-2xl object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-300 flex items-center justify-center text-xl font-bold shrink-0">
              {initials}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-xl font-semibold text-white truncate">{profile?.full_name || 'FundScope User'}</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>{profile?.email}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                <span>{providerLabel}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>Joined {profile?.created_at?.slice(0, 10) ?? 'Today'}</span>
              </span>
            </div>
          </div>

          <div className="shrink-0 text-left sm:text-right">
            <div className="text-[11px] text-slate-400">Verification Status</div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 mt-0.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{emailVerified ? 'Verified Account' : 'Pending Verification'}</span>
            </div>
          </div>
        </div>
      </Panel>

      {/* Account Settings Form */}
      <Panel className="p-6">
        <SectionHeader
          title="Account & Personalization Settings"
          subtitle="Update your display name and default mutual fund research preferences"
        />

        <form onSubmit={handleSave} className="space-y-4 mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Display Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 text-sm bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Preferred Fund Category</label>
              <select
                value={preferredCategory}
                onChange={(e) => setPreferredCategory(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
              >
                {['All', 'Equity', 'Debt', 'Hybrid', 'Index'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Default Risk Profile</label>
              <select
                value={riskProfile}
                onChange={(e) => setRiskProfile(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#080D1A] border border-slate-800 rounded-lg text-slate-100"
              >
                {['Conservative', 'Moderate', 'Aggressive'].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Profile Changes'}</span>
            </button>
          </div>
        </form>
      </Panel>

      {/* Security Settings */}
      <Panel className="p-6 space-y-4">
        <SectionHeader
          title="Security & Session Management"
          subtitle="Manage Firebase Authentication credentials and active browser sessions"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-[#080D1A] border border-slate-800 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-400" />
              <span>Authentication Provider</span>
            </div>
            <p className="text-slate-400">
              Signed in via <strong className="text-slate-200">{providerLabel}</strong>. Password credentials are never stored in FundScope&apos;s SQLite database.
            </p>
            {profile?.auth_provider !== 'google.com' && (
              <button
                type="button"
                onClick={handlePasswordReset}
                disabled={resetSent}
                className="mt-2 px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-100 rounded-lg"
              >
                {resetSent ? 'Password Reset Email Dispatched' : 'Send Password Reset Email'}
              </button>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#080D1A] border border-slate-800 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-2">
              <LogOut className="w-4 h-4 text-rose-400" />
              <span>Active Session Control</span>
            </div>
            <p className="text-slate-400">
              Firebase UID: <span className="font-mono text-slate-300">{profile?.firebase_uid}</span>
            </p>
            <button
              type="button"
              onClick={() => void logout()}
              className="mt-2 px-3.5 py-2 text-xs font-medium bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 rounded-lg"
            >
              Sign Out of FundScope
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
