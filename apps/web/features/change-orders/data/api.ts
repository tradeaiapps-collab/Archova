import { unwrap } from '@archova/api-client';
import { api } from '@/shared/lib/api';
import { fileDownloadUrl, uploadFile } from '@/shared/lib/uploads';
import type { ChangeEvent, ChangeOrder, VariationFile, WorkflowRun } from '../lib/impact';

const P = '/v1/orgs/{orgId}/projects/{projectId}' as const;
const idempotencyKey = () => ({ 'Idempotency-Key': crypto.randomUUID() });

/** Change orders are variations; this reads them across every contract on the project, plus files and approval chain. */
export function createChangeOrdersApi(orgId: string) {
  return {
    async list(projectId: string): Promise<ChangeOrder[]> {
      return unwrap(await api.GET(`${P}/variations`, { params: { path: { orgId, projectId } } }))
        .data;
    },
    async changeEvents(projectId: string): Promise<ChangeEvent[]> {
      return unwrap(await api.GET(`${P}/change-events`, { params: { path: { orgId, projectId } } }))
        .data;
    },
    async workflow(projectId: string, variationId: string): Promise<WorkflowRun | null> {
      return unwrap(
        await api.GET(`${P}/variations/{variationId}/workflow`, {
          params: { path: { orgId, projectId, variationId } },
        }),
      ).run;
    },
    async files(projectId: string, variationId: string): Promise<VariationFile[]> {
      return unwrap(
        await api.GET(`${P}/variations/{variationId}/files`, {
          params: { path: { orgId, projectId, variationId } },
        }),
      ).data;
    },
    /** Uploads the file to the project, waits for the virus check, then attaches it. */
    async attach(projectId: string, variationId: string, file: File): Promise<VariationFile> {
      const stored = await uploadFile(orgId, { file, projectId, module: 'financials' });
      return unwrap(
        await api.POST(`${P}/variations/{variationId}/files`, {
          params: { path: { orgId, projectId, variationId }, header: idempotencyKey() },
          body: { fileId: stored.id },
        }),
      );
    },
    async fileName(fileId: string): Promise<string> {
      return unwrap(
        await api.GET('/v1/orgs/{orgId}/files/{fileId}', { params: { path: { orgId, fileId } } }),
      ).filename;
    },
    downloadUrl: (fileId: string) => fileDownloadUrl(orgId, fileId),
    async removeFile(projectId: string, variationId: string, fileId: string): Promise<void> {
      unwrap(
        await api.DELETE(`${P}/variations/{variationId}/files/{fileId}`, {
          params: { path: { orgId, projectId, variationId, fileId } },
        }),
      );
    },
  };
}
