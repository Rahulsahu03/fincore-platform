'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatShortDate } from '@/lib/format';

export default function NotificationsPage() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<any[]>('/operations/notifications'),
    enabled: Boolean(user),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sandbox Notifications Inbox</h1>
          <p className="text-sm text-slate-500">Simulated Email & SMS alerts delivered safely without external carriers.</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {(query.data || []).length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No notifications yet.</div>
          ) : (
            (query.data || []).map((n) => (
              <div key={n.id} className="p-4 flex items-start gap-3">
                <Bell className="h-4 w-4 text-emerald-600 mt-1 shrink-0" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{n.subject}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                      {n.channel}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1">{n.body}</p>
                  <div className="text-xs text-slate-400 mt-1">{formatShortDate(n.createdAt)}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
