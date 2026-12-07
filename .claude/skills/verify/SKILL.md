---
name: verify
description: Run every CaseBridge check (lint, type-check, tests and builds for client, server and shared, plus ruff, pyright and pytest for the AI service) and report what passed. Use before every commit, before saying a slice or fix is finished, and whenever the user asks to verify, check, or confirm that everything passes.
---

# Verify CaseBridge

These steps mirror `.github/workflows/ci.yml`, so a clean run here should mean a clean run in CI. If you change one, change the other.

## Run

From the repo root. Run every step even if an earlier one fails, so one report shows all the problems.

| #   | Check                   | Command                                               |
| --- | ----------------------- | ----------------------------------------------------- |
| 1   | Lint and formatting     | `npm run lint`                                        |
| 2   | Type-check              | `npm run typecheck`                                   |
| 3   | Server and client tests | `npm test`                                            |
| 4   | Production builds       | `npm run build`                                       |
| 5   | Python lint             | `uv run --directory ai-service ruff check .`          |
| 6   | Python formatting       | `uv run --directory ai-service ruff format --check .` |
| 7   | Python types            | `uv run --directory ai-service pyright`               |
| 8   | Python tests            | `uv run --directory ai-service pytest`                |
| 9   | Browser journeys        | `npm run test:e2e`                                    |

If dependencies changed or a command is missing, run `npm install` and `uv sync --directory ai-service` first.

Only step 9 needs Docker: run `docker compose up -d` first. It starts its own AI service (port 8100, demo bot, no key), API (port 4100) and web app (port 5174) on a separate database, and locally drives the installed Google Chrome.

## When something fails

1. Read the first real error. Later ones are often caused by it.
2. Fix the cause in the code. Do not delete or skip a test, add `eslint-disable`, `# type: ignore` or `# noqa`, or loosen a config just to get a pass. If a rule is truly wrong for a line, explain why in a comment next to the suppression.
3. Formatting failures: `npm run format`, or `uv run --directory ai-service ruff format .`.
4. Run all eight steps again after fixing, because a fix can break an earlier step.

## Before a commit, also check

- No `.env` file, upload, or real client data is staged (`git status`). Only `.env.example` files belong in Git.
- New behaviour has a test. New routes have the tests listed in the `casebridge-api` skill.
- `docs/PLAN.md` still matches if a decision or library changed.

## Report

Give the result of each step, with test counts:

```text
1 lint           pass
2 typecheck      pass
3 tests          pass  (server 20, client 5)
4 build          pass  (client bundle size warning)
5 ruff check     pass
6 ruff format    pass
7 pyright        pass
8 pytest         pass  (4)
9 journeys       pass  (5)
```

Say "everything passes" only when all nine ran and passed. If a step failed or was not run, name it and show the relevant output. Mention warnings once, without treating them as failures.
