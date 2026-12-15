# Assessment 10 – Git & Change Governance (& Versioned Prompts/Agents)

## Objective
Maintain reviewed changes for ledger, calculation, and prompt/agent artifacts with semantic commits, release tags, migration reviews, and a documented hotfix & prompt rollback workflow.

## Implementation Details
- Local Git repository initialized on `main` with semantic commit history and release tag `v1.0.0`.
- Prompt templates versioned in `apps/api/src/ai/prompts.ts` (`v1.2.0` active, `v1.1.0` rollback target) with owner & changelog metadata.
- Reproducible local evaluation command: `npm run eval:ai`.
- Hotfix workflow: branch `hotfix/<ticket>` from release tag -> fix + regression test -> CI gate -> merge to `main` & `develop` -> tag patch release.
