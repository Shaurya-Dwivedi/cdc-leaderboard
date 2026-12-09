import { completedGroups } from '../../lib/opportunities';
import { useRevertEntry } from '../../hooks/usePoints';
import type { Assignment } from '../../types';

const state = (a: Assignment) =>
  a.cancelled ? 'Cancelled' : a.reverted ? 'Reverted' : a.status === 'awarded' ? 'Awarded' : 'Pending';

export function CompletedColumn({ assignments }: { assignments: Assignment[] }) {
  const revert = useRevertEntry();
  const groups = completedGroups(assignments);
  return (
    <aside>
      <h2 className="rb-heading border-b border-border pb-2 text-xl">Completed</h2>
      {groups.length === 0 && (
        <p className="mt-3 text-sm text-text-muted">Nothing completed in the last 14 days</p>
      )}
      <ul className="mt-3 space-y-3">
        {groups.map((g) => (
          <li key={g.opportunityId} className="rb-card p-4">
            <p className="font-semibold">{g.title}</p>
            <p className="text-xs text-text-muted">{new Date(g.endsAt).toLocaleDateString()}</p>
            <ul className="mt-2 space-y-1 text-xs">
              {g.rows.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2">
                  <span>{a.memberName} · {a.points} pts · {state(a)}</span>
                  {state(a) === 'Awarded' && (
                    <button type="button" disabled={revert.isPending}
                      onClick={() => revert.mutate(a.awardEntryId!)}
                      className="rounded-full border border-accent px-2.5 py-0.5 text-accent hover:bg-accent hover:text-white disabled:opacity-50 cursor-pointer">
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
