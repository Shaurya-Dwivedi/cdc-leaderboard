import { useEffect, useRef, useState } from 'react';
import { CalendarX } from 'lucide-react';
import { useOpportunities } from '../../hooks/useOpportunities';
import { useAssignments, useSyncOpportunities, useUnassign } from '../../hooks/useAssignments';
import { dayLabel, staleSnapshots, type Opportunity } from '../../lib/opportunities';
import { EmptyState, Skeleton } from '../../shared/ui';
import { OpportunityCard } from './OpportunityCard';
import { AssignModal } from './AssignModal';
import { CompletedColumn } from './CompletedColumn';

export function UpcomingTab({ isAdmin }: { isAdmin: boolean }) {
  const { opportunities, isLoading, offline, dataUpdatedAt: oppUpdated } = useOpportunities();
  const { data: assignments = [], dataUpdatedAt: asgUpdated } = useAssignments();
  const unassign = useUnassign();
  const sync = useSyncOpportunities();
  const [assigning, setAssigning] = useState<Opportunity | null>(null);
  const syncedFor = useRef(0);

  // Once per data change: push CSV changes (time, title, cancellation) into pending assignments.
  useEffect(() => {
    if (!isAdmin || !oppUpdated || !asgUpdated || syncedFor.current === oppUpdated) return;
    syncedFor.current = oppUpdated; // one attempt per opportunities update, even if it fails
    const stale = staleSnapshots(assignments, opportunities);
    if (stale.length) sync.mutate(stale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, oppUpdated, asgUpdated]);

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
      </div>
    );
  }

  const groups = new Map<string, typeof opportunities>();
  for (const o of opportunities) groups.set(o.date, [...(groups.get(o.date) ?? []), o]);

  return (
    <div className={isAdmin ? 'grid gap-8 lg:grid-cols-[1fr_320px]' : undefined}>
      <div className="space-y-8">
        {offline && <p className="text-xs text-text-muted">Offline – showing last loaded data</p>}
        {groups.size === 0 && <EmptyState icon={<CalendarX className="h-8 w-8" />} title="No upcoming processes" />}
        {[...groups].map(([date, list]) => (
          <section key={date}>
            <h2 className="rb-heading border-b border-border pb-2 text-xl">{dayLabel(date)}</h2>
            <ul className="mt-3 space-y-3">
              {list.map((o) => (
                <OpportunityCard
                  key={o.id}
                  opportunity={o}
                  assignments={assignments}
                  actions={isAdmin && (
                    <button type="button" onClick={() => setAssigning(o)}
                      className="rounded-full border border-accent px-3 py-1 text-xs font-medium text-accent hover:bg-accent hover:text-white cursor-pointer">
                      Assign
                    </button>
                  )}
                  chipAction={isAdmin ? (a) => a.status === 'pending' && (
                    <button type="button" aria-label={`Unassign ${a.memberName}`} onClick={() => unassign.mutate(a.id)}
                      className="cursor-pointer text-text-muted hover:text-text-primary">×</button>
                  ) : undefined}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {isAdmin && <CompletedColumn assignments={assignments} />}
      {isAdmin && <AssignModal opportunity={assigning} onClose={() => setAssigning(null)} />}
    </div>
  );
}
