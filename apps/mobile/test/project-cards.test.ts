import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@archova/api-client';
import { migrate } from '../lib/db';
import { ActionQueue } from '../lib/actions/action-queue';
import { attemptOrQueue } from '../lib/actions/attempt';
import { ProjectCardsCache } from '../lib/actions/project-cards-cache';
import { createActionSender } from '../lib/actions/send';
import {
  CARDS,
  DEFAULT_CARD_IDS,
  filterCards,
  loadProjectCards,
  previewOf,
  resolveSelection,
  saveProjectCards,
  toggle,
} from '../features/project-cards';
import { nodeSqlDriver } from './support/node-sql';

vi.mock('../features/project-cards/screens/ProjectCardsScreen', () => ({}));

function fakeApi(replies: Record<string, unknown> = {}, failOn?: string) {
  const calls: { method: string; path: string; options: { body?: unknown } }[] = [];
  const reply = (method: string) => async (path: string, options: { body?: unknown }) => {
    calls.push({ method, path, options });
    if (failOn === `${method} ${path}`) throw new TypeError('Network request failed');
    return { data: replies[`${method} ${path}`] ?? {}, response: { ok: true, status: 200 } };
  };
  return { api: { GET: reply('GET'), PUT: reply('PUT') } as unknown as ApiClient, calls };
}

const P = '/v1/orgs/{orgId}/projects/{projectId}';
const target = { orgId: 'org_1', projectId: 'prj_1' };

describe('card catalogue', () => {
  it('lists the same card ids as the web catalogue', () => {
    const web = readFileSync(
      new URL('../../web/features/project-cards/lib/catalog.ts', import.meta.url),
      'utf8',
    );
    const body = web.slice(web.indexOf('export const CARDS'));
    const ids = [...body.matchAll(/^\s+id: '([a-z_0-9]+)',/gm)].map((m) => m[1]);
    expect(CARDS.map((c) => c.id)).toEqual(ids);
  });

  it('filters by topic and by text, and drops unknown saved ids', () => {
    expect(filterCards('', 'rfis').every((c) => c.topic === 'rfis')).toBe(true);
    expect(filterCards('overdue', 'all').length).toBeGreaterThan(0);
    expect(filterCards('zzzz', 'all')).toEqual([]);
    expect(resolveSelection(null)).toEqual([...DEFAULT_CARD_IDS]);
    expect(resolveSelection(['rfis_open', 'gone'])).toEqual(['rfis_open']);
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('gives a live line for count cards and says when the tool is not readable', () => {
    const tool = { restricted: false, open: 4, overdue: 1, dueSoon: 2 };
    const project = { defects: tool, rfis: { ...tool, restricted: true }, submittals: tool };
    const p = project as never;
    expect(previewOf('defects_open', p)).toBe('4 open, 1 overdue, 2 due in 7 days');
    expect(previewOf('rfis_open', p)).toBe('You cannot read RFIs on this project.');
    expect(previewOf('budget_summary', p)).toBeNull();
    expect(previewOf('defects_open', null)).toBeNull();
  });
});

describe('reading and saving the choice', () => {
  it('reads the saved choice and the figures, and still opens when the figures are not readable', async () => {
    const { api } = fakeApi({
      [`GET ${P}/dashboard-cards`]: { cardIds: ['rfis_open'], updatedAt: null },
      [`GET ${P}/dashboard-summary`]: { project: { id: 'prj_1' } },
    });
    expect(await loadProjectCards(api, target)).toEqual({
      cardIds: ['rfis_open'],
      project: { id: 'prj_1' },
    });
    const noFigures = {
      GET: async (path: string) =>
        path.endsWith('dashboard-summary')
          ? { data: undefined, error: { title: 'Forbidden' }, response: { ok: false, status: 403 } }
          : { data: { cardIds: null, updatedAt: null }, response: { ok: true, status: 200 } },
    } as unknown as ApiClient;
    expect(await loadProjectCards(noFigures, target)).toEqual({ cardIds: null, project: null });
  });

  it('puts the whole choice', async () => {
    const { api, calls } = fakeApi({
      [`PUT ${P}/dashboard-cards`]: { cardIds: ['a'], updatedAt: 'x' },
    });
    expect(await saveProjectCards(api, target, ['a'])).toEqual(['a']);
    expect(calls[0]).toMatchObject({
      method: 'PUT',
      path: `${P}/dashboard-cards`,
      options: { body: { cardIds: ['a'] } },
    });
  });

  it('keeps a choice made with no signal and sends it when the connection returns', async () => {
    const db = await nodeSqlDriver().open('pc-queue');
    await migrate(db);
    const queue = new ActionQueue(db, async () => undefined);
    const offline = fakeApi({}, `PUT ${P}/dashboard-cards`);
    const outcome = await attemptOrQueue(
      queue,
      {
        projectId: 'prj_1',
        kind: 'dashboardCards.save',
        targetId: 'prj_1',
        payload: { cardIds: ['rfis_open'] },
      },
      () => saveProjectCards(offline.api, target, ['rfis_open']),
    );
    expect(outcome).toBe('queued');
    const [a] = await queue.forTarget('prj_1');
    expect(a?.kind).toBe('dashboardCards.save');
    const online = fakeApi({});
    await createActionSender(online.api, 'org_1')(a!);
    expect(online.calls[0]).toMatchObject({
      method: 'PUT',
      path: `${P}/dashboard-cards`,
      options: { body: { cardIds: ['rfis_open'] } },
    });
  });

  it('keeps the last choice on the phone and replaces it on the next good read', async () => {
    const db = await nodeSqlDriver().open('pc-cache');
    await migrate(db);
    let now = Date.parse('2026-12-11T00:00:00Z');
    const cache = new ProjectCardsCache(db, () => now);
    expect(await cache.get('prj_1')).toBeNull();
    await cache.put('prj_1', { cardIds: ['a'], project: null });
    now += 1000;
    await cache.put('prj_1', { cardIds: null, project: { id: 'p' } });
    expect(await cache.get('prj_1')).toMatchObject({ cardIds: null, project: { id: 'p' } });
  });
});
