---
name: handoff
description: Archive completed plans and refresh docs/NOW.md (<60 lines) as a factual live status snapshot (including next steps and a Fresh-Session Opener only when a next milestone is scheduled).
---

# Handoff Skill

## Checklist
1. Confirm all checkboxes in the active plan are marked `[x]` and `npm run verify` exits `0`.
2. Move the completed plan from `docs/plans/active/<file>.md` to `docs/plans/archive/<file>.md` (`git mv`).
3. Update `docs/NOW.md` (keep strictly `< 60` lines) as a factual live status report:
   - Set `Last updated`, `Current milestone`, `Locked Project Decisions` (if changed), and `Standing Context` links.
   - Include `Next, in Order` and `Fresh-Session Opener` **only** when there is an active plan or an agreed next milestone; when no next milestone is scheduled yet, omit speculative next-step choices and placeholder openers.
4. Commit and push cleanly so the next session starts from a clean working tree.
