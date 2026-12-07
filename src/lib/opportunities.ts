import type { Assignment, OpportunitySnapshot } from '../types';

// Parses the placements calendar CSV (ported from placements-26 app.js). All times are IST.
export type OpportunityStatus = 'confirmed' | 'tentative' | 'cancelled' | 'rescheduled';

export interface Opportunity {
  id: string;
  date: string; // YYYY-MM-DD
  company: string;
  process: string;
  title: string;
  startMin: number | null; // minutes from IST midnight of `date`
  endMin: number | null; // may exceed 1440
  endsAt: string; // ISO UTC
  venue: string;
  mode: string;
  status: OpportunityStatus;
  logoUrl: string | null;
}

const IST_MS = 330 * 60_000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else q = false;
    } else if (c === '"' && field.trim() === '') { field = ''; q = true; }
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

function validDate(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}

function parseDate(s: string): string | null {
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // DD/MM/YYYY
  return m ? validDate(+m[3], +m[2], +m[1]) : null;
}

function parseTime(s: string): number | null {
  const m = s.trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(?:([ap])\.?\s*m\.?)?$/i);
  if (!m) return null;
  let h = +m[1];
  const mi = +m[2];
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
  }
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

function istMs(date: string, mins: number): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 0, mins) - IST_MS;
}

function logoFor(domain: string): string | null {
  if (/^(\.\/)?logos\/[\w.-]+\.(svg|png|jpe?g|webp)$/i.test(domain)) {
    return `https://placements-26.pages.dev/${domain.replace(/^\.\//, '')}`;
  }
  const host = domain.replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').toLowerCase();
  return host ? `https://www.google.com/s2/favicons?domain=${host}&sz=64` : null;
}

export function parseOpportunities(text: string, now: number = Date.now()): Opportunity[] {
  const rows = parseCsv(text);
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  if (!head.includes('date') || !head.includes('company')) {
    throw new Error('Not an events CSV (missing date/company columns)');
  }
  const seen: Record<string, number> = {};
  const out: Opportunity[] = [];
  for (const r of rows.slice(1)) {
    if ((r[0] ?? '').trim().toLowerCase() === 'last_updated') continue;
    const o: Record<string, string> = {};
    head.forEach((h, j) => { o[h] = (r[j] ?? '').trim(); });
    const date = parseDate(o.date ?? '');
    if (!date || !o.company) continue;
    const process = o.process ?? '';
    // Count before any filter so fallback ids stay stable (and match upstream) as rows end.
    const base = `${date}|${o.company}|${process}`;
    seen[base] = (seen[base] ?? 0) + 1;
    if (process.toLowerCase() === 'break') continue;

    const startMin = parseTime(o.start ?? '');
    let endMin: number | null = null;
    if (startMin != null) {
      endMin = parseTime(o.end ?? '') ?? startMin;
      if (endMin < startMin) endMin += 1440; // crosses midnight
    }
    const endsMs = istMs(date, endMin ?? 23 * 60 + 59);
    if (endsMs <= now) continue;

    const st = (o.status ?? '').toLowerCase();
    out.push({
      id: o.id || `${base}|${seen[base]}`,
      date,
      company: o.company,
      process,
      title: process ? `${o.company} · ${process}` : o.company,
      startMin,
      endMin,
      endsAt: new Date(endsMs).toISOString(),
      venue: o.venue ?? '',
      mode: o.mode ?? '',
      status: st.startsWith('cancel') ? 'cancelled' : st.startsWith('tentative') ? 'tentative'
        : st.startsWith('resched') ? 'rescheduled' : 'confirmed',
      logoUrl: logoFor(o.domain ?? ''),
    });
  }
  return out.sort((a, b) =>
    a.date.localeCompare(b.date) || (a.startMin ?? Infinity) - (b.startMin ?? Infinity));
}

function fmt(min: number): string {
  const m = min % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}

export function formatTimeRange(o: Pick<Opportunity, 'startMin' | 'endMin'>): string {
  if (o.startMin == null) return 'Time to be announced';
  if (o.endMin == null) return `From ${fmt(o.startMin)}`;
  if (o.endMin === o.startMin) return fmt(o.startMin);
  return `${fmt(o.startMin)} – ${fmt(o.endMin)}`;
}

// Pending assignments whose stored snapshot differs from the CSV. Opportunities gone from the CSV are skipped.
export function staleSnapshots(assignments: Assignment[], opps: Opportunity[]): OpportunitySnapshot[] {
  const byId = new Map(opps.map((o) => [o.id, o]));
  const out = new Map<string, OpportunitySnapshot>();
  for (const a of assignments) {
    const o = byId.get(a.opportunityId);
    if (a.status !== 'pending' || !o) continue;
    const cancelled = o.status === 'cancelled';
    if (a.title !== o.title || Date.parse(a.endsAt) !== Date.parse(o.endsAt) || a.cancelled !== cancelled) {
      out.set(o.id, { opportunityId: o.id, title: o.title, endsAt: o.endsAt, cancelled });
    }
  }
  return [...out.values()];
}

export interface CompletedGroup { opportunityId: string; title: string; endsAt: string; rows: Assignment[] }

export function completedGroups(assignments: Assignment[], now: number = Date.now(), days = 14): CompletedGroup[] {
  const cutoff = now - days * 86_400_000;
  const groups = new Map<string, CompletedGroup>();
  for (const a of assignments) {
    const end = Date.parse(a.endsAt);
    if (end < cutoff || (end > now && a.status !== 'awarded')) continue;
    const g = groups.get(a.opportunityId) ?? { opportunityId: a.opportunityId, title: a.title, endsAt: a.endsAt, rows: [] };
    g.rows.push(a);
    groups.set(a.opportunityId, g);
  }
  return [...groups.values()].sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt));
}

export function dayLabel(date: string, now: number = Date.now()): string {
  const today = new Date(now + IST_MS).toISOString().slice(0, 10);
  const tomorrow = new Date(now + IST_MS + 86_400_000).toISOString().slice(0, 10);
  if (date === today) return 'Today';
  if (date === tomorrow) return 'Tomorrow';
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
