// Change orders on the phone: read the project's variations, raise one, send it, approve or reject it. Reads cache a
// copy on the phone; writes go through `useAttempt`, which keeps them on the phone when there is no signal. The server
// checks the caller's permission on every call.
import { unwrap, type ApiClient } from '@archova/api-client';
import type {
  CachedChangeOrder,
  CachedContract,
  ChangeOrderSnapshot,
} from '../../lib/actions/change-order-cache';

export interface ChangeOrderTarget {
  orgId: string;
  projectId: string;
}

const path = (t: ChangeOrderTarget) => ({ orgId: t.orgId, projectId: t.projectId });
const P = '/v1/orgs/{orgId}/projects/{projectId}' as const;

/** The project's change orders and the contracts one can be raised on, as the server has them now. */
export async function loadChangeOrders(
  api: ApiClient,
  t: ChangeOrderTarget,
): Promise<Omit<ChangeOrderSnapshot, 'savedAt'>> {
  const list = unwrap(await api.GET(`${P}/variations`, { params: { path: path(t) } }));
  const rows: CachedChangeOrder[] = list.data.map((v) => ({
    id: v.id,
    number: v.number,
    contractId: v.contractId,
    contractNumber: v.contractNumber,
    contractTitle: v.contractTitle,
    title: v.title,
    description: v.description,
    amount: v.amount,
    timeImpactDays: v.timeImpactDays,
    status: v.status,
    claimedToDate: v.claimedToDate,
    submittedAt: v.submittedAt,
    decidedAt: v.decidedAt,
    decisionNote: v.decisionNote,
    createdAt: v.createdAt,
    changeEventNumber: v.changeEventNumber,
    changeEventTitle: v.changeEventTitle,
  }));
  // Contracts are only needed to raise a new one; a person who cannot read them can still read the list.
  let contracts: CachedContract[] = [];
  try {
    contracts = unwrap(await api.GET(`${P}/contracts`, { params: { path: path(t) } })).data.map(
      (c) => ({
        id: c.id,
        number: c.number,
        title: c.title,
        originalValue: c.originalValue,
        status: c.status,
      }),
    );
  } catch {
    contracts = [];
  }
  return { rows, contracts };
}

export async function submitChangeOrder(api: ApiClient, t: ChangeOrderTarget, id: string) {
  return unwrap(
    await api.POST(`${P}/variations/{variationId}/submit`, {
      params: {
        path: { ...path(t), variationId: id },
        header: { 'Idempotency-Key': crypto.randomUUID() },
      },
    }),
  );
}

export async function withdrawChangeOrder(api: ApiClient, t: ChangeOrderTarget, id: string) {
  return unwrap(
    await api.POST(`${P}/variations/{variationId}/withdraw`, {
      params: {
        path: { ...path(t), variationId: id },
        header: { 'Idempotency-Key': crypto.randomUUID() },
      },
    }),
  );
}

export async function decideChangeOrder(
  api: ApiClient,
  t: ChangeOrderTarget,
  id: string,
  decision: 'approve' | 'reject',
  note: string,
) {
  const params = {
    path: { ...path(t), variationId: id },
    header: { 'Idempotency-Key': crypto.randomUUID() },
  };
  return decision === 'approve'
    ? unwrap(
        await api.POST(`${P}/variations/{variationId}/approve`, {
          params,
          body: note ? { note } : {},
        }),
      )
    : unwrap(await api.POST(`${P}/variations/{variationId}/reject`, { params, body: { note } }));
}

export async function createChangeOrder(
  api: ApiClient,
  t: ChangeOrderTarget,
  key: string,
  d: {
    contractId: string;
    title: string;
    description?: string;
    amount: string;
    timeImpactDays: number;
  },
) {
  return unwrap(
    await api.POST(`${P}/contracts/{contractId}/variations`, {
      params: {
        path: { ...path(t), contractId: d.contractId },
        header: { 'Idempotency-Key': key },
      },
      body: {
        title: d.title,
        amount: d.amount,
        timeImpactDays: d.timeImpactDays,
        ...(d.description ? { description: d.description } : {}),
      },
    }),
  );
}
