import { it, expect, vi, beforeEach } from 'vitest';

const past = () => new Date(Date.now() - 60_000).toISOString();
const future = () => new Date(Date.now() + 86_400_000).toISOString();

let api: InstanceType<typeof import('./mock').MockApiClient>;

beforeEach(async () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.resetModules();
  const { MockApiClient } = await import('./mock');
  api = new MockApiClient();
});

const awardsFor = async (memberId: string) =>
  (await api.getAuditLog()).filter((e) => e.reasonCategory === 'Opportunity' && e.memberId === memberId);

it('awards a due assignment once, on read', async () => {
  const a = await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 15, title: 'Acme · OA', endsAt: past() });
  expect(a.status).toBe('pending');
  const [l1] = await Promise.all([api.getAssignments(), api.getAssignments()]);
  const awards = await awardsFor('m-4');
  expect(awards).toHaveLength(1);
  expect(awards[0]).toMatchObject({ delta: 15, note: 'Acme · OA', createdBy: 'm-1' });
  expect(l1.find((x) => x.id === a.id)).toMatchObject({
    status: 'awarded',
    awardEntryId: awards[0].id,
    reverted: false,
    memberName: expect.any(String),
  });
});

it('does not award future or cancelled assignments', async () => {
  await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 5, title: 'T', endsAt: future() });
  await api.assignMember({ opportunityId: 'o2', memberId: 'm-4', points: 5, title: 'T2', endsAt: past() });
  await api.syncOpportunities([{ opportunityId: 'o2', title: 'T2', endsAt: past(), cancelled: true }]);
  const list = await api.getAssignments();
  expect(list.every((x) => x.status === 'pending')).toBe(true);
  expect(await awardsFor('m-4')).toHaveLength(0);
});

it('completeOpportunity awards early', async () => {
  await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 5, title: 'T', endsAt: future() });
  await api.completeOpportunity('o1');
  expect((await api.getAssignments())[0].status).toBe('awarded');
  expect(await awardsFor('m-4')).toHaveLength(1);
});

it('revert marks reverted and removes the points', async () => {
  const total = async () => (await api.getLeaderboard('weekly')).find((e) => e.memberId === 'm-4')?.totalPoints ?? 0;
  const before = await total();
  const a = await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 15, title: 'T', endsAt: past() });
  const awarded = (await api.getAssignments()).find((x) => x.id === a.id)!;
  expect(await total()).toBe(before + 15);
  await api.revertEntry(awarded.awardEntryId!);
  expect((await api.getAssignments()).find((x) => x.id === a.id)!.reverted).toBe(true);
  expect(await total()).toBe(before);
});

it('rejects duplicate and self assignment', async () => {
  const input = { opportunityId: 'o1', memberId: 'm-4', points: 5, title: 'T', endsAt: future() };
  await api.assignMember(input);
  await expect(api.assignMember(input)).rejects.toThrow(/already assigned/);
  await expect(api.assignMember({ ...input, memberId: 'm-1' })).rejects.toThrow(
    'Admins are not permitted to award points to themselves',
  );
});

it('unassign only while pending', async () => {
  const a = await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 5, title: 'T', endsAt: future() });
  await api.unassign(a.id);
  expect(await api.getAssignments()).toHaveLength(0);
  const b = await api.assignMember({ opportunityId: 'o2', memberId: 'm-4', points: 5, title: 'T', endsAt: past() });
  await api.getAssignments();
  await expect(api.unassign(b.id)).rejects.toThrow(/already awarded/);
});

it('sync updates pending snapshots only', async () => {
  const p = await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 5, title: 'Old', endsAt: future() });
  const d = await api.assignMember({ opportunityId: 'o2', memberId: 'm-4', points: 5, title: 'Done', endsAt: past() });
  await api.getAssignments();
  const newEnd = new Date(Date.now() + 2 * 86_400_000).toISOString();
  await api.syncOpportunities([
    { opportunityId: 'o1', title: 'New', endsAt: newEnd, cancelled: false },
    { opportunityId: 'o2', title: 'Changed', endsAt: future(), cancelled: true },
  ]);
  const list = await api.getAssignments();
  expect(list.find((x) => x.id === p.id)).toMatchObject({ title: 'New', endsAt: newEnd });
  expect(list.find((x) => x.id === d.id)).toMatchObject({ title: 'Done', cancelled: false, status: 'awarded' });
});

it('awards into the week open at award time', async () => {
  await api.assignMember({ opportunityId: 'o1', memberId: 'm-4', points: 5, title: 'T', endsAt: past() });
  await api.closeWeek((await api.getCurrentWeek()).week.id);
  await api.getAssignments();
  const [entry] = await awardsFor('m-4');
  expect(entry.weekId).toBe((await api.getCurrentWeek()).week.id);
});

it('awards into the latest open week while an older week is reopened', async () => {
  const weeks = await api.getWeeks();
  const old = weeks.find((w) => w.status === 'closed')!;
  const current = (await api.getCurrentWeek()).week;
  expect(old).toBeTruthy();
  await api.reopenWeek(old.id, 'late edit');
  await api.assignMember({ opportunityId: 'o9', memberId: 'm-4', points: 7, title: 'Late', endsAt: past() });
  await api.getAssignments();
  const award = (await awardsFor('m-4')).find((e) => e.note === 'Late')!;
  expect(award.weekId).toBe(current.id);
});
