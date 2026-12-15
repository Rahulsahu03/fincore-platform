'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Lock, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, ApiClientError } from '@/lib/apiClient';

const DEMO_ACCOUNTS = [
  { label: 'Customer (Alice)', email: 'alice.customer@fincore.simulated.local' },
  { label: 'Support Agent', email: 'support@fincore.simulated.local' },
  { label: 'Operations Analyst', email: 'ops@fincore.simulated.local' },
  { label: 'Finance Admin', email: 'finance@fincore.simulated.local' },
  { label: 'Platform Admin', email: 'admin@fincore.simulated.local' },
];

export default function LandingLoginPage() {
  const { user, setSession } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('alice.customer@fincore.simulated.local');
  const [password, setPassword] = useState('FinCoreDemo#2026');
  const [fullName, setFullName] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('123456');
  const [mfaHint, setMfaHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      router.push(user.role === 'CUSTOMER' ? '/dashboard' : '/operations');
    }
  }, [user, router]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        mfaRequired: boolean;
        challengeToken: string;
        simulatedMfaHint?: string;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setMfaChallengeToken(res.challengeToken);
      setMfaHint(res.simulatedMfaHint || 'Enter simulated 6-digit MFA code (default 123456)');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        user: any;
        accessToken: string;
        refreshToken: string;
      }>('/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeToken: mfaChallengeToken, code: mfaCode }),
      });
      setSession(res.user, res.accessToken, res.refreshToken);
      router.push(res.user.role === 'CUSTOMER' ? '/dashboard' : '/operations');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'MFA verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, fullName }),
      });
      setMode('login');
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <div className="bg-amber-950/90 border-b border-amber-800 px-4 py-2 text-center text-xs text-amber-200">
        EDUCATIONAL SIMULATED PLATFORM — No real money, real banking credentials, or live payment processing.
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-5xl w-full grid lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
              <ShieldCheck className="h-4 w-4" />
              Double-Entry Ledger & Role-Based FinTech Architecture
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-white">
              FinCore Digital Wallet & Payment Processing
            </h1>
            <p className="text-slate-400 leading-relaxed">
              Experience atomic double-entry transfers, idempotency protection, HMAC-signed sandbox webhooks,
              reconciliation, decision-support risk analytics, and bounded AI workflows with human approval.
            </p>

            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                Synthetic Evaluation Personas (Password: FinCoreDemo#2026)
              </div>
              <div className="flex flex-wrap gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setMfaChallengeToken(null);
                      setEmail(acc.email);
                      setPassword('FinCoreDemo#2026');
                    }}
                    className="text-xs px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-emerald-600/30 border border-slate-700 text-slate-200 transition"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl p-8 border border-slate-200">
            <div className="flex gap-2 mb-6 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setMfaChallengeToken(null);
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition ${
                  mode === 'login' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
                }`}
              >
                Sign In (MFA)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setMfaChallengeToken(null);
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition ${
                  mode === 'register' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
                }`}
              >
                Create Simulated Account
              </button>
            </div>

            {error && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                {error}
              </div>
            )}

            {mode === 'login' && !mfaChallengeToken && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition disabled:opacity-50"
                >
                  {busy ? 'Authenticating...' : 'Continue to MFA Verification'}
                </button>
              </form>
            )}

            {mode === 'login' && mfaChallengeToken && (
              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{mfaHint}</span>
                </div>
                <div>
                  <label htmlFor="mfa-code" className="block text-sm font-medium text-slate-700 mb-1">
                    6-Digit Simulated MFA Code
                  </label>
                  <input
                    id="mfa-code"
                    type="text"
                    required
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-center tracking-widest font-mono text-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm"
                >
                  {busy ? 'Verifying MFA...' : 'Verify & Open Dashboard'}
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Simulated"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700 mb-1">
                    Password (min 10 chars, upper, lower, digit)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm"
                >
                  {busy ? 'Creating Account...' : 'Register Simulated Customer'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
