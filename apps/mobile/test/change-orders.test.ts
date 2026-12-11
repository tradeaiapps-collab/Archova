import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@archova/api-client';
import { migrate } from '../lib/db';
import { ActionQueue, type QueuedAction } from '../lib/actions/action-queue';
import { attemptOrQueue } from '../lib/actions/attempt';
import { ChangeOrderCache, type CachedChangeOrder } from '../lib/actions/change-order-cache';
import { createActionSender } from '../lib/actions/send';
import {
  draftProblems,
  filterRows,
  historyOf,
  labelOf,
  loadChangeOrders,
  moneyText,
  summarise,
} from '../features/change-orders';
import { nodeSqlDriver } from './support/node-sql';

vi.mock('../features/change-orders/screens/ChangeOrdersScreen', () => ({}));
vi.mock('../features/change-orders/screens/ChangeOrderScreen', () => ({}));
vi.mock('../features/change-orders/screens/ChangeOrderNewScreen', () => ({}));

interface Call {
  method: string;
  path: string;
  options: {
    params: { path: Record<string, string>; header?: Record<string, string> };
    body?: unknown;
  };
}

function fakeApi(replies: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const reply = (method: string) => async (path: string, options: Call['options']) => {
    calls.push({ method, path, options });
    return { data: replies[`${method} ${path}`] ?? {}, response: { ok: true, status: 200 } };
  };
  return { api: { GET: reply('GET'), POST: reply('POST') } as unknown as ApiClient, calls };
}

const queued = (
  kind: QueuedAction['kind'],
  targetId: string,
  payload: Record<string, unknown>,
): QueuedAction => ({
  id: 'act_9',
  projectId: 'prj_1',
  kind,
  targetId,
  payload,
  state: 'pending',
  lastError: null,
  attempts: 0,
  createdAt: '2026-12-11T00:00:00.000Z',
});

const co = (over: Partial<CachedChangeOrder> = {}): CachedChangeOrder => ({
  id: 'var_1',
  number: 1,
  contractId: 'cnt_1',
  contractNumber: 2,
  contractTitle: 'Hydraulics',
  title: 'Relocate penetrations',
  description: null,
  amount: '17250.00',
  timeImpactDays: 3,
  status: 'approved',
  claimedToDate: '5000.00',
  submittedAt: '2026-12-02T01:00:00.000Z',
  decidedAt: '2026-12-03T01:00:00.000Z',
  decisionNote: 'Agreed',
  createdAt: '2026-12-01T01:00:00.000Z',
  changeEventNumber: 1,
  changeEventTitle: 'Slab moved',
  ...over,
});

describe('change order actions are replayed through the online endpoints', () => {
  it('raises a draft with the queue id as the idempotency key', async () => {
    const { api, calls } = fakeApi();
    await createActionSender(
      api,
      'org_1',
    )(
      queued('changeOrder.create', 'act_9', {
        contractId: 'cnt_1',
        title: 'Extra circuits',
        amount: '5000.00',
        timeImpactDays: 4,
        description: 'Per RFI 12',
      }),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: expect.stringContaining('/contracts/{contractId}/variations'),
    });
    expect(calls[0]!.options.params.path).toMatchObject({
      contractId: 'cnt_1',
      projectId: 'prj_1',
      orgId: 'org_1',
    });
    expect(calls[0]!.options.params.header).toEqual({ 'Idempotency-Key': 'act_9' });
    expect(calls[0]!.options.body).toEqual({
      title: 'Extra circuits',
      amount: '5000.00',
      timeImpactDays: 4,
      description: 'Per RFI 12',
    });
  });

  it('sends, approves, rejects and withdraws the change order it was taken on', async () => {
    for (const [kind, suffix, body] of [
      ['changeOrder.submit', '/submit', undefined],
      ['changeOrder.withdraw', '/withdraw', undefined],
      ['changeOrder.approve', '/approve', { note: 'Fine' }],
      ['changeOrder.reject', '/reject', { note: 'Not agreed' }],
    ] as const) {
      const { api, calls } = fakeApi();
      await createActionSender(api, 'org_1')(queued(kind, 'var_7', { note: body?.note ?? '' }));
      expect(calls[0]!.path).toContain(`/variations/{variationId}${suffix}`);
      expect(calls[0]!.options.params.path.variationId).toBe('var_7');
      expect(calls[0]!.options.params.header).toEqual({ 'Idempotency-Key': 'act_9' });
      if (body) expect(calls[0]!.options.body).toEqual(body);
    }
  });

  it('approves without a note when none was typed', async () => {
    const { api, calls } = fakeApi();
    await createActionSender(api, 'org_1')(queued('changeOrder.approve', 'var_7', { note: '' }));
    expect(calls[0]!.options.body).toEqual({});
  });
});

