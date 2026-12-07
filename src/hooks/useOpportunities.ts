import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CONFIG } from '../config';
import { parseOpportunities } from '../lib/opportunities';

const CACHE_KEY = 'cdc-opportunities-csv';

async function fetchCsv(): Promise<{ text: string; offline: boolean }> {
  try {
    const res = await fetch(CONFIG.OPPORTUNITIES_CSV_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    localStorage.setItem(CACHE_KEY, text);
    return { text, offline: false };
  } catch (err) {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) return { text: cached, offline: true };
    throw err;
  }
}

export function useOpportunities() {
  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ['opportunities'],
    queryFn: fetchCsv,
    refetchInterval: 300_000,
  });
  // Re-parse on every fetch so ended events drop out.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opportunities = useMemo(() => (data ? parseOpportunities(data.text) : []), [data, dataUpdatedAt]);
  return { opportunities, isLoading, offline: data?.offline ?? false };
}
