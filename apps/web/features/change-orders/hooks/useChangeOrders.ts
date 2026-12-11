'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys } from '@archova/query';
import { useCurrentOrg } from '@/shared/providers/CurrentOrgProvider';
import { useCurrentProject } from '@/shared/providers/CurrentProjectProvider';
import { createChangeOrdersApi } from '../data/api';

function useApi() {
  const { orgId } = useCurrentOrg();
  return useMemo(() => createChangeOrdersApi(orgId), [orgId]);
}

const KEY = 'change-orders';

export function useChangeOrderList(options?: { enabled?: boolean }) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const { projectId } = useCurrentProject();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, KEY, {}),
    queryFn: () => api.list(projectId),
    enabled: options?.enabled ?? true,
  });
}

export function useChangeEvents(enabled = true) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const { projectId } = useCurrentProject();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, KEY, { events: true }),
    queryFn: () => api.changeEvents(projectId),
    enabled,
  });
}

export function useApprovalChain(variationId: string | null) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const { projectId } = useCurrentProject();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, KEY, { workflow: variationId }),
    queryFn: () => api.workflow(projectId, variationId!),
    enabled: variationId !== null,
  });
}

export function useVariationFiles(variationId: string | null) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const { projectId } = useCurrentProject();
  return useQuery({
    queryKey: queryKeys.toolList(orgId, projectId, KEY, { files: variationId }),
    queryFn: () => api.files(projectId, variationId!),
    enabled: variationId !== null,
  });
}

/** The name of an attached file, and a function that opens it through a short-lived signed link. */
export function useFileName(fileId: string) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const { projectId } = useCurrentProject();
  return {
    name: useQuery({
      queryKey: queryKeys.toolList(orgId, projectId, KEY, { file: fileId }),
      queryFn: () => api.fileName(fileId),
      staleTime: 5 * 60_000,
    }),
    open: () => api.downloadUrl(fileId),
  };
}

export function useFileMutations(variationId: string) {
  const api = useApi();
  const { orgId } = useCurrentOrg();
  const { projectId } = useCurrentProject();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: queryKeys.tool(orgId, projectId, KEY) });
  return {
    attach: useMutation({
      mutationFn: (file: File) => api.attach(projectId, variationId, file),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (fileId: string) => api.removeFile(projectId, variationId, fileId),
      onSuccess: refresh,
    }),
  };
}
