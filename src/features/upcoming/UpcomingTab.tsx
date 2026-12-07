import { CalendarX } from 'lucide-react';
import { useOpportunities } from '../../hooks/useOpportunities';
import { useAssignments } from '../../hooks/useAssignments';
import { dayLabel } from '../../lib/opportunities';
import { EmptyState, Skeleton } from '../../shared/ui';
import { OpportunityCard } from './OpportunityCard';

// isAdmin is wired up by the admin task (assign / revert controls).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function UpcomingTab(_props: { isAdmin: boolean }) {
  const { opportunities, isLoading, offline } = useOpportunities();
  const { data: assignments = [] } = useAssignments();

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
    <div className="space-y-8">
      {offline && <p className="text-xs text-text-muted">Offline – showing last loaded data</p>}
      {groups.size === 0 && <EmptyState icon={<CalendarX className="h-8 w-8" />} title="No upcoming processes" />}
      {[...groups].map(([date, list]) => (
        <section key={date}>
          <h2 className="rb-serif border-b border-text-primary pb-2 text-xl">{dayLabel(date)}</h2>
          <ul className="mt-3 space-y-3">
            {list.map((o) => <OpportunityCard key={o.id} opportunity={o} assignments={assignments} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
