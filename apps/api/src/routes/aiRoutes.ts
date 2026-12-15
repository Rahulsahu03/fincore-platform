import { Router } from 'express';
import { UserRole } from '@fincore/shared-types';
import { agentApprovalSchema, agentExecuteSchema, aiChatRequestSchema, aiFeedbackSchema } from '@fincore/validation';
import { agentOrchestrator } from '../ai/agentOrchestrator';
import { aiService } from '../ai/aiService';
import { ingestOrReindexDocument, retrieveAuthorizedDocuments, revokeDocument } from '../ai/retrieval';
import { runGoldenEvaluation } from '../ai/runEval';
import { MCP_TOOLS } from '../ai/tools';
import { requireIdempotencyKey } from '../middleware/idempotency';
import { authenticate, requirePermission } from '../middleware/auth';
import { store } from '../store';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const aiRouter = Router();

aiRouter.use(authenticate);

// Conversational grounded AI assistant (JSON or progressive SSE streaming)
aiRouter.post('/chat', async (req, res, next) => {
  try {
    const parsed = aiChatRequestSchema.parse(req.body);
    const envelope = await aiService.chat(
      {
        user: req.user!,
        message: parsed.message,
        scope: parsed.scope,
        conversationId: parsed.conversationId,
      },
      res.locals.requestId
    );

    if (parsed.stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const chunks = envelope.answer.match(/.{1,40}(\s|$)/g) || [envelope.answer];
      for (const chunk of chunks) {
        res.write(`data: ${JSON.stringify({ type: 'token', text: chunk })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ type: 'done', envelope })}\n\n`);
      res.end();
      return;
    }

    return sendSuccess(res, 200, envelope);
  } catch (err) {
    return next(err);
  }
});

aiRouter.get('/conversations', (req, res) => {
  const conversations = Array.from(store.state.aiConversations.values()).filter(
    (c) => c.userId === req.user!.id
  );
  return sendSuccess(res, 200, conversations);
});

aiRouter.get('/conversations/:id/messages', (req, res, next) => {
  try {
    const conv = store.state.aiConversations.get(req.params.id);
    if (!conv) throw new NotFoundError('Conversation not found');
    if (conv.userId !== req.user!.id) throw new ForbiddenError('Access denied');
    const messages = store.state.aiMessages.filter((m) => m.conversationId === conv.id);
    return sendSuccess(res, 200, messages);
  } catch (err) {
    return next(err);
  }
});

aiRouter.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  const citations = q ? retrieveAuthorizedDocuments({ user: req.user!, query: q, limit: 6 }) : [];
  return sendSuccess(res, 200, { query: q, citations });
});

aiRouter.post('/feedback', (req, res, next) => {
  try {
    const parsed = aiFeedbackSchema.parse(req.body);
    const msg = store.state.aiMessages.find((m) => m.id === parsed.messageId);
    if (!msg) throw new NotFoundError('AI message not found');
    const conv = store.state.aiConversations.get(msg.conversationId);
    if (!conv || conv.userId !== req.user!.id) throw new ForbiddenError('Access denied');
    msg.feedbackRating = parsed.rating;
    msg.feedbackNote = parsed.correctionNote;
    return sendSuccess(res, 200, msg);
  } catch (err) {
    return next(err);
  }
});

// MCP-compatible Tool Schema Registry
aiRouter.get('/tools', (_req, res) => {
  const schemas = Object.values(MCP_TOOLS).map((t) => ({
    name: t.name,
    description: t.description,
    mode: t.mode,
    allowedRoles: t.allowedRoles,
    timeoutMs: t.timeoutMs,
    inputSchema: t.jsonSchema,
  }));
  return sendSuccess(res, 200, schemas);
});

// Knowledge Document ingestion & revocation (Platform Admin / Ops)
aiRouter.post('/documents', requirePermission('system:configure'), (req, res) => {
  const result = ingestOrReindexDocument({
    tenantId: req.body.tenantId || req.user!.tenantId,
    ownerUserId: req.body.ownerUserId,
    allowedRoles: req.body.allowedRoles || [UserRole.CUSTOMER],
    sourceType: req.body.sourceType || 'POLICY',
    sourceId: req.body.sourceId,
    title: req.body.title,
    content: req.body.content,
    retentionUntil: req.body.retentionUntil,
  });
  return sendSuccess(res, 201, result);
});

aiRouter.post('/documents/revoke', requirePermission('system:configure'), (req, res) => {
  const revoked = revokeDocument(req.body.sourceType, req.body.sourceId, req.body.tenantId || req.user!.tenantId);
  return sendSuccess(res, 200, { revoked });
});

// Bounded Stateful Agent Workflow
aiRouter.post('/agent/execute', async (req, res, next) => {
  try {
    const idempotencyKey = requireIdempotencyKey(req);
    const parsed = agentExecuteSchema.parse(req.body);
    const result = await agentOrchestrator.startWorkflow({
      user: req.user!,
      ...parsed,
      idempotencyKey,
      correlationId: res.locals.requestId,
    });
    return sendSuccess(res, result.idempotentReplay ? 200 : 201, result);
  } catch (err) {
    return next(err);
  }
});

aiRouter.get('/agent/executions', (req, res) => {
  const isStaff = req.user!.role !== UserRole.CUSTOMER;
  let list = Array.from(store.state.agentExecutions.values());
  if (!isStaff) {
    list = list.filter((e) => e.userId === req.user!.id);
  }
  return sendSuccess(res, 200, list);
});

aiRouter.post('/agent/executions/:id/approve', async (req, res, next) => {
  try {
    const parsed = agentApprovalSchema.parse(req.body);
    const exec = await agentOrchestrator.approveOrRejectExecution({
      executionId: req.params.id,
      approver: req.user!,
      decision: parsed.decision,
      comment: parsed.comment,
      correlationId: res.locals.requestId,
    });
    return sendSuccess(res, 200, exec);
  } catch (err) {
    return next(err);
  }
});

// AI Observability & Golden Evaluation (Platform Admin)
aiRouter.get('/metrics', requirePermission('system:monitor'), (_req, res) => {
  const logs = store.state.aiRequestMetadata;
  const totalRequests = logs.length;
  const fallbacks = logs.filter((l) => l.degradedFallback).length;
  const refusals = logs.filter((l) => l.outcome === 'REFUSED').length;
  const avgLatencyMs =
    totalRequests > 0 ? Math.round(logs.reduce((s, l) => s + l.latencyMs, 0) / totalRequests) : 0;
  return sendSuccess(res, 200, {
    totalRequests,
    fallbacks,
    refusals,
    avgLatencyMs,
    aiEnabled: store.state.systemConfig.aiEnabled,
    simulateAiOutage: store.state.systemConfig.simulateAiOutage,
    promptVersion: store.state.systemConfig.aiPromptVersion,
  });
});

aiRouter.post('/eval/run', requirePermission('system:monitor'), async (_req, res, next) => {
  try {
    const report = await runGoldenEvaluation();
    return sendSuccess(res, 200, report);
  } catch (err) {
    return next(err);
  }
});
