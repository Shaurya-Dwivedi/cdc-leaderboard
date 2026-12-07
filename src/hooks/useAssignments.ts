import { useQuery } from '@tanstack/react-query';
import { getApiClient } from '../api/client';
import { CONFIG } from '../config';

export function useAssignments() {
  return useQuery({
    queryKey: ['assignments'],
    queryFn: () => getApiClient().getAssignments(),
    refetchInterval: CONFIG.POLL_INTERVAL_MS,
  });
}
