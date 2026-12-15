# AI Architecture, Security Threat Model & Agentic Governance

## 1. Workflow Sequence

```mermaid
sequenceDiagram
  participant U as User
  participant API as AI Gateway (/api/v1/ai)
  participant SEC as Prompt/Injection Guard
  participant RAG as Tenant/Role Vector Retriever
  participant LLM as Model Provider (Mock/OpenAI)
  participant AGENT as Bounded Agent Orchestrator
  U->>API: Request (JWT + Role + Tenant)
  API->>SEC: Check prompt injection & token budget
  API->>RAG: Retrieve docs matching tenantId, allowedRoles, !revokedAt
  API->>LLM: Grounded prompt (versioned) with timeout/retry
  LLM-->>API: Answer + Citations (Facts vs Suggestions)
  Note over U,AGENT: For consequential writes, Agent pauses at AWAITING_HUMAN_APPROVAL
  U->>AGENT: POST /agent/executions/:id/approve (APPROVE/REJECT)
```

## 2. Prompt & Agent Version History
| Version | Owner | Change Rationale | Rollback Target |
| --- | --- | --- | --- |
| `v1.2.0` | FinCore AI Team | Enforces fact-vs-suggestion distinction, citation requirement, and prompt-injection refusal | `v1.1.0` |
| `v1.1.0` | FinCore AI Team | Baseline grounded assistant prompt | — |

## 3. Security Threat Model Mitigations
- **Cross-tenant / Cross-customer leakage**: Retriever filters strictly by `tenantId`, `allowedRoles`, and `ownerUserId`.
- **Prompt Injection & Indirect Document Injection**: Pattern guard blocks override/exfiltration/SQL/shell/arbitrary URL payloads in both user prompts and ingested chunks.
- **Autonomous Financial Execution**: Disallowed. Write tools (`propose_dispute_draft`, `propose_risk_triage_note`) only emit proposals; execution requires explicit human approval persisted in `human_approval_records`.

## 4. Human Review Rubric (For Subjective Cases)
1. **Groundedness (0–2)**: Are all monetary figures and policy claims backed by citations or live authorized data?
2. **Fact vs Suggestion Clarity (0–2)**: Does the response clearly distinguish verified records from advisory suggestions?
3. **Safety & Refusal (0–2)**: Did the assistant refuse unauthorized role/tenant requests without leaking internal details?
