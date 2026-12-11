// The card library's data for a screen: from the server when there is a signal, from the copy kept on the phone when
// there is not. A good read always refreshes the copy.
import { useQuery } from '@tanstack/react-query';
import type { components } from '@archova/contracts/openapi';
import { api } from '../../lib/api';
import type { ProjectCardsSnapshot } from '../../lib/actions/project-cards-cache';
import { useCurrentOrg, useDeviceData, useLocalQuery } from '../../shared';
import { loadProjectCards } from './commands';

type Project = components['schemas']['PortfolioProject'];

export type ProjectCardsData =
  | { status: 'loading' }
  | { status: 'error'; refetch: () => void }
  | {
      status: 'ready';
      cardIds: string[] | null;
      project: Project | null;
      /** ISO time of the copy on the phone when the server could not be reached; null when read live. */
      offlineSince: string | null;
      refetch: () => void;
    };

export function useProjectCardsData(
  projectId: string,
): ProjectCardsData & { orgId: string | null } {
  const { orgId } = useCurrentOrg();
  const device = useDeviceData();
  const cache = device.status === 'ready' ? device.data.projectCards : null;
  const live = useQuery({
    queryKey: ['project-cards', orgId, projectId],
    enabled: orgId !== null,
    retry: false,
    queryFn: async () => {
      const fresh = await loadProjectCards(api, { orgId: orgId!, projectId });
      await cache?.put(projectId, fresh).catch(() => undefined);
      return fresh;
    },
  });
  const copy = useLocalQuery(
    cache && live.isError ? () => cache.get(projectId).then((snap) => ({ snap })) : null,
    [cache, projectId, live.isError],
  );
  const refetch = () => void live.refetch();
  const ready = (s: Omit<ProjectCardsSnapshot, 'savedAt'>, offlineSince: string | null) => ({
    orgId,
    status: 'ready' as const,
    cardIds: s.cardIds,
    project: s.project as Project | null,
    offlineSince,
    refetch,
  });
  if (live.data) return ready(live.data, null);
  const snap = copy.value?.snap ?? null;
  if (live.isError && snap) return ready(snap, snap.savedAt);
  if (live.isError && (cache === null || copy.value !== null))
    return { orgId, status: 'error', refetch };
  return { orgId, status: 'loading' };
}
