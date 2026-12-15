'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits, formatShortDate, getStatusBadgeClass } from '@/lib/format';

export default function TransactionsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const query = useQuery({
    queryKey: ['transfers', search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      return apiRequest<any[]>(`/transfers?${params.toString()}`);
    },
    enabled: Boolean(user),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/transfers/${id}/confirm`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transfers'] });
      qc.invalidateQueries({ queryKey: ['wallets'] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/transfers/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transfers'] });
      qc.invalidateQueries({ queryKey: ['wallets'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Transaction History</h1>
            <p className="text-sm text-slate-500">Filterable simulated transfers with lifecycle controls.</p>
          </div>
          <div className="flex gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description or ID..."
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Statuses</option>
              <option value="SETTLED">SETTLED</option>
              <option value="HELD">HELD</option>
              <option value="CANCELLED">CANCELLED</option>
              <option value="REVERSED">REVERSED</option>
            </select>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="p-4">Timestamp</th>
                <th className="p-4">Description</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Amount</th>
                <th className="p-4 text-right">Fee</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(query.data || []).map((tx) => (
                <tr key={tx.id}>
                  <td className="p-4 text-xs text-slate-500 whitespace-nowrap">{formatShortDate(tx.createdAt)}</td>
                  <td className="p-4">
                    <div className="font-medium text-slate-900">{tx.description}</div>
                    <div className="font-mono text-[11px] text-slate-400">{tx.id}</div>
                  </td>
                  <td className="p-4">
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${getStatusBadgeClass(tx.status)}`}>
                      {tx.status}
                    </span>
                  </td>
                  <td className="p-4 text-right tabular-nums font-semibold">
                    {formatMinorUnits(tx.amountMinor, tx.currency)}
                  </td>
                  <td className="p-4 text-right tabular-nums text-slate-500">
                    {formatMinorUnits(tx.feeMinor, tx.currency)}
                  </td>
                  <td className="p-4 text-right space-x-2 whitespace-nowrap">
                    {tx.status === 'HELD' && (
                      <>
                        <button
                          onClick={() => confirmMutation.mutate(tx.id)}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs"
                        >
                          Settle
                        </button>
                        <button
                          onClick={() => cancelMutation.mutate(tx.id)}
                          className="px-2.5 py-1 rounded bg-slate-200 text-slate-800 text-xs"
                        >
                          Cancel Hold
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
