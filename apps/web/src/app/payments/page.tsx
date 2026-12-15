'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits, getStatusBadgeClass } from '@/lib/format';

export default function PaymentsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [walletId, setWalletId] = useState('');
  const [amountMajor, setAmountMajor] = useState('100.00');
  const [method, setMethod] = useState('SIMULATED_CARD');
  const [outcome, setOutcome] = useState('SUCCEED');
  const [msg, setMsg] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => apiRequest<any[]>('/wallets'),
    enabled: Boolean(user),
  });

  const intentsQuery = useQuery({
    queryKey: ['payment-intents'],
    queryFn: () => apiRequest<any[]>('/payments/intents'),
    enabled: Boolean(user),
  });

  const createIntent = useMutation({
    mutationFn: () =>
      apiRequest<any>('/payments/intents', {
        method: 'POST',
        idempotencyKey: `ui-pi-${crypto.randomUUID()}`,
        body: JSON.stringify({
          walletId: walletId || walletsQuery.data?.[0]?.id,
          amountMinor: Math.round(Number(amountMajor) * 100),
          currency: 'USD',
          paymentMethod: method,
          description: `Simulated wallet funding (${method})`,
        }),
      }),
    onSuccess: (res) => {
      setMsg(`Created sandbox Payment Intent ${res.paymentIntent.providerIntentId}`);
      qc.invalidateQueries({ queryKey: ['payment-intents'] });
    },
  });

  const confirmIntent = useMutation({
    mutationFn: (id: string) =>
      apiRequest<any>(`/payments/intents/${id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ simulateOutcome: outcome }),
      }),
    onSuccess: (res) => {
      setMsg(`Payment Intent ${res.paymentIntent.providerIntentId} -> ${res.paymentIntent.status}`);
      qc.invalidateQueries({ queryKey: ['payment-intents'] });
      qc.invalidateQueries({ queryKey: ['wallets'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Simulated Payment Intents (Sandbox Provider)</h1>
          <p className="text-sm text-slate-500">
            Test funding flows, bounded provider timeout retries, and settlement states safely.
          </p>
        </div>

        {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{msg}</div>}

        <div className="bg-white rounded-2xl p-6 border border-slate-200 grid sm:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Target Wallet</label>
            <select
              value={walletId || walletsQuery.data?.[0]?.id || ''}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {(walletsQuery.data || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Amount (USD)</label>
            <input
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Sandbox Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="SIMULATED_CARD">Simulated Card</option>
              <option value="SIMULATED_ACH">Simulated ACH</option>
              <option value="SIMULATED_UPI">Simulated UPI</option>
            </select>
          </div>
          <button
            onClick={() => createIntent.mutate()}
            disabled={createIntent.isPending}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
          >
            <CreditCard className="h-4 w-4" /> Create Intent
          </button>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Payment Intents</h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Confirm Outcome Mode:</span>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                className="px-2 py-1 rounded border border-slate-300 bg-white"
              >
                <option value="SUCCEED">SUCCEED</option>
                <option value="FAIL_INSUFFICIENT">FAIL_INSUFFICIENT</option>
                <option value="FAIL_TIMEOUT">FAIL_TIMEOUT (Tests Retry)</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {(intentsQuery.data || []).map((pi) => (
              <div key={pi.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-slate-500">{pi.providerIntentId}</div>
                  <div className="text-sm font-medium text-slate-900">{pi.description}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums text-sm">
                    {formatMinorUnits(pi.amountMinor, pi.currency)}
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full border ${getStatusBadgeClass(pi.status)}`}>
                    {pi.status}
                  </span>
                  {(pi.status === 'REQUIRES_CONFIRMATION' || pi.status === 'FAILED') && (
                    <button
                      onClick={() => confirmIntent.mutate(pi.id)}
                      className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                    >
                      Confirm Sandbox
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
