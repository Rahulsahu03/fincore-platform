import crypto from 'crypto';
import { AuthenticatedUser, AiCitation, UserRole } from '@fincore/shared-types';
import { computeDeterministicEmbedding, cosineSimilarity, store } from '../store';
import { detectDocumentInjection } from './security';

export interface RetrievalQuery {
  user: AuthenticatedUser;
  query: string;
  limit?: number;
}

export function retrieveAuthorizedDocuments({ user, query, limit = 4 }: RetrievalQuery): AiCitation[] {
  const queryVec = computeDeterministicEmbedding(query);
  const now = Date.now();
  const isStaff = user.role !== UserRole.CUSTOMER;

  const candidates: Array<{ score: number; citation: AiCitation }> = [];

  for (const doc of store.state.knowledgeDocs.values()) {
    // 1. Strict tenant isolation
    if (doc.tenantId !== user.tenantId) continue;

    // 2. Revocation & retention enforcement
    if (doc.revokedAt) continue;
    if (doc.retentionUntil && new Date(doc.retentionUntil).getTime() <= now) continue;

    // 3. Role-based access check
    if (!doc.allowedRoles.includes(user.role)) continue;

    // 4. Customer-level ownership isolation (customers cannot retrieve other customers' records)
    if (!isStaff && doc.ownerUserId && doc.ownerUserId !== user.id) continue;

    // 5. Indirect prompt injection filter on retrieved documents
    if (detectDocumentInjection(doc.content)) continue;

    const sim = cosineSimilarity(queryVec, doc.embedding);
    // Boost exact keyword overlap for deterministic relevance
    const lowerQ = query.toLowerCase();
    const lowerDoc = `${doc.title} ${doc.content}`.toLowerCase();
    const keywords = lowerQ.split(/\s+/).filter((w) => w.length > 3);
    const overlap = keywords.filter((w) => lowerDoc.includes(w)).length;
    const score = Number((sim * 0.6 + Math.min(0.4, overlap * 0.12)).toFixed(4));

    if (score > 0.1) {
      candidates.push({
        score,
        citation: {
          documentId: doc.id,
          sourceType: doc.sourceType,
          sourceId: doc.sourceId,
          title: doc.title,
          excerpt: doc.content.slice(0, 400),
          score,
        },
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit).map((c) => c.citation);
}

export function ingestOrReindexDocument(input: {
  tenantId: string;
  ownerUserId?: string;
  allowedRoles: UserRole[];
  sourceType: string;
  sourceId: string;
  title: string;
  content: string;
  retentionUntil?: string;
}) {
  const contentHash = crypto.createHash('sha256').update(input.content).digest('hex');
  const existing = Array.from(store.state.knowledgeDocs.values()).find(
    (d) => d.tenantId === input.tenantId && d.sourceType === input.sourceType && d.sourceId === input.sourceId
  );

  if (existing && existing.contentHash === contentHash && !existing.revokedAt) {
    return { document: existing, reindexed: false };
  }

  const id = existing?.id || crypto.randomUUID();
  const doc = {
    id,
    tenantId: input.tenantId,
    ownerUserId: input.ownerUserId,
    allowedRoles: input.allowedRoles,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    title: input.title,
    content: input.content,
    contentHash,
    embeddingVersion: 'det-v1',
    embedding: computeDeterministicEmbedding(`${input.title} ${input.content}`),
    retentionUntil: input.retentionUntil,
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  store.state.knowledgeDocs.set(id, doc);
  return { document: doc, reindexed: true };
}

export function revokeDocument(sourceType: string, sourceId: string, tenantId: string): boolean {
  for (const doc of store.state.knowledgeDocs.values()) {
    if (doc.tenantId === tenantId && doc.sourceType === sourceType && doc.sourceId === sourceId) {
      doc.revokedAt = new Date().toISOString();
      return true;
    }
  }
  return false;
}
