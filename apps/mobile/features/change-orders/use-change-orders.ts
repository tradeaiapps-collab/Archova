// The project's change orders for a screen: from the server when there is a signal, from the copy kept on the phone
// when there is not. A good read always refreshes the copy.
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { ChangeOrderSnapshot } from '../../lib/actions/change-order-cache';
import { useCurrentOrg, useDeviceData, useLocalQuery } from '../../shared';
import { loadChangeOrders } from './commands';

export type ChangeOrderData =
  | { status: 'loading' }
  | { status: 'error'; refetch: () => void }
  | {
      status: 'ready';
      rows: ChangeOrderSnapshot['rows'];
      contracts: ChangeOrderSnapshot['contracts'];
      /** ISO time of the copy on the phone when the server could not be reached; null when read live. */
      offlineSince: string | null;
      refetch: () => void;
    };

export function useChangeOrderData(projectId: string): ChangeOrderData & { orgId: string | null } {
  const { orgId } = useCurrentOrg();
  const device = useDeviceData();
  const cache = device.status === 'ready' ? device.data.changeOrders : null;
  const live = useQuery({
    queryKey: ['change-orders', orgId, projectId],
    enabled: orgId !== null,
    retry: false,
    queryFn: async () => {
      const fresh = await loadChangeOrders(api, { orgId: orgId!, projectId });
      await cache?.put(projectId, fresh).catch(() => undefined);
      return fresh;
    },
  });
  const copy = useLocalQuery(
    cache && live.isError ? () => cache.get(projectId).then((snap) => ({ snap })) : null,
    [cache, projectId, live.isError],
  );
  const refetch = () => void live.refetch();
  if (live.data)
    return {
      orgId,
      status: 'ready',
      rows: live.data.rows,
      contracts: live.data.contracts,
      offlineSince: null,
      refetch,
    };
  const snap = copy.value?.snap ?? null;
  if (live.isError && snap)
    return {
      orgId,
      status: 'ready',
      rows: snap.rows,
      contracts: snap.contracts,
      offlineSince: snap.savedAt,
      refetch,
    };
  // The server failed and there is no copy: say so once the phone has looked (or has no store to look in).
  if (live.isError && (cache === null || copy.value !== null))
    return { orgId, status: 'error', refetch };
  return { orgId, status: 'loading' };
}
