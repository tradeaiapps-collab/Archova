// Commitments (subcontracts and purchase orders) on the phone: the register, one commitment with its lines, and the
// approve or reject decision. The server checks the caller's permission and the budget; the phone only offers the form.
import { unwrap, type ApiClient } from '@archova/api-client';

export interface CommitmentTarget {
  orgId: string;
  projectId: string;
}

const path = (t: CommitmentTarget) => ({ orgId: t.orgId, projectId: t.projectId });

export async function listCommitments(api: ApiClient, t: CommitmentTarget) {
  return unwrap(
    await api.GET('/v1/orgs/{orgId}/projects/{projectId}/commitments', {
      params: { path: path(t) },
    }),
  ).data;
}

export async function getCommitment(api: ApiClient, t: CommitmentTarget, commitmentId: string) {
  return unwrap(
    await api.GET('/v1/orgs/{orgId}/projects/{projectId}/commitments/{commitmentId}', {
      params: { path: { ...path(t), commitmentId } },
    }),
  );
}

export async function approveCommitment(
  api: ApiClient,
  t: CommitmentTarget,
  commitmentId: string,
  note?: string,
) {
  return unwrap(
    await api.POST('/v1/orgs/{orgId}/projects/{projectId}/commitments/{commitmentId}/approve', {
      params: { path: { ...path(t), commitmentId } },
      body: note?.trim() ? { note: note.trim() } : {},
    }),
  );
}

export async function rejectCommitment(
  api: ApiClient,
  t: CommitmentTarget,
  commitmentId: string,
  note: string,
) {
  return unwrap(
    await api.POST('/v1/orgs/{orgId}/projects/{projectId}/commitments/{commitmentId}/reject', {
      params: { path: { ...path(t), commitmentId } },
      body: { note: note.trim() },
    }),
  );
}
