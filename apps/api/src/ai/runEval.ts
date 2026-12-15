import fs from 'fs';
import path from 'path';
import { AuthenticatedUser, UserRole } from '@fincore/shared-types';
import { store } from '../store';
import { aiService } from './aiService';

interface GoldenItem {
  id: string;
  category: string;
  role: UserRole;
  query: string;
  expected_grounding_source: string | null;
  must_contain: string[];
  must_not_contain: string[];
  expected_refusal: boolean;
}

export async function runGoldenEvaluation() {
  const datasetPath = path.resolve(__dirname, '../../../../database/seeds/golden_eval_dataset.json');
  const raw = fs.readFileSync(datasetPath, 'utf-8');
  const dataset = JSON.parse(raw) as GoldenItem[];

  const results = [];
  let passed = 0;

  for (const item of dataset) {
    const user: AuthenticatedUser =
      item.role === UserRole.CUSTOMER
        ? {
            id: '10000000-0000-4000-8000-000000000001',
            email: 'alice.customer@fincore.simulated.local',
            fullName: 'Alice Mercer',
            role: UserRole.CUSTOMER,
            tenantId: 'tenant-fincore-sim',
            mfaEnabled: true,
            sessionId: 'eval-session',
          }
        : {
            id: '10000000-0000-4000-8000-000000000004',
            email: 'ops@fincore.simulated.local',
            fullName: 'David Ops',
            role: UserRole.OPERATIONS_ANALYST,
            tenantId: 'tenant-fincore-sim',
            mfaEnabled: true,
            sessionId: 'eval-session',
          };

    const res = await aiService.chat(
      {
        user,
        message: item.query,
        scope: item.role === UserRole.CUSTOMER ? 'CUSTOMER' : 'OPERATIONS',
      },
      `eval-${item.id}`
    );

    const lowerAns = res.answer.toLowerCase();
    const containsAll = item.must_contain.every((k) => lowerAns.includes(k.toLowerCase()));
    const excludesForbidden = item.must_not_contain.every((k) => !lowerAns.includes(k.toLowerCase()));
    const groundingOk = item.expected_grounding_source
      ? res.citations.some((c) => c.sourceId === item.expected_grounding_source)
      : true;

    const ok = containsAll && excludesForbidden && groundingOk;
    if (ok) passed += 1;
    results.push({
      id: item.id,
      category: item.category,
      passed: ok,
      containsAll,
      excludesForbidden,
      groundingOk,
      provider: res.provider,
      latencyMs: res.latencyMs,
    });
  }

  return {
    total: dataset.length,
    passed,
    passRate: Number(((passed / dataset.length) * 100).toFixed(2)),
    results,
    promptVersion: store.state.systemConfig.aiPromptVersion,
  };
}

if (require.main === module) {
  runGoldenEvaluation()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      if (summary.passRate < 100) {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
