# Upcoming Opportunities + SPC Retheme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a public Upcoming tab fed by the placements-26 CSV with admin member assignment and automatic point awards, simplify the ranking tabs, remove the countdown and dark mode, and retheme the app to match spc.iitj.ac.in.

**Architecture:** Opportunities are read client-side from `https://placements-26.pages.dev/events.csv`; only assignments live in our store (`opportunity_assignments` in Supabase, an array in the mock). Awards are ordinary `point_entries` rows (reason `Opportunity`) created by a minute cron (Supabase) or lazily on read (mock), so the existing revert, totals and audit log work unchanged. UI is restyled by replacing the theme tokens and `results-board.css`, not by rewriting components.

**Tech Stack:** React 19, Vite, TypeScript, Tailwind v4, TanStack Query, Supabase (Postgres, pg_cron), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-opportunities-and-spc-retheme-design.md`

## Global Constraints

- CSV URL: `https://placements-26.pages.dev/events.csv`, refetch every 5 minutes, last good text cached in `localStorage` key `cdc-opportunities-csv`.
- All event times are IST (UTC+5:30, no DST).
- Colours: bg `#FFFFFF`, surface `#F7F7F7`, text `#111111`, muted `#666666`, heading navy `#1D1642`, accent bronze `#9E6531`, border `#E5E5E5`, footer strip `#232323`. Font Inter only. Light only.
- Unassigned copy, exact: `Yet to be assigned, ask OC to assign`.
- Offline copy, exact: `Offline – showing last loaded data`.
- New reason category, exact: `Opportunity`.
- Tab URL values: `weekly`, `alltime`, `upcoming`, `hall-of-fame`.
- Completed window: 14 days.
- Default points in the assign modal: 10.
- Mock state keeps its storage key `cdc-mock-state-v1`; new `assignments` field loads as `[]` when absent.
- Commits: conventional prefix, no Co-Authored-By / Generated-with lines (user preference).
- `npm test` and `npm run build` must pass at the end of every task from Task 1 on.

## Review Focus

1. **Admin assigns themselves.** The ledger forbids self-awards, so the cron would fail forever. Expect: `assignMember` rejects with `Admins are not permitted to award points to themselves`. Test in Task 1.
2. **Two reads racing / repeated reads after an event ends.** Expect exactly one award entry per assignment. Test in Task 1.
3. **No open week when an award comes due** (week closed, not reopened). Expect: assignment stays `pending` and is awarded on a later read once a week is open; nothing throws. Guard in Task 1 Step 3 and Task 2 `award_assignment`; the reachable case (award after a week rolls over lands in the new open week) is tested in Task 1.
4. **CSV from Google/Windows tooling: BOM, CRLF, quoted commas, trailing blank line.** Expect: parsed the same as clean input. Test in Task 2.
5. **Opportunity removed from the CSV after assignment.** Expect: snapshot left unchanged (no sync call for it); it still awards at its stored end. Test in Task 5 (`staleSnapshots`).

---

### Task 1: Assignment model, mock API and client interface

**Files:**
- Modify: `src/types/index.ts` (add types, add `'Opportunity'` to `ReasonCategory`)
- Modify: `src/config/index.ts` (add `'Opportunity'` to `REASON_CATEGORIES`, add `OPPORTUNITIES_CSV_URL`)
- Modify: `src/api/client.ts` (interface)
- Modify: `src/api/mock.ts` (state, persistence, methods, lazy award)
- Modify: `src/api/supabase.ts` (RPC-backed methods; SQL comes in Task 2)
- Test: `src/api/assignments.test.ts`

**Interfaces:**
- Produces (types):
  ```ts
  export type AssignmentStatus = 'pending' | 'awarded';
  export interface Assignment {
    id: string; opportunityId: string; memberId: string; memberName: string;
    points: number; title: string; endsAt: string; cancelled: boolean;
    status: AssignmentStatus; awardEntryId?: string; reverted: boolean;
    createdBy: string; createdAt: string;
  }
  export interface AssignMemberInput { opportunityId: string; memberId: string; points: number; title: string; endsAt: string }
  export interface OpportunitySnapshot { opportunityId: string; title: string; endsAt: string; cancelled: boolean }
  ```
