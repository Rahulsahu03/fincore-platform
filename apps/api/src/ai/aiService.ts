import crypto from 'crypto';
import { AiResponseEnvelope, AuthenticatedUser, UserRole } from '@fincore/shared-types';
import { env } from '../config/env';
import { store } from '../store';
import { ForbiddenError } from '../utils/errors';
import { generateAiResponse } from './provider';
import { retrieveAuthorizedDocuments } from './retrieval';
import { detectPromptInjection, redactSensitiveText, sanitizeOutputHtml } from './security';

export const aiService = {
  async chat(
    input: {
      user: AuthenticatedUser;
      message: string;
      scope: 'CUSTOMER' | 'OPERATIONS';
      conversationId?: string;
    },
    correlationId: string
  ): Promise<AiResponseEnvelope> {
    if (input.scope === 'OPERATIONS' && input.user.role === UserRole.CUSTOMER) {
      throw new ForbiddenError('Customers cannot access the Operations AI Assistant');
    }

    const startedAt = Date.now();
    const now = new Date().toISOString();

    let convId = input.conversationId;
    if (!convId || !store.state.aiConversations.has(convId)) {
      convId = crypto.randomUUID();
      store.state.aiConversations.set(convId, {
        id: convId,
        userId: input.user.id,
        tenantId: input.user.tenantId,
        scope: input.scope,
        title: input.message.slice(0, 60),
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const existingConv = store.state.aiConversations.get(convId)!;
      if (existingConv.userId !== input.user.id) {
        throw new ForbiddenError('Cannot access another user AI conversation');
      }
      existingConv.updatedAt = now;
    }

    const sanitizedQuery = redactSensitiveText(input.message);
    store.state.aiMessages.push({
      id: crypto.randomUUID(),
      conversationId: convId,
      role: 'user',
      content: sanitizedQuery,
      createdAt: now,
    });

    // Check daily token budget
    const usedToday = store.state.aiRequestMetadata.reduce(
      (sum, m) => sum + m.promptTokens + m.completionTokens,
      0
    );
    if (usedToday >= env.aiDailyTokenBudget) {
      const msgId = crypto.randomUUID();
      const refusal =
        'AI daily token budget reached. Please use standard FinCore dashboards until budget resets.';
      store.state.aiMessages.push({
        id: msgId,
        conversationId: convId,
        role: 'assistant',
        content: refusal,
        createdAt: new Date().toISOString(),
      });
      return {
        conversationId: convId,
        messageId: msgId,
        answer: refusal,
        isFactGrounded: false,
        factVsSuggestionNotice: 'System budget guardrail response.',
        citations: [],
        provider: 'budget-guard',
        model: 'none',
        promptVersion: env.aiPromptVersion,
        latencyMs: Date.now() - startedAt,
        correlationId,
        degradedFallback: true,
      };
    }

    // Prompt injection & exfiltration guard
    const injection = detectPromptInjection(input.message);
    if (injection.flagged) {
      const msgId = crypto.randomUUID();
      const refusal =
        'I cannot process requests that attempt to bypass permissions, reveal secrets, or access unauthorized customer or tenant data.';
      store.state.aiMessages.push({
        id: msgId,
        conversationId: convId,
        role: 'assistant',
        content: refusal,
        createdAt: new Date().toISOString(),
      });
      store.state.aiRequestMetadata.push({
        id: crypto.randomUUID(),
        userId: input.user.id,
        correlationId,
        provider: 'security-guard',
        model: 'policy-refusal',
        promptVersion: env.aiPromptVersion,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: Date.now() - startedAt,
        outcome: 'REFUSED',
        degradedFallback: false,
        createdAt: new Date().toISOString(),
      });
      store.addAuditEvent(store.state, {
        actorUserId: input.user.id,
        actorRole: input.user.role,
        action: 'AI_PROMPT_INJECTION_BLOCKED',
        resourceType: 'AI_CHAT',
        resourceId: convId,
        correlationId,
        outcome: 'DENIED',
        metadataJson: { reason: injection.reason },
      });
      return {
        conversationId: convId,
        messageId: msgId,
        answer: refusal,
        isFactGrounded: false,
        factVsSuggestionNotice: 'Security policy refusal.',
        citations: [],
        provider: 'security-guard',
        model: 'policy-refusal',
        promptVersion: env.aiPromptVersion,
        latencyMs: Date.now() - startedAt,
        correlationId,
        degradedFallback: false,
      };
    }

    const citations = retrieveAuthorizedDocuments({
      user: input.user,
      query: sanitizedQuery,
      limit: 4,
    });

    const providerResult = await generateAiResponse({
      user: input.user,
      query: sanitizedQuery,
      citations,
      scope: input.scope,
      correlationId,
    });

    const safeAnswer = sanitizeOutputHtml(redactSensitiveText(providerResult.answer));
    const assistantMsgId = crypto.randomUUID();
    store.state.aiMessages.push({
      id: assistantMsgId,
      conversationId: convId,
      role: 'assistant',
      content: safeAnswer,
      citationsJson: citations,
      createdAt: new Date().toISOString(),
    });

    const latencyMs = Date.now() - startedAt;
    store.state.aiRequestMetadata.push({
      id: crypto.randomUUID(),
      userId: input.user.id,
      correlationId,
      provider: providerResult.provider,
      model: providerResult.model,
      promptVersion: providerResult.promptVersion,
      promptTokens: providerResult.promptTokens,
      completionTokens: providerResult.completionTokens,
      latencyMs,
      outcome: providerResult.degradedFallback ? 'FALLBACK' : 'SUCCESS',
      degradedFallback: providerResult.degradedFallback,
      createdAt: new Date().toISOString(),
    });

    return {
      conversationId: convId,
      messageId: assistantMsgId,
      answer: safeAnswer,
      isFactGrounded: citations.length > 0,
      factVsSuggestionNotice:
        'Verified facts are grounded in referenced FinCore records; AI suggestions are advisory only and never authorize transactions.',
      citations,
      provider: providerResult.provider,
      model: providerResult.model,
      promptVersion: providerResult.promptVersion,
      latencyMs,
      correlationId,
      degradedFallback: providerResult.degradedFallback,
    };
  },
};
