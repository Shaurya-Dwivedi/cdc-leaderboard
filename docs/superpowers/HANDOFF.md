# Handoff: Upcoming Opportunities + SPC Retheme

Read this first in a new chat. Then read the spec and the plan. Update the Progress list and the Log at the end of every chat.

- Branch: `feat/opportunities-spc-retheme` (from `main` at `32ca11e`)
- Spec: `docs/superpowers/specs/2026-12-07-opportunities-and-spc-retheme-design.md`
- Plan: `docs/superpowers/plans/2026-12-07-opportunities-and-spc-retheme.md`
- Execution: subagent-driven development (`superpowers:subagent-driven-development`), one task at a time, review after each.

## How to resume

1. `git checkout feat/opportunities-spc-retheme && git log --oneline main..` to see what landed.
2. Find the first unchecked task below and run it from the plan.
3. After each task: tick it here, add a one-line Log entry, commit this file with the task.

## Decisions not obvious from the spec

- Opportunity source is the deployed CSV `https://placements-26.pages.dev/events.csv` (CORS `*`). The GitHub repo `SanchitSlayer/placements-26` is private; the user has access through `gh`.
- The placements maintainer updates the calendar by asking their own Claude to edit `events.csv` directly (no Google Sheet in use). Hence the stable `id` column and a `CLAUDE.md` note in their repo (plan Task 9).
- Their `app.js` reads columns by header name, so adding `id` is safe.
- The SPC site (spc.iitj.ac.in) is JS-rendered; theme values were read with Playwright on 2026-12-07: Inter, white, bronze `#9E6531`, navy `#1D1642`, grey header with centred logo, pill buttons, white soft-shadow cards, dark `#232323` footer strip.
- Assigning to an already-ended opportunity is allowed (the UI hides ended ones anyway).
- Opportunity awards are logged with `created_by` = the admin who assigned the member, even when cron awards them.
- No Co-Authored-By / Generated-with lines in commits or PRs (user preference).
- Nothing is pushed to `placements-26` without the user's explicit OK.

## Progress

- [x] Brainstorm and spec
- [x] Plan
- [ ] Task 1: Assignment model, mock API, client interface
- [ ] Task 2: Supabase schema
- [ ] Task 3: CSV parsing + `useOpportunities`
- [ ] Task 4: Public Upcoming tab
- [ ] Task 5: Admin assign, Completed column, revert
- [ ] Task 6: Simplify ranking tabs, remove countdown and dark mode
- [ ] Task 7: SPC retheme
- [ ] Task 8: README
- [ ] Task 9: placements-26 id column PR (ask before pushing)
- [ ] Final whole-branch review, then PR to `main`

## Log

- 2026-12-07: Brainstormed with the user; spec and plan written and committed. Waiting on the user's plan review.