- Produces (ApiClient):
  ```ts
  getAssignments(): Promise<Assignment[]>;
  assignMember(input: AssignMemberInput): Promise<Assignment>;
  unassign(assignmentId: string): Promise<void>;
  syncOpportunities(items: OpportunitySnapshot[]): Promise<void>;
  completeOpportunity(opportunityId: string): Promise<void>;
  ```
- Supabase method → RPC/table: `getAssignments` selects view `opportunity_assignments_view` (snake_case columns mirroring `Assignment`, incl. `member_name`, `reverted`); `assignMember` → `assign_member(p_opportunity_id, p_member_id, p_points, p_title, p_ends_at)`; `unassign` → `unassign_member(p_id)`; `syncOpportunities` → `sync_opportunities(p_items jsonb)` with items as `{opportunity_id, title, ends_at, cancelled}`; `completeOpportunity` → `complete_opportunity(p_opportunity_id)`.

- [ ] **Step 1: Write the failing tests** in `src/api/assignments.test.ts`. Use the `localStorage` stub + `vi.resetModules()` + dynamic `import('./mock')` pattern from `src/api/mockPersist.test.ts` in a `beforeEach`. Current admin is `m-1`; use members `m-4`, `m-5`. `past = new Date(Date.now() - 60_000).toISOString()`, `future = new Date(Date.now() + 86_400_000).toISOString()`.

  ```ts
  it('awards a due assignment once, on read', async () => {
    const api = new MockApiClient();
    const a = await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 15, title: 'Acme · OA', endsAt: past });
    expect(a.status).toBe('pending');
    const [l1] = await Promise.all([api.getAssignments(), api.getAssignments()]);
    const log = await api.getAuditLog();
    const awards = log.filter((e) => e.reasonCategory === 'Opportunity' && e.memberId === 'm-4');
    expect(awards).toHaveLength(1);
    expect(awards[0]).toMatchObject({ delta: 15, note: 'Acme · OA', createdBy: 'm-1' });
    expect(l1.find((x) => x.id === a.id)).toMatchObject({ status: 'awarded', awardEntryId: awards[0].id, reverted: false, memberName: expect.any(String) });
  });
  it('does not award future or cancelled assignments', ...)   // future endsAt -> pending; past + syncOpportunities({cancelled:true}) -> pending, no entry
  it('completeOpportunity awards early', ...)                // future endsAt, completeOpportunity('o1') -> awarded, entry exists
  it('revert marks reverted and removes the points', ...)    // award, revertEntry(awardEntryId), getAssignments -> reverted true; weekly leaderboard total for m-4 back to before
  it('rejects duplicate and self assignment', ...)           // second assign same opp+member -> /already assigned/; memberId 'm-1' -> 'Admins are not permitted to award points to themselves'
  it('unassign only while pending', ...)                     // pending -> removed from getAssignments; awarded -> rejects /already awarded/
  it('sync updates pending snapshots only', ...)             // future pending: sync new title/endsAt -> reflected; awarded row unchanged
  it('awards into the week open at award time', ...)          // assign past endsAt, closeWeek(open id) first, then getAssignments: entry.weekId === (await api.getCurrentWeek()).week.id
  ```
  The "no open week" branch (skip, stay pending) is covered by the guard in Step 3 and by the Supabase function; do not add test-only exports to reach it.

- [ ] **Step 2: Run** `npx vitest run src/api/assignments.test.ts` — Expected: FAIL (`assignMember is not a function`).

