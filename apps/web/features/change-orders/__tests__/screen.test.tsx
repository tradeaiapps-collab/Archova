// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeProblem } from '@/test/fake-api';
import { nav, renderInProject } from '@/test/render';

const fake = await vi.hoisted(async () => (await import('@/test/fake-api')).createFakeApi());
vi.mock('@/shared/lib/api', () => fake.module);
vi.mock('@/features/projects', () => ({
  useProjectPermissions: () => ({
    data: { orgRole: 'admin', toolLevels: { payment_claims: 'admin', budget: 'admin' } },
  }),
}));
vi.mock('next/navigation', async () => (await import('@/test/render')).navigationMock);

const { ChangeOrdersScreen } = await import('../screens/ChangeOrdersScreen');

const P = '/v1/orgs/{orgId}/projects/{projectId}';
const row = (over: Record<string, unknown> = {}) => ({
  id: 'var_1',
  contractId: 'cnt_1',
  number: 1,
  title: 'Relocate penetrations',
  description: 'Per drawing S-203',
  amount: '17250.00',
  timeImpactDays: 3,
  status: 'approved',
  claimedToDate: '5000.00',
  submittedAt: '2026-12-02T01:00:00.000Z',
  decidedAt: '2026-12-03T01:00:00.000Z',
  decisionNote: 'Agreed',
  costCodeId: 'ccd_1',
  changeEventId: 'chg_1',
  contractNumber: 2,
  contractTitle: 'Hydraulics',
  contractKind: 'subcontract',
  changeEventNumber: 1,
  changeEventTitle: 'Slab penetrations moved',
  createdAt: '2026-12-01T01:00:00.000Z',
  fileCount: 0,
  ...over,
});
const rows = [
  row(),
  row({
    id: 'var_2',
    number: 2,
    title: 'Fire collars',
    status: 'submitted',
    amount: '6400.00',
    claimedToDate: '0.00',
    changeEventId: null,
    changeEventNumber: null,
    changeEventTitle: null,
    costCodeId: null,
  }),
];

beforeEach(() => {
  fake.reset();
  nav.search = '';
  fake.on('GET', `${P}/variations`, () => ({ data: rows }));
  fake.on('GET', `${P}/contracts`, () => ({
    data: [
      {
        id: 'cnt_1',
        number: 2,
        kind: 'subcontract',
        title: 'Hydraulics',
        status: 'active',
        originalValue: '100000.00',
      },
    ],
  }));
  fake.on('GET', `${P}/payment-claims`, () => ({ data: [] }));
  fake.on('GET', `${P}/cost-codes`, () => ({
    data: [
      { id: 'ccd_1', code: '15-100', description: 'Hydraulics', parentId: null, archived: false },
    ],
  }));
  fake.on('GET', `${P}/change-events`, () => ({
    data: [
      {
        id: 'chg_1',
        number: 1,
        title: 'Slab penetrations moved',
        description: null,
        reason: 'design_change',
        estimate: '18500.00',
        status: 'converted_to_variation',
        closedNote: null,
        closedAt: null,
        createdAt: '2026-11-30T01:00:00.000Z',
      },
    ],
  }));
  fake.on('GET', `${P}/variations/{variationId}/workflow`, () => ({ run: null }));
  fake.on('GET', `${P}/variations/{variationId}/files`, () => ({ data: [] }));
  fake.on('GET', `${P}/cost-forecast/budget`, () => ({
    budgetStatus: 'locked',
    rows: [],
    unallocated: {},
    totals: {},
  }));
});

describe('ChangeOrdersScreen', () => {
  it('lists change orders with totals and the effect on the contract sum', async () => {
    renderInProject(<ChangeOrdersScreen />);
    const table = await screen.findByRole('table', { name: 'Change orders' });
    expect(within(table).getByText('Relocate penetrations')).toBeTruthy();
    expect(within(table).getByText(/From change event CE-1/)).toBeTruthy();
    expect(within(table).getByText('Awaiting decision')).toBeTruthy();
    // Approved $17,250.00 and awaiting $6,400.00 as headline figures.
    expect(screen.getAllByText('$17,250.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$6,400.00').length).toBeGreaterThan(0);
    const effect = await screen.findByRole('table', {
      name: /Contract sum with approved change orders/,
    });
    expect(within(effect).getByText('$117,250.00')).toBeTruthy();
  });

  it('filters by status', async () => {
    nav.search = 'status=submitted';
    renderInProject(<ChangeOrdersScreen />);
    const table = await screen.findByRole('table', { name: 'Change orders' });
    expect(within(table).queryByText('Relocate penetrations')).toBeNull();
    expect(within(table).getByText('Fire collars')).toBeTruthy();
  });

  it('shows an empty state when there are none, and an error when loading fails', async () => {
    fake.on('GET', `${P}/variations`, () => ({ data: [] }));
    const first = renderInProject(<ChangeOrdersScreen />);
    expect(await screen.findByText('No change orders yet')).toBeTruthy();
    first.unmount();
    fake.on('GET', `${P}/variations`, () => fakeProblem(500, 'internal'));
    renderInProject(<ChangeOrdersScreen />);
    expect(await screen.findByText("We couldn't load change orders")).toBeTruthy();
  });

  it('opens one, shows its linked change event and approval history, and approves a pending one', async () => {
    const user = userEvent.setup();
    fake.on('POST', `${P}/variations/{variationId}/approve`, () =>
      row({ id: 'var_2', status: 'approved' }),
    );
    nav.search = 'open=var_2';
    renderInProject(<ChangeOrdersScreen />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Raised as a draft')).toBeTruthy();
    expect(within(dialog).getByText('Sent for a decision')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(fake.calls.some((c) => c.method === 'POST' && c.path.endsWith('/approve'))).toBe(true),
    );
  });

  it('shows the linked change event on an opened change order', async () => {
    nav.search = 'open=var_1';
    renderInProject(<ChangeOrdersScreen />);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/CE-1 Slab penetrations moved/)).toBeTruthy();
    expect(within(dialog).getByText('Agreed')).toBeTruthy();
  });
});
