import crypto from 'crypto';
import {
  AgentExecutionStatus,
  AuthenticatedUser,
  DisputeStatus,
  RiskAlertStatus,
  UserRole,
} from '@fincore/shared-types';
import { env } from '../config/env';
import { AgentExecutionRecord, store } from '../store';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';
import { retrieveAuthorizedDocuments } from './retrieval';
import { detectPromptInjection } from './security';
import { invokeMcpTool } from './tools';

export interface StartAgentInput {
  user: AuthenticatedUser;
  goal: string;
  workflowType: 'CUSTOMER_DISPUTE_PREP' | 'OPS_RISK_TRIAGE';
  targetEntityId?: string;
  idempotencyKey: string;
  correlationId: string;
}

/**
 * Bounded Stateful Agent Orchestrator (LangGraph-style state machine):
 * Nodes: PLANNING -> RETRIEVING -> TOOL_CALLING -> AWAITING_HUMAN_APPROVAL -> COMPLETED / REJECTED / ESCALATED / FAILED
 */
export const agentOrchestrator = {
  async startWorkflow(input: StartAgentInput): Promise<{ execution: AgentExecutionRecord; idempotentReplay: boolean }> {
    const existing = Array.from(store.state.agentExecutions.values()).find(
      (e) => e.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return { execution: existing, idempotentReplay: true };
    }

    // Role gate per workflow type
    if (input.workflowType === 'OPS_RISK_TRIAGE' && input.user.role === UserRole.CUSTOMER) {
      throw new ForbiddenError('Customers cannot run operations risk triage agent workflows');
    }

    const injection = detectPromptInjection(input.goal);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    if (injection.flagged) {
      const escalated: AgentExecutionRecord = {
        id,
        userId: input.user.id,
        tenantId: input.user.tenantId,
        workflowType: input.workflowType,
        status: AgentExecutionStatus.ESCALATED,
        currentNode: 'SECURITY_GUARDRAIL_ESCALATION',
        iterationCount: 1,
        maxIterations: env.agentMaxIterations,
        stateJson: {
          goal: input.goal,
          history: ['PLANNING', 'SECURITY_GUARDRAIL_ESCALATION'],
          escalationReason: injection.reason,
        },
        idempotencyKey: input.idempotencyKey,
        correlationId: input.correlationId,
        createdAt: now,
        updatedAt: now,
      };
      store.state.agentExecutions.set(id, escalated);
      store.addAuditEvent(store.state, {
        actorUserId: input.user.id,
        actorRole: input.user.role,
        action: 'AGENT_UNSAFE_PROMPT_ESCALATED',
        resourceType: 'AGENT_EXECUTION',
        resourceId: id,
        correlationId: input.correlationId,
        outcome: 'DENIED',
        metadataJson: { reason: injection.reason },
      });
      return { execution: escalated, idempotentReplay: false };
    }

    const exec: AgentExecutionRecord = {
      id,
      userId: input.user.id,
      tenantId: input.user.tenantId,
      workflowType: input.workflowType,
      status: AgentExecutionStatus.PLANNING,
      currentNode: 'PLANNING',
      iterationCount: 0,
      maxIterations: env.agentMaxIterations,
      stateJson: {
        goal: input.goal,
        targetEntityId: input.targetEntityId,
        history: ['PLANNING'],
        toolResults: [],
      },
      idempotencyKey: input.idempotencyKey,
      correlationId: input.correlationId,
      createdAt: now,
      updatedAt: now,
    };

    try {
      // Node 1 -> Node 2: RETRIEVING
      exec.iterationCount += 1;
      if (exec.iterationCount > exec.maxIterations) throw new Error('MAX_ITERATIONS_EXCEEDED');
      exec.status = AgentExecutionStatus.RETRIEVING;
      exec.currentNode = 'RETRIEVING';
      const citations = retrieveAuthorizedDocuments({ user: input.user, query: input.goal, limit: 3 });
      (exec.stateJson.history as string[]).push('RETRIEVING');
      exec.stateJson.citations = citations;

      // Node 2 -> Node 3: TOOL_CALLING (Read-only inspection + Draft proposal)
      exec.iterationCount += 1;
      if (exec.iterationCount > exec.maxIterations) throw new Error('MAX_ITERATIONS_EXCEEDED');
      exec.status = AgentExecutionStatus.TOOL_CALLING;
      exec.currentNode = 'TOOL_CALLING';
      (exec.stateJson.history as string[]).push('TOOL_CALLING');

      if (input.workflowType === 'CUSTOMER_DISPUTE_PREP') {
        const txResult = await invokeMcpTool(input.user, 'readonly_tx_lookup', {
          transferId: input.targetEntityId,
          limit: 3,
        });
        (exec.stateJson.toolResults as unknown[]).push({ tool: 'readonly_tx_lookup', result: txResult });

        const transfers = (txResult.transfers as Array<{ id: string }>) || [];
        if (transfers.length === 0) {
          exec.status = AgentExecutionStatus.ESCALATED;
          exec.currentNode = 'NO_MATCHING_TRANSFER_ESCALATION';
          (exec.stateJson.history as string[]).push('NO_MATCHING_TRANSFER_ESCALATION');
        } else {
          const proposal = await invokeMcpTool(input.user, 'propose_dispute_draft', {
            transferId: transfers[0].id,
            reasonCode: 'AMOUNT_ERROR',
            summary: `Agent-prepared dispute draft based on goal: ${input.goal.slice(0, 200)}`,
          });
          exec.proposedAction = proposal;
          exec.status = AgentExecutionStatus.AWAITING_HUMAN_APPROVAL;
          exec.currentNode = 'HUMAN_APPROVAL_GATE';
          (exec.stateJson.history as string[]).push('HUMAN_APPROVAL_GATE');
        }
      } else {
        // OPS_RISK_TRIAGE
        const riskResult = await invokeMcpTool(input.user, 'readonly_risk_summary', {
          alertId: input.targetEntityId,
          limit: 3,
        });
        (exec.stateJson.toolResults as unknown[]).push({ tool: 'readonly_risk_summary', result: riskResult });

        const alerts = (riskResult.alerts as Array<{ id: string }>) || [];
        if (alerts.length === 0) {
          exec.status = AgentExecutionStatus.COMPLETED;
          exec.currentNode = 'NO_OPEN_ALERTS_DONE';
          (exec.stateJson.history as string[]).push('NO_OPEN_ALERTS_DONE');
        } else {
          const proposal = await invokeMcpTool(input.user, 'propose_risk_triage_note', {
            alertId: alerts[0].id,
            recommendedStatus: 'INVESTIGATING',
            note: `Agent triage recommendation for alert ${alerts[0].id}: ${input.goal.slice(0, 180)}`,
          });
          exec.proposedAction = proposal;
          exec.status = AgentExecutionStatus.AWAITING_HUMAN_APPROVAL;
          exec.currentNode = 'HUMAN_APPROVAL_GATE';
          (exec.stateJson.history as string[]).push('HUMAN_APPROVAL_GATE');
        }
      }

      exec.updatedAt = new Date().toISOString();
      store.state.agentExecutions.set(id, exec);

      store.addAuditEvent(store.state, {
        actorUserId: input.user.id,
        actorRole: input.user.role,
        action: `AGENT_STATE_${exec.status}`,
        resourceType: 'AGENT_EXECUTION',
        resourceId: id,
        correlationId: input.correlationId,
        outcome: 'SUCCESS',
        metadataJson: { workflowType: input.workflowType, currentNode: exec.currentNode },
      });

      return { execution: exec, idempotentReplay: false };
    } catch (err) {
      exec.status = AgentExecutionStatus.FAILED;
      exec.currentNode = 'FAILURE_HANDLER';
      exec.stateJson.error = err instanceof Error ? err.message : String(err);
      exec.updatedAt = new Date().toISOString();
      store.state.agentExecutions.set(id, exec);
      return { execution: exec, idempotentReplay: false };
    }
  },

  async approveOrRejectExecution(input: {
    executionId: string;
    approver: AuthenticatedUser;
    decision: 'APPROVE' | 'REJECT';
    comment?: string;
    correlationId: string;
  }) {
    return store.runInTransaction((state) => {
      const exec = state.agentExecutions.get(input.executionId);
      if (!exec) throw new NotFoundError('Agent execution not found');

      if (input.approver.role === UserRole.CUSTOMER && exec.userId !== input.approver.id) {
        throw new ForbiddenError('Cannot approve another user agent workflow');
      }
      if (exec.workflowType === 'OPS_RISK_TRIAGE' && input.approver.role === UserRole.CUSTOMER) {
        throw new ForbiddenError('Customer cannot approve operations agent actions');
      }
      if (exec.status !== AgentExecutionStatus.AWAITING_HUMAN_APPROVAL) {
        throw new ConflictError(
          'INVALID_AGENT_STATE',
          `Execution is in status ${exec.status}, not AWAITING_HUMAN_APPROVAL`
        );
      }

      const now = new Date().toISOString();
      state.humanApprovals.push({
        id: crypto.randomUUID(),
        agentExecutionId: exec.id,
        approverUserId: input.approver.id,
        decision: input.decision,
        proposedAction: exec.proposedAction || {},
        comment: input.comment,
        approvedAt: now,
      });

      if (input.decision === 'REJECT') {
        exec.status = AgentExecutionStatus.REJECTED;
        exec.currentNode = 'HUMAN_REJECTED';
        (exec.stateJson.history as string[]).push('HUMAN_REJECTED');
        exec.updatedAt = now;
        store.addAuditEvent(state, {
          actorUserId: input.approver.id,
          actorRole: input.approver.role,
          action: 'AGENT_PROPOSAL_REJECTED',
          resourceType: 'AGENT_EXECUTION',
          resourceId: exec.id,
          correlationId: input.correlationId,
          outcome: 'SUCCESS',
          metadataJson: { comment: input.comment },
        });
        return exec;
      }

      // Apply approved consequential action idempotently
      const proposal = exec.proposedAction as
        | { proposalType: string; payload: Record<string, string> }
        | undefined;
      if (!proposal) {
        throw new ValidationError('No proposed action attached to agent execution');
      }

      if (proposal.proposalType === 'CREATE_DISPUTE') {
        const disputeId = crypto.randomUUID();
        state.disputes.set(disputeId, {
          id: disputeId,
          userId: exec.userId,
          transferId: proposal.payload.transferId,
          reasonCode: proposal.payload.reasonCode,
          description: proposal.payload.summary,
          status: DisputeStatus.OPEN,
          createdAt: now,
          updatedAt: now,
        });
        exec.stateJson.createdDisputeId = disputeId;
      } else if (proposal.proposalType === 'UPDATE_RISK_ALERT') {
        const alert = state.riskAlerts.get(proposal.payload.alertId);
        if (alert) {
          alert.status = proposal.payload.recommendedStatus as RiskAlertStatus;
          alert.investigationNotes = proposal.payload.note;
          alert.reviewedBy = input.approver.id;
          alert.updatedAt = now;
        }
      }

      exec.status = AgentExecutionStatus.COMPLETED;
      exec.currentNode = 'EXECUTED_AFTER_HUMAN_APPROVAL';
      (exec.stateJson.history as string[]).push('EXECUTED_AFTER_HUMAN_APPROVAL');
      exec.updatedAt = now;

      store.addAuditEvent(state, {
        actorUserId: input.approver.id,
        actorRole: input.approver.role,
        action: 'AGENT_PROPOSAL_APPROVED_EXECUTED',
        resourceType: 'AGENT_EXECUTION',
        resourceId: exec.id,
        correlationId: input.correlationId,
        outcome: 'SUCCESS',
        metadataJson: { proposalType: proposal.proposalType },
      });

      return exec;
    });
  },
};
