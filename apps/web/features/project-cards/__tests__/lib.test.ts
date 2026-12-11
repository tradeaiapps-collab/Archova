import { describe, expect, it } from 'vitest';
import {
  CARDS,
  CARD_BY_ID,
  DEFAULT_CARD_IDS,
  filterCards,
  resolveSelection,
  toggle,
  type CardInputs,
} from '../lib/catalog';
import { computeHealth, explainHealth, type ProjectRow } from '../lib/health';
import { mondayOf, weeklyCounts } from '../lib/trend';

const tool = (open = 0, overdue = 0, dueSoon = 0, restricted = false) => ({
  restricted,
  open,
  overdue,
  dueSoon,
});
const project = (over: Partial<ProjectRow> = {}): ProjectRow =>
  ({
    id: 'prj_1',
    name: 'P',
    number: null,
    status: 'active',
    phase: null,
    state: null,
    siteLocation: null,
    rfis: tool(10, 2),
    defects: tool(4, 0),
    submittals: tool(0),
    observations: tool(),
    inspections: tool(),
    claims: tool(),
    variations: tool(),
    incidents: {
      ...tool(),
      lastInjuryOn: null,
      lastIncidentOn: null,
      daysSinceInjury: null,
      daysSinceIncident: null,
      last12Months: 0,
    },
    programme: { ...tool(5, 1), notStarted: 1, completed: 3, lateDays: 4 },
    budget: {
      restricted: false,
      hasBudget: true,
      revised: '1000',
      forecastFinal: '1000',
      spent: '400',
      variance: '0',
      overBudgetCodes: 0,
      monthly: [],
    },
    attention: 0,
    ...over,
  }) as ProjectRow;
const risks = {
  rag: 'amber',
  open: 3,
  high: 1,
  medium: 1,
  low: 1,
  overdueReviews: 0,
  top: [],
} as never;

describe('computeHealth', () => {
  it('is the weighted average of measures that have data, with the sum shown', () => {
    const h = computeHealth(project(), risks);
    // rfis 80 (w15), defects 100 (15), submittals 100 (10), programme 80 (20), budget 100 (20), risks 60 (10), safety 100 (10)
    expect(h.measuredWeight).toBe(100);
    expect(h.score).toBe(
      Math.round((15 * 80 + 15 * 100 + 10 * 100 + 20 * 80 + 20 * 100 + 10 * 60 + 10 * 100) / 100),
    );
    expect(h.rag).toBe('green');
    expect(explainHealth(h)).toContain('÷ 100 = 89');
  });

  it('leaves out restricted or missing measures and says why, never guessing', () => {
    const h = computeHealth(
      project({ rfis: tool(0, 0, 0, true), budget: { ...project().budget, hasBudget: false } }),
      null,
    );
    const rfis = h.components.find((c) => c.id === 'rfis')!;
    expect(rfis.available).toBe(false);
    expect(rfis.reason).toMatch(/cannot read RFIs/);
    expect(h.components.find((c) => c.id === 'budget')!.reason).toMatch(/no budget/i);
    expect(h.components.find((c) => c.id === 'risks')!.reason).toMatch(
      /cannot read the risk register/,
    );
    expect(h.measuredWeight).toBe(55);
  });

  it('gives no score when under 40 points can be measured', () => {
    const none = tool(0, 0, 0, true);
    const h = computeHealth(
      project({
        rfis: none,
        defects: none,
        submittals: none,
        programme: { ...none, notStarted: 0, completed: 0, lateDays: 0 },
        incidents: { ...project().incidents, restricted: true },
      }),
      null,
    );
    expect(h.score).toBeNull();
    expect(h.rag).toBeNull();
    expect(explainHealth(h)).toBeNull();
  });

  it('loses 5 points per 1% over budget and 0 once unmanageably over', () => {
    const over = (variance: string) =>
      computeHealth(project({ budget: { ...project().budget, variance } }), risks).components.find(
        (c) => c.id === 'budget',
      )!.score;
    expect(over('-20')).toBe(90); // 2% over
    expect(over('-500')).toBe(0);
  });

  it('scores safety 0 while a notifiable incident has no notification', () => {
    const h = computeHealth(
      project({ incidents: { ...project().incidents, open: 1, overdue: 1 } }),
      risks,
    );
    expect(h.components.find((c) => c.id === 'safety')!.score).toBe(0);
  });
});

