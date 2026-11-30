---
name: git-workflow
description: Follow atomic Conventional Commits, native .githooks verification, and safe push practices for this repository.
---

# Git Workflow Skill

## Checklist
1. Verify hooks are configured: `npm run setup:hooks` (`core.hooksPath` = `.githooks`).
2. Before each atomic commit, run the commit's proof command(s) and check off `[x]` in the active plan.
3. Stage only files belonging to the current commit scope; verify `git status` has no gitignored/custom media leaks.
4. Use Conventional Commits: `<type>(<scope>): <subject>` (types: `feat`, `fix`, `docs`, `chore`, `test`, `refactor`, `perf`, `build`, `ci`).
5. Never bypass `.githooks/pre-commit` (`--no-verify` is forbidden) and never force-push `main`.
6. Pushing to `main` triggers Cloudflare Workers Builds production deploy (`https://2d-basic-games.cewjh-i.workers.dev`), and PRs build Preview URLs — always run `npm run verify` before pushing.
