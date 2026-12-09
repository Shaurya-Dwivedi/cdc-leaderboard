# Upcoming Opportunities, simplified public view, SPC retheme

Date: 2026-12-07

## Goal

1. Simplify the public view to four tabs: **This Week**, **All Time**, **Upcoming**, **Hall of Fame**.
2. Add an **Upcoming** tab that lists upcoming placement processes from the `placements-26` calendar, shows who is assigned to each, and lets admins assign members with points. Points are awarded automatically when the process ends (or early via "Mark done"); admins can revert an individual member's award (no-show).
3. Retheme the whole app (public and admin UI) to match spc.iitj.ac.in. Light only.
4. Remove the countdown timer and dark mode.

All existing admin features keep their behaviour.

## Decisions (agreed)

- Hall of Fame tab and the winner popup stay.
- Dark mode and the theme toggle are removed.
- Awards happen automatically at the event end time (cron in Supabase, lazily on read in mock mode); "Mark done" awards early.
- An award lands in the week that is open when it is made (the cron runs every minute, so in practice the week the event ends in).
- The public Upcoming tab shows assigned members with their points. With nobody assigned a card says "Yet to be assigned, ask OC to assign".
- Admins see a **Completed** side column (last 14 days) next to the Upcoming list, with a per-member Revert.
- Ranking tabs keep the podium and one plain ranked list. Removed: search, paging, rank movement arrows, sticky "You are #N" bar. The activity feed is admin-only.

## Opportunity data source

- URL: `https://placements-26.pages.dev/events.csv` (public, `Access-Control-Allow-Origin: *`). Stored as `CONFIG.OPPORTUNITIES_CSV_URL`.
- Columns used: `id`, `date`, `company`, `domain`, `process`, `start`, `end`, `venue`, `mode`, `status`. Header names are normalised as in their `parseEvents` (trim, lowercase, spaces/hyphens to `_`).
- Rows skipped: the `last_updated` meta row, rows without `date` or `company`, `process = Break`, and events whose end has passed.
- Identity: the `id` column. If a row has no `id`, fall back to `date|company|process|n` (n = occurrence count, as their code does).
- Times are IST. `end` missing but `start` present: end = start. No `start`: end = 23:59 IST on the date. `end < start`: crosses midnight (+1 day).
- Status: starts with `cancel` → cancelled, `tentative` → tentative, `resched` → rescheduled, else confirmed.
- Logo: `domain` → `https://www.google.com/s2/favicons?domain=<domain>&sz=64`; `logos/...` path → `https://placements-26.pages.dev/<path>`; otherwise initials.
- Fetched every 5 minutes with TanStack Query. The last successful CSV text is cached in `localStorage`; on fetch failure the cached copy is shown with an "Offline – showing last loaded data" note.

## Data model

New table `opportunity_assignments`:

| column | type | notes |
| --- | --- | --- |
| `id` | text pk | |
| `opportunity_id` | text not null | CSV id |
| `member_id` | text not null → members | |
| `points` | integer not null, > 0 | |
| `title` | text not null | e.g. `Sigmoid · OA` (snapshot) |
| `ends_at` | timestamptz not null | snapshot |
| `cancelled` | boolean not null default false | snapshot |
| `status` | text not null | `pending` \| `awarded` |
| `award_entry_id` | text null → point_entries | set when awarded |
| `created_by`, `created_at` | | |
| unique (`opportunity_id`, `member_id`) | | |

"Reverted" is derived: `status = awarded` and a point entry exists with `reverts_id = award_entry_id`. Unassigning deletes the row (only allowed while `pending`).

Type `Assignment` in `src/types` mirrors the table plus `memberName` and `reverted: boolean`.

New reason category `Opportunity` (added to `ReasonCategory`, `CONFIG.REASON_CATEGORIES`, and the schema check, if any).

## API (ApiClient additions)

- `getAssignments(): Promise<Assignment[]>` – public read. All assignments (table is small).
- `assignMember(input: { opportunityId, memberId, points, title, endsAt }): Promise<Assignment>` – admin. Rejects duplicates and assigning yourself (same rule as `check_cannot_self_award`).
- `unassign(assignmentId): Promise<void>` – admin, pending only.
- `syncOpportunities(items: { opportunityId, title, endsAt, cancelled }[]): Promise<void>` – admin. Updates the snapshot on pending rows only.
- `completeOpportunity(opportunityId): Promise<void>` – admin. Awards all pending, non-cancelled rows now.
- Revert uses the existing `revertEntry(award_entry_id)`.

