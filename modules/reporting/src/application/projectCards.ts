import { and, eq } from 'drizzle-orm';
import { AppError, type TenantScope } from '@archova/kernel';
import { projectDashboardCards } from '../infra/tables';

export const CARD_ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
export const MAX_CARDS = 60;

/**
 * The cards a person ticked in the card library on a project's dashboard. Saved per person and per project, replaced
 * whole. The server keeps ids as sent (the catalogue of cards lives in the web app); the web app ignores ids it no
 * longer knows. Only the caller's own row is ever read or written.
 */
export function createProjectCardsService() {
  async function get(scope: TenantScope, projectId: string) {
    const [row] = await scope.tx
      .select()
      .from(projectDashboardCards)
      .where(
        and(
          eq(projectDashboardCards.projectId, projectId),
          eq(projectDashboardCards.userId, scope.ctx.userId),
        ),
      )
      .limit(1);
    return row
      ? { cardIds: row.cardIds, updatedAt: row.updatedAt }
      : { cardIds: null, updatedAt: null };
  }

  async function save(scope: TenantScope, projectId: string, cardIds: readonly string[]) {
    const unique = [...new Set(cardIds)];
    if (unique.length > MAX_CARDS || unique.some((id) => !CARD_ID_RE.test(id)))
      throw new AppError('validation_failed', 'Those cards are not valid.', [
        {
          path: 'cardIds',
          message: 'Up to 60 card ids of lowercase letters, digits and underscores',
        },
      ]);
    const now = new Date();
    await scope.tx
      .insert(projectDashboardCards)
      .values({
        orgId: scope.ctx.orgId,
        projectId,
        userId: scope.ctx.userId,
        cardIds: unique,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [projectDashboardCards.projectId, projectDashboardCards.userId],
        set: { cardIds: unique, updatedAt: now },
      });
    return { cardIds: unique, updatedAt: now };
  }

  return { get, save };
}

export type ProjectCardsService = ReturnType<typeof createProjectCardsService>;
