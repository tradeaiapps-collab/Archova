// The card library on the phone: read the person's saved choice and the project's figures, save a new choice. The
// choice is the person's own on this project; the server keeps it per user and project.
import { unwrap, type ApiClient } from '@archova/api-client';
import type { ProjectCardsSnapshot } from '../../lib/actions/project-cards-cache';

export interface CardsTarget {
  orgId: string;
  projectId: string;
}

const P = '/v1/orgs/{orgId}/projects/{projectId}' as const;
const path = (t: CardsTarget) => ({ orgId: t.orgId, projectId: t.projectId });

export async function loadProjectCards(
  api: ApiClient,
  t: CardsTarget,
): Promise<Omit<ProjectCardsSnapshot, 'savedAt'>> {
  const saved = unwrap(await api.GET(`${P}/dashboard-cards`, { params: { path: path(t) } }));
  // The figures only feed the one-line previews; a person who cannot read them still gets the library.
  let project: unknown = null;
  try {
    project = unwrap(
      await api.GET(`${P}/dashboard-summary`, { params: { path: path(t) } }),
    ).project;
  } catch {
    project = null;
  }
  return { cardIds: saved.cardIds, project };
}

export async function saveProjectCards(api: ApiClient, t: CardsTarget, cardIds: string[]) {
  const out = unwrap(
    await api.PUT(`${P}/dashboard-cards`, { params: { path: path(t) }, body: { cardIds } }),
  );
  return out.cardIds ?? [];
}
