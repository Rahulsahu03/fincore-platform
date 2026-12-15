'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { getStatusBadgeClass } from '@/lib/format';

export default function OperationsDisputesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: ['ops-disputes'],
    queryFn: () => apiRequest<any[]>('/disputes'),
    enabled: Boolean(user),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/disputes/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolutionNote: noteById[id] || 'Updated by staff' }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ops-disputes'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dispute Investigation Desk</h1>
          <p className="text-sm text-slate-500">Support Agents & Finance Admins investigate and resolve disputes.</p>
        </div>

        <div className="space-y-3">
          {(query.data || []).map((d) => (
            <div key={d.id} className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-900">
                  {d.reasonCode} · <span className="font-mono text-xs text-slate-400">{d.id.slice(0, 8)}</span>
                </div>
                <span className={`text-xs px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(d.status)}`}>
                  {d.status}
                </span>
              </div>
              <p className="text-sm text-slate-600">{d.description}</p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={noteById[d.id] || ''}
                  onChange={(e) => setNoteById((prev) => ({ ...prev, [d.id]: e.target.value }))}
                  placeholder="Investigation note..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded border border-slate-300 text-xs"
                />
                <button
                  onClick={() => statusMutation.mutate({ id: d.id, status: 'UNDER_REVIEW' })}
                  className="px-3 py-1.5 rounded bg-slate-900 text-white text-xs"
                >
                  Under Review
                </button>
                <button
                  onClick={() => statusMutation.mutate({ id: d.id, status: 'ESCALATED' })}
                  className="px-3 py-1.5 rounded bg-amber-600 text-white text-xs"
                >
                  Escalate
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