- [ ] **Step 3: Implement.**
  - Types and config as in Interfaces. Add `'Opportunity'` to `REASON_CATEGORIES` before `'Other'`.
  - `CONFIG.OPPORTUNITIES_CSV_URL = 'https://placements-26.pages.dev/events.csv'`.
  - Mock: module-level `let assignments: StoredAssignment[] = []` (stored shape = `Assignment` minus `memberName` and `reverted`, which are derived on read). Load `state.assignments ?? []`; include in `persist()`. Add the five methods; wrap `assignMember`, `unassign`, `syncOpportunities`, `completeOpportunity` in the constructor's persist list.
  - `function awardDue(now = Date.now()): boolean` (module-private): for each `pending`, not `cancelled`, `Date.parse(endsAt) <= now` row, if an open week exists push a `PointEntry` `{ reasonCategory: 'Opportunity', delta: points, note: title, createdBy: row.createdBy, weekId: open.id }` and set `status = 'awarded'`, `awardEntryId`. Synchronous (no `await` inside), which makes concurrent reads safe. Return whether anything changed; callers `persist()` when true. Call it at the start of `getLeaderboard`, `getAssignments`, `getActivity`, `getAuditLog`.
  - `completeOpportunity(id)` awards every pending, non-cancelled row for that id now via the same helper (extract `awardRow(row, open)`); throws `No open week. Reopen a week first.` if none open.
  - `assignMember` validates: member exists, `Number.isInteger(points) && points > 0`, not `currentAdminId`, no existing row for (opportunityId, memberId) → `Member is already assigned to this opportunity`.
  - `unassign` throws `Assignment already awarded; revert it instead` when awarded.
  - `syncOpportunities` updates `title`, `endsAt`, `cancelled` only on `pending` rows matching `opportunityId`.
  - Supabase: implement the five methods per the Interfaces mapping, following the existing `supabase.rpc(...)` / `if (error) throw new Error(error.message)` style; add `mapAssignment`.

- [ ] **Step 4: Run** `npm test` then `npm run build` — Expected: all pass.

- [ ] **Step 5: Commit** `feat: opportunity assignments with automatic awards (mock + client)`

---

### Task 2: Supabase schema for assignments

**Files:**
- Modify: `supabase/schema.sql`

**Interfaces:**
- Consumes: RPC names and parameters from Task 1's Interfaces block; existing `require_admin()`, `point_entries`, `weeks`.
- Produces: table `opportunity_assignments`, view `opportunity_assignments_view`, functions `award_assignment(p_id text) returns void`, `assign_member`, `unassign_member`, `sync_opportunities`, `complete_opportunity`, `award_due_opportunities() returns integer`, cron job `award-due-opportunities`.

- [ ] **Step 1: Add the table** after the `reward_tiers` table, columns exactly as the spec's Data model table; `id text primary key default ('oa-' || replace(uuid_generate_v4()::text, '-', ''))`; `status text not null default 'pending' check (status in ('pending','awarded'))`; `points integer not null check (points > 0)`; `created_by text not null references members(id)`; `created_at timestamptz default now()`; `unique (opportunity_id, member_id)`; `check (member_id != created_by)`. Enable RLS and add `"Allow public read on opportunity_assignments"` select policy, matching the existing blocks.
- [ ] **Step 2: Add the view** `opportunity_assignments_view with (security_invoker = true)`: all table columns plus `m.name as member_name` and `exists (select 1 from point_entries r where r.reverts_id = a.award_entry_id) as reverted`.
- [ ] **Step 3: Add the functions** (all `language plpgsql security definer set search_path = public`, `create or replace`):
  - `award_assignment(p_id)`: lock the row `for update`; return if not `pending` or `cancelled`; pick the open week as `award_points` does; if none, return (stays pending); insert the `point_entries` row (`reason_category 'Opportunity'`, `note = title`, `created_by = row.created_by`); update `status`, `award_entry_id`.
  - `assign_member(...)`: `require_admin()`; reject self (`Admins are not permitted to award points to themselves`) and points ≤ 0; insert with `created_by = admin`; unique violation surfaces as `Member is already assigned to this opportunity`. Return the row.
  - `unassign_member(p_id)`: `require_admin()`; delete where `id = p_id and status = 'pending'`; if no row, raise `Assignment already awarded; revert it instead`.
  - `sync_opportunities(p_items jsonb)`: `require_admin()`; `update ... from jsonb_to_recordset(p_items) as x(opportunity_id text, title text, ends_at timestamptz, cancelled boolean) where status = 'pending'`.
  - `complete_opportunity(p_opportunity_id)`: `require_admin()`; raise `No open week. Reopen a week first.` if none open; `perform award_assignment(id)` for each pending row of that opportunity.
  - `award_due_opportunities()`: loop pending, not cancelled, `ends_at <= now()` rows, `perform award_assignment(id)`; return count.