describe('weeklyCounts', () => {
  it('buckets by project-local week, Monday first, oldest first', () => {
    // 2026-12-11 is a Friday; its week starts Monday 2026-12-07.
    expect(mondayOf('2026-12-11')).toBe('2026-12-07');
    const rows = weeklyCounts(
      [
        { opened: '2026-12-08T01:00:00Z', closed: null },
        { opened: '2026-11-30T05:00:00Z', closed: '2026-12-10T05:00:00Z' },
        { opened: '2025-01-01T00:00:00Z', closed: null }, // outside the window
        { opened: null, closed: null },
      ],
      'Australia/Sydney',
      '2026-12-11',
      3,
    );
    expect(rows.map((r) => r.weekStart)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07']);
    expect(rows.map((r) => [r.opened, r.closed])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
  });

  it('uses the project time zone at the week boundary', () => {
    // 23:30 UTC Sunday is already Monday in Sydney (UTC+11 in December).
    const rows = weeklyCounts(
      [{ opened: '2026-12-06T23:30:00Z', closed: null }],
      'Australia/Sydney',
      '2026-12-11',
      2,
    );
    expect(rows[1]!.opened).toBe(1);
  });
});

describe('catalogue', () => {
  const inputs = (over: Partial<CardInputs> = {}): CardInputs => ({
    project: project(),
    risks,
    rfis: [],
    defects: [],
    changeOrders: [],
    timeZone: 'Australia/Sydney',
    today: '2026-12-11',
    ...over,
  });

  it('covers the eight topics, with unique ids and every default present', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    for (const t of [
      'issues',
      'rfis',
      'submittals',
      'quality',
      'schedule',
      'cost',
      'safety',
      'risks',
    ])
      expect(CARDS.some((c) => c.topic === t)).toBe(true);
    for (const id of DEFAULT_CARD_IDS) expect(CARD_BY_ID.has(id)).toBe(true);
  });

  it('every card derives something for a normal project and for a locked-down one', () => {
    const locked = project({
      rfis: tool(0, 0, 0, true),
      defects: tool(0, 0, 0, true),
      submittals: tool(0, 0, 0, true),
      observations: tool(0, 0, 0, true),
      inspections: tool(0, 0, 0, true),
      claims: tool(0, 0, 0, true),
      incidents: { ...project().incidents, restricted: true },
      programme: { ...tool(0, 0, 0, true), notStarted: 0, completed: 0, lateDays: 0 },
      budget: { ...project().budget, restricted: true },
    });
    for (const c of CARDS) {
      expect(c.derive(inputs()).kind).toBeTruthy();
      const v = c.derive(
        inputs({ project: locked, risks: null, rfis: null, defects: null, changeOrders: null }),
      );
      if (c.id !== 'project_health') expect(v.kind).toBe('unavailable');
    }
  });

  it('shows real numbers: open RFIs, average days late and budget over', () => {
    const rfi = CARD_BY_ID.get('rfis_open')!.derive(inputs());
    expect(rfi).toMatchObject({
      kind: 'stats',
      items: [{ value: '10' }, { value: '2', tone: 'danger' }, { value: '0' }],
    });
    const late = CARD_BY_ID.get('programme_late')!.derive(inputs());
    expect(late).toMatchObject({
      kind: 'stats',
      items: [{ value: '1' }, { value: '4.0' }, { value: '1' }],
    });
    const over = CARD_BY_ID.get('budget_summary')!.derive(
      inputs({
        project: project({
          budget: { ...project().budget, forecastFinal: '1100', variance: '-100' },
        }),
      }),
    );
    expect(over).toMatchObject({
      items: [{}, {}, {}, { label: 'Over budget by', value: '$100.00', tone: 'danger' }],
    });
  });

  it('totals change orders by status from the list', () => {
    const v = CARD_BY_ID.get('change_orders_cost')!.derive(
      inputs({
        changeOrders: [
          { status: 'approved', amount: '1000.50', timeImpactDays: 3 },
          { status: 'submitted', amount: '200', timeImpactDays: 1 },
          { status: 'draft', amount: '9', timeImpactDays: 9 },
        ],
      }),
    );
    expect(v).toMatchObject({
      items: [{ value: '$1,000.50' }, { value: '$200.00' }, { value: '3 days' }],
    });
  });
});

describe('selection and search', () => {
  it('falls back to the defaults when nothing is saved, and drops unknown ids', () => {
    expect(resolveSelection(null)).toEqual([...DEFAULT_CARD_IDS]);
    expect(resolveSelection(['rfis_open', 'gone'])).toEqual(['rfis_open']);
    expect(resolveSelection([])).toEqual([]);
  });
  it('searches title, description and topic, and filters by topic', () => {
    expect(filterCards('overdue', 'all').length).toBeGreaterThan(0);
    expect(filterCards('', 'safety').every((c) => c.topic === 'safety')).toBe(true);
    expect(filterCards('risk', 'risks').length).toBe(2);
    expect(filterCards('zzzz', 'all')).toEqual([]);
  });
  it('toggles an id in and out', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
  });
});
