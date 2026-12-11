import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { uuidv7 } from '@archova/domain';
import { AppError, type TenantScope } from '@archova/kernel';
import type { AccessService } from '@archova/mod-access';
import { fromCents, toCents } from '../domain/money';
import {
  changeEvents,
  contracts,
  paymentClaimLines,
  paymentClaims,
  variationFiles,
  variations,
} from '../infra/tables';

export interface ChangeOrdersDeps {
  access: AccessService;
  /** Files module: an attachment must be a ready file on this project. */
  getFile: (
    scope: TenantScope,
    fileId: string,
  ) => Promise<{ projectId: string | null; status: string }>;
  now?: () => Date;
}

export type VariationFileRow = typeof variationFiles.$inferSelect;

/**
 * The project-wide change orders view over variations (they live on a contract each), plus the files attached to a
 * variation. Builder staff only, like change events.
 */
export function createChangeOrdersService(deps: ChangeOrdersDeps) {
  const need = async (scope: TenantScope, key: string, projectId: string) => {
    await deps.access.assert(scope, key, { projectId });
    if (scope.ctx.principalType !== 'member')
      throw new AppError('access.denied', "Only the builder's staff can work with change orders.");
  };

  /** Every variation on the project, newest first, with its contract, change event number and claimed amount. */
  async function listProjectVariations(scope: TenantScope, projectId: string) {
    await need(scope, 'financials.contracts.read', projectId);
    const rows = await scope.tx
      .select({
        variation: variations,
        contractNumber: contracts.number,
        contractTitle: contracts.title,
        contractKind: contracts.kind,
        changeEventNumber: changeEvents.number,
        changeEventTitle: changeEvents.title,
      })
      .from(variations)
      .innerJoin(contracts, eq(contracts.id, variations.contractId))
      .leftJoin(changeEvents, eq(changeEvents.id, variations.changeEventId))
      .where(eq(variations.projectId, projectId))
      .orderBy(desc(variations.createdAt), desc(variations.number));
    const claimed = await scope.tx
      .select({
        variationId: paymentClaimLines.variationId,
        taken: sql<string>`coalesce(sum(${paymentClaimLines.thisClaim}), 0)`,
      })
      .from(paymentClaimLines)
      .innerJoin(paymentClaims, eq(paymentClaims.id, paymentClaimLines.claimId))
      .where(
        and(
          eq(paymentClaims.projectId, projectId),
          ne(paymentClaims.status, 'withdrawn'),
          sql`${paymentClaimLines.variationId} is not null`,
        ),
      )
      .groupBy(paymentClaimLines.variationId);
    const claimedBy = new Map(claimed.map((c) => [c.variationId!, fromCents(toCents(c.taken))]));
    const files = rows.length
      ? await scope.tx
          .select({ variationId: variationFiles.variationId, n: sql<number>`count(*)` })
          .from(variationFiles)
          .where(
            inArray(
              variationFiles.variationId,
              rows.map((r) => r.variation.id),
            ),
          )
          .groupBy(variationFiles.variationId)
      : [];
    const fileCount = new Map(files.map((f) => [f.variationId, Number(f.n)]));
    return rows.map((r) => ({
      ...r,
      claimedToDate: claimedBy.get(r.variation.id) ?? '0.00',
      fileCount: fileCount.get(r.variation.id) ?? 0,
    }));
  }

  async function variationExists(scope: TenantScope, projectId: string, variationId: string) {
    const [v] = await scope.tx
      .select({ id: variations.id, status: variations.status })
      .from(variations)
      .where(and(eq(variations.id, variationId), eq(variations.projectId, projectId)))
      .limit(1);
    if (!v) throw new AppError('financials.variation.not_found');
    return v;
  }

  async function listFiles(scope: TenantScope, projectId: string, variationId: string) {
    await need(scope, 'financials.contracts.read', projectId);
    await variationExists(scope, projectId, variationId);
    return scope.tx
      .select()
      .from(variationFiles)
      .where(eq(variationFiles.variationId, variationId))
      .orderBy(desc(variationFiles.addedAt));
  }

  async function attachFile(
    scope: TenantScope,
    projectId: string,
    variationId: string,
    fileId: string,
  ) {
    await need(scope, 'financials.variations.manage', projectId);
    const v = await variationExists(scope, projectId, variationId);
    if (v.status === 'approved' || v.status === 'rejected' || v.status === 'withdrawn')
      throw new AppError(
        'financials.variation.bad_state',
        `A variation that is ${v.status} can't take more files.`,
      );
    const f = await deps.getFile(scope, fileId);
    if (f.projectId !== projectId || f.status !== 'ready')
      throw new AppError('file.not_in_project', 'Attach a file uploaded to this project.', [
        { path: 'fileId', message: 'Not a ready file in this project' },
      ]);
    const [created] = await scope.tx
      .insert(variationFiles)
      .values({
        id: uuidv7(),
        orgId: scope.ctx.orgId,
        projectId,
        variationId,
        fileId,
        addedBy: scope.ctx.userId,
      })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
    const [existing] = await scope.tx
      .select()
      .from(variationFiles)
      .where(and(eq(variationFiles.variationId, variationId), eq(variationFiles.fileId, fileId)));
    return existing!;
  }

  async function removeFile(
    scope: TenantScope,
    projectId: string,
    variationId: string,
    fileId: string,
  ) {
    await need(scope, 'financials.variations.manage', projectId);
    const v = await variationExists(scope, projectId, variationId);
    if (v.status !== 'draft' && v.status !== 'submitted')
      throw new AppError(
        'financials.variation.bad_state',
        `A variation that is ${v.status} keeps its files.`,
      );
    await scope.tx
      .delete(variationFiles)
      .where(and(eq(variationFiles.variationId, variationId), eq(variationFiles.fileId, fileId)));
  }

  return { listProjectVariations, listFiles, attachFile, removeFile };
}

export type ChangeOrdersService = ReturnType<typeof createChangeOrdersService>;
