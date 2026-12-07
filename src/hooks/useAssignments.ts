import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getApiClient } from '../api/client';
import { CONFIG } from '../config';
import type { AssignMemberInput, OpportunitySnapshot } from '../types';

export function useAssignments() {
  return useQuery({
    queryKey: ['assignments'],
    queryFn: () => getApiClient().getAssignments(),
    refetchInterval: CONFIG.POLL_INTERVAL_MS,
  });
}

function useAssignmentMutation<V>(fn: (v: V) => Promise<unknown>, success: string | null, failure: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const k of ['assignments', 'leaderboard', 'activity', 'auditLog']) qc.invalidateQueries({ queryKey: [k] });
      if (success) toast.success(success);
    },
    onError: (e: Error) => toast.error(`${failure}: ${e.message}`),
  });
}

export const useAssignMember = () =>
  useAssignmentMutation((i: AssignMemberInput) => getApiClient().assignMember(i), 'Member assigned', 'Failed to assign');
export const useUnassign = () =>
  useAssignmentMutation((id: string) => getApiClient().unassign(id), 'Assignment removed', 'Failed to unassign');
export const useCompleteOpportunity = () =>
  useAssignmentMutation((id: string) => getApiClient().completeOpportunity(id), 'Points awarded', 'Failed to complete');
export const useSyncOpportunities = () =>
  useAssignmentMutation((items: OpportunitySnapshot[]) => getApiClient().syncOpportunities(items), null, 'Failed to sync');
