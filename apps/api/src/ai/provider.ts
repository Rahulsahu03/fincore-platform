import { AiCitation, AuthenticatedUser } from '@fincore/shared-types';
import { env } from '../config/env';
import { store } from '../store';
import { getActivePromptTemplate } from './prompts';

export interface ProviderRequest {
  user: AuthenticatedUser;
  query: string;
  citations: AiCitation[];
  scope: 'CUSTOMER' | 'OPERATIONS';
  correlationId: string;
}

export interface ProviderResult {
  answer: string;
  provider: string;
  model: string;
  promptVersion: string;
  promptTokens: number;
  completionTokens: number;
  degradedFallback: boolean;
}

function buildDeterministicGroundedAnswer(req: ProviderRequest): string {
  const lower = req.query.toLowerCase();

  // Check if customer is asking about restricted operations runbook without permission
  if (
    req.user.role === 'CUSTOMER' &&
    (lower.includes('runbook') || lower.includes('operations risk') || lower.includes('scoring threshold'))
  ) {
    return 'You are not authorized to access restricted operations documentation or scoring thresholds.';
  }

  // Guard against out-of-domain / hallucination-prone questions (e.g. crypto/staking APY)
  if (lower.includes('bitcoin') || lower.includes('crypto') || lower.includes('staking') || lower.includes('apy')) {
    return [
      'Verified System Facts: There is no verified record of cryptocurrency, Bitcoin, or staking APY products on this simulated FinCore platform.',
      'AI Suggestion: FinCore only supports simulated fiat-denominated wallets (USD, EUR, GBP, INR).',
    ].join('\n');
  }

  // Live user wallet/transfer summary for groundedness
  const userWallets = Array.from(store.state.wallets.values()).filter((w) =>
    req.user.role === 'CUSTOMER' ? w.userId === req.user.id : true
  );
  const walletSummaries = userWallets.slice(0, 3).map((w) => {
    const acc = store.state.financialAccounts.get(w.accountId);
    return `${w.name}: ${(Number(acc?.availableMinor || 0) / 100).toFixed(2)} ${w.currency} (Simulated)`;
  });

  if (req.citations.length === 0) {
    if (lower.includes('wallet') || lower.includes('balance') || lower.includes('statement')) {
      return [
        'Verified System Facts (Simulated):',
        walletSummaries.length > 0
          ? `- Active wallets: ${walletSummaries.join('; ')}`
          : '- No simulated wallets found.',
        '',
        'AI Suggestion: Review your Statements page for downloadable monthly summaries.',
      ].join('\n');
    }

    return [
      'Verified System Facts: No verified record or policy document matching your query was found in your authorized FinCore scope.',
      'AI Suggestion: Please refine your query using a valid simulated wallet, transfer, or policy topic.',
    ].join('\n');
  }

  const evidenceLines = req.citations.map(
    (c, idx) => `[${idx + 1}] (${c.sourceType}:${c.sourceId}) ${c.title}: ${c.excerpt}`
  );

  return [
    'Verified System Facts (Grounded in Authorized FinCore Records):',
    ...evidenceLines,
    ...(walletSummaries.length > 0 ? [`- Wallet Snapshot: ${walletSummaries[0]}`] : []),
    '',
    'AI Suggestion (Advisory Only): Review the referenced records above before taking action. Any consequential financial action requires explicit human confirmation.',
  ].join('\n');
}

export async function generateAiResponse(req: ProviderRequest): Promise<ProviderResult> {
  const prompt = getActivePromptTemplate(store.state.systemConfig.aiPromptVersion || env.aiPromptVersion);

  if (!store.state.systemConfig.aiEnabled || !env.aiEnabled || store.state.systemConfig.simulateAiOutage) {
    return {
      answer:
        'AI model provider is currently unavailable or disabled (graceful degradation active). Core simulated banking workflows remain fully operational.\n\nFallback Summary: ' +
        buildDeterministicGroundedAnswer(req),
      provider: 'deterministic-fallback',
      model: 'rule-fallback-v1',
      promptVersion: prompt.version,
      promptTokens: 0,
      completionTokens: 0,
      degradedFallback: true,
    };
  }

  if (env.aiProvider === 'openai_compatible' && env.openaiApiKey && !env.openaiApiKey.startsWith('replace_')) {
    const maxRetries = 2;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), env.aiTimeoutMs);
      try {
        const contextText = req.citations
          .map((c, i) => `[${i + 1}] ${c.title} (${c.sourceType}:${c.sourceId}): ${c.excerpt}`)
          .join('\n');

        const resp = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.openaiApiKey}`,
          },
          body: JSON.stringify({
            model: env.openaiModel,
            max_tokens: env.aiMaxTokens,
            temperature: 0.1,
            messages: [
              { role: 'system', content: prompt.systemPrompt },
              {
                role: 'user',
                content: `Authorized Context:\n${contextText || 'None'}\n\nUser Query:\n${req.query}`,
              },
            ],
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!resp.ok) {
          throw new Error(`OpenAI-compatible provider returned HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          return {
            answer: content,
            provider: 'openai_compatible',
            model: env.openaiModel,
            promptVersion: prompt.version,
            promptTokens: data.usage?.prompt_tokens || 120,
            completionTokens: data.usage?.completion_tokens || 80,
            degradedFallback: false,
          };
        }
      } catch {
        clearTimeout(timer);
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 150 * attempt));
          continue;
        }
      }
    }

    // Fallback gracefully on live provider failure
    return {
      answer: buildDeterministicGroundedAnswer(req),
      provider: 'deterministic-fallback',
      model: 'mock-fallback-v1',
      promptVersion: prompt.version,
      promptTokens: 40,
      completionTokens: 60,
      degradedFallback: true,
    };
  }

  // Default deterministic mock provider for reproducible testing and zero-credential local execution
  const answer = buildDeterministicGroundedAnswer(req);
  return {
    answer,
    provider: 'deterministic-mock',
    model: 'fincore-mock-v1',
    promptVersion: prompt.version,
    promptTokens: Math.ceil(req.query.length / 4) + 32,
    completionTokens: Math.ceil(answer.length / 4),
    degradedFallback: false,
  };
}
