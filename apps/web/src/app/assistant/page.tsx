'use client';

import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Send, Square, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { AiResponseEnvelope, UserRole } from '@fincore/shared-types';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/context/AuthContext';
import { API_BASE, apiRequest, getStoredAccessToken } from '@/lib/apiClient';
import { getStatusBadgeClass } from '@/lib/format';

export default function AssistantPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [lastEnvelope, setLastEnvelope] = useState<AiResponseEnvelope | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agentGoal, setAgentGoal] = useState('Prepare a dispute draft for my recent invoice transfer');
  const abortRef = useRef<AbortController | null>(null);

  const isStaff = user && user.role !== UserRole.CUSTOMER;

  const executionsQuery = useQuery({
    queryKey: ['agent-executions'],
    queryFn: () => apiRequest<any[]>('/ai/agent/executions'),
    enabled: Boolean(user),
  });

  async function handleAskStream(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setError(null);
    setStreamingText('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = getStoredAccessToken();
      const res = await fetch(`${API_BASE}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          conversationId,
          message: prompt,
          scope: isStaff ? 'OPERATIONS' : 'CUSTOMER',
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error('AI assistant request failed');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const ev of events) {
          if (!ev.startsWith('data: ')) continue;
          const parsed = JSON.parse(ev.slice(6));
          if (parsed.type === 'token') {
            setStreamingText((prev) => prev + parsed.text);
          } else if (parsed.type === 'done') {
            setLastEnvelope(parsed.envelope);
            setConversationId(parsed.envelope.conversationId);
          }
        }
      }
      setPrompt('');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('Response generation cancelled by user.');
      } else {
        setError(err?.message || 'AI error');
      }
    } finally {
      setIsStreaming(false);
    }
  }

  const feedbackMutation = useMutation({
    mutationFn: (rating: 'HELPFUL' | 'INCORRECT') =>
      apiRequest('/ai/feedback', {
        method: 'POST',
        body: JSON.stringify({ messageId: lastEnvelope!.messageId, rating }),
      }),
  });

  const runAgentMutation = useMutation({
    mutationFn: () =>
      apiRequest('/ai/agent/execute', {
        method: 'POST',
        idempotencyKey: `ui-agent-${crypto.randomUUID()}`,
        body: JSON.stringify({
          goal: agentGoal,
          workflowType: isStaff ? 'OPS_RISK_TRIAGE' : 'CUSTOMER_DISPUTE_PREP',
        }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agent-executions'] }),
  });

  const approveAgentMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE' | 'REJECT' }) =>
      apiRequest(`/ai/agent/executions/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment: `Reviewed via UI by ${user?.email}` }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agent-executions'] });
      qc.invalidateQueries({ queryKey: ['disputes'] });
    },
  });

  return (
    <AppShell>
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Grounded AI Assistant */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-emerald-600" />
              <h1 className="text-lg font-bold text-slate-900">FinCore Grounded AI Assistant</h1>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
              {isStaff ? 'OPERATIONS SCOPE' : 'CUSTOMER SCOPE'}
            </span>
          </div>

          <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
            Responses cite authorized records only and clearly separate verified facts from AI suggestions.
            AI never executes financial transfers autonomously.
          </p>

          {error && <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-xs">{error}</div>}

          <div className="flex-1 min-h-[220px] bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3 overflow-y-auto">
            {streamingText ? (
              <div className="whitespace-pre-wrap text-sm text-slate-800">{streamingText}</div>
            ) : (
              <div className="text-sm text-slate-400">
                Ask about your simulated balances, transfer reversal policy, or risk guidelines...
              </div>
            )}

            {lastEnvelope && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-[11px] text-slate-500">
                  Provider: <code>{lastEnvelope.provider}</code> · Prompt: <code>{lastEnvelope.promptVersion}</code> ·
                  Latency: {lastEnvelope.latencyMs}ms
                  {lastEnvelope.degradedFallback && ' · FALLBACK ACTIVE'}
                </div>

                {lastEnvelope.citations.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700">Evidence Citations:</div>
                    {lastEnvelope.citations.map((c) => (
                      <div key={c.documentId} className="text-xs p-2 rounded bg-white border border-slate-200">
                        <span className="font-medium text-emerald-700">
                          [{c.sourceType}:{c.sourceId}] {c.title}
                        </span>{' '}
                        — {c.excerpt}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => feedbackMutation.mutate('HELPFUL')}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-slate-300 hover:bg-emerald-50"
                  >
                    <ThumbsUp className="h-3 w-3" /> Helpful
                  </button>
                  <button
                    type="button"
                    onClick={() => feedbackMutation.mutate('INCORRECT')}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-slate-300 hover:bg-rose-50"
                  >
                    <ThumbsDown className="h-3 w-3" /> Flag Inaccurate
                  </button>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleAskStream} className="flex gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask FinCore AI..."
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-sm"
              >
                <Square className="h-3.5 w-3.5" /> Cancel
              </button>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
              >
                <Send className="h-4 w-4" /> Ask
              </button>
            )}
          </form>
        </div>

        {/* Bounded Stateful Agent + Human-in-the-Loop Approval */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Bounded Stateful Agent & Human Approval</h2>
            <p className="text-xs text-slate-500">
              Runs explicit graph nodes (PLANNING → RETRIEVING → TOOL_CALLING → HUMAN_APPROVAL_GATE).
              Consequential actions pause until you explicitly approve or reject.
            </p>
          </div>

          <div className="flex gap-2">
            <input
              value={agentGoal}
              onChange={(e) => setAgentGoal(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <button
              onClick={() => runAgentMutation.mutate()}
              disabled={runAgentMutation.isPending}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
            >
              Run Agent
            </button>
          </div>

          <div className="space-y-3 max-h-[420px] overflow-y-auto">
            {(executionsQuery.data || []).map((ex) => (
              <div key={ex.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-600">{ex.workflowType}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border ${getStatusBadgeClass(ex.status)}`}>
                    {ex.status}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  Node: <strong>{ex.currentNode}</strong> · Iterations: {ex.iterationCount}/{ex.maxIterations}
                </div>
                {ex.proposedAction && (
                  <pre className="text-[11px] bg-white p-2 rounded border border-slate-200 overflow-x-auto">
                    {JSON.stringify(ex.proposedAction, null, 2)}
                  </pre>
                )}
                {ex.status === 'AWAITING_HUMAN_APPROVAL' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => approveAgentMutation.mutate({ id: ex.id, decision: 'APPROVE' })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 text-white text-xs font-medium"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve & Execute
                    </button>
                    <button
                      onClick={() => approveAgentMutation.mutate({ id: ex.id, decision: 'REJECT' })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-rose-600 text-white text-xs font-medium"
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
