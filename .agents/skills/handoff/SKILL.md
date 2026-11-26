---
name: handoff
description: Archive completed plans, refresh docs/NOW.md (<60 lines), and prepare a clean Fresh-Session Opener for the next milestone.
---

# Handoff Skill

## Checklist
1. Confirm all checkboxes in the active plan are marked `[x]` and `npm run verify` exits `0`.
2. Move the completed plan from `docs/plans/active/<file>.md` to `docs/plans/archive/<file>.md` (`git mv`).
3. Update `docs/NOW.md` (keep strictly `< 60` lines):
   - Set `Last updated` date and `Current milestone`.
   - Update `Next, in Order` and `Standing Context` links.
   - Include or link the exact Fresh-Session Opener for the next active plan.
4. Commit and push cleanly so the next session starts from a clean working tree.
