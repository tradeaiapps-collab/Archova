import { describe, expect, it } from 'vitest';
import {
  approvalHistory,
  changeOrderLabel,
  filterChangeOrders,
  totalImpact,
  type ChangeOrder,
  type WorkflowRun,
} from '../lib/impact';

const co = (over: Partial<ChangeOrder> = {}): ChangeOrder => ({
  id: 'var_1',
  contractId: 'cnt_1',
  number: 1,
  title: 'Extra circuits',
  description: null,
  amount: '5000.00',
  timeImpactDays: 2,
  status: 'draft',
  claimedToDate: '0.00',
  submittedAt: null,
  decidedAt: null,
  decisionNote: null,
  costCodeId: null,
  changeEventId: null,
  contractNumber: 3,
  contractTitle: 'Electrical',
  contractKind: 'subcontract',
  changeEventNumber: null,
  changeEventTitle: null,
  createdAt: '2026-12-01T01:00:00.000Z',
  fileCount: 0,
  ...over,
});

describe('totalImpact', () => {
  it('adds cost and time by status in cents and leaves withdrawn ones out', () => {
    const t = totalImpact([
      co({ status: 'approved', amount: '100.10', timeImpactDays: 3, claimedToDate: '40.05' }),
      co({ id: 'var_2', status: 'approved', amount: '0.20', timeImpactDays: 1 }),
      co({ id: 'var_3', status: 'submitted', amount: '1000.00', timeImpactDays: 5 }),
      co({ id: 'var_4', status: 'draft', amount: '9.00' }),
      co({ id: 'var_5', status: 'rejected', amount: '9.00' }),
      co({ id: 'var_6', status: 'withdrawn', amount: '999.00', timeImpactDays: 99 }),
    ]);
    expect(t.approvedCents).toBe(10030);
    expect(t.approvedDays).toBe(4);
    expect(t.pendingCents).toBe(100000);
    expect(t.pendingDays).toBe(5);
    expect(t.claimedCents).toBe(4005);
    expect(t.unclaimedApprovedCents).toBe(6025);
    expect([t.approved, t.pending, t.drafts, t.rejected, t.count]).toEqual([2, 1, 1, 1, 6]);
  });
});

describe('filterChangeOrders', () => {
  const rows = [
    co({ title: 'Extra circuits', status: 'approved' }),
    co({
      id: 'var_2',
      number: 2,
      title: 'Slab penetrations',
      contractId: 'cnt_2',
      changeEventNumber: 4,
      changeEventTitle: 'Design revision',
    }),
  ];
  it('filters by status, contract and search over title, number and change event', () => {
    const none = { status: '', contractId: '', search: '' } as const;
    expect(filterChangeOrders(rows, none)).toHaveLength(2);
    expect(filterChangeOrders(rows, { ...none, status: 'approved' }).map((r) => r.id)).toEqual([
      'var_1',
    ]);
    expect(filterChangeOrders(rows, { ...none, contractId: 'cnt_2' }).map((r) => r.id)).toEqual([
      'var_2',
    ]);
    expect(filterChangeOrders(rows, { ...none, search: 'ce-4' }).map((r) => r.id)).toEqual([
      'var_2',
    ]);
    expect(filterChangeOrders(rows, { ...none, search: 'co-3.2' }).map((r) => r.id)).toEqual([
      'var_2',
    ]);
    expect(filterChangeOrders(rows, { ...none, search: 'nothing here' })).toEqual([]);
  });
  it('labels a change order with its contract and number', () => {
    expect(changeOrderLabel(co())).toBe('CO-3.1');
  });
});

describe('approvalHistory', () => {
  const run: WorkflowRun = {
    id: 'wfr_1',
    subjectType: 'financials.variation',
    subjectId: 'var_1',
    status: 'approved',
    currentStep: null,
    startedBy: 'usr_1',
    createdAt: '2026-12-02T01:00:00.000Z',
    finishedAt: '2026-12-04T01:00:00.000Z',
    steps: [
      {
        name: 'Project manager',
        approverUserIds: ['usr_2'],
        state: 'approved',
        decision: {
          userId: 'usr_2',
          decision: 'approved',
          note: 'Fine by me',
          decidedAt: '2026-12-03T01:00:00.000Z',
        },
      },
      { name: 'Director', approverUserIds: ['usr_3'], state: 'waiting', decision: null },
    ],
  };
  it('lists only what was recorded, in time order, with notes', () => {
    const h = approvalHistory(
      co({
        status: 'approved',
        submittedAt: '2026-12-02T01:00:00.000Z',
        decidedAt: '2026-12-04T01:00:00.000Z',
        decisionNote: 'Agreed',
      }),
      run,
    );
    expect(h.map((e) => e.action)).toEqual([
      'Raised as a draft',
      'Sent for a decision',
      'Project manager: approved',
      'Approved',
    ]);
    expect(h[2]!.detail).toBe('Fine by me');
    expect(h[3]!.detail).toBe('Agreed');
  });
  it('shows a draft with only its creation', () => {
    expect(approvalHistory(co(), null)).toHaveLength(1);
  });
});
