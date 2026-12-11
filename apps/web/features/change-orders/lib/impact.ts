import type { components } from '@archova/contracts/openapi';
import {
  fromCents,
  rollupPrime,
  type Contract,
  type PaymentClaim,
  type PrimeRollup,
} from '@/features/claims';

type S = components['schemas'];
export type ChangeOrder = S['ProjectVariation'];
export type ChangeOrderStatus = S['VariationStatus'];
export type ChangeEvent = S['ChangeEvent'];
export type WorkflowRun = S['WorkflowRun'];
export type VariationFile = S['VariationFile'];

export const STATUSES: ChangeOrderStatus[] = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'withdrawn',
];

export const STATUS_LABELS: Record<ChangeOrderStatus, string> = {
  draft: 'Draft',
  submitted: 'Awaiting decision',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const STATUS_TONE = {
  draft: 'neutral',
  submitted: 'warning',
  approved: 'success',
  rejected: 'danger',
  withdrawn: 'neutral',
} as const;

export const REASON_LABELS: Record<ChangeEvent['reason'], string> = {
  design_change: 'Design change',
  latent_condition: 'Latent condition',
  client_request: 'Client request',
  rfi: 'RFI',
  other: 'Other',
};

const cents = (amount: string) => Math.round(Number(amount) * 100);

/** "CO-3" style label; the number is per contract, so the contract number goes with it when there are several. */
export const changeOrderLabel = (c: Pick<ChangeOrder, 'number' | 'contractNumber'>) =>
  `CO-${c.contractNumber}.${c.number}`;

export interface Filters {
  status: ChangeOrderStatus | '';
  contractId: string;
  search: string;
}

/** Filters in the page: status, contract and a text search over title, number and linked change event. */
export function filterChangeOrders(rows: readonly ChangeOrder[], f: Filters): ChangeOrder[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.status && r.status !== f.status) return false;
    if (f.contractId && r.contractId !== f.contractId) return false;
    if (!q) return true;
    return [
      r.title,
      r.description ?? '',
      changeOrderLabel(r),
      r.changeEventNumber ? `ce-${r.changeEventNumber}` : '',
      r.changeEventTitle ?? '',
      r.contractTitle,
    ]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });
}

export interface ImpactTotals {
  count: number;
  approved: number;
  pending: number;
  drafts: number;
  rejected: number;
  /** Cents. */
  approvedCents: number;
  pendingCents: number;
  /** Days. Approved and awaiting-decision change orders only. */
  approvedDays: number;
  pendingDays: number;
  claimedCents: number;
  /** Approved but not yet claimed, in cents. */
  unclaimedApprovedCents: number;
}

/** Cost and time impact of a list of change orders, added up in cents. Withdrawn ones count nowhere. */
export function totalImpact(rows: readonly ChangeOrder[]): ImpactTotals {
  const t: ImpactTotals = {
    count: rows.length,
    approved: 0,
    pending: 0,
    drafts: 0,
    rejected: 0,
    approvedCents: 0,
    pendingCents: 0,
    approvedDays: 0,
    pendingDays: 0,
    claimedCents: 0,
    unclaimedApprovedCents: 0,
  };
  for (const r of rows) {
    if (r.status === 'approved') {
      t.approved++;
      t.approvedCents += cents(r.amount);
      t.approvedDays += r.timeImpactDays;
      t.claimedCents += cents(r.claimedToDate);
    } else if (r.status === 'submitted') {
      t.pending++;
      t.pendingCents += cents(r.amount);
      t.pendingDays += r.timeImpactDays;
    } else if (r.status === 'draft') t.drafts++;
    else if (r.status === 'rejected') t.rejected++;
  }
  t.unclaimedApprovedCents = t.approvedCents - t.claimedCents;
  return t;
}

export interface ContractEffect {
  contract: Contract;
  rollup: PrimeRollup;
}

/**
 * Effect on each contract sum and its payment claims: original value, approved change orders, revised sum, and how
 * much of the revised sum has been claimed. Uses the contract's own claims, so a number is only shown when the
 * claims have loaded.
 */
export function contractEffect(
  contract: Contract,
  rows: readonly ChangeOrder[],
  claims: readonly PaymentClaim[],
): ContractEffect {
  return {
    contract,
    rollup: rollupPrime(
      contract,
      rows.filter((r) => r.contractId === contract.id),
      claims.filter((c) => c.contractId === contract.id),
    ),
  };
}

export interface HistoryEntry {
  id: string;
  action: string;
  atIso: string;
  detail?: string;
}

/**
 * The approval history of one change order, built only from what the server recorded: when it was raised, when it
 * was sent for a decision, each step of the approval chain that has been decided, and the final decision with its note.
 */
export function approvalHistory(co: ChangeOrder, run: WorkflowRun | null): HistoryEntry[] {
  const out: HistoryEntry[] = [{ id: 'raised', action: 'Raised as a draft', atIso: co.createdAt }];
  if (co.submittedAt)
    out.push({ id: 'submitted', action: 'Sent for a decision', atIso: co.submittedAt });
  for (const [i, s] of (run?.steps ?? []).entries()) {
    if (!s.decision) continue;
    out.push({
      id: `step-${i}`,
      action: `${s.name}: ${s.state === 'rejected' ? 'rejected' : 'approved'}`,
      atIso: s.decision.decidedAt,
      ...(s.decision.note ? { detail: s.decision.note } : {}),
    });
  }
  if (co.decidedAt && (co.status === 'approved' || co.status === 'rejected'))
    out.push({
      id: 'decided',
      action: co.status === 'approved' ? 'Approved' : 'Rejected',
      atIso: co.decidedAt,
      ...(co.decisionNote ? { detail: co.decisionNote } : {}),
    });
  else if (co.decidedAt && co.status === 'withdrawn')
    out.push({ id: 'withdrawn', action: 'Withdrawn', atIso: co.decidedAt });
  return out.sort((a, b) => a.atIso.localeCompare(b.atIso));
}

export { fromCents };
