'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';

export default function SettingsPage() {
  const { user } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState('');
  const [reauthPassword, setReauthPassword] = useState('FinCoreDemo#2026');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const updateProfile = useMutation({
    mutationFn: () =>
      apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, phone: phone || undefined }),
      }),
    onSuccess: () => setStatusMsg('Profile updated.'),
  });

  const reauthMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ reauthenticatedAt: string }>('/auth/reauthenticate', {
        method: 'POST',
        body: JSON.stringify({ password: reauthPassword }),
      }),
    onSuccess: (d) => setStatusMsg(`Sensitive-action re-authentication verified at ${d.reauthenticatedAt}`),
  });

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Profile & Security Settings</h1>
          <p className="text-sm text-slate-500">Manage profile info and refresh sensitive-action re-authentication.</p>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
            {statusMsg}
          </div>
        )}

        <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold">Profile Details</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone (Simulated)</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1-555-0199"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            onClick={() => updateProfile.mutate()}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium"
          >
            Save Profile
          </button>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-semibold">Sensitive-Action Re-Authentication</h2>
          </div>
          <p className="text-xs text-slate-500">
            Required within the last 5 minutes before Finance Administrators can execute refunds or reversals.
          </p>
          <input
            type="password"
            value={reauthPassword}
            onChange={(e) => setReauthPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <button
            onClick={() => reauthMutation.mutate()}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
          >
            Verify Password for Sensitive Actions
          </button>
        </div>
      </div>
    </AppShell>
  );
}
