import { useState } from 'react';
import { ConfirmDialog, Modal } from '../../shared/ui';
import { useAddMember, useMembers } from '../../hooks/useMembers';
import { useAssignments, useAssignMember, useCompleteOpportunity } from '../../hooks/useAssignments';
import type { Opportunity } from '../../lib/opportunities';

const NEW = '__new__';

export function AssignModal({ opportunity, onClose }: { opportunity: Opportunity | null; onClose: () => void }) {
  const { data: members = [] } = useMembers();
  const { data: assignments = [] } = useAssignments();
  const addMember = useAddMember();
  const assign = useAssignMember();
  const complete = useCompleteOpportunity();
  const [memberId, setMemberId] = useState('');
  const [name, setName] = useState('');
  const [points, setPoints] = useState(10);
  const [confirm, setConfirm] = useState(false);

  const mine = assignments.filter((a) => a.opportunityId === opportunity?.id);
  const taken = new Set(mine.map((a) => a.memberId));
  const available = members.filter((m) => !taken.has(m.id));
  const hasPending = mine.some((a) => a.status === 'pending');
  const busy = assign.isPending || addMember.isPending;
  const valid = points >= 1 && (memberId === NEW ? name.trim() !== '' : memberId !== '');

  const close = () => { setMemberId(''); setName(''); setPoints(10); onClose(); };

  async function submit() {
    if (!opportunity || !valid) return;
    try {
      let id = memberId;
      if (memberId === NEW) {
        id = (await addMember.mutateAsync(name.trim())).id;
        setMemberId(id); // retry after an assign failure reuses this member
        setName('');
      }
      await assign.mutateAsync({
        opportunityId: opportunity.id, memberId: id, points, title: opportunity.title, endsAt: opportunity.endsAt,
      });
      setMemberId(''); setName('');
    } catch { /* hooks toast the error */ }
  }

  return (
    <>
      <Modal open={!!opportunity} onClose={close} title={`Assign · ${opportunity?.title ?? ''}`}>
        <div className="space-y-3 text-sm">
          <select aria-label="Member" value={memberId} onChange={(e) => setMemberId(e.target.value)}
            className="w-full border border-border bg-surface-card px-2 py-1.5">
            <option value="">Select member…</option>
            {available.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            <option value={NEW}>+ New member</option>
          </select>
          {memberId === NEW && (
            <input aria-label="New member name" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Name" className="w-full border border-border bg-surface-card px-2 py-1.5" />
          )}
          <input aria-label="Points" type="number" min={1} value={points}
            onChange={(e) => setPoints(Number(e.target.value))}
            className="w-full border border-border bg-surface-card px-2 py-1.5" />
          <div className="flex justify-between gap-3">
            <button type="button" disabled={!valid || busy} onClick={submit}
              className="bg-accent px-4 py-2 font-bold text-white disabled:opacity-50 cursor-pointer">
              Assign
            </button>
            {hasPending && (
              <button type="button" onClick={() => setConfirm(true)}
                className="border border-border px-4 py-2 font-medium cursor-pointer">
                Mark done
              </button>
            )}
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => { if (opportunity) complete.mutate(opportunity.id); }}
        title="Mark done"
        message="Award points to everyone assigned now?"
        confirmLabel="Award points"
      />
    </>
  );
}
