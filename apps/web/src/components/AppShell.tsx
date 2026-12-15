'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Bot,
  CreditCard,
  FileText,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Settings,
  ShieldAlert,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { UserRole } from '@fincore/shared-types';
import { useAuth } from '@/context/AuthContext';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isStaff = user && user.role !== UserRole.CUSTOMER;

  const customerNav = [
    { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    { href: '/wallets', label: 'Wallets & Statements', icon: Wallet },
    { href: '/transfer', label: 'Send Money', icon: ArrowLeftRight },
    { href: '/payments', label: 'Top-Up Intents', icon: CreditCard },
    { href: '/beneficiaries', label: 'Beneficiaries', icon: Users },
    { href: '/transactions', label: 'Transactions', icon: FileText },
    { href: '/disputes', label: 'Disputes', icon: AlertTriangle },
    { href: '/notifications', label: 'Notifications', icon: Bell },
    { href: '/assistant', label: 'AI Assistant & Agent', icon: Bot },
    { href: '/settings', label: 'Security & Profile', icon: Settings },
  ];

  const opsNav = [
    { href: '/operations', label: 'Ops Command Center', icon: Activity },
    { href: '/operations/ledger', label: 'Ledger Explorer', icon: Landmark },
    { href: '/operations/reconciliation', label: 'Reconciliation', icon: Scale },
    { href: '/operations/risk', label: 'Risk Alerts', icon: ShieldAlert },
    { href: '/operations/disputes', label: 'Dispute Desk', icon: AlertTriangle },
    { href: '/operations/admin', label: 'Audit & Incidents', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Mandatory Simulated Environment Banner */}
      <div
        role="status"
        className="bg-amber-950 text-amber-100 text-xs px-4 py-1.5 flex items-center justify-between border-b border-amber-800"
      >
        <span className="font-medium tracking-wide">
          SIMULATED FINTECH ENVIRONMENT — All balances, transfers, and payment events are synthetic. No real money.
        </span>
        {user && (
          <span className="hidden sm:inline-block bg-amber-900/70 px-2 py-0.5 rounded text-amber-200 font-mono">
            Role: {user.role}
          </span>
        )}
      </div>

      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-slate-950 text-slate-200 border-r border-slate-800">
          <div className="p-5 border-b border-slate-800">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-emerald-500 flex items-center justify-center text-slate-950 font-bold text-lg">
                FC
              </div>
              <div>
                <div className="font-bold text-white tracking-tight">FinCore</div>
                <div className="text-[11px] text-emerald-400">Simulated Ledger v1.0</div>
              </div>
            </Link>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Banking Portal
            </div>
            {customerNav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                    active
                      ? 'bg-emerald-600/20 text-emerald-300 font-medium'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {isStaff && (
              <>
                <div className="px-3 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Operations & Finance
                </div>
                {opsNav.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                        active
                          ? 'bg-emerald-600/20 text-emerald-300 font-medium'
                          : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </>
            )}
          </nav>

          {user && (
            <div className="p-4 border-t border-slate-800 space-y-2">
              <div className="text-xs text-slate-400 truncate">{user.fullName}</div>
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-xs text-slate-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </aside>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="lg:hidden bg-slate-950 text-white px-4 py-3 flex items-center justify-between">
            <span className="font-bold">FinCore (Simulated)</span>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation menu"
              className="p-1.5 rounded bg-slate-800"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </header>

          {mobileOpen && (
            <div className="lg:hidden bg-slate-900 text-slate-200 p-3 space-y-1 border-b border-slate-800">
              {[...customerNav, ...(isStaff ? opsNav : [])].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="block px-3 py-2 rounded text-sm hover:bg-slate-800"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
