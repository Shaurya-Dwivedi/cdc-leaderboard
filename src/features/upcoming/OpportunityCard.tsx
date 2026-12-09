import { useState, type ReactNode } from 'react';
import { formatTimeRange, type Opportunity } from '../../lib/opportunities';
import { cn } from '../../lib/utils';
import type { Assignment } from '../../types';

interface Props {
  opportunity: Opportunity;
  assignments: Assignment[];
  actions?: ReactNode;
  chipAction?: (a: Assignment) => ReactNode;
}

function Logo({ company, url }: { company: string; url: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border text-xs font-semibold uppercase">
        {company.trim().slice(0, 2)}
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      onError={() => setFailed(true)}
      className="h-10 w-10 shrink-0 rounded-lg border border-border object-contain"
    />
  );
}

export function OpportunityCard({ opportunity: o, assignments, actions, chipAction }: Props) {
  const mine = assignments.filter((a) => a.opportunityId === o.id && !a.reverted);
  return (
    <li className={cn('rb-card p-4', o.status === 'tentative' && 'border-dashed border-text-muted')}>
      <div className="flex items-start gap-3">
        <Logo company={o.company} url={o.logoUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('font-semibold', o.status === 'cancelled' && 'line-through text-text-muted')}>
              {o.company}
            </span>
            <span className="rounded-full border border-border px-2 text-[11px] uppercase tracking-wide">{o.process}</span>
            {o.status === 'cancelled' && (
              <span className="rounded-full border border-border px-2 text-[11px] uppercase tracking-wide">Cancelled</span>
            )}
          </div>
          <p className="mt-1 text-xs text-text-muted">
            {formatTimeRange(o)} · {o.venue} · {o.mode}
          </p>
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {mine.length === 0 ? (
          <span className="text-text-muted">Yet to be assigned, ask OC to assign</span>
        ) : (
          mine.map((a) => (
            <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-0.5">
              {a.memberName} · {a.points} pts
              {chipAction?.(a)}
            </span>
          ))
        )}
      </div>
    </li>
  );
}