Supabase: matching `SECURITY DEFINER` RPCs `assign_member`, `unassign_member`, `sync_opportunities` (jsonb array), `complete_opportunity`, and `award_due_opportunities()` (no admin check; called by cron). Shared helper `award_assignment(row, by)` inserts the `point_entries` row (`reason_category = 'Opportunity'`, `note = title`, week = current open week, `created_by` = admin id or the assignment's `created_by` for cron) and sets `status = awarded`, `award_entry_id`. Cron: `select cron.schedule('award-due-opportunities', '* * * * *', 'select award_due_opportunities()')`. RLS: public select, no direct writes. Idempotent like the rest of `schema.sql`.

Mock: same behaviour in `mock.ts`; `award_due` logic runs at the start of every read (`getLeaderboard`, `getAssignments`, `getActivity`, `getAuditLog`).

Award runs once per row: only `pending` rows are awarded, in the same transaction that flips the status.

## UI

### Theme

- Light only. Font Inter (Google Fonts link in `index.html`).
- Colours: background `#FFFFFF`, surface `#F7F7F7`, text `#111111` / muted `#666666`, heading navy `#1D1642`, accent bronze `#9E6531` (hover a little darker), borders `#E5E5E5`.
- Header: light grey bar (`#EBEBEB`-ish) with `logo.png` and a two-line title "CDC Leaderboard / IIT Jodhpur" centred; admin login / admin menu on the right.
- Bronze band under the header holding the page title and the tab pills. Active pill: filled bronze, white text. Inactive: white, bronze text.
- Cards: white, radius ~12px, soft shadow (`0 8px 24px rgba(0,0,0,.06)`), thin `#EEE` border.
- Buttons: pill shape; primary filled bronze, secondary outlined bronze.
- Footer: grey link columns ("CDC IITJ", quick links: SPC site, placements calendar) above a dark `#232323` strip with a copyright line.
- Podium keeps gold/silver/bronze medal tones only for places.
- All admin modals, drawers, the audit log, the rewards panel and the confirm dialog take the same theme.
- Removed: theme toggle, `dark`/`light` class handling and the inline theme script in `index.html`, `CountdownTimer`, `useCountdown`, `CONFIG.URGENCY_THRESHOLD_MS`, `SearchFilter`, `StickyYouBar`, paging. `results-board.css` is rewritten for the new theme.

### Tabs

`?view=weekly|alltime|upcoming|hall-of-fame`.

- **This Week / All Time**: podium + plain ranked list (rank, avatar, name, points). Admins keep the per-row award action and the week close/reopen controls. Activity feed only for admins.
- **Upcoming**: events grouped by day ("Today", "Tomorrow", "Mon, 8 Dec"), sorted by date then start time (no time last). Card: logo/initials, company, process tag, time ("9:30 AM – 5:00 PM" / "From 9:30 AM" / "Time to be announced"), venue, mode, tentative (dashed) / cancelled (struck through) styling. Below: assigned member chips ("Name · 20 pts") or "Yet to be assigned, ask OC to assign".
- **Upcoming, admin**: each card gets an **Assign** button → modal with member picker (excludes already assigned), "+ New member" (existing `addMember`, then assign), points input (default 10), and **Mark done** (confirm dialog). Chips get × to unassign (pending only). On load of the tab the admin client calls `syncOpportunities` for assignments whose snapshot differs from the CSV (missing from CSV = no change).
- **Completed column (admin only)**: on desktop a side column beside the list; on mobile stacked below. Shows opportunities with assignments whose `ends_at` is within the last 14 days or which are awarded within that window, grouped per opportunity: each member with state *Awarded (Revert)*, *Reverted*, or *Cancelled*.
- **Hall of Fame**: unchanged behaviour, new theme. Winner popup unchanged.

## `placements-26` repo changes

One PR on a branch, opened only after the user approves that step.

- `events.csv`: add `id` as the last column; backfill every event row with `YYYYMMDD-company-process` (lowercase, non-alphanumerics → `-`, collapsed), suffix `-2`, `-3` on duplicates. `last_updated` and `Break` rows may leave it empty.
- New `CLAUDE.md` and a README section "Ids (used by the CDC leaderboard)": every event row needs a unique `id`; never change or reuse an id, even when the date or time changes; give new rows a new id in the same format; prefer `status = cancelled` over deleting a row, because the leaderboard links assignments and points to the id.
- `app.js` unchanged (it reads columns by header name).

## Testing

Vitest:
- CSV parsing: quoted fields with commas, id vs fallback key, end-time rules (missing end, no start, midnight crossing), past and Break rows dropped, status mapping.
- Mock awards: due pending row is awarded once; cancelled is not; not-yet-ended is not; `completeOpportunity` awards early; revert marks it reverted and totals drop; unassign rejected when awarded.
- Existing tests keep passing. `npm run build` passes.

Supabase SQL stays untested against a live project; README says so.

## README

Update "What it does" (tabs, Upcoming, assignments, auto award, no countdown, light only), the RPC list, and add the CSV URL to config notes.

## Out of scope

- Editing opportunities from this app (the CSV is the source).
- Notifications.
