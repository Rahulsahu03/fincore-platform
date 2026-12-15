'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatShortDate } from '@/lib/format';

export default function OperationsAdminPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [drillOutput, setDrillOutput] = useState<string | null>(null);

  const auditQuery = useQuery({
    queryKey: ['audit-events'],
    queryFn: () => apiRequest<any[]>('/operations/audit-events'),
    enabled: Boolean(user),
  });

  const incidentMutation = useMutation({
    mutationFn: (scenario: string) =>
      apiRequest<any>('/operations/incidents/simulate', {
        method: 'POST',
        body: JSON.stringify({ scenario }),
      }),
    onSuccess: (data) => {
      setDrillOutput(JSON.stringify(data, null, 2));
      qc.invalidateQueries({ queryKey: ['audit-events'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Platform Audit Trail & Incident Simulation</h1>
          <p className="text-sm text-slate-500">
            Execute controlled resilience drills and inspect immutable security audit logs.
          </p>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold">Controlled Incident Simulator (Platform Admin)</h2>
          <div className="flex flex-wrap gap-2">
            {[
              'UNBALANCED_LEDGER_ATTEMPT',
              'MISMATCHED_SETTLEMENT',
              'FAILED_SETTLEMENT',
              'SUSPICIOUS_ACTIVITY_ALERT',
              'AI_PROVIDER_OUTAGE',
              'RESET_SIMULATION',
            ].map((sc) => (
              <button
                key={sc}
                onClick={() => incidentMutation.mutate(sc)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-mono"
              >
                {sc}
              </button>
            ))}
          </div>
          {drillOutput && (
            <pre className="p-4 rounded-xl bg-slate-950 text-emerald-300 text-xs overflow-x-auto">
              {drillOutput}
            </pre>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Action</th>
                <th className="p-3">Role</th>
                <th className="p-3">Outcome</th>
                <th className="p-3">Correlation ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {(auditQuery.data || []).slice(0, 25).map((ev) => (
                <tr key={ev.id}>
                  <td className="p-3 text-slate-500">{formatShortDate(ev.createdAt)}</td>
                  <td className="p-3 font-mono font-semibold">{ev.action}</td>
                  <td className="p-3">{ev.actorRole || 'SYSTEM'}</td>
                  <td className="p-3">{ev.outcome}</td>
                  <td className="p-3 font-mono text-slate-400">{ev.correlationId.slice(0, 12)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
