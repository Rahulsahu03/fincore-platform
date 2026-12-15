'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { getStatusBadgeClass } from '@/lib/format';

export default function RiskAlertsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const riskQuery = useQuery({
    queryKey: ['risk-alerts'],
    queryFn: () => apiRequest<{ decisionSupportNotice: string; alerts: any[] }>('/operations/risk-alerts'),
    enabled: Boolean(user),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/operations/risk-alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          investigationNotes: `Reviewed by analyst (${status})`,
        }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['risk-alerts'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Risk Alerts & Velocity Indicators</h1>
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
            {riskQuery.data?.decisionSupportNotice ||
              'Risk scores are decision-support indicators only, never proof of fraud.'}
          </p>
        </div>

        <div className="space-y-3">
          {(riskQuery.data?.alerts || []).map((a) => (
            <div key={a.id} className="bg-white rounded-2xl p-5 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  {a.ruleTriggered} · Score: {a.riskScore}/100 ({a.severity})
                </div>
                <span className={`text-xs px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(a.status)}`}>
                  {a.status}
                </span>
              </div>
              <p className="text-sm text-slate-600">{a.summary}</p>
              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => updateMutation.mutate({ id: a.id, status: 'INVESTIGATING' })}
                  className="px-3 py-1 rounded bg-slate-900 text-white text-xs"
                >
                  Mark Investigating
                </button>
                <button
                  onClick={() => updateMutation.mutate({ id: a.id, status: 'FALSE_POSITIVE' })}
                  className="px-3 py-1 rounded bg-emerald-600 text-white text-xs"
                >
                  Mark False Positive
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
