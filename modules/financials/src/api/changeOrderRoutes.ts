import { decodeId, encodeId, type IdKind } from '@archova/domain';
import {
  AppError,
  defineRoutes,
  requireTenant,
  type Database,
  type TenantContext,
  type TenantScope,
} from '@archova/kernel';
import type { ChangeOrdersService, VariationFileRow } from '../application/changeOrders';
import { toVariationDto } from './mappers';

const ref = (kind: IdKind, value: string, path: string) => {
  const uuid = decodeId(kind, value);
  if (!uuid)
    throw new AppError('validation_failed', 'Invalid id', [{ path, message: 'Invalid id' }]);
  return uuid;
};
const project = (p: { projectId: string }) => {
  const id = decodeId('project', p.projectId);
  if (!id) throw new AppError('project.not_found');
  return id;
};

const toFileDto = (f: VariationFileRow) => ({
  fileId: encodeId('file', f.fileId),
  addedAt: f.addedAt.toISOString(),
});

export function changeOrderRoutes(database: Database, changeOrders: ChangeOrdersService) {
  const tx = <T>(input: { tenant: TenantContext | null }, fn: (s: TenantScope) => Promise<T>) =>
    database.withTenantTx(requireTenant(input), fn);
  const read = <T>(input: { tenant: TenantContext | null }, fn: (s: TenantScope) => Promise<T>) =>
    database.withTenantTx(requireTenant(input), fn, { readOnly: true });
  const varId = (p: { variationId: string }) => ref('variation', p.variationId, 'variationId');

  return defineRoutes({
    listProjectVariations: async (input) => ({
      status: 200,
      body: {
        data: (
          await read(input, (s) => changeOrders.listProjectVariations(s, project(input.params)))
        ).map((r) => ({
          ...toVariationDto({ variation: r.variation, claimedToDate: r.claimedToDate }),
          contractNumber: r.contractNumber,
          contractTitle: r.contractTitle,
          contractKind: r.contractKind,
          changeEventNumber: r.changeEventNumber ?? null,
          changeEventTitle: r.changeEventTitle ?? null,
          createdAt: r.variation.createdAt.toISOString(),
          fileCount: r.fileCount,
        })),
      },
    }),
    listVariationFiles: async (input) => ({
      status: 200,
      body: {
        data: (
          await read(input, (s) =>
            changeOrders.listFiles(s, project(input.params), varId(input.params)),
          )
        ).map(toFileDto),
      },
    }),
    attachVariationFile: async (input) => ({
      status: 201,
      body: toFileDto(
        await tx(input, (s) =>
          changeOrders.attachFile(
            s,
            project(input.params),
            varId(input.params),
            ref('file', input.body.fileId, 'fileId'),
          ),
        ),
      ),
    }),
    removeVariationFile: async (input) => {
      await tx(input, (s) =>
        changeOrders.removeFile(
          s,
          project(input.params),
          varId(input.params),
          ref('file', input.params.fileId, 'fileId'),
        ),
      );
      return { status: 204 };
    },
  });
}
