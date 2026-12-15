'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, CheckCircle2, Landmark, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits } from '@/lib/format';

export default function OperationsDashboardPage() {
  const { user } = useAuth();
  const reportQuery = useQuery({
    queryKey: ['ops-summary'],
    queryFn: () => apiRequest<any>('/operations/reports/summary'),
    enabled: Boolean(user),
  });

  const data = reportQuery.data;

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Operations & Finance Command Center</h1>
          <p className="text-sm text-slate-500">
            Real-time simulated ledger integrity, settlement volume, disputes, and decision-support alerts.
          </p>
        </div>

        {reportQuery.error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {(reportQuery.error as Error).message}
          </div>
        )}

        {data && (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-5 border border-slate-200">
                <div className="text-xs text-slate-500 uppercase">Simulated Volume</div>
                <div className="mt-2 text-2xl font-bold tabular-nums">
                  {formatMinorUnits(data.totalTransferVolumeMinor)}
                </div>
                <div className="text-xs text-slate-400 mt-1">{data.totalTransfers} total transfers</div>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200">
                <div className="text-xs text-slate-500 uppercase">Fee Revenue (Simulated)</div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                  {formatMinorUnits(data.totalFeeRevenueMinor)}
                </div>
                <div className="text-xs text-slate-400 mt-1">100% double-entry accounted</div>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200">
                <div className="text-xs text-slate-500 uppercase">Open Disputes</div>
                <div className="mt-2 text-2xl font-bold tabular-nums">{data.openDisputes}</div>
                <Link href="/operations/disputes" className="text-xs text-emerald-700 hover:underline mt-1 block">
                  Review dispute queue →
                </Link>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200">
                <div className="text-xs text-slate-500 uppercase">Ledger Invariant</div>
                <div className="mt-2 flex items-center gap-2 text-lg font-bold text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" />
                  {data.ledgerInvariant.balanced ? 'BALANCED (ΣD = ΣC)' : 'IMBALANCE DETECTED'}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {data.ledgerInvariant.totalTransactions} posted transactions
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <Link href="/operations/ledger" className="p-5 bg-white rounded-2xl border border-slate-200 hover:border-emerald-400 transition">
                <Landmark className="h-5 w-5 text-emerald-600 mb-2" />
                <div className="font-semibold">Double-Entry Ledger Explorer</div>
                <div className="text-xs text-slate-500 mt-1">Inspect immutable debit/credit postings and reversals.</div>
              </Link>
              <Link href="/operations/reconciliation" className="p-5 bg-white rounded-2xl border border-slate-200 hover:border-emerald-400 transition">
                <Activity className="h-5 w-5 text-emerald-600 mb-2" />
                <div className="font-semibold">Provider Reconciliation</div>
                <div className="text-xs text-slate-500 mt-1">Compare internal intents against sandbox webhook events.</div>
              </Link>
              <Link href="/operations/risk" className="p-5 bg-white rounded-2xl border border-slate-200 hover:border-emerald-400 transition">
                <ShieldAlert className="h-5 w-5 text-amber-600 mb-2" />
                <div className="font-semibold">Risk Alerts ({data.openRiskAlerts} Open)</div>
                <div className="text-xs text-slate-500 mt-1">Decision-support velocity and pattern indicators.</div>
              </Link>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
