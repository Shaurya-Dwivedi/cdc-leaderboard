import { describe, it, expect } from 'vitest';
import { parseOpportunities, formatTimeRange, dayLabel, staleSnapshots, completedGroups } from '../opportunities';
import type { Assignment } from '../../types';

const now = Date.parse('2026-12-07T06:30:00Z'); // 12:00 IST Monday
const head = 'date,company,domain,process,start,end,venue,mode,eligibility,status,notes,time_updated,id';
const row = (o: Partial<Record<string, string>>) =>
  [o.date ?? '2026-12-08', o.company ?? 'Acme', o.domain ?? '', o.process ?? 'OA', o.start ?? '', o.end ?? '',
    o.venue ?? '', '', '', o.status ?? '', '', '', o.id ?? ''].join(',');
const parse = (...rows: string[]) => parseOpportunities([head, ...rows].join('\n'), now);

describe('parseOpportunities', () => {
  it('uses the id column, else date|company|process|n', () => {
    expect(parse(row({ id: 'x1' }))[0].id).toBe('x1');
    expect(parse(row({}), row({})).map((o) => o.id)).toEqual(['2026-12-08|Acme|OA|1', '2026-12-08|Acme|OA|2']);
  });
  it('keeps fallback ids stable when an earlier duplicate has ended', () => {
    const r = parse(
      row({ date: '2026-12-07', start: '08:00', end: '11:00' }),
      row({ date: '2026-12-07', start: '13:00' }),
    );
    expect(r.map((o) => o.id)).toEqual(['2026-12-07|Acme|OA|2']);
  });
  it('computes endsAt in IST', () => {
    expect(parse(row({ start: '09:30', end: '17:00' }))[0].endsAt).toBe('2026-12-08T11:30:00.000Z');
    expect(parse(row({ start: '09:30' }))[0].endsAt).toBe('2026-12-08T04:00:00.000Z');
    expect(parse(row({}))[0].endsAt).toBe('2026-12-08T18:29:00.000Z');
    expect(parse(row({ start: '22:00', end: '01:00' }))[0].endsAt).toBe('2026-12-08T19:30:00.000Z');
  });
  it('drops ended, Break and last_updated rows', () => {
    const r = parse(
      row({ date: '2026-12-07', start: '08:00', end: '11:00', company: 'Ended' }),
      row({ date: '2026-12-07', start: '13:00', company: 'Kept' }),
      row({ process: 'Break', company: 'Brk' }),
      'last_updated,2026-12-07 10:00',
      row({ date: '2026-12-06', company: 'Old' }),
    );
    expect(r.map((o) => o.company)).toEqual(['Kept']);
  });
  it('maps status', () => {
    const r = parse(
      row({ status: 'Cancelled', company: 'A' }), row({ status: 'tentative', company: 'B' }),
      row({ status: 'Rescheduled', company: 'C' }), row({ status: '', company: 'D' }),
    );
    expect(r.map((o) => o.status)).toEqual(['cancelled', 'tentative', 'rescheduled', 'confirmed']);
  });
  it('handles BOM, CRLF, quoted commas, trailing blank line', () => {
    const text = '﻿' + [head, row({ venue: '"LHC 1, Room 2"' })].join('\r\n') + '\r\n';
    const r = parseOpportunities(text, now);
    expect(r).toHaveLength(1);
    expect(r[0].venue).toBe('LHC 1, Room 2');
  });
  it('sorts by date then start, no-time last', () => {
    const r = parse(
      row({ company: 'N' }), row({ company: 'L', start: '15:00' }),
      row({ company: 'E', start: '09:00' }), row({ company: 'D', date: '2026-12-09', start: '08:00' }),
    );
    expect(r.map((o) => o.company)).toEqual(['E', 'L', 'N', 'D']);
  });
  it('builds logo urls', () => {
    expect(parse(row({ domain: 'deloitte.com' }))[0].logoUrl).toBe('https://www.google.com/s2/favicons?domain=deloitte.com&sz=64');
    expect(parse(row({ domain: 'logos/nav.svg' }))[0].logoUrl).toBe('https://placements-26.pages.dev/logos/nav.svg');
    expect(parse(row({}))[0].logoUrl).toBeNull();
  });
});

describe('formatting', () => {
  const o = (startMin: number | null, endMin: number | null) => ({ startMin, endMin }) as never;
  it('formats times', () => {
    expect(formatTimeRange(o(570, 1020))).toBe('9:30 AM – 5:00 PM');
    expect(formatTimeRange(o(570, null))).toBe('From 9:30 AM');
    expect(formatTimeRange(o(570, 570))).toBe('9:30 AM');
    expect(formatTimeRange(o(null, null))).toBe('Time to be announced');
  });
  it('labels days', () => {
    expect(dayLabel('2026-12-07', now)).toBe('Today');
    expect(dayLabel('2026-12-08', now)).toBe('Tomorrow');
    expect(dayLabel('2026-12-10', now)).toBe('Thu, 10 Dec');
  });
});

const asg = (o: Partial<Assignment>): Assignment => ({
  id: 'a', opportunityId: 'o1', memberId: 'm', memberName: 'M', points: 10, title: 'Acme · OA',
  endsAt: '2026-12-08T11:30:00.000Z', cancelled: false, status: 'pending', reverted: false,
  createdBy: 'x', createdAt: '', ...o,
});

describe('staleSnapshots', () => {
  const opp = parse(row({ id: 'o1', start: '09:30', end: '17:00' }));
  it('returns only pending rows whose CSV data changed', () => {
    expect(staleSnapshots([asg({ endsAt: '2026-12-08T10:00:00.000Z' }), asg({ id: 'b' })], opp)).toEqual([
      { opportunityId: 'o1', title: 'Acme · OA', endsAt: '2026-12-08T11:30:00.000Z', cancelled: false },
    ]);
    expect(staleSnapshots([asg({ endsAt: '2026-12-01T00:00:00.000Z', status: 'awarded' })], opp)).toEqual([]);
    expect(staleSnapshots([asg({})], opp)).toEqual([]);
    expect(staleSnapshots([asg({ endsAt: '2026-12-08T11:30:00+00:00' })], opp)).toEqual([]);
  });
  it('ignores opportunities missing from the CSV', () => {
    expect(staleSnapshots([asg({ opportunityId: 'gone' })], opp)).toEqual([]);
  });
});

describe('completedGroups', () => {
  const day = 86_400_000;
  const iso = (ms: number) => new Date(now + ms).toISOString();
  it('keeps last 14 days of ended or awarded rows', () => {
    const g = completedGroups([
      asg({ id: '1', opportunityId: 'a', endsAt: iso(-2 * day) }),
      asg({ id: '2', opportunityId: 'a', endsAt: iso(-2 * day) }),
      asg({ id: '3', opportunityId: 'old', endsAt: iso(-15 * day) }),
      asg({ id: '4', opportunityId: 'fut', endsAt: iso(day), status: 'awarded' }),
      asg({ id: '5', opportunityId: 'pend', endsAt: iso(day) }),
      asg({ id: '6', opportunityId: 'b', endsAt: iso(-5 * day) }),
    ], now);
    expect(g.map((x) => x.opportunityId)).toEqual(['fut', 'a', 'b']);
    expect(g[1].rows.map((r) => r.id)).toEqual(['1', '2']);
  });
});
