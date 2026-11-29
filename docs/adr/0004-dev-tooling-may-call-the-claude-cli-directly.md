# 4. Dev tooling may call the `claude` CLI directly

Date: 2026-11-28
Status: Accepted

## Context

Specs are split into tickets with GitHub `blocked_by` relationships between them. Running a spec's tickets needs ordering, parallelism, merging and checks. A long-lived agent can orchestrate that, but it loses track over many hours. A script can run the same loop deterministically, and hand each step that needs judgement to a `claude -p` session.

## Decision

- Dev-only tooling under `scripts/` may run the `claude` CLI directly, as `pnpm implement-spec` does. It may also run `gh` and `git`, borrowing the developer's own logins.
- Each session gets a role prompt and a model chosen by the tool.

## Consequences

- The exception covers tooling that runs on a developer's machine and never ships. The Dashboard and its server never call Claude.
- The model names in the tooling are developer-tool choices, not product decisions.
- Sessions run with permission checks bypassed, each in its own git worktree, so the tooling must keep them away from `main` and GitHub writes. The prompts forbid pushing, and the script alone publishes the integration branch.
