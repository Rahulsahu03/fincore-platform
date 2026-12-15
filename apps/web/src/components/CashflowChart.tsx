'use client';

import React from 'react';

interface DataPoint {
  label: string;
  amountMinor: number;
  kind: 'CREDIT' | 'DEBIT';
}

export function CashflowChart({ points }: { points: DataPoint[] }) {
  if (points.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
        No simulated transaction activity to chart yet.
      </div>
    );
  }

  const maxVal = Math.max(...points.map((p) => p.amountMinor), 100);

  return (
    <div className="space-y-3" aria-label="Simulated transaction flow chart">
      <div className="flex items-end gap-3 h-40 pt-4 px-2 border-b border-slate-200">
        {points.slice(0, 8).map((pt, idx) => {
          const pct = Math.max(8, Math.round((pt.amountMinor / maxVal) * 100));
          return (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5">
              <div
                title={`${pt.label}: $${(pt.amountMinor / 100).toFixed(2)}`}
                style={{ height: `${pct}%` }}
                className={`w-full max-w-[38px] rounded-t-md transition-all ${
                  pt.kind === 'CREDIT' ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Showing recent {Math.min(points.length, 8)} simulated movements</span>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" /> Credits
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-700 inline-block" /> Debits
          </span>
        </div>
      </div>
    </div>
  );
}
