'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Bot, PlusCircle, Shield, Wallet } from 'lucide-react';
import { CurrencyCode } from '@fincore/shared-types';
import { AppShell } from '@/components/AppShell';
import { CashflowChart } from '@/components/CashflowChart';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits, formatShortDate, getStatusBadgeClass } from '@/lib/format';

export default function DashboardPage() {
  const { user } = useAuth();

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () =>
      apiRequest<Array<{ id: string; name: string; currency: CurrencyCode; availableMinor: number; pendingMinor: number }>>(
        '/wallets'
      ),
    enabled: Boolean(user),
  });

  const transfersQuery = useQuery({
    queryKey: ['transfers'],
    queryFn: () =>
      apiRequest<
        Array<{
          id: string;
          amountMinor: number;
          feeMinor: number;
          currency: CurrencyCode;
          status: string;
          description: string;
          createdAt: string;
        }>
      >('/transfers?limit=10'),
    enabled: Boolean(user),
  });

  const totalBalanceMinor = (walletsQuery.data || []).reduce((s, w) => s + w.availableMinor, 0);

  const chartPoints = (transfersQuery.data || []).map((t) => ({
    label: t.description,
    amountMinor: t.amountMinor,
    kind: 'DEBIT' as const,
  }));

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Welcome back, {user?.fullName || 'Simulated User'}
            </h1>
            <p className="text-sm text-slate-500">
              Simulated digital banking overview. All balances are synthetic.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/transfer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
            >
              <ArrowUpRight className="h-4 w-4" /> Send Money
            </Link>
            <Link
              href="/payments"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
            >
              <PlusCircle className="h-4 w-4" /> Simulated Top-Up
            </Link>
            <Link
              href="/assistant"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium"
            >
              <Bot className="h-4 w-4 text-emerald-600" /> Ask FinCore AI
            </Link>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="bg-slate-950 text-white rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider">
              <span>Total Simulated Balance</span>
              <Wallet className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-3 text-3xl font-bold tabular-nums">
              {walletsQuery.isLoading ? 'Loading...' : formatMinorUnits(totalBalanceMinor, CurrencyCode.USD)}
            </div>
            <div className="mt-2 text-xs text-emerald-400">
              {walletsQuery.data?.length || 0} active simulated wallet(s)
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <div className="text-xs uppercase tracking-wider text-slate-500">Recent Transfers</div>
            <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums">
              {transfersQuery.data?.length ?? 0}
            </div>
            <div className="mt-2 text-xs text-slate-500">Double-entry ledger verified</div>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-500">
              <span>Security Posture</span>
              <Shield className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-3 text-lg font-semibold text-slate-900">MFA + Session Active</div>
            <div className="mt-2 text-xs text-slate-500">Role: {user?.role || 'GUEST'}</div>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Simulated Transfer Activity</h2>
            <CashflowChart points={chartPoints} />
          </div>

          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">Recent Transactions</h2>
              <Link href="/transactions" className="text-xs font-medium text-emerald-700 hover:underline">
                View all
              </Link>
            </div>

            {transfersQuery.isLoading ? (
              <div className="text-sm text-slate-400 py-8 text-center">Loading transactions...</div>
            ) : !transfersQuery.data?.length ? (
              <div className="text-sm text-slate-400 py-8 text-center">No simulated transfers found.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {transfersQuery.data.slice(0, 5).map((tx) => (
                  <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{tx.description}</div>
                      <div className="text-xs text-slate-500">{formatShortDate(tx.createdAt)}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold tabular-nums text-slate-900">
                        -{formatMinorUnits(tx.amountMinor, tx.currency)}
                      </div>
                      <span
                        className={`inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full border font-medium ${getStatusBadgeClass(
                          tx.status
                        )}`}
                      >
                        {tx.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
