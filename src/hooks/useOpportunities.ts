import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CONFIG } from '../config';
import { parseOpportunities } from '../lib/opportunities';

const CACHE_KEY = 'cdc-opportunities-csv';

function readCache(): string | null {
  try { return localStorage.getItem(CACHE_KEY); } catch { return null; }
}

async function fetchCsv(): Promise<{ text: string; offline: boolean }> {
  let text: string;
  try {
    const res = await fetch(CONFIG.OPPORTUNITIES_CSV_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await res.text();
    parseOpportunities(text); // validate before caching (throws on non-events bodies)
  } catch (err) {
    const cached = readCache();
    if (cached) return { text: cached, offline: true };
    throw err;
  }
  try { localStorage.setItem(CACHE_KEY, text); } catch { /* storage full/blocked: still online */ }
  return { text, offline: false };
}

export function useOpportunities() {
  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ['opportunities'],
    queryFn: fetchCsv,
    refetchInterval: 300_000,
  });
  // Re-parse on every fetch so ended events drop out. Text is validated in fetchCsv,
  // but guard anyway: a corrupt cached copy must not crash render.
  const opportunities = useMemo(() => {
    if (!data) return [];
    try { return parseOpportunities(data.text); } catch { return []; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, dataUpdatedAt]);
  return { opportunities, isLoading, offline: data?.offline ?? false, dataUpdatedAt };
}
