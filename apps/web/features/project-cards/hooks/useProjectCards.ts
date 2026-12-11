'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys } from '@archova/query';
import { useChangeOrderList } from '@/features/change-orders';
import { useDefectList } from '@/features/defects';
import { useRfiList } from '@/features/rfis';
import { useCurrentOrg } from '@/shared/providers/CurrentOrgProvider';
import { createProjectCardsApi } from '../data/api';
import { CARDS, resolveSelection, type CardInputs } from '../lib/catalog';
import type { Dated } from '../lib/trend';

function useApi() {
  const { orgId } = useCurrentOrg();
  return useMemo(() => createProjectCardsApi(orgId), [orgId]);
}

export function useProjectSummary(projectId: string) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, 'project-cards', { summary: true }),
    queryFn: () => api.summary(projectId),
  });
}

export function useRiskSummary(projectId: string) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, 'project-cards', { risks: true }),
    queryFn: () => api.risks(projectId),
  });
}

export function useSavedCards(projectId: string) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, 'project-cards', { saved: true }),
    queryFn: () => api.saved(projectId),
  });
}

export function useSaveCards(projectId: string) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.save(projectId, ids),
    onSuccess: () =>
      qc.invalidateQueries({
        queryKey: queryKeys.toolList(orgId, projectId, 'project-cards', { saved: true }),
      }),
  });
}

/**
 * Everything the cards derive from. The weekly trends and change-order totals need lists, so those are fetched only
 * when a card that uses them is on show (or being previewed in the library).
 */
export function useCardInputs(
  projectId: string,
  timeZone: string,
  today: string,
  needed: ReadonlySet<string>,
) {
  const summary = useProjectSummary(projectId);
  const risks = useRiskSummary(projectId);
  const wantRfis = needed.has('rfis_trend');
  const wantDefects = needed.has('defects_trend');
  const wantCo = needed.has('change_orders_cost');
  const rfis = useRfiList(projectId, {}, { enabled: wantRfis });
  const defects = useDefectList({}, { enabled: wantDefects });
  const cos = useChangeOrderList({ enabled: wantCo });

  const inputs: CardInputs | null = useMemo(() => {
    if (!summary.data) return null;
    return {
      project: summary.data,
      risks: risks.data ?? null,
      rfis: rfis.data
        ? rfis.data
            .filter((r) => r.status !== 'draft' && r.status !== 'void')
            .map((r): Dated => ({ opened: r.createdAt, closed: r.closedAt }))
        : null,
      defects: defects.data
        ? defects.data
            .filter((d) => d.status !== 'draft' && d.status !== 'void')
            .map((d): Dated => ({ opened: d.createdAt, closed: d.closedAt }))
        : null,
      changeOrders: cos.data ?? null,
      timeZone,
      today,
    };
  }, [summary.data, risks.data, rfis.data, defects.data, cos.data, timeZone, today]);

  return {
    inputs,
    summary,
    /** Cards whose list is still loading, so they show a skeleton rather than "no access". */
    pending: new Set<string>([
      ...(wantRfis && rfis.isPending ? ['rfis_trend'] : []),
      ...(wantDefects && defects.isPending ? ['defects_trend'] : []),
      ...(wantCo && cos.isPending ? ['change_orders_cost'] : []),
    ]),
  };
}

export { CARDS, resolveSelection };