describe('working with no signal', () => {
  it('keeps a change order raised offline and sends it, once, when the connection returns', async () => {
    const db = await nodeSqlDriver().open('co-queue');
    await migrate(db);
    const { api, calls } = fakeApi();
    const queue = new ActionQueue(db, createActionSender(api, 'org_1'));
    const payload = {
      contractId: 'cnt_1',
      title: 'Fire collars',
      amount: '6400.00',
      timeImpactDays: 0,
    };
    const outcome = await attemptOrQueue(
      queue,
      { id: 'key_1', projectId: 'prj_1', kind: 'changeOrder.create', targetId: 'key_1', payload },
      async () => {
        throw new TypeError('Network request failed');
      },
    );
    expect(outcome).toBe('queued');
    expect(calls).toHaveLength(0);
    expect((await queue.list('prj_1')).map((a) => a.kind)).toEqual(['changeOrder.create']);
    expect(await queue.drain()).toMatchObject({ sent: 1, refused: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.options.params.header).toEqual({ 'Idempotency-Key': expect.any(String) });
    expect(await queue.list('prj_1')).toHaveLength(0);
  });

  it('shows a refusal from the server instead of queueing it', async () => {
    const db = await nodeSqlDriver().open('co-refused');
    await migrate(db);
    const { api } = fakeApi();
    const queue = new ActionQueue(db, createActionSender(api, 'org_1'));
    const { ApiError } = await import('@archova/api-client');
    await expect(
      attemptOrQueue(
        queue,
        { projectId: 'prj_1', kind: 'changeOrder.approve', targetId: 'var_1', payload: {} },
        async () => {
          throw new ApiError(403, null);
        },
      ),
    ).rejects.toBeInstanceOf(ApiError);
    expect(await queue.list('prj_1')).toHaveLength(0);
  });

  it('keeps the last list on the phone, replaces it on the next good read, and survives a restart', async () => {
    const db = await nodeSqlDriver().open('co-cache');
    await migrate(db);
    let clock = Date.parse('2026-12-11T01:00:00.000Z');
    const cache = new ChangeOrderCache(db, () => clock);
    expect(await cache.get('prj_1')).toBeNull();
    await cache.put('prj_1', { rows: [co()], contracts: [] });
    clock += 60_000;
    await cache.put('prj_1', {
      rows: [co(), co({ id: 'var_2', number: 2 })],
      contracts: [
        {
          id: 'cnt_1',
          number: 2,
          title: 'Hydraulics',
          originalValue: '100000.00',
          status: 'active',
        },
      ],
    });
    const again = await new ChangeOrderCache(db).get('prj_1');
    expect(again?.rows).toHaveLength(2);
    expect(again?.contracts[0]?.title).toBe('Hydraulics');
    expect(again?.savedAt).toBe('2026-12-11T01:01:00.000Z');
    expect(await cache.get('prj_2')).toBeNull();
  });
});

describe('reading the list from the server', () => {
  it('maps variations and contracts, and still reads the list when contracts are not readable', async () => {
    const variation = {
      id: 'var_1',
      number: 1,
      contractId: 'cnt_1',
      contractNumber: 2,
      contractTitle: 'Hydraulics',
      title: 'Relocate',
      description: null,
      amount: '1.00',
      timeImpactDays: 1,
      status: 'draft',
      claimedToDate: '0.00',
      submittedAt: null,
      decidedAt: null,
      decisionNote: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      changeEventNumber: null,
      changeEventTitle: null,
      costCodeId: null,
      changeEventId: null,
      fileCount: 0,
    };
    const ok = fakeApi({
      'GET /v1/orgs/{orgId}/projects/{projectId}/variations': { data: [variation] },
      'GET /v1/orgs/{orgId}/projects/{projectId}/contracts': {
        data: [
          {
            id: 'cnt_1',
            number: 2,
            title: 'Hydraulics',
            originalValue: '9.00',
            status: 'active',
            kind: 'x',
          },
        ],
      },
    });
    const r = await loadChangeOrders(ok.api, { orgId: 'org_1', projectId: 'prj_1' });
    expect(r.rows[0]).toMatchObject({ id: 'var_1', contractTitle: 'Hydraulics' });
    expect(r.contracts.map((c) => c.id)).toEqual(['cnt_1']);
    // `costCodeId` and `fileCount` are not kept on the phone.
    expect(r.rows[0]).not.toHaveProperty('fileCount');

    const calls: string[] = [];
    const noContracts = {
      GET: async (path: string) => {
        calls.push(path);
        return path.endsWith('/contracts')
          ? { error: { code: 'access.denied', status: 403 }, response: { ok: false, status: 403 } }
          : { data: { data: [variation] }, response: { ok: true, status: 200 } };
      },
    } as unknown as ApiClient;
    const r2 = await loadChangeOrders(noContracts, { orgId: 'org_1', projectId: 'prj_1' });
    expect(r2.rows).toHaveLength(1);
    expect(r2.contracts).toEqual([]);
  });
});

describe('change order figures and checks', () => {
  it('adds approved and awaiting amounts and days in cents, and leaves withdrawn ones out', () => {
    const s = summarise([
      co({ amount: '100.10', claimedToDate: '40.05', timeImpactDays: 3 }),
      co({ id: 'v2', amount: '0.20', timeImpactDays: 1, claimedToDate: '0.00' }),
      co({ id: 'v3', status: 'submitted', amount: '1000.00', timeImpactDays: 5 }),
      co({ id: 'v4', status: 'withdrawn', amount: '999.00', timeImpactDays: 99 }),
      co({ id: 'v5', status: 'draft', amount: '9.00' }),
    ]);
    expect(s).toEqual({
      approvedCents: 10030,
      approvedDays: 4,
      claimedCents: 4005,
      pendingCents: 100000,
      pendingDays: 5,
      pendingCount: 1,
    });
    expect(moneyText(1725000)).toBe('$17,250.00');
    expect(moneyText(-5)).toBe('-$0.05');
  });

  it('filters by status and by text', () => {
    const rows = [co(), co({ id: 'v2', number: 2, status: 'submitted', title: 'Fire collars' })];
    expect(filterRows(rows, 'submitted', '').map((r) => r.id)).toEqual(['v2']);
    expect(filterRows(rows, 'all', 'co-2.2').map((r) => r.id)).toEqual(['v2']);
    expect(filterRows(rows, 'all', 'hydraulics')).toHaveLength(2);
    expect(filterRows(rows, 'all', 'zzz')).toEqual([]);
    expect(labelOf(co())).toBe('CO-2.1');
  });

  it('lists only what the server recorded about a change order, oldest first', () => {
    expect(historyOf(co()).map((h) => h.text)).toEqual([
      'Raised as a draft',
      'Sent for a decision',
      'Approved',
    ]);
    expect(historyOf(co())[2]?.note).toBe('Agreed');
    expect(historyOf(co({ status: 'draft', submittedAt: null, decidedAt: null }))).toHaveLength(1);
  });

  it('says what is wrong with a new change order', () => {
    const ok = { contractId: 'cnt_1', title: 'x', description: '', amount: '10.5', timeDays: '2' };
    expect(draftProblems(ok)).toEqual([]);
    expect(
      draftProblems({ ...ok, contractId: '', title: ' ', amount: '0', timeDays: '1.5' }),
    ).toEqual([
      'Choose the contract.',
      'Give it a title.',
      'Enter the cost as a dollar amount above zero.',
      'Enter the time impact in whole days.',
    ]);
  });
});
