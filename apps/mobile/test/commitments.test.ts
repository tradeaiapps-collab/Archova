import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@archova/api-client';
import { mobileRoutes } from '@archova/routes';
import {
  approveCommitment,
  canDecide,
  commitmentSubtitle,
  moneyText,
  rejectCommitment,
} from '../features/commitments';
import { ACTION_TEXT } from '../lib/actions/attempt';
import { createActionSender } from '../lib/actions/send';
import { TOOLS } from '../lib/tools';

vi.mock('../features/commitments/screens/CommitmentsScreen', () => ({}));
vi.mock('../features/commitments/screens/CommitmentScreen', () => ({}));

const target = { orgId: 'org_1', projectId: 'prj_1' };
const ok = (data: unknown) => ({ data, response: { ok: true } });

describe('commitment text', () => {
  it('formats money', () => {
    expect(moneyText('12000')).toBe('$12,000');
    expect(moneyText('1250.5')).toBe('$1,250.50');
  });
  it('summarises a row', () => {
    expect(
      commitmentSubtitle({ number: 7, kind: 'purchase_order', status: 'submitted', total: '500' }),
    ).toBe('C-007, Purchase order, Waiting for approval, $500');
  });
  it('only a submitted commitment can be decided', () => {
    expect(canDecide('submitted')).toBe(true);
    expect(canDecide('approved')).toBe(false);
  });
});

describe('commitment decisions', () => {
  it('approves with an optional note', async () => {
    const POST = vi.fn().mockResolvedValue(ok({}));
    await approveCommitment({ POST } as unknown as ApiClient, target, 'cmt_1', ' fine ');
    expect(POST).toHaveBeenCalledWith(
      '/v1/orgs/{orgId}/projects/{projectId}/commitments/{commitmentId}/approve',
      { params: { path: { ...target, commitmentId: 'cmt_1' } }, body: { note: 'fine' } },
    );
  });
  it('rejects with a reason', async () => {
    const POST = vi.fn().mockResolvedValue(ok({}));
    await rejectCommitment({ POST } as unknown as ApiClient, target, 'cmt_1', 'too high');
    expect(POST.mock.calls[0]?.[1].body).toEqual({ note: 'too high' });
  });
  it('replays queued decisions through the same endpoints', async () => {
    const POST = vi.fn().mockResolvedValue(ok({}));
    const send = createActionSender({ POST } as unknown as ApiClient, 'org_1');
    const base = {
      projectId: 'prj_1',
      targetId: 'cmt_1',
      state: 'pending',
      lastError: null,
      attempts: 0,
      createdAt: '',
    } as const;
    await send({ ...base, id: 'a', kind: 'commitment.approve', payload: { note: '' } });
    await send({ ...base, id: 'b', kind: 'commitment.reject', payload: { note: 'no' } });
    expect(POST.mock.calls[0]?.[0]).toContain('/approve');
    expect(POST.mock.calls[0]?.[1].body).toEqual({});
    expect(POST.mock.calls[1]?.[1].body).toEqual({ note: 'no' });
    expect(ACTION_TEXT['commitment.approve']).toBe('Approve commitment');
  });
});

describe('commitments tool', () => {
  it('has a tile and routes', () => {
    expect(TOOLS.some((x) => x.id === 'commitments')).toBe(true);
    expect(mobileRoutes.commitments('prj_1')).toBe('/project/prj_1/commitments');
    expect(mobileRoutes.commitment('prj_1', 'cmt_2')).toBe('/project/prj_1/commitments/cmt_2');
  });
});
