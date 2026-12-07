import { completedGroups } from '../../lib/opportunities';
import { useRevertEntry } from '../../hooks/usePoints';
import type { Assignment } from '../../types';

const state = (a: Assignment) =>
  a.cancelled ? 'Cancelled' : a.reverted ? 'Reverted' : a.status === 'awarded' ? 'Awarded' : 'Pending';

export function CompletedColumn({ assignments, isAdmin }: { assignments: Assignment[]; isAdmin: boolean }) {
  const revert = useRevertEntry();
  const groups = completedGroups(assignments);
  return (
    <aside>
      <h2 className="rb-serif border-b border-text-primary pb-2 text-xl">Completed</h2>
      {groups.length === 0 && (
        <p className="mt-3 text-sm text-text-muted">Nothing completed in the last 14 days</p>
      )}
      <ul className="mt-3 space-y-3">
        {groups.map((g) => (
          <li key={g.opportunityId} className="border border-border p-3">
            <p className="font-semibold">{g.title}</p>
            <p className="text-xs text-text-muted">{new Date(g.endsAt).toLocaleDateString()}</p>
            <ul className="mt-2 space-y-1 text-xs">
              {g.rows.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2">
                  <span>{a.memberName} · {a.points} pts · {state(a)}</span>
                  {isAdmin && state(a) === 'Awarded' && (
                    <button type="button" disabled={revert.isPending}
                      onClick={() => revert.mutate(a.awardEntryId!)}
                      className="border border-border px-2 py-0.5 cursor-pointer">
                      Revert
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </aside>
  );
}
