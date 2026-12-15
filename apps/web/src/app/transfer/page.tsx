'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { CheckCircle2, Send } from 'lucide-react';
import { CurrencyCode } from '@fincore/shared-types';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/apiClient';
import { formatMinorUnits } from '@/lib/format';

const transferFormSchema = z.object({
  sourceWalletId: z.string().uuid('Select a source wallet'),
  beneficiaryId: z.string().uuid('Select a beneficiary'),
  amountMajor: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter valid amount with up to 2 decimal places'),
  description: z.string().min(2).max(200),
  holdBeforeSettle: z.boolean().default(false),
});

type TransferFormValues = z.infer<typeof transferFormSchema>;

function parseMajorToMinor(val: string): number {
  const [whole, frac = ''] = val.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  return Number(whole) * 100 + Number(paddedFrac);
}

export default function TransferPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => apiRequest<any[]>('/wallets'),
    enabled: Boolean(user),
  });

  const benQuery = useQuery({
    queryKey: ['beneficiaries'],
    queryFn: () => apiRequest<any[]>('/beneficiaries'),
    enabled: Boolean(user),
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<TransferFormValues>({
    resolver: zodResolver(transferFormSchema),
    defaultValues: {
      amountMajor: '50.00',
      description: 'Simulated transfer',
      holdBeforeSettle: false,
    },
  });

  const watchedAmount = watch('amountMajor');
  const previewMinor = /^\d+(\.\d{1,2})?$/.test(watchedAmount || '') ? parseMajorToMinor(watchedAmount) : 0;
  const previewFeeMinor =
    previewMinor > 0 ? Math.max(50, Math.min(5000, Math.floor((previewMinor * 100 + 5000) / 10000))) : 0;

  const transferMutation = useMutation({
    mutationFn: (values: TransferFormValues) => {
      const amountMinor = parseMajorToMinor(values.amountMajor);
      const idempotencyKey = `ui-tx-${crypto.randomUUID()}`;
      return apiRequest<any>('/transfers', {
        method: 'POST',
        idempotencyKey,
        body: JSON.stringify({
          sourceWalletId: values.sourceWalletId,
          beneficiaryId: values.beneficiaryId,
          amountMinor,
          currency: CurrencyCode.USD,
          description: values.description,
          holdBeforeSettle: values.holdBeforeSettle,
        }),
      });
    },
    onSuccess: (data) => {
      setErrorMsg(null);
      setSuccessMsg(
        `Simulated transfer ${data.id.slice(0, 8)} is ${data.status}. Fee: ${formatMinorUnits(data.feeMinor)}.`
      );
      qc.invalidateQueries({ queryKey: ['wallets'] });
      qc.invalidateQueries({ queryKey: ['transfers'] });
      reset();
    },
    onError: (err: Error) => {
      setSuccessMsg(null);
      setErrorMsg(err.message);
    },
  });

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Send Simulated Funds</h1>
          <p className="text-sm text-slate-500">
            Protected by atomic double-entry posting, idempotency keys, and backend balance verification.
          </p>
        </div>

        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={handleSubmit((vals) => transferMutation.mutate(vals))}
          className="bg-white rounded-2xl p-6 border border-slate-200 space-y-5 shadow-sm"
        >
          <div>
            <label htmlFor="sourceWalletId" className="block text-sm font-medium text-slate-700 mb-1">
              Source Simulated Wallet
            </label>
            <select
              id="sourceWalletId"
              {...register('sourceWalletId')}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Select wallet...</option>
              {(walletsQuery.data || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatMinorUnits(w.availableMinor, w.currency)})
                </option>
              ))}
            </select>
            {errors.sourceWalletId && (
              <p className="text-xs text-rose-600 mt-1">{errors.sourceWalletId.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="beneficiaryId" className="block text-sm font-medium text-slate-700 mb-1">
              Verified Beneficiary
            </label>
            <select
              id="beneficiaryId"
              {...register('beneficiaryId')}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Select beneficiary...</option>
              {(benQuery.data || []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.alias} — {b.recipientName} (••••{b.accountNumberLast4})
                </option>
              ))}
            </select>
            {errors.beneficiaryId && (
              <p className="text-xs text-rose-600 mt-1">{errors.beneficiaryId.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="amountMajor" className="block text-sm font-medium text-slate-700 mb-1">
              Amount (USD Simulated)
            </label>
            <input
              id="amountMajor"
              type="text"
              {...register('amountMajor')}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
            {errors.amountMajor && (
              <p className="text-xs text-rose-600 mt-1">{errors.amountMajor.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-slate-700 mb-1">
              Reference / Memo
            </label>
            <input
              id="description"
              type="text"
              {...register('description')}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
            />
            {errors.description && (
              <p className="text-xs text-rose-600 mt-1">{errors.description.message}</p>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" {...register('holdBeforeSettle')} className="rounded border-slate-300" />
            Place funds on Clearing Hold before settling (two-step confirm/cancel)
          </label>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">Transfer Amount:</span>
              <span className="font-medium">{formatMinorUnits(previewMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Simulated Fee (1%, min $0.50):</span>
              <span className="font-medium">{formatMinorUnits(previewFeeMinor)}</span>
            </div>
            <div className="flex justify-between pt-1 border-t border-slate-200 font-semibold text-slate-900">
              <span>Total Ledger Debit:</span>
              <span>{formatMinorUnits(previewMinor + previewFeeMinor)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={transferMutation.isPending}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {transferMutation.isPending ? 'Posting Atomic Transfer...' : 'Submit Simulated Transfer'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
