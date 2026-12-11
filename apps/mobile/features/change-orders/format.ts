import type { CachedChangeOrder } from '../../lib/actions/change-order-cache';

export type ChangeOrderStatus = CachedChangeOrder['status'];

export const STATUS_TEXT: Record<ChangeOrderStatus, string> = {
  draft: 'Draft',
  submitted: 'Awaiting decision',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const FILTERS: { id: 'all' | ChangeOrderStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'submitted', label: 'Awaiting' },
  { id: 'approved', label: 'Approved' },
  { id: 'draft', label: 'Drafts' },
  { id: 'rejected', label: 'Rejected' },
];

const cents = (amount: string) => Math.round(Number(amount) * 100);

/** "$17,250.00" from cents. */
export function moneyText(totalCents: number): string {
  const sign = totalCents < 0 ? '-' : '';
  const abs = Math.abs(totalCents);
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${whole}.${String(abs % 100).padStart(2, '0')}`;
}

export const amountText = (amount: string) => moneyText(cents(amount));
export const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
export const labelOf = (c: Pick<CachedChangeOrder, 'number' | 'contractNumber'>) =>
  `CO-${c.contractNumber}.${c.number}`;

export function rowSubtitle(c: CachedChangeOrder): string {
  return `${STATUS_TEXT[c.status]}. ${amountText(c.amount)}, ${daysText(c.timeImpactDays)}. ${c.contractTitle}`;
}

export interface Summary {
  approvedCents: number;
  pendingCents: number;
  approvedDays: number;
  pendingDays: number;
  claimedCents: number;
  pendingCount: number;
}

/** Cost and time impact of the change orders: approved, and waiting for a decision. Withdrawn ones count nowhere. */
export function summarise(rows: readonly CachedChangeOrder[]): Summary {
  const s: Summary = {
    approvedCents: 0,
    pendingCents: 0,
    approvedDays: 0,
    pendingDays: 0,
    claimedCents: 0,
    pendingCount: 0,
  };
  for (const r of rows) {
    if (r.status === 'approved') {
      s.approvedCents += cents(r.amount);
      s.approvedDays += r.timeImpactDays;
      s.claimedCents += cents(r.claimedToDate);
    } else if (r.status === 'submitted') {
      s.pendingCents += cents(r.amount);
      s.pendingDays += r.timeImpactDays;
      s.pendingCount++;
    }
  }
  return s;
}

export function filterRows(
  rows: readonly CachedChangeOrder[],
  filter: 'all' | ChangeOrderStatus,
  search: string,
): CachedChangeOrder[] {
  const q = search.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (filter === 'all' || r.status === filter) &&
      (!q || `${labelOf(r)} ${r.title} ${r.contractTitle}`.toLowerCase().includes(q)),
  );
}

/** What was recorded about one change order, oldest first. Only dates the server gave. */
export function historyOf(c: CachedChangeOrder): { text: string; at: string; note?: string }[] {
  const out: { text: string; at: string; note?: string }[] = [
    { text: 'Raised as a draft', at: c.createdAt },
  ];
  if (c.submittedAt) out.push({ text: 'Sent for a decision', at: c.submittedAt });
  if (
    c.decidedAt &&
    (c.status === 'approved' || c.status === 'rejected' || c.status === 'withdrawn')
  )
    out.push({
      text: STATUS_TEXT[c.status],
      at: c.decidedAt,
      ...(c.decisionNote ? { note: c.decisionNote } : {}),
    });
  return out;
}

export interface NewDraft {
  contractId: string;
  title: string;
  description: string;
  amount: string;
  timeDays: string;
}

/** What is wrong with a new change order, in the order a person fills it in; empty when it can be saved. */
export function draftProblems(d: NewDraft): string[] {
  const out: string[] = [];
  if (!d.contractId) out.push('Choose the contract.');
  if (!d.title.trim()) out.push('Give it a title.');
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(d.amount.trim()) || Number(d.amount) <= 0)
    out.push('Enter the cost as a dollar amount above zero.');
  if (!/^\d{1,4}$/.test(d.timeDays.trim())) out.push('Enter the time impact in whole days.');
  return out;
}