- [ ] **Step 4: Schedule** next to the existing cron line: `select cron.schedule('award-due-opportunities', '* * * * *', 'select award_due_opportunities()');`
- [ ] **Step 5: Verify** the file is still idempotent by inspection (every statement is `if not exists` / `create or replace` / `drop policy if exists` before `create policy`, as in the existing file). If a local Postgres is available (`psql --version`), run the file twice against a scratch DB; otherwise note "SQL not executed" in the commit body. `npm run build` passes.
- [ ] **Step 6: Commit** `feat: supabase schema for opportunity assignments and award cron`

---

### Task 3: CSV parsing and the opportunities hook

**Files:**
- Create: `src/lib/opportunities.ts`
- Create: `src/hooks/useOpportunities.ts`
- Test: `src/lib/__tests__/opportunities.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type OpportunityStatus = 'confirmed' | 'tentative' | 'cancelled' | 'rescheduled';
  export interface Opportunity {
    id: string; date: string /* YYYY-MM-DD */; company: string; process: string; title: string; // `${company} · ${process}` or company
    startMin: number | null; endMin: number | null; // minutes from IST midnight of `date`; endMin may exceed 1440
    endsAt: string; // ISO UTC
    venue: string; mode: string; status: OpportunityStatus; logoUrl: string | null;
  }
  export function parseCsv(text: string): string[][];
  export function parseOpportunities(text: string, now?: number): Opportunity[]; // filtered + sorted
  export function formatTimeRange(o: Opportunity): string;
  export function dayLabel(date: string, now?: number): string; // 'Today' | 'Tomorrow' | 'Mon, 8 Dec'
  export function useOpportunities(): { opportunities: Opportunity[]; isLoading: boolean; offline: boolean };
  ```

- [ ] **Step 1: Write the failing tests.** `now` fixed at `Date.parse('2026-12-07T06:30:00Z')` (12:00 IST, Monday).
  ```ts
  const head = 'date,company,domain,process,start,end,venue,mode,eligibility,status,notes,time_updated,id';
  it('uses the id column, else date|company|process|n', ...)        // row with id 'x1' -> id 'x1'; two id-less identical rows -> '2026-12-08|Acme|OA|1' and '...|2'
  it('computes endsAt in IST', ...)                                 // 2026-12-08 09:30-17:00 -> '2026-12-08T11:30:00.000Z'; start only 09:30 -> '2026-12-08T04:00:00.000Z'; no start -> '2026-12-08T18:29:00.000Z'; 22:00-01:00 -> '2026-12-08T19:30:00.000Z'
  it('drops ended, Break and last_updated rows', ...)               // 2026-12-07 08:00-11:00 dropped; 2026-12-07 13:00 kept; Break dropped; 'last_updated,...' row dropped; 2026-12-06 dropped
  it('maps status', ...)                                             // 'Cancelled'->cancelled, 'tentative'->tentative, 'Rescheduled'->rescheduled, ''->confirmed
  it('handles BOM, CRLF, quoted commas, trailing blank line', ...)  // '﻿' + rows joined '\r\n' + '\r\n'; venue '"LHC 1, Room 2"' -> 'LHC 1, Room 2'
  it('sorts by date then start, no-time last', ...)
  it('formats times', ...)  // '9:30 AM – 5:00 PM', 'From 9:30 AM', '9:30 AM' (same start/end), 'Time to be announced'
  it('labels days', ...)    // '2026-12-07' -> 'Today', '2026-12-08' -> 'Tomorrow', '2026-12-10' -> 'Thu, 10 Dec'
  it('builds logo urls', ...) // domain 'deloitte.com' -> 'https://www.google.com/s2/favicons?domain=deloitte.com&sz=64'; 'logos/nav.svg' -> 'https://placements-26.pages.dev/logos/nav.svg'; '' -> null
  ```
