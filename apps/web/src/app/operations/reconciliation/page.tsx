'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { getStatusBadgeClass } from '@/lib/format';

export default function ReconciliationPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const recordsQuery = useQuery({
    queryKey: ['recon-records'],
    queryFn: () => apiRequest<any[]>('/operations/reconciliation/records'),
    enabled: Boolean(user),
  });

  const runMutation = useMutation({
    mutationFn: () => apiRequest('/operations/reconciliation/run', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recon-records'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Payment & Settlement Reconciliation</h1>
            <p className="text-sm text-slate-500">
              Detects missing provider events, duplicates, amount/currency mismatches, and failed settlements.
            </p>
          </div>
          <button
            onClick={() => runMutation.mutate()}
            disabled={runMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" /> Run Reconciliation
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {(recordsQuery.data || []).length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No reconciliation runs recorded yet. Click &quot;Run Reconciliation&quot; above.
            </div>
          ) : (
            (recordsQuery.data || []).map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-mono text-xs text-slate-400">Run {r.runId.slice(0, 8)}</div>
                  <div className="text-sm font-medium text-slate-900">{r.details}</div>
                </div>
                <span className={`text-xs px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(r.status)}`}>
                  {r.status}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
