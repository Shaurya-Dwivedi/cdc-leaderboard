import { useMemo } from 'react';
import { AnimatePresence } from 'motion/react';
import { RankedRow } from './RankedRow';
import { RowSkeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { splitPodium } from '../../lib/ranking';
import { staggerDelay } from './board/motion';
import type { LeaderboardEntry, LeaderboardScope } from '../../types';

interface RankedListProps {
  entries: LeaderboardEntry[] | undefined;
  isLoading: boolean;
  scope: LeaderboardScope;
  onAwardPoints?: (memberId: string) => void;
}

export function RankedList({ entries, isLoading, scope, onAwardPoints }: RankedListProps) {
  // Everyone the podium does not show (includes members tied into places 1-3)
  const listEntries = useMemo(() => splitPodium(entries).rest, [entries]);

  if (isLoading) {
    return (
      <div className="space-y-1 mt-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <RowSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (!entries || entries.length === 0) {
    return (
      <EmptyState
        icon={null}
        title="No standings yet"
        description="Points haven't been awarded this period. Check back soon!"
      />
    );
  }

  return (
    <div className="mt-4">
      <div>
        <AnimatePresence mode="popLayout">
          {listEntries.map((entry, i) => (
            <RankedRow
              key={entry.memberId}
              entry={entry}
              showWeeklyPoints={scope === 'alltime'}
              onAwardPoints={onAwardPoints}
              enterDelay={staggerDelay(i + 3)}
            />
          ))}
        </AnimatePresence>
      </div>

    </div>
  );
}
