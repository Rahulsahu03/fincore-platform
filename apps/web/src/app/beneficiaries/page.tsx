'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';

export default function BeneficiariesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [alias, setAlias] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [bankCode, setBankCode] = useState('SIMBANK01');
  const [last4, setLast4] = useState('4242');
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['beneficiaries'],
    queryFn: () => apiRequest<any[]>('/beneficiaries'),
    enabled: Boolean(user),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/beneficiaries', {
        method: 'POST',
        body: JSON.stringify({
          alias,
          recipientName,
          bankCode,
          accountNumberLast4: last4,
          currency: 'USD',
        }),
      }),
    onSuccess: () => {
      setAlias('');
      setRecipientName('');
      setError(null);
      qc.invalidateQueries({ queryKey: ['beneficiaries'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/beneficiaries/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['beneficiaries'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Verified Beneficiaries</h1>
          <p className="text-sm text-slate-500">Manage simulated recipients for your transfers.</p>
        </div>

        {error && <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="bg-white rounded-2xl p-6 border border-slate-200 grid sm:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Alias</label>
            <input
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="e.g. Cloud Sandbox"
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Recipient Name</label>
            <input
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="Jane Simulated"
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Bank Code</label>
            <input
              value={bankCode}
              onChange={(e) => setBankCode(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Last 4 Digits</label>
            <input
              value={last4}
              onChange={(e) => setLast4(e.target.value)}
              maxLength={4}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {(query.data || []).map((b) => (
            <div key={b.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-semibold text-slate-900 flex items-center gap-2">
                  {b.alias}
                  {b.isVerified && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      <CheckCircle className="h-3 w-3" /> Verified
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {b.recipientName} · {b.bankCode} · ••••{b.accountNumberLast4} ({b.currency})
                </div>
              </div>
              <button
                onClick={() => deleteMutation.mutate(b.id)}
                className="p-2 text-slate-400 hover:text-rose-600"
                title="Remove beneficiary"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
