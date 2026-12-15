'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits } from '@/lib/format';

export default function LedgerExplorerPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [reverseTransferId, setReverseTransferId] = useState('');
  const [reason, setReason] = useState('Finance Administrator authorized simulated reversal');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const ledgerQuery = useQuery({
    queryKey: ['ops-ledger'],
    queryFn: () => apiRequest<any>('/operations/ledger'),
    enabled: Boolean(user),
  });

  const reverseMutation = useMutation({
    mutationFn: () =>
      apiRequest('/operations/reversals', {
        method: 'POST',
        idempotencyKey: `ui-rev-${crypto.randomUUID()}`,
        body: JSON.stringify({ transferId: reverseTransferId, reason }),
      }),
    onSuccess: () => {
      setErr(null);
      setMsg('Transfer reversed with balanced double-entry ledger entries.');
      qc.invalidateQueries({ queryKey: ['ops-ledger'] });
    },
    onError: (e: Error) => {
      setMsg(null);
      setErr(e.message);
    },
  });

  const data = ledgerQuery.data;

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Immutable Double-Entry Ledger Explorer</h1>
          <p className="text-sm text-slate-500">
            Every transaction enforces SUM(DEBIT) == SUM(CREDIT). Posted entries cannot be mutated.
          </p>
        </div>

        {data?.invariant && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex flex-wrap justify-between gap-2 tabular-nums">
            <span>
              Global Invariant: <strong>{data.invariant.balanced ? 'BALANCED' : 'UNBALANCED'}</strong>
            </span>
            <span>
              Debits: {formatMinorUnits(data.invariant.globalDebitMinor)} · Credits:{' '}
              {formatMinorUnits(data.invariant.globalCreditMinor)}
            </span>
          </div>
        )}

        {msg && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
        {err && <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{err}</div>}

        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
          <h2 className="text-sm font-semibold text-slate-800">Finance Admin Reversal (Requires Recent Re-auth)</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              value={reverseTransferId}
              onChange={(e) => setReverseTransferId(e.target.value)}
              placeholder="Settled Transfer UUID"
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reversal reason"
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <button
              onClick={() => reverseMutation.mutate()}
              className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-sm font-medium"
            >
              Execute Reversal
            </button>
          </div>
        </div>

        {data && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-3">Ledger Entry ID</th>
                  <th className="p-3">Tx ID</th>
                  <th className="p-3">Account ID</th>
                  <th className="p-3">Direction</th>
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-xs">
                {data.entries.slice(0, 40).map((e: any) => (
                  <tr key={e.id}>
                    <td className="p-3">{e.id.slice(0, 8)}</td>
                    <td className="p-3">{e.ledgerTransactionId.slice(0, 8)}</td>
                    <td className="p-3">{e.accountId.slice(0, 8)}</td>
                    <td className="p-3 font-bold">{e.direction}</td>
                    <td className="p-3 text-right tabular-nums">{formatMinorUnits(e.amountMinor, e.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
