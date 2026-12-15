'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus } from 'lucide-react';
import { CurrencyCode } from '@fincore/shared-types';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits, formatShortDate } from '@/lib/format';

export default function WalletsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => apiRequest<any[]>('/wallets'),
    enabled: Boolean(user),
  });

  const statementQuery = useQuery({
    queryKey: ['statement', selectedWalletId],
    queryFn: () => apiRequest<any>(`/wallets/${selectedWalletId}/statements`),
    enabled: Boolean(selectedWalletId),
  });

  const createWallet = useMutation({
    mutationFn: () =>
      apiRequest('/wallets', {
        method: 'POST',
        body: JSON.stringify({ name, currency: 'USD', initialSimulatedTopUpMinor: 50000 }),
      }),
    onSuccess: () => {
      setName('');
      setError(null);
      qc.invalidateQueries({ queryKey: ['wallets'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  function downloadStatementCsv() {
    if (!statementQuery.data) return;
    const rows = [
      ['Entry ID', 'Direction', 'Amount Minor', 'Currency', 'Description', 'Timestamp'],
      ...statementQuery.data.entries.map((e: any) => [
        e.id,
        e.direction,
        e.amountMinor,
        e.currency,
        `"${String(e.description).replace(/"/g, '""')}"`,
        e.createdAt,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fincore-simulated-statement-${selectedWalletId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Simulated Wallets & Statements</h1>
            <p className="text-sm text-slate-500">All accounts use immutable double-entry ledger balances.</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim().length >= 2) createWallet.mutate();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="New wallet name"
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              required
            />
            <button
              type="submit"
              disabled={createWallet.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
            >
              <Plus className="h-4 w-4" /> Create (+$500 Sim)
            </button>
          </form>
        </div>

        {error && <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        <div className="grid md:grid-cols-2 gap-4">
          {(walletsQuery.data || []).map((w) => (
            <div
              key={w.id}
              className={`bg-white rounded-2xl p-6 border transition ${
                selectedWalletId === w.id ? 'border-emerald-500 ring-2 ring-emerald-100' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-mono text-slate-400">{w.accountCode}</div>
                  <h2 className="text-lg font-semibold text-slate-900">{w.name}</h2>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                  SIMULATED
                </span>
              </div>
              <div className="mt-4 text-2xl font-bold tabular-nums text-slate-900">
                {formatMinorUnits(w.availableMinor, w.currency as CurrencyCode)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Pending hold: {formatMinorUnits(w.pendingMinor, w.currency as CurrencyCode)}
              </div>
              <button
                onClick={() => setSelectedWalletId(w.id)}
                className="mt-4 text-xs font-medium text-emerald-700 hover:underline"
              >
                Inspect Statement & Ledger Entries →
              </button>
            </div>
          ))}
        </div>

        {statementQuery.data && (
          <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Statement: {statementQuery.data.walletName}
                </h3>
                <p className="text-xs text-slate-500">
                  Credits: {formatMinorUnits(statementQuery.data.totalCreditsMinor)} · Debits:{' '}
                  {formatMinorUnits(statementQuery.data.totalDebitsMinor)} · Closing:{' '}
                  {formatMinorUnits(statementQuery.data.closingBalanceMinor)}
                </p>
              </div>
              <button
                onClick={downloadStatementCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Description</th>
                    <th className="py-2 pr-4">Direction</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statementQuery.data.entries.map((entry: any) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-4 text-xs text-slate-500">{formatShortDate(entry.createdAt)}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{entry.referenceType}</td>
                      <td className="py-2.5 pr-4">{entry.description}</td>
                      <td className="py-2.5 pr-4 font-medium">{entry.direction}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold">
                        {formatMinorUnits(entry.amountMinor, entry.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