- [ ] **Step 2: Run** `npx vitest run src/lib/__tests__/opportunities.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/lib/opportunities.ts`. Port `parseCSV`, `parseDate`, `parseTime` and the field rules from their `app.js` (`parseEvents`, lines 104-135 of the upstream file; fetch with `gh api repos/SanchitSlayer/placements-26/contents/app.js -H "Accept: application/vnd.github.raw"`), keeping only the fields in `Opportunity`. Header normalisation: trim, lowercase, `[\s-]+` → `_`; strip a leading BOM before parsing. IST math: `Date.UTC(y, m-1, d, 0, mins) - 330*60_000`. Filter `Date.parse(endsAt) > now` and `process.toLowerCase() !== 'break'`. Use plain arithmetic, not `date-fns-tz`.
- [ ] **Step 4: Implement** `useOpportunities` with `useQuery({ queryKey: ['opportunities'], refetchInterval: 300_000 })`. `queryFn`: `fetch(CONFIG.OPPORTUNITIES_CSV_URL, { cache: 'no-store' })`; on `ok` store text in `localStorage['cdc-opportunities-csv']` and return `{ text, offline: false }`; on any failure return `{ text: cached, offline: true }` or throw if no cache. Parse in the hook with the current time so ended events drop out between fetches.
- [ ] **Step 5: Run** `npm test` and `npm run build` — Expected: pass.
- [ ] **Step 6: Commit** `feat: parse placements calendar CSV into opportunities`

---

### Task 4: Public Upcoming tab

**Files:**
- Create: `src/hooks/useAssignments.ts`
- Create: `src/features/upcoming/UpcomingTab.tsx`
- Create: `src/features/upcoming/OpportunityCard.tsx`
- Modify: `src/pages/LeaderboardPage.tsx` (TABS + content switch)

**Interfaces:**
- Consumes: `useOpportunities`, `dayLabel`, `formatTimeRange`, `Opportunity` (Task 3); `getApiClient().getAssignments()`, `Assignment` (Task 1).
- Produces:
  ```ts
  export function useAssignments(): UseQueryResult<Assignment[]>; // queryKey ['assignments'], refetchInterval CONFIG.POLL_INTERVAL_MS
  export function UpcomingTab(props: { isAdmin: boolean }): JSX.Element;
  export function OpportunityCard(props: { opportunity: Opportunity; assignments: Assignment[]; actions?: ReactNode; chipAction?: (a: Assignment) => ReactNode }): JSX.Element;
  ```

- [ ] **Step 1:** Add `{ id: 'upcoming', label: 'Upcoming' }` to `TABS` between All Time and Hall of Fame; widen the tab id type; render `<UpcomingTab isAdmin={isAdmin} />` for `activeTab === 'upcoming'`.
- [ ] **Step 2:** `UpcomingTab` groups `opportunities` by `date` with a `dayLabel` heading per group. Loading → existing `Skeleton`; zero events → existing `EmptyState` with `No upcoming processes`. `offline` → a muted line with the exact offline copy.
- [ ] **Step 3:** `OpportunityCard`: logo `<img>` (falls back to 2-letter initials on `onError` or `logoUrl === null`), company, process tag, `formatTimeRange`, venue, mode. `tentative` → dashed border; `cancelled` → struck-through company and a `Cancelled` tag. Assigned chips `Name · N pts` from `assignments.filter(a => a.opportunityId === o.id)`; none → the exact unassigned copy. Render `actions` in the card header and `chipAction(a)` inside each chip when given (Task 5 uses both).
- [ ] **Step 4: Verify** in the browser: `npm run dev`, open `/?view=upcoming` with Playwright, screenshot to `.playwright-mcp/upcoming.png`, confirm real events from the live CSV render grouped by day with the unassigned copy. `npm test`, `npm run build` pass.
- [ ] **Step 5: Commit** `feat: public Upcoming tab from placements calendar`

