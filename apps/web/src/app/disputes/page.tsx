'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatShortDate, getStatusBadgeClass } from '@/lib/format';

export default function DisputesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [transferId, setTransferId] = useState('');
  const [reasonCode, setReasonCode] = useState('AMOUNT_ERROR');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const disputesQuery = useQuery({
    queryKey: ['disputes'],
    queryFn: () => apiRequest<any[]>('/disputes'),
    enabled: Boolean(user),
  });

  const transfersQuery = useQuery({
    queryKey: ['transfers'],
    queryFn: () => apiRequest<any[]>('/transfers'),
    enabled: Boolean(user),
  });

  const createDispute = useMutation({
    mutationFn: () =>
      apiRequest('/disputes', {
        method: 'POST',
        body: JSON.stringify({
          transferId: transferId || transfersQuery.data?.[0]?.id,
          reasonCode,
          description,
        }),
      }),
    onSuccess: () => {
      setDescription('');
      setError(null);
      qc.invalidateQueries({ queryKey: ['disputes'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Disputes & Claims</h1>
          <p className="text-sm text-slate-500">Raise and monitor disputes on simulated transfers.</p>
        </div>

        {error && <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createDispute.mutate();
          }}
          className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Simulated Transfer</label>
              <select
                value={transferId || transfersQuery.data?.[0]?.id || ''}
                onChange={(e) => setTransferId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {(transfersQuery.data || []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.description} ({t.id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason Code</label>
              <select
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="AMOUNT_ERROR">Amount Error</option>
                <option value="DUPLICATE_CHARGE">Duplicate Charge</option>
                <option value="UNAUTHORIZED">Unauthorized</option>
                <option value="SERVICE_NOT_RECEIVED">Service Not Received</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Details (min 10 chars)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              placeholder="Explain the simulated dispute issue..."
            />
          </div>
          <button
            type="submit"
            disabled={createDispute.isPending}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
          >
            Submit Dispute
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {(disputesQuery.data || []).map((d) => (
            <div key={d.id} className="p-4 flex items-start justify-between gap-4">
              <div>
                <div className="font-semibold text-slate-900">{d.reasonCode}</div>
                <p className="text-sm text-slate-600 mt-0.5">{d.description}</p>
                {d.resolutionNote && (
                  <p className="text-xs text-emerald-700 mt-1">Resolution: {d.resolutionNote}</p>
                )}
                <div className="text-xs text-slate-400 mt-1">{formatShortDate(d.createdAt)}</div>
              </div>
              <span className={`text-xs px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(d.status)}`}>
                {d.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
