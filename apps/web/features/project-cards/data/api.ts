import { unwrap } from '@archova/api-client';
import { api } from '@/shared/lib/api';
import { ensureCsrfToken } from '@/shared/lib/api';
import type { ProjectRow, RiskSummary } from '../lib/health';

const P = '/v1/orgs/{orgId}/projects/{projectId}' as const;

export function createProjectCardsApi(orgId: string) {
  const path = (projectId: string) => ({ orgId, projectId });
  return {
    async summary(projectId: string): Promise<ProjectRow> {
      return unwrap(await api.GET(`${P}/dashboard-summary`, { params: { path: path(projectId) } }))
        .project;
    },
    /** The risk register summary, or null when the caller cannot read it. */
    async risks(projectId: string): Promise<RiskSummary | null> {
      const res = await api.GET(`${P}/risks/summary`, { params: { path: path(projectId) } });
      if (res.response.status === 403 || res.response.status === 404) return null;
      return unwrap(res);
    },
    async saved(projectId: string): Promise<string[] | null> {
      return unwrap(await api.GET(`${P}/dashboard-cards`, { params: { path: path(projectId) } }))
        .cardIds;
    },
    async save(projectId: string, cardIds: string[]): Promise<string[]> {
      await ensureCsrfToken();
      const out = unwrap(
        await api.PUT(`${P}/dashboard-cards`, {
          params: { path: path(projectId) },
          body: { cardIds },
        }),
      );
      return out.cardIds ?? [];
    },
  };
}
