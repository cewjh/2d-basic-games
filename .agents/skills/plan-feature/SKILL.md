---
name: plan-feature
description: Write and structure an atomic, scope-locked implementation plan under docs/plans/active/ before coding multi-file features.
---

# Plan Feature Skill

## Checklist
1. Read `docs/NOW.md`, `docs/ARCHITECTURE.md`, and `docs/INVARIANTS.md`.
2. Create `docs/plans/active/<NN>-<slug>.md` containing:
   - Objective & Explicit Non-Goals
   - Locked Decisions & Ruled-Out Alternatives
   - Strict File Scope (Create / Modify / Do Not Touch)
   - Exact Technical Contracts & Symbols
   - Atomic Commit Sequence with `[ ]` checkboxes and proof commands
   - Fresh-Session Opener prompt
3. Keep `docs/NOW.md` updated to point to the active plan.
