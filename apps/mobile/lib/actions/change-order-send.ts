// Replays a change order action taken with no signal: raising a draft, sending it for a decision, approving,
// rejecting or withdrawing. Raising uses the queued action's id as the idempotency key, so a reply lost on the way
// cannot raise it twice. The server decides: a change order someone else already decided is refused, not overwritten.
import { unwrap, type ApiClient } from '@archova/api-client';
import type { QueuedAction } from './action-queue';

const P = '/v1/orgs/{orgId}/projects/{projectId}' as const;

export interface ChangeOrderDraftPayload {
  contractId: string;
  title: string;
  description?: string;
  /** Dollars, ex GST, as a decimal string. */
  amount: string;
  timeImpactDays: number;
  costCodeId?: string;
  changeEventId?: string;
}

export async function sendChangeOrderAction(
  api: ApiClient,
  orgId: string,
  a: Pick<QueuedAction, 'id' | 'projectId' | 'kind' | 'targetId' | 'payload'>,
): Promise<void> {
  const base = { orgId, projectId: a.projectId };
  const p = a.payload;
  const header = { 'Idempotency-Key': a.id };
  if (a.kind === 'changeOrder.create') {
    const d = p as unknown as ChangeOrderDraftPayload;
    unwrap(
      await api.POST(`${P}/contracts/{contractId}/variations`, {
        params: { path: { ...base, contractId: d.contractId }, header },
        body: {
          title: d.title,
          amount: d.amount,
          timeImpactDays: d.timeImpactDays,
          ...(d.description ? { description: d.description } : {}),
          ...(d.costCodeId ? { costCodeId: d.costCodeId } : {}),
          ...(d.changeEventId ? { changeEventId: d.changeEventId } : {}),
        },
      }),
    );
    return;
  }
  const path = { ...base, variationId: a.targetId };
  switch (a.kind) {
    case 'changeOrder.submit':
      unwrap(await api.POST(`${P}/variations/{variationId}/submit`, { params: { path, header } }));
      return;
    case 'changeOrder.withdraw':
      unwrap(
        await api.POST(`${P}/variations/{variationId}/withdraw`, { params: { path, header } }),
      );
      return;
    case 'changeOrder.approve':
      unwrap(
        await api.POST(`${P}/variations/{variationId}/approve`, {
          params: { path, header },
          body: typeof p.note === 'string' && p.note ? { note: p.note } : {},
        }),
      );
      return;
    case 'changeOrder.reject':
      unwrap(
        await api.POST(`${P}/variations/{variationId}/reject`, {
          params: { path, header },
          body: { note: String(p.note ?? '') },
        }),
      );
      return;
    default:
      throw new Error(`Not a change order action: ${a.kind}`);
  }
}