---

### Task 5: Admin assignment, Completed column, revert

**Files:**
- Modify: `src/lib/opportunities.ts` (two pure helpers)
- Modify: `src/hooks/useAssignments.ts` (mutations)
- Create: `src/features/upcoming/AssignModal.tsx`
- Create: `src/features/upcoming/CompletedColumn.tsx`
- Modify: `src/features/upcoming/UpcomingTab.tsx`
- Test: `src/lib/__tests__/opportunities.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1 client methods, `useRevertEntry` from `src/hooks/usePoints.ts`, `useAddMember` / `useMembers` from `src/hooks/useMembers.ts`, `Modal`, `ConfirmDialog` from `src/shared/ui`.
- Produces:
  ```ts
  export function staleSnapshots(assignments: Assignment[], opps: Opportunity[]): OpportunitySnapshot[];
  export interface CompletedGroup { opportunityId: string; title: string; endsAt: string; rows: Assignment[] }
  export function completedGroups(assignments: Assignment[], now?: number, days?: number): CompletedGroup[]; // newest first
  export function useAssignMember(), useUnassign(), useCompleteOpportunity(), useSyncOpportunities(); // invalidate ['assignments'], ['leaderboard'], ['activity'], ['auditLog']; toasts like usePoints.ts
  ```

- [ ] **Step 1: Write failing tests.**
  ```ts
  it('staleSnapshots returns only pending rows whose CSV data changed', ...) // pending w/ different endsAt -> 1 item {opportunityId,title,endsAt,cancelled}; awarded row with changed data -> ignored; same data -> ignored; two pending rows same opp -> one item
  it('staleSnapshots ignores opportunities missing from the CSV', ...)       // pending row with opp not in list -> []
  it('completedGroups keeps last 14 days of ended or awarded rows', ...)     // endsAt 2 days ago -> in; 15 days ago -> out; future but awarded (Mark done) -> in; future pending -> out; grouped by opportunityId, newest endsAt first
  ```
- [ ] **Step 2: Run** the test file — Expected: FAIL.
- [ ] **Step 3: Implement** the two helpers and the four mutation hooks.
- [ ] **Step 4: `AssignModal`** props `{ opportunity: Opportunity | null; onClose(): void }`. Member `<select>` of members not already assigned to it, plus a last option `+ New member` that reveals a name input; points `<input type="number" min=1>` default 10; **Assign** button (new member: `addMember` then `assignMember`). Below, a **Mark done** button behind `ConfirmDialog` ("Award points to everyone assigned now?") calling `completeOpportunity`, shown only when the opportunity has pending assignments.
- [ ] **Step 5: `UpcomingTab` admin wiring.** When `isAdmin`: pass `actions` = Assign button opening `AssignModal`; `chipAction` = `×` calling `unassign` for `pending` chips. Layout: `lg:grid-cols-[1fr_320px]` with `CompletedColumn` on the right, stacked below on mobile. On assignments + opportunities both loaded, run `staleSnapshots` once per data change (`useEffect` keyed on the two `dataUpdatedAt` values) and call `syncOpportunities` when non-empty.
- [ ] **Step 6: `CompletedColumn`** renders `completedGroups(assignments)`: title, end date; per row the member name, points and state: `cancelled` → `Cancelled`; `reverted` → `Reverted`; `awarded` → `Awarded` + **Revert** button (`useRevertEntry().mutate(a.awardEntryId!)`, invalidate `['assignments']` too); `pending` (ended but no open week) → `Pending`. Empty → `Nothing completed in the last 14 days`.
- [ ] **Step 7: Verify** in the browser as admin (mock login accepts any credentials): assign a member to a live event, see the chip publicly after logout, Mark done, see it in Completed, Revert, see `Reverted` and the weekly total drop. Screenshot `.playwright-mcp/upcoming-admin.png`. `npm test`, `npm run build` pass.
- [ ] **Step 8: Commit** `feat: admins assign members to opportunities, completed column with revert`

---

### Task 6: Simplify ranking tabs, remove countdown and dark mode

**Files:**
- Modify: `src/pages/LeaderboardPage.tsx`
- Modify: `src/features/leaderboard/RankedList.tsx`, `src/features/leaderboard/RankedRow.tsx`
- Modify: `src/config/index.ts` (drop `URGENCY_THRESHOLD_MS`, `SHOW_PUBLIC_FEED`)
- Modify: `index.html` (drop theme script, Martian Mono / Schibsted / Young Serif / JetBrains Mono font links, dark body classes)
- Delete: `src/features/countdown/CountdownTimer.tsx`, `src/hooks/useCountdown.ts`, `src/features/leaderboard/SearchFilter.tsx`, `src/features/leaderboard/StickyYouBar.tsx`

- [ ] **Step 1:** Delete the listed files; remove every import/usage (grep `CountdownTimer|useCountdown|SearchFilter|StickyYouBar|URGENCY_THRESHOLD_MS|SHOW_PUBLIC_FEED|toggleTheme|classList`). Keep `useCurrentWeek` (admin close/reopen still needs `currentWeek`; `serverOffset` stays for `isReopened`).
- [ ] **Step 2:** Replace the countdown notice section with a one-line muted note: `Week N · resets Sunday 23:59 IST` (or the reopened text as today).
- [ ] **Step 3:** `RankedList`: render every entry after the podium in one list (no search, no paging). `RankedRow`: remove the movement column/arrows and the `delta`/`previousRank` display; keep the admin award action.
- [ ] **Step 4:** Render `<ActivityFeed />` only when `isAdmin`; when not admin the aside shows only the Weekly Rewards block.
- [ ] **Step 5:** Remove theme state, the toggle button, `Sun`/`Moon` imports and the `html.light` block from `src/index.css`.
- [ ] **Step 6: Verify** `npm test`, `npm run build` pass; grep from Step 1 returns nothing.
- [ ] **Step 7: Commit** `refactor: simplify ranking tabs; remove countdown, search, paging and dark mode`

---

### Task 7: SPC retheme

**Files:**
- Modify: `src/index.css` (theme tokens)
- Rewrite: `src/pages/results-board.css`
- Modify: `src/pages/LeaderboardPage.tsx` (header, bronze band with pill tabs, footer)
- Modify as needed for hard-coded dark colours: `src/shared/ui/*.tsx`, `src/features/admin/*.tsx`, `src/features/hall-of-fame/*.tsx`, `src/features/leaderboard/*.tsx`, `src/features/upcoming/*.tsx`

- [ ] **Step 1: Tokens** in `src/index.css` `@theme`: `--color-surface: #FFFFFF; --color-surface-card: #FFFFFF; --color-surface-secondary: #F7F7F7; --color-accent: #9E6531; --color-accent-hover: #87552A; --color-navy: #1D1642; --color-text-primary: #111111; --color-text-muted: #666666; --color-border: #E5E5E5;` keep gold/silver/bronze/positive/negative; `--font-display` and `--font-body` both `'Inter', sans-serif`.
- [ ] **Step 2: Find hard-coded dark styling:** `grep -rnE "#0A0A0B|#141416|#1E1E22|#FF4D4F|#FAFAF8|bg-black|text-white|white/|black/" src` and replace each with the token classes (`bg-surface-card`, `text-text-primary`, `border-border`, `bg-accent text-white` for primary buttons, etc.).
- [ ] **Step 3: `results-board.css`:** rewrite `.rb` component classes for the SPC look: `.rb-btn` = pill (`border-radius: 999px`), outlined bronze; `.rb-btn-primary` = filled bronze, white text; `.rb-card` = white, `border-radius: 12px`, `border: 1px solid #EEE`, `box-shadow: 0 8px 24px rgba(0,0,0,.06)`; headings (`.rb-serif` → rename usages to `.rb-heading`) Inter 600 navy. Drop serif/mono font references.
- [ ] **Step 4: Page chrome** in `LeaderboardPage.tsx`: header bar `bg-[#EBEBEB]` with `src/assets/logo.png` (h-10) and two lines `CDC Leaderboard` / `IIT Jodhpur` centred, admin login / admin name + Sign out on the right. Below it a bronze band (`bg-accent`, white text) holding the page title and the tab pills (active: `bg-white text-accent`; inactive: `border border-white/70 text-white`). Footer: light section with `CDC IITJ` and links `SPC IIT Jodhpur` → `https://spc.iitj.ac.in/`, `Placement calendar` → `https://placements-26.pages.dev/`; then a `bg-[#232323]` strip, white text, `© CDC, IIT Jodhpur 2026`.
- [ ] **Step 5: Verify** with Playwright at 1280px and 390px wide: `/?view=weekly`, `alltime`, `upcoming`, `hall-of-fame`, and as admin each modal (Award, Bulk, Add Member, Audit Log, Rewards, Assign) — screenshots under `.playwright-mcp/`. Check: no dark surfaces left, text readable (muted on white ≥ 4.5:1), tabs scroll horizontally on mobile. `npm test`, `npm run build` pass.
- [ ] **Step 6: Commit** `feat: retheme to match the SPC IIT Jodhpur site`

---

### Task 8: README

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** Update "What it does": four tabs (`?view=weekly|alltime|upcoming|hall-of-fame`); Upcoming reads `CONFIG.OPPORTUNITIES_CSV_URL` every 5 minutes with offline fallback; admins assign members with points; automatic award at event end (cron `award-due-opportunities` / on read in mock), Mark done, revert from the Completed column; no countdown; light theme only. Remove countdown, search, sticky bar, rank movement and theme lines. Add the new RPCs to the RPC list. Add to "Not built": opportunities are not editable here (the CSV is the source); a deleted CSV row still awards at its stored end time. Note the new SQL is untested on a live project like the rest.
- [ ] **Step 2: Commit** `docs: README for opportunities and retheme`

---

### Task 9: placements-26 id column (other repo — needs the user's OK before pushing)

**Files (in a fresh clone of `SanchitSlayer/placements-26`, outside this repo, e.g. the scratchpad):**
- Modify: `events.csv`
- Create: `CLAUDE.md`
- Modify: `README.md`

- [ ] **Step 1:** Clone, branch `add-event-ids`. Append `id` to the header; for every event row (not `last_updated`, not `Break`) set `id = YYYYMMDD-<company>-<process>` lowercased, non-alphanumerics → `-`, collapsed and trimmed; suffix `-2`, `-3` on duplicates. Do it with a short script; leave every other cell byte-identical (check with `git diff --word-diff`).
- [ ] **Step 2:** Verify their site still parses it: open `index.html` locally with Playwright (or `npx serve`) and confirm events render, no console errors.
- [ ] **Step 3:** Verify ours reads it: run `parseOpportunities` from Task 3 on the new file (a one-off `npx vitest` snippet or node script) and confirm ids come from the column.
- [ ] **Step 4:** `CLAUDE.md` + README section "Ids (used by the CDC leaderboard)" with the rules from the spec: unique `id` per event row; never change or reuse; new rows get a new id in the same format; prefer `status = cancelled` over deleting because the leaderboard links assignments and points to the id.
- [ ] **Step 5:** Commit. **Stop and ask the user** before `git push` / `gh pr create`. On OK, open the PR with a body explaining why.
