# CodePrep Phase 7N-H — Thin Orchestrator PoC

## Overview
Thin Context Orchestrator PoC evaluates whether composing CodePrep's deterministic structural analysis (`impact`, `inspect`) with bounded candidate deduplication and lazy file content loading provides superior context for AI coding agents.

## Directory Structure
- `scenarios/`: Declarative evaluation scenarios (`scenarios.json`) and ground truth (`gold-sets.json`).
- `src/`:
  - `types.ts`: Internal data models for PoC projection and evaluation metrics.
  - `orchestrator.ts`: `ThinContextOrchestrator` implementation with path guards and token budgets.
  - `metrics.ts`: Deterministic calculation of Coverage, P@k, R@k, nDCG, evidence completeness, phantom edges.
  - `runner.ts`: Multi-run timing and evaluation executor.
  - `runAll.ts`: End-to-end evaluation entry point.
- `tests/`:
  - `orchestrator.test.ts`: Pure unit tests for token estimation, classification, path safety, and chain audits.
  - `orchestratorIntegration.test.ts`: Integration tests with CodePrep containers.

## Execution
```bash
npx ts-node evaluation/orchestrator-poc/src/runAll.ts
```
Outputs are written to external directory `D:/Users/kimur/Downloads/CodePrep-eval/orchestrator-7nh/`.
